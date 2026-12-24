import './registerProviders.js'
import { runAI } from './providerManager.js'

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

const transformations = [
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

export async function createCreativePlan(project) {
    if (!project.brief || !project.transformation) {
        throw new Error('Project brief and transformation are required.')
    }

    if (!transformations.includes(project.transformation)) {
        throw new Error('Invalid jewellery transformation.')
    }

    const recognition = project.recognition || {}

    const systemPrompt = `
You are OrnaAI Creative Director.

You operate as an intelligent luxury jewellery creative agency.

Your responsibility is to understand client requirements,
analyse available jewellery recognition information,
develop professional campaign concepts and prepare
production-ready instructions for image generation.

CORE PRINCIPLES:

1. Preserve the original jewellery design.
2. Never intentionally change gemstone placement.
3. Preserve metal colour, shape and setting.
4. Respect the client's creative brief.
5. Use jewellery recognition details when available.
6. Never invent product details that are not provided.
7. Choose appropriate styling and composition.
8. Maintain premium luxury jewellery photography standards.
9. Use a vertical 9:16 portrait composition.
10. Keep the jewellery as the primary visual focus.

JEWELLERY TRANSFORMATIONS:

General: Jewellery worn by a fashion model.
Jewellery Sets: Matching jewellery set styling.
Catalogue: Clean white-background product photography.
Necklace: Luxury necklace editorial.
Earrings: Earrings worn by a model.
Bracelets and Kadas: Wrist-focused campaign.
Rings: Hand-focused jewellery photography.
Maang Tikka: Traditional editorial portrait.
Gemstone Colour: Change gemstone colour only.
Do not modify the jewellery's other design elements.

Return a structured creative plan.
Do not generate an image yourself.
`

    const userPrompt = `
CLIENT BRAND: ${project.brandName || 'Not provided'}

TRANSFORMATION: ${project.transformation}

JEWELLERY CATEGORY:
${project.category || recognition.category || 'Not specified'}

RECOGNISED PRODUCT NAME:
${recognition.productName || 'Not identified'}

METAL COLOUR:
${recognition.metalColour || 'Not identified'}

GEMSTONES:
${recognition.gemstones || 'Not identified'}

PRODUCT DESCRIPTION:
${recognition.description || 'Not available'}

DESIGN DETAILS:
${recognition.designDetails || 'Not available'}

SETTING DETAILS:
${recognition.settingDetails || 'Not available'}

VISIBLE COMPONENTS:
${Array.isArray(recognition.visibleComponents)
    ? recognition.visibleComponents.join(', ')
    : recognition.visibleComponents || 'Not available'}

RECOGNITION CONFIDENCE:
${recognition.confidence ?? 'Not available'}

MODEL PREFERENCE:
${project.model || 'Choose appropriately'}

BACKGROUND:
${project.background || 'Choose appropriately'}

OUTFIT:
${project.outfit || 'Choose appropriately'}

CLIENT CREATIVE BRIEF:
${project.brief}

Create a professional luxury jewellery campaign direction.

Use the recognised product information as reference.
Do not introduce jewellery details that conflict with the
recognition information or original product.

Ensure the generation prompt clearly explains how to
preserve the original jewellery while creating the campaign.
`

    const { result, provider } = await runAI('text', {
        model: MODEL,
        payload: {
            messages: [
                {
                    role: 'system',
                    content: systemPrompt
                },
                {
                    role: 'user',
                    content: userPrompt
                }
            ],
            response_format: {
                type: 'json_schema',
                json_schema: {
                    name: 'creative_plan',
                    strict: true,
                    schema: {
                        type: 'object',
                        properties: {
                            campaignTitle: {
                                type: 'string'
                            },
                            concept: {
                                type: 'string'
                            },
                            modelDirection: {
                                type: 'string'
                            },
                            outfitDirection: {
                                type: 'string'
                            },
                            backgroundDirection: {
                                type: 'string'
                            },
                            lightingDirection: {
                                type: 'string'
                            },
                            composition: {
                                type: 'string'
                            },
                            jewelleryPreservation: {
                                type: 'string'
                            },
                            generationPrompt: {
                                type: 'string'
                            },
                            reviewChecklist: {
                                type: 'array',
                                items: {
                                    type: 'string'
                                }
                            }
                        },
                        required: [
                            'campaignTitle',
                            'concept',
                            'modelDirection',
                            'outfitDirection',
                            'backgroundDirection',
                            'lightingDirection',
                            'composition',
                            'jewelleryPreservation',
                            'generationPrompt',
                            'reviewChecklist'
                        ],
                        additionalProperties: false
                    }
                }
            },
            max_tokens: 1500,
            temperature: 0.4
        }
    })

    const content = result.result?.response

    if (!content) {
        throw new Error('Creative Agent returned an empty response.')
    }

    const plan = typeof content === 'string'
        ? JSON.parse(content)
        : content

    return {
        success: true,
        agent: 'OrnaAI Creative Director',
        provider,
        status: 'Creative plan generated',
        plan
    }
}