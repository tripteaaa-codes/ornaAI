import sharp from 'sharp'
import dotenv from 'dotenv'

dotenv.config()

const MODEL_URL = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`

const MAX_RETRIES = 3
const REQUEST_TIMEOUT = 60000

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
}

function createFallbackReview(aiResponse = '') {
    return {
        score: 0,
        decision: 'HUMAN_REVIEW',
        productPreservation: 'UNCERTAIN',
        designPreserved: false,
        gemstonePreserved: false,
        metalColourPreserved: false,
        shapePreserved: false,
        visibility: 'UNCERTAIN',
        issues: [
            'Automated inspection could not produce a reliable structured comparison.'
        ],
        feedback: aiResponse
            ? `Manual inspection required. AI observation: ${aiResponse.slice(0, 1000)}`
            : 'Manual product inspection is required.',
        revisionInstructions: 'A human reviewer must inspect the original and generated images.'
    }
}

function extractJson(response) {

    const cleaned = response
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim()

    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')

    if (start === -1 || end === -1 || end <= start) {
        throw new Error('No valid JSON object found.')
    }

    return JSON.parse(cleaned.substring(start, end + 1))
}

function validateReview(data) {

    const decisions = [
        'APPROVE',
        'REVISION_REQUIRED',
        'HUMAN_REVIEW'
    ]

    const booleanFields = [
        'designPreserved',
        'gemstonePreserved',
        'metalColourPreserved',
        'shapePreserved'
    ]

    const preservationValues = [
        'PRESERVED',
        'PARTIALLY_PRESERVED',
        'NOT_PRESERVED',
        'UNCERTAIN'
    ]

    const visibilityValues = [
        'CLEAR',
        'PARTIALLY_VISIBLE',
        'UNCERTAIN'
    ]

    if (
        !decisions.includes(data.decision) ||
        typeof data.score !== 'number' ||
        !Number.isFinite(data.score) ||
        data.score < 0 ||
        data.score > 100
    ) {
        throw new Error('Invalid AI inspection result.')
    }

    for (const field of booleanFields) {
        if (typeof data[field] !== 'boolean') {
            throw new Error(`Invalid inspection field: ${field}`)
        }
    }

    if (!preservationValues.includes(data.productPreservation)) {
        throw new Error('Invalid product preservation result.')
    }

    if (!visibilityValues.includes(data.visibility)) {
        throw new Error('Invalid visibility result.')
    }

    if (!Array.isArray(data.issues)) {
        data.issues = []
    }

    data.issues = data.issues
        .filter(issue => typeof issue === 'string')
        .map(issue => issue.trim())
        .filter(Boolean)

    if (typeof data.feedback !== 'string' || !data.feedback.trim()) {
        data.feedback = 'The inspection requires manual review.'
    }

    if (
        typeof data.revisionInstructions !== 'string' ||
        !data.revisionInstructions.trim()
    ) {
        data.revisionInstructions =
            'Preserve the original jewellery design, gemstone placement, metal colour and structure.'
    }

    const allPreserved = booleanFields.every(
        field => data[field] === true
    )

    if (
        data.decision === 'APPROVE' &&
        (
            !allPreserved ||
            data.productPreservation !== 'PRESERVED' ||
            data.visibility !== 'CLEAR' ||
            data.issues.length > 0 ||
            data.score < 90
        )
    ) {
        data.decision = 'HUMAN_REVIEW'
        data.feedback +=
            ' Automatic approval was blocked because the inspection did not satisfy all preservation requirements.'
    }

    if (
        data.decision === 'REVISION_REQUIRED' &&
        data.issues.length === 0
    ) {
        data.issues.push(
            'The AI identified a preservation problem but did not specify the exact difference.'
        )

        data.revisionInstructions =
            'Re-examine the original product photograph and preserve every visible jewellery detail.'
    }

    if (data.decision === 'HUMAN_REVIEW') {
        data.productPreservation = 'UNCERTAIN'
    }

    return data
}

async function requestInspection(payload) {

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {

        try {

            console.log(
                `Quality inspection API attempt ${attempt}/${MAX_RETRIES}`
            )

            const response = await fetch(
                MODEL_URL,
                {
                    method: 'POST',

                    headers: {
                        Authorization:
                            `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
                        'Content-Type': 'application/json'
                    },

                    body: JSON.stringify(payload),

                    signal: AbortSignal.timeout(REQUEST_TIMEOUT)
                }
            )

            const responseText = await response.text()

            let result

            try {
                result = JSON.parse(responseText)
            } catch {
                throw new Error('Cloudflare returned an invalid response.')
            }

            if (!response.ok || !result.success) {

                const errorMessage =
                    result.errors?.[0]?.message ||
                    `Cloudflare API returned HTTP ${response.status}.`

                const retryable =
                    response.status === 408 ||
                    response.status === 429 ||
                    response.status >= 500

                if (!retryable) {
                    throw new Error(errorMessage)
                }

                throw Object.assign(
                    new Error(errorMessage),
                    { retryable: true }
                )
            }

            const aiResponse = result.result?.response

            if (!aiResponse || typeof aiResponse !== 'string') {
                throw new Error('The inspection model returned an empty response.')
            }

            return aiResponse

        } catch (error) {

            const retryable =
                error.retryable === true ||
                error.name === 'TypeError' ||
                error.name === 'TimeoutError' ||
                error.name === 'AbortError'

            console.error(
                `Quality inspection attempt ${attempt} failed:`,
                error.message
            )

            if (!retryable || attempt === MAX_RETRIES) {
                throw error
            }

            const waitTime = attempt * 2000

            console.log(
                `Retrying quality inspection in ${waitTime / 1000} seconds...`
            )

            await delay(waitTime)
        }
    }

    throw new Error('Quality inspection failed.')
}

export async function reviewProduct(
    originalPath,
    generatedPath,
    transformation
) {

    if (
        !process.env.CLOUDFLARE_ACCOUNT_ID ||
        !process.env.CLOUDFLARE_API_TOKEN
    ) {
        throw new Error('Cloudflare credentials are missing.')
    }

    const originalImage = await sharp(originalPath)
        .resize(700, 700, {
            fit: 'contain',
            background: '#ffffff'
        })
        .jpeg()
        .toBuffer()

    const generatedImage = await sharp(generatedPath)
        .resize(700, 700, {
            fit: 'contain',
            background: '#ffffff'
        })
        .jpeg()
        .toBuffer()

    const originalLabel = Buffer.from(`
        <svg width="700" height="60">
            <rect width="700" height="60" fill="white"/>
            <text x="350" y="38"
                font-size="25"
                text-anchor="middle"
                fill="black">
                ORIGINAL JEWELLERY
            </text>
        </svg>
    `)

    const generatedLabel = Buffer.from(`
        <svg width="700" height="60">
            <rect width="700" height="60" fill="white"/>
            <text x="350" y="38"
                font-size="25"
                text-anchor="middle"
                fill="black">
                GENERATED CAMPAIGN
            </text>
        </svg>
    `)

    const comparisonImage = await sharp({
        create: {
            width: 1400,
            height: 760,
            channels: 3,
            background: '#ffffff'
        }
    })
        .composite([
            {
                input: originalLabel,
                left: 0,
                top: 0
            },
            {
                input: generatedLabel,
                left: 700,
                top: 0
            },
            {
                input: originalImage,
                left: 0,
                top: 60
            },
            {
                input: generatedImage,
                left: 700,
                top: 60
            }
        ])
        .jpeg()
        .toBuffer()

    const imageBase64 =
        `data:image/jpeg;base64,${comparisonImage.toString('base64')}`

    const prompt = `
You are OrnaAI's professional Jewellery Quality Inspector.

Compare the LEFT and RIGHT photographs carefully.

LEFT: Original jewellery photograph.
RIGHT: AI-generated campaign photograph.

Requested transformation: ${transformation}

Your PRIMARY responsibility is to determine whether the original jewellery product has been preserved.

Inspect the following properties:

1. DESIGN:
Compare the original and generated jewellery design, craftsmanship and visible components.

2. GEMSTONE PLACEMENT:
Compare gemstone count, positions, arrangement, settings and spacing.

3. GEMSTONE COLOUR:
Check whether gemstone colours have changed.

4. METAL COLOUR:
Compare the original and generated metal tones.

5. SHAPE AND STRUCTURE:
Check the outline, dimensions, pendant shape, links, chain, earring components and other visible structures.

6. VISIBILITY:
Determine whether the jewellery is sufficiently visible to inspect.

7. INVENTED OR MISSING DETAILS:
Identify additional, missing, replaced or altered jewellery components.

IMPORTANT:

- A beautiful campaign is not necessarily an accurate product representation.
- A different model, outfit or background is allowed.
- Do not penalize changes to the model, outfit, lighting or background.
- Focus on the jewellery itself.
- Do not assume that the product is preserved.
- Do not invent observations.
- If the jewellery is too small or unclear, choose HUMAN_REVIEW.
- Distinguish visible differences from details that cannot be verified.
- Do not claim exact identity when visual evidence is insufficient.

SCORING:

90-100: Strong visible jewellery preservation.
70-89: Mostly preserved, with some differences.
40-69: Significant jewellery differences.
0-39: Major changes or very poor preservation.

DECISIONS:

APPROVE:
Only if all four preservation properties are true, visibility is CLEAR, score is at least 90 and issues is empty.

REVISION_REQUIRED:
Use when visible jewellery alterations, missing components or design differences are identified.

HUMAN_REVIEW:
Use when the comparison is unclear or important details cannot be verified.

ISSUES:

Every identified issue must be written as a specific observation.

For example:
- Original pendant has a teardrop shape; generated pendant has a different outline.
- Original has green gemstones; generated image shows clear gemstones.
- Original contains three visible decorative components; generated image contains two.

Do not return an empty issues array when you have identified actual differences.

REVISION INSTRUCTIONS:

Provide practical instructions explaining what the next generation must correct.

Return ONLY one valid JSON object.

Use this exact structure:

{
    "score": 0,
    "decision": "HUMAN_REVIEW",
    "productPreservation": "UNCERTAIN",
    "designPreserved": false,
    "gemstonePreserved": false,
    "metalColourPreserved": false,
    "shapePreserved": false,
    "visibility": "UNCERTAIN",
    "issues": [],
    "feedback": "Explain the comparison with specific observations.",
    "revisionInstructions": "Explain exactly what must be corrected."
}

Allowed productPreservation:
PRESERVED, PARTIALLY_PRESERVED, NOT_PRESERVED, UNCERTAIN

Allowed visibility:
CLEAR, PARTIALLY_VISIBLE, UNCERTAIN

Allowed decisions:
APPROVE, REVISION_REQUIRED, HUMAN_REVIEW
`

    const aiResponse = await requestInspection({
        messages: [
            {
                role: 'user',
                content: prompt
            }
        ],
        image: imageBase64,
        max_tokens: 1200,
        temperature: 0
    })

    console.log('\n========== ORNA AI RAW RESPONSE ==========\n')
    console.log(aiResponse)
    console.log('\n==========================================\n')

    let review

    try {

        const extractedJson = extractJson(aiResponse)

        review = validateReview(extractedJson)

    } catch (error) {

        console.error(
            'OrnaAI Inspection Parsing Error:',
            error.message
        )

        console.error('AI Inspection Response:', aiResponse)

        review = createFallbackReview(aiResponse)
    }

    return {
        success: true,
        reviewer: 'OrnaAI Product Quality Inspector',
        review
    }
}