import sharp from 'sharp'
import dotenv from 'dotenv'

dotenv.config()

const MODEL_URL = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`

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

function extractJson(response) {
    const cleaned = response
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim()

    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')

    if (start !== -1 && end !== -1) {
        try {
            return JSON.parse(cleaned.substring(start, end + 1))
        } catch {
            console.log('JSON parsing failed. Trying Markdown parsing.')
        }
    }

    const getValue = (label) => {
        const regex = new RegExp(
            `\\*\\*${label}\\*\\*\\s*:\\s*(.+)`,
            'i'
        )

        return cleaned.match(regex)?.[1]?.trim() || ''
    }

    const category = getValue('Category')
    const metalColour = getValue('Metal Colour')
    const gemstones = getValue('Gemstones')
    const description = getValue('Description')
    const recommendedTransformation = getValue(
        'Recommended Transformation'
    )
    const confidence = getValue('Confidence')
    const visibility = getValue('Visibility')

    if (
        !category ||
        !metalColour ||
        !gemstones ||
        !description ||
        !recommendedTransformation
    ) {
        throw new Error(
            `Recognition response could not be interpreted: ${cleaned.slice(0, 500)}`
        )
    }

    return {
        productName: description,
        category,
        metalColour,
        gemstones,
        description,
        recommendedTransformation,
        confidence: Number(confidence),
        visibility: visibility.toUpperCase()
    }
}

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

    const confidence = Number(data.confidence)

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
            data.productName || data.description,
        category: data.category.trim(),
        metalColour: data.metalColour.trim(),
        gemstones: data.gemstones.trim(),
        description: data.description.trim(),
        recommendedTransformation: transformation,
        confidence,
        visibility
    }
}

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

        const prompt = `
You are OrnaAI Jewellery Recognition Agent.

Carefully inspect the uploaded jewellery photograph.

Identify the jewellery product and return its details.

You must identify:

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

- Identify the actual jewellery visible in the photograph.
- Do not invent gemstones or product details.
- If the gemstone is unclear, mention that it is uncertain.
- Identify whether the product is a necklace, earrings, ring, bracelet, jewellery set or other listed category.
- Recommend the most suitable transformation.
- Confidence must be a number between 0 and 100.
- Visibility must be CLEAR, PARTIALLY_VISIBLE or UNCERTAIN.
- Do not confuse the jewellery category with the recommended transformation.

Return ONLY valid JSON.

Use this exact structure:

{
    "productName": "Product name",
    "category": "Earrings",
    "metalColour": "Gold",
    "gemstones": "Green and clear stones",
    "description": "Detailed description of the visible jewellery",
    "recommendedTransformation": "Earrings",
    "confidence": 95,
    "visibility": "CLEAR"
}
`

        const response = await fetch(MODEL_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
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
        })

        const responseText = await response.text()

        let result

        try {
            result = JSON.parse(responseText)
        } catch {
            throw new Error(
                `Cloudflare returned an invalid response: ${responseText.slice(0, 1000)}`
            )
        }

        if (!response.ok || result.success === false) {
            console.error(
                'Cloudflare API Error:',
                JSON.stringify(result, null, 2)
            )

            throw new Error(
                result.errors?.[0]?.message ||
                `Cloudflare API request failed with status ${response.status}.`
            )
        }

        console.log(
            '\n========== FULL CLOUDFLARE RESULT ==========\n'
        )

        console.log(
            JSON.stringify(result, null, 2)
        )

        console.log(
            '\n============================================\n'
        )

        const aiResponse =
            result.result?.response ||
            result.result?.description ||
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

        console.log('\nAI RESPONSE:\n')
        console.log(aiResponse)

        const recognition = validateRecognition(
            extractJson(aiResponse)
        )

        console.log('\nRECOGNITION SUCCESSFUL')
        console.log('Product:', recognition.productName)
        console.log('Category:', recognition.category)
        console.log(
            'Transformation:',
            recognition.recommendedTransformation
        )
        console.log('Confidence:', recognition.confidence)
        console.log('Visibility:', recognition.visibility)

        console.log(
            '\n===============================================\n'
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