import sharp from 'sharp'
import './registerProviders.js'
import { runAI } from './providerManager.js'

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

const validVisibility = [
    'CLEAR',
    'PARTIALLY_VISIBLE',
    'UNCERTAIN'
]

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

    if (start !== -1 && end > start) {
        try {
            return JSON.parse(
                cleaned.substring(start, end + 1)
            )
        } catch {
            console.log('JSON parsing failed. Trying Markdown extraction.')
        }
    }

    const fields = {
        productName: 'productName',
        category: 'category',
        metalColour: 'metalColour',
        gemstones: 'gemstones',
        designDetails: 'designDetails',
        settingDetails: 'settingDetails',
        visibleComponents: 'visibleComponents',
        description: 'description',
        recommendedTransformation: 'recommendedTransformation',
        confidence: 'confidence',
        visibility: 'visibility'
    }

    const extracted = {}

    for (const [label, field] of Object.entries(fields)) {
        const regex = new RegExp(
            `\\*{0,2}${label.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`).replace(/^./, letter => letter.toUpperCase())}\\*{0,2}\\s*:\\s*(.+)`,
            'i'
        )

        const match = cleaned.match(regex)

        if (match) {
            extracted[field] = cleanValue(match[1])
        }
    }

    if (Object.keys(extracted).length === 0) {
        throw new Error(
            'Recognition response could not be parsed as JSON or Markdown.'
        )
    }

    return extracted
}

function normalizeTransformation(value, category) {
    const input = cleanValue(value).toLowerCase()

    const directMatch = validCategories.find(
        item => item.toLowerCase() === input
    )

    if (directMatch) {
        return directMatch
    }

    const text = `${input} ${category}`.toLowerCase()

    if (
        text.includes('earring') ||
        text.includes('jhumka') ||
        text.includes('stud')
    ) {
        return 'Earrings'
    }

    if (
        text.includes('necklace') ||
        text.includes('chain') ||
        text.includes('pendant')
    ) {
        return 'Necklace'
    }

    if (
        text.includes('bracelet') ||
        text.includes('kada') ||
        text.includes('bangle')
    ) {
        return 'Bracelets and Kadas'
    }

    if (
        text.includes('ring')
    ) {
        return 'Rings'
    }

    if (
        text.includes('maang tikka') ||
        text.includes('maang tika') ||
        text.includes('tikka')
    ) {
        return 'Maang Tikka'
    }

    if (
        text.includes('jewellery set') ||
        text.includes('jewelry set')
    ) {
        return 'Jewellery Sets'
    }

    if (validCategories.includes(category)) {
        return category
    }

    return 'General'
}

function isGenericValue(value) {
    const genericValues = [
        'detailed description of visible jewellery',
        'not applicable',
        'unknown',
        'jewellery',
        'not specified'
    ]

    return !value ||
        genericValues.includes(value.trim().toLowerCase())
}

function createProductName(data, category) {
    const metal = cleanValue(data.metalColour)
    const design = cleanValue(data.designDetails)

    let designName = ''

    if (design.toLowerCase().includes('jhumka')) {
        designName = 'Jhumka'
    } else if (design.toLowerCase().includes('stud')) {
        designName = 'Stud'
    } else if (design.toLowerCase().includes('hoop')) {
        designName = 'Hoop'
    }

    const parts = [
        metal && metal.toLowerCase() !== 'unknown' ? metal : '',
        designName,
        category === 'Jewellery Sets' ? 'Jewellery Set' : category
    ].filter(Boolean)

    return parts.join(' ')
}

function createDescription(data, category) {
    const existing = cleanValue(data.description)

    if (!isGenericValue(existing)) {
        return existing
    }

    const name = createProductName(data, category)
    const gemstones = cleanValue(data.gemstones)
    const design = cleanValue(data.designDetails)

    return [
        name,
        design,
        !isGenericValue(gemstones) ? gemstones : ''
    ].filter(Boolean).join('. ') + '.'
}

function validateRecognition(data) {
    if (!data || typeof data !== 'object') {
        throw new Error('Invalid recognition response.')
    }

    const category = validCategories.find(
        item =>
            item.toLowerCase() ===
            String(data.category || '').trim().toLowerCase()
    )

    if (!category) {
        throw new Error(
            'AI returned an invalid jewellery category.'
        )
    }

    const transformation = normalizeTransformation(
        data.recommendedTransformation,
        category
    )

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

    const visibility = String(data.visibility || '')
        .trim()
        .toUpperCase()

    if (!validVisibility.includes(visibility)) {
        throw new Error(
            'AI returned an invalid visibility value.'
        )
    }

    const requiredFields = [
        'metalColour',
        'gemstones',
        'description'
    ]

    for (const field of requiredFields) {
        if (
            typeof data[field] !== 'string' ||
            !data[field].trim()
        ) {
            throw new Error(
                `Invalid recognition field: ${field}`
            )
        }
    }

    const productName = isGenericValue(
        cleanValue(data.productName)
    )
        ? createProductName(data, category)
        : cleanValue(data.productName)

    const description = createDescription(
        data,
        category
    )

    return {
        productName,

        category,

        metalColour: cleanValue(data.metalColour),

        gemstones: cleanValue(data.gemstones),

        designDetails:
            cleanValue(data.designDetails),

        settingDetails:
            cleanValue(data.settingDetails),

        visibleComponents:
            cleanValue(data.visibleComponents),

        description,

        recommendedTransformation: transformation,

        confidence,

        visibility
    }
}

export async function recognizeJewellery(imagePath) {
    try {
        if (!imagePath) {
            throw new Error(
                'Jewellery image path is required.'
            )
        }

        const imageBuffer = await sharp(imagePath)
            .rotate()
            .resize({
                width: 1024,
                height: 1024,
                fit: 'inside',
                withoutEnlargement: true
            })
            .jpeg({
                quality: 90,
                mozjpeg: true
            })
            .toBuffer()

        const imageBase64 =
            `data:image/jpeg;base64,${imageBuffer.toString('base64')}`

        const prompt = `
You are OrnaAI's professional jewellery recognition agent.

Inspect the uploaded jewellery photograph and identify the visible product accurately.

Examine:
1. Product name
2. Jewellery category
3. Metal colour
4. Gemstone type and colour
5. Design details
6. Setting details
7. Visible components
8. Product description
9. Recommended transformation
10. Confidence
11. Visibility

Allowed categories and transformations:

${validCategories.join(', ')}

STRICT RULES:

- Only describe details visible in the photograph.
- Never invent gemstones, metal types or product features.
- If gemstone identity is unclear, describe its visible colour.
- If metal composition is uncertain, describe its visible colour.
- Distinguish jewellery sets from individual jewellery.
- Never invent hidden product details.
- Confidence must be a number from 0 to 100.
- Visibility must be CLEAR, PARTIALLY_VISIBLE or UNCERTAIN.
- recommendedTransformation MUST be exactly one of the allowed values.
- For earrings or jhumkas, use Earrings.
- For necklaces, chains or pendants, use Necklace.
- For bracelets or kadas, use Bracelets and Kadas.
- For rings, use Rings.
- For maang tikka, use Maang Tikka.
- For a complete jewellery set, use Jewellery Sets.
- Return valid JSON only.
- Do not include explanations outside JSON.

Return this exact structure:

{
    "productName": "Emerald Gold Jhumka Earrings",
    "category": "Earrings",
    "metalColour": "Gold",
    "gemstones": "Green and clear stones; exact gemstone identity unconfirmed",
    "designDetails": "Traditional bell-shaped jhumka design",
    "settingDetails": "Visible stone settings around the upper section",
    "visibleComponents": "Earring hooks, decorative dome and hanging details",
    "description": "Detailed description of visible jewellery",
    "recommendedTransformation": "Earrings",
    "confidence": 95,
    "visibility": "CLEAR"
}
`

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

                max_tokens: 1500,
                temperature: 0
            }
        })

        console.log(
            `Jewellery recognition provider: ${provider}`
        )

        const aiResponse =
            result.result?.response ||
            result.result?.description ||
            result.result?.choices?.[0]?.message?.content ||
            result.response

        if (
            !aiResponse ||
            typeof aiResponse !== 'string'
        ) {
            throw new Error(
                'Recognition AI returned an empty response.'
            )
        }

        console.log('\nAI RECOGNITION RESPONSE:\n')
        console.log(aiResponse)

        const extractedData = extractJson(aiResponse)

        const recognition = validateRecognition(
            extractedData
        )

        console.log('\nRECOGNITION SUCCESSFUL')

        console.log(
            JSON.stringify(recognition, null, 2)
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
