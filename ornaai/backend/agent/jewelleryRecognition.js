import sharp from 'sharp'
import dotenv from 'dotenv'
import './cloudflareProvider.js'
import { runAI } from './providerManager.js'

dotenv.config()

const MODEL = '@cf/meta/llama-3.2-11b-vision-instruct'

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

        // CALL AI THROUGH PROVIDER MANAGER

        const { result, provider } = await runAI('vision', {
            model: MODEL,

            timeout: REQUEST_TIMEOUT,

            payload: {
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
            }
        })

        console.log(
            `Jewellery recognition provider: ${provider}`
        )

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

            provider,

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