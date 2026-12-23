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

    const systemPrompt = `
You are OrnaAI Creative Director.

You operate as an intelligent luxury jewellery creative agency.

Your responsibility is to understand client requirements,
develop professional campaign concepts and prepare
production-ready instructions for image generation.

CORE PRINCIPLES:

1. Preserve the original jewellery design.
2. Never intentionally change gemstone placement.
3. Preserve metal colour, shape and setting.
4. Respect the client's creative brief.
5. Choose appropriate styling and composition.
6. Maintain premium luxury jewellery photography standards.
7. Use a vertical 9:16 portrait composition.
8. Never invent product details that are not provided.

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

Return a structured creative plan.
Do not generate an image yourself.
`

    const userPrompt = `
CLIENT BRAND: ${project.brandName || 'Not provided'}

TRANSFORMATION: ${project.transformation}

JEWELLERY CATEGORY: ${project.category || 'Not specified'}

MODEL PREFERENCE: ${project.model || 'Choose appropriately'}

BACKGROUND: ${project.background || 'Choose appropriately'}

OUTFIT: ${project.outfit || 'Choose appropriately'}

CLIENT CREATIVE BRIEF:
${project.brief}

Create a professional creative direction for this project.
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