import sharp from 'sharp'
import dotenv from 'dotenv'

dotenv.config()

const MODEL_URL = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`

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
            'The AI inspection could not produce a verified structured report.'
        ],
        feedback: aiResponse || 'Manual inspection is required.'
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

    if (
        !decisions.includes(data.decision) ||
        typeof data.score !== 'number' ||
        data.score < 0 ||
        data.score > 100
    ) {
        throw new Error('Invalid AI inspection result.')
    }

    const booleanFields = [
        'designPreserved',
        'gemstonePreserved',
        'metalColourPreserved',
        'shapePreserved'
    ]

    for (const field of booleanFields) {
        if (typeof data[field] !== 'boolean') {
            throw new Error(`Invalid inspection field: ${field}`)
        }
    }

    if (
        !['PRESERVED', 'PARTIALLY_PRESERVED', 'NOT_PRESERVED', 'UNCERTAIN']
            .includes(data.productPreservation)
    ) {
        throw new Error('Invalid product preservation result.')
    }

    if (
        !['CLEAR', 'PARTIALLY_VISIBLE', 'UNCERTAIN']
            .includes(data.visibility)
    ) {
        throw new Error('Invalid visibility result.')
    }

    if (!Array.isArray(data.issues)) {
        data.issues = []
    }

    if (typeof data.feedback !== 'string') {
        data.feedback = 'No inspection explanation provided.'
    }

    // Never allow uncertain product details to be automatically approved.

    const allPreserved = booleanFields.every(
        field => data[field] === true
    )

    if (
        data.decision === 'APPROVE' &&
        (
            !allPreserved ||
            data.productPreservation !== 'PRESERVED' ||
            data.visibility !== 'CLEAR' ||
            data.issues.length > 0
        )
    ) {
        data.decision = 'HUMAN_REVIEW'
        data.feedback += ' Automatic approval was blocked because the inspection contains uncertain or inconsistent results.'
    }

    if (data.decision === 'HUMAN_REVIEW') {
        data.productPreservation = 'UNCERTAIN'
    }

    return data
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

    // Prepare original image.

    const originalImage = await sharp(originalPath)
        .resize(700, 700, {
            fit: 'contain',
            background: '#ffffff'
        })
        .jpeg()
        .toBuffer()

    // Prepare generated image.

    const generatedImage = await sharp(generatedPath)
        .resize(700, 700, {
            fit: 'contain',
            background: '#ffffff'
        })
        .jpeg()
        .toBuffer()

    // Comparison labels.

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

    // Create side-by-side comparison.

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

    // AI inspection instructions.

    const prompt = `
You are OrnaAI's professional Jewellery Quality Inspector.

You must carefully compare the two images.

LEFT IMAGE: Original jewellery photograph.
RIGHT IMAGE: AI-generated campaign photograph.

Requested transformation: ${transformation}

Your primary responsibility is PRODUCT PRESERVATION.

Inspect these properties:

1. DESIGN PRESERVATION
Compare the jewellery's original design and craftsmanship.

2. GEMSTONE PLACEMENT
Check the number, position, arrangement and setting of gemstones.

3. GEMSTONE COLOUR
Check whether gemstone colours have changed.

4. METAL COLOUR
Compare gold, silver, rose gold and other metal tones.

5. SHAPE AND STRUCTURE
Check the jewellery's original outline, dimensions and structure.

6. VISIBILITY
Determine whether the jewellery is clearly visible in the generated image.

7. INVENTED DETAILS
Identify additional, missing or altered jewellery components.

IMPORTANT RULES:

- Do not confuse an attractive campaign with an accurate product.
- Do not assume that the product is preserved.
- Do not invent observations.
- If a detail cannot be compared, mark it uncertain.
- If the jewellery is too small or unclear, choose HUMAN_REVIEW.
- Never claim guaranteed product identity.
- Do not automatically approve uncertain results.

SCORING:

90-100: Strong visual preservation.
70-89: Some differences or uncertainty.
40-69: Significant differences.
0-39: Major differences or insufficient evidence.

DECISIONS:

APPROVE:
Only when all important jewellery properties appear preserved and clearly visible.

REVISION_REQUIRED:
When visible product changes or missing details are identified.

HUMAN_REVIEW:
When the comparison is unclear or the result cannot be verified.

Return one JSON object only.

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
    "feedback": "Explain the comparison."
}

Allowed productPreservation values:
PRESERVED, PARTIALLY_PRESERVED, NOT_PRESERVED, UNCERTAIN

Allowed visibility values:
CLEAR, PARTIALLY_VISIBLE, UNCERTAIN

Allowed decision values:
APPROVE, REVISION_REQUIRED, HUMAN_REVIEW
`

    // Send images to Cloudflare Vision AI.

    const response = await fetch(
        MODEL_URL,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                messages: [
                    {
                        role: 'user',
                        content: prompt
                    }
                ],
                image: imageBase64,
                max_tokens: 1000,
                temperature: 0
            })
        }
    )

    const result = await response.json()

    if (!response.ok || !result.success) {
        throw new Error(
            result.errors?.[0]?.message ||
            'Cloudflare product inspection failed.'
        )
    }

    const aiResponse = result.result?.response

    if (!aiResponse || typeof aiResponse !== 'string') {
        throw new Error('The inspection model returned an empty response.')
    }

    console.log('\n========== ORNA AI RAW RESPONSE ==========\n')
    console.log(aiResponse)
    console.log('\n==========================================\n')

    let review

    try {

        const extractedJson = extractJson(aiResponse)

        review = validateReview(extractedJson)

    } catch (error) {

        console.error('OrnaAI Inspection Parsing Error:', error.message)
        console.error('AI Inspection Response:', aiResponse)

        review = createFallbackReview(aiResponse)
    }

    return {
        success: true,
        reviewer: 'OrnaAI Product Quality Inspector',
        review
    }
}