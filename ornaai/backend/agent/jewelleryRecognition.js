import sharp from 'sharp'
import dotenv from 'dotenv'

dotenv.config()

const MODEL_URL = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`

const MAX_RETRIES = 3
const REQUEST_TIMEOUT = 60000

const validCategories = [
    'General',
    'Jewellery Sets',
    'Catalogue',
    'Necklace',
    'Earrings',
    'Bracelets and Kadas',
    'Rings',
    'Maang Tikka',
    'Gemstone Colour'
]

// AUTOMATIC RETRY SYSTEM

function delay(milliseconds) {
    return new Promise(resolve =>
        setTimeout(resolve, milliseconds)
    )
}

async function fetchWithRetry(url, options) {

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {

        try {

            console.log(
                `Jewellery recognition API attempt ${attempt}/${MAX_RETRIES}`
            )

            const response = await fetch(url, {
                ...options,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT)
            })

            if (response.status === 429) {

                const errorText = await response.text()

                if (
                    errorText.includes('daily free allocation') ||
                    errorText.includes('used up your daily free allocation')
                ) {
                    throw new Error(
                        'CLOUDFLARE_QUOTA_EXHAUSTED: Daily Workers AI allocation has been exhausted.'
                    )
                }

                if (attempt === MAX_RETRIES) {
                    throw new Error(
                        `Cloudflare rate limit exceeded: ${errorText.slice(0, 300)}`
                    )
                }

                console.log('Rate limit reached. Retrying...')
                await delay(attempt * 2000)
                continue
            }

            if (
                response.status === 408 ||
                response.status >= 500
            ) {

                const errorText = await response.text()

                if (attempt === MAX_RETRIES) {
                    throw new Error(
                        `Cloudflare temporarily unavailable. Status: ${response.status}. ${errorText.slice(0, 300)}`
                    )
                }

                console.log(
                    `Temporary Cloudflare error ${response.status}. Retrying...`
                )

                await delay(attempt * 2000)

                continue
            }

            return response

        } catch (error) {

            const retryable =
                error.name === 'AbortError' ||
                error.name === 'TimeoutError' ||
                error.name === 'TypeError'

            if (!retryable || attempt === MAX_RETRIES) {
                throw error
            }

            console.log(
                `Recognition request failed: ${error.message}`
            )

            console.log(
                `Retrying in ${attempt * 2} seconds...`
            )

            await delay(attempt * 2000)

        }

    }

    throw new Error(
        'Jewellery recognition failed after multiple attempts.'
    )

}

// RESPONSE PARSER

function cleanValue(value) {

    return String(value || '')
        .replace(/\*\*/g, '')
        .replace(/^[-*]\s*/, '')
        .replace(/^["']|["']$/g, '')
        .trim()

}

function extractJson(response) {

    const cleaned = response
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim()

    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')

    if (start !== -1 && end !== -1 && end > start) {

        try {

            return JSON.parse(
                cleaned.substring(start, end + 1)
            )

        } catch {

            console.log(
                'JSON parsing failed. Trying Markdown parsing.'
            )

        }

    }

    const fields = [
        'productName',
        'category',
        'metalColour',
        'gemstones',
        'description',
        'recommendedTransformation',
        'confidence',
        'visibility'
    ]

    const result = {}

    for (const field of fields) {

        const label = field.replace(
            /[A-Z]/g,
            letter => `\\s*${letter}`
        )

        const regex = new RegExp(
            `(?:^|\\n)\\s*(?:[-*]\\s*)?\\*{0,2}${label}\\*{0,2}\\s*:\\s*(.+)`,
            'i'
        )

        const match = cleaned.match(regex)

        result[field] = match
            ? cleanValue(match[1])
            : ''

    }

    if (!result.productName) {
        result.productName = result.description || result.category
    }

    const requiredFields = [
        'category',
        'metalColour',
        'gemstones',
        'description',
        'recommendedTransformation'
    ]

    const missingFields = requiredFields.filter(
        field => !result[field]
    )

    if (missingFields.length > 0) {

        throw new Error(
            `Recognition response could not be interpreted. Missing: ${missingFields.join(', ')}. Response: ${cleaned.slice(0, 500)}`
        )

    }

    return result

}

// VALIDATE RECOGNITION

function validateRecognition(data) {

    const requiredFields = [
        'category',
        'metalColour',
        'gemstones',
        'description',
        'recommendedTransformation'
    ]

    for (const field of requiredFields) {

        if (
            !data[field] ||
            typeof data[field] !== 'string'
        ) {

            throw new Error(
                `Invalid recognition field: ${field}`
            )

        }

    }

    const transformation = validCategories.find(
        category =>
            category.toLowerCase() ===
            data.recommendedTransformation.trim().toLowerCase()
    )

    if (!transformation) {

        throw new Error(
            'AI returned an invalid jewellery transformation.'
        )

    }

    const confidence = Number(
        String(data.confidence).replace('%', '').trim()
    )

    if (
        !Number.isFinite(confidence) ||
        confidence < 0 ||
        confidence > 100
    ) {

        throw new Error(
            'AI returned an invalid confidence score.'
        )

    }

    const visibility = String(data.visibility)
        .trim()
        .toUpperCase()

    const validVisibility = [
        'CLEAR',
        'PARTIALLY_VISIBLE',
        'UNCERTAIN'
    ]

    if (!validVisibility.includes(visibility)) {

        throw new Error(
            'AI returned an invalid visibility value.'
        )

    }

    return {

        productName:
            cleanValue(data.productName) ||
            cleanValue(data.description),

        category: cleanValue(data.category),

        metalColour: cleanValue(data.metalColour),

        gemstones: cleanValue(data.gemstones),

        description: cleanValue(data.description),

        recommendedTransformation: transformation,

        confidence,

        visibility

    }

}

// RECOGNIZE JEWELLERY

export async function recognizeJewellery(imagePath) {

    try {

        if (
            !process.env.CLOUDFLARE_ACCOUNT_ID ||
            !process.env.CLOUDFLARE_API_TOKEN
        ) {

            throw new Error(
                'Cloudflare credentials are missing.'
            )

        }

        // PREPARE IMAGE

        const imageBuffer = await sharp(imagePath)
            .resize({
                width: 768,
                height: 768,
                fit: 'inside',
                withoutEnlargement: true
            })
            .jpeg({
                quality: 85
            })
            .toBuffer()

        const imageBase64 =
            `data:image/jpeg;base64,${imageBuffer.toString('base64')}`

        // AI RECOGNITION PROMPT

        const prompt = `
You are OrnaAI Jewellery Recognition Agent.

Carefully inspect the uploaded jewellery photograph.

Identify only the jewellery that is actually visible.

Required information:

1. Product Name
2. Category
3. Metal Colour
4. Gemstones
5. Description
6. Recommended Transformation
7. Confidence
8. Visibility

Allowed categories and transformations:

${validCategories.join(', ')}

Recognition rules:

- Identify only visible jewellery.
- Never invent gemstones or product details.
- If a gemstone is unclear, mention uncertainty.
- Distinguish necklaces, earrings, rings, bracelets and jewellery sets.
- Use a short descriptive product name.
- Recommend the most suitable transformation.
- Confidence must be between 0 and 100.
- Visibility must be CLEAR, PARTIALLY_VISIBLE or UNCERTAIN.
- Do not confuse jewellery category with transformation.

Return ONLY valid JSON.
Do not add Markdown, explanations or introductory text.

Use this exact structure:

{
    "productName": "Emerald Gold Jhumka Earrings",
    "category": "Earrings",
    "metalColour": "Gold",
    "gemstones": "Green and clear stones",
    "description": "Detailed description of visible jewellery",
    "recommendedTransformation": "Earrings",
    "confidence": 95,
    "visibility": "CLEAR"
}
`

        // CALL CLOUDFLARE WITH AUTOMATIC RETRIES

        const response = await fetchWithRetry(
            MODEL_URL,
            {
                method: 'POST',

                headers: {
                    Authorization:
                        `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,

                    'Content-Type': 'application/json'
                },

                body: JSON.stringify({

                    messages: [
                        {
                            role: 'user',

                            content: [
                                {
                                    type: 'text',
                                    text: prompt
                                },
                                {
                                    type: 'image_url',

                                    image_url: {
                                        url: imageBase64
                                    }
                                }
                            ]
                        }
                    ],

                    max_tokens: 1000,

                    temperature: 0

                })

            }
        )

        // READ API RESPONSE

        const responseText = await response.text()

        let result

        try {

            result = JSON.parse(responseText)

        } catch {

            throw new Error(
                `Cloudflare returned an invalid response: ${responseText.slice(0, 500)}`
            )

        }

        if (!response.ok || result.success === false) {

            console.error(
                'Cloudflare API Error:',
                JSON.stringify(result, null, 2)
            )

            throw new Error(
                result.errors?.[0]?.message ||
                `Cloudflare API request failed: ${response.status}`
            )

        }

        // EXTRACT AI RESPONSE

        const aiResponse =
            result.result?.response ||
            result.result?.description ||
            result.result?.choices?.[0]?.message?.content ||
            result.response

        if (
            !aiResponse ||
            typeof aiResponse !== 'string'
        ) {

            console.error(
                'Unexpected recognition response:',
                JSON.stringify(result).slice(0, 1500)
            )

            throw new Error(
                'Recognition AI returned an empty or unexpected response.'
            )

        }

        console.log('\nAI RECOGNITION RESPONSE:\n')
        console.log(aiResponse)

        // PARSE AND VALIDATE RECOGNITION

        const extractedData = extractJson(aiResponse)

        const recognition = validateRecognition(
            extractedData
        )

        console.log('\nRECOGNITION SUCCESSFUL')

        console.log('Product:', recognition.productName)

        console.log('Category:', recognition.category)

        console.log(
            'Transformation:',
            recognition.recommendedTransformation
        )

        console.log(
            'Confidence:',
            recognition.confidence
        )

        console.log(
            'Visibility:',
            recognition.visibility
        )

        return {

            success: true,

            agent: 'OrnaAI Jewellery Recognition Agent',

            status: 'Jewellery recognised successfully',

            recognition

        }

    } catch (error) {

        console.error(
            '\nJEWELLERY RECOGNITION ERROR:',
            error.message
        )

        throw error

    }

}