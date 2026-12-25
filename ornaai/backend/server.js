import express from 'express'
import cors from 'cors'
import multer from 'multer'
import fs from 'fs'
import sharp from 'sharp'
import cookieParser from 'cookie-parser'
import authRouter from './agent/authRoutes.js'
import {
    authenticateToken,
    requireAdmin
} from './agent/auth.js'
import {
    reserveImage,
    completeImageReservation,
    releaseImageReservation
} from './agent/quotaManager.js'
import batchRouter, {
    createBatchFromFiles,
    recoverInterruptedBatches
} from './agent/batchManager.js'
import { createCreativePlan } from './agent/creativeAgent.js'
import { reviewProduct } from './agent/productReview.js'
import { recognizeJewellery } from './agent/jewelleryRecognition.js'
import {
    runAI,
    getProviderHealth,
    resetProviderHealth,
    setProviderEnabled
} from './agent/providerManager.js'
import { randomUUID } from 'crypto'

const app = express()

// IMAGE GENERATION THROUGH AI PROVIDER MANAGER

async function generateCampaignImage(imagePath, prompt) {

    if (process.env.ORNA_MOCK_IMAGE_GENERATION === 'true') {

        console.log('MOCK MODE: Skipping AI image generation.')

        if (process.env.ORNA_MOCK_IMAGE_FAILURE === 'true') {
            throw new Error('Simulated image generation failure.')
        }

        const mockSvg = Buffer.from(`
            <svg width="576" height="1024" xmlns="http://www.w3.org/2000/svg">
                <rect width="576" height="1024" fill="#f4eee4"/>
                <text x="288" y="470"
                    text-anchor="middle"
                    font-size="32"
                    fill="#806b45"
                    font-family="Arial">
                    ORNA AI TEST IMAGE
                </text>
                <text x="288" y="525"
                    text-anchor="middle"
                    font-size="19"
                    fill="#806b45"
                    font-family="Arial">
                    MOCK - NO AI PROVIDER CALLED
                </text>
            </svg>
        `)

        return await sharp(mockSvg).jpeg().toBuffer()
    }

    const imageBuffer = await sharp(imagePath)
        .resize(511, 511, {
            fit: 'inside'
        })
        .jpeg()
        .toBuffer()

    const formData = new FormData()

    formData.append('prompt', prompt)

    formData.append(
        'input_image_0',
        new Blob([imageBuffer], {
            type: 'image/jpeg'
        }),
        'jewellery.jpg'
    )

    formData.append('width', '576')
    formData.append('height', '1024')

    console.log(
        'Sending image generation request through AI Provider Manager.'
    )

    const { result, provider } = await runAI('image', {
        model: '@cf/black-forest-labs/flux-2-klein-4b',
        formData,
        timeout: 120000
    })

    if (!result?.result?.image) {
        throw new Error(
            'AI provider did not return a generated image.'
        )
    }

    const generatedBuffer = Buffer.from(
        result.result.image,
        'base64'
    )

    if (!generatedBuffer.length) {
        throw new Error('Generated image is empty.')
    }

    await sharp(generatedBuffer).metadata()

    console.log(
        `Image generated successfully using provider: ${provider}`
    )

    return generatedBuffer
}

// MIDDLEWARE

app.use(cors({
    origin: 'http://localhost:5173',
    credentials: true
}))

app.use(express.json())
app.use(cookieParser())

app.use('/generated', express.static('generated'))
app.use('/uploads', express.static('uploads'))

app.use('/api/auth', authRouter)

app.use(
    '/api/batches',
    authenticateToken,
    batchRouter
)

// DIRECTORY SETUP

fs.mkdirSync('uploads', { recursive: true })
fs.mkdirSync('generated', { recursive: true })
fs.mkdirSync('data', { recursive: true })

const projectsFile = 'data/projects.json'
const campaignsFile = 'data/campaigns.json'

if (!fs.existsSync(projectsFile)) {
    fs.writeFileSync(projectsFile, JSON.stringify([], null, 2))
}

if (!fs.existsSync(campaignsFile)) {
    fs.writeFileSync(campaignsFile, JSON.stringify([], null, 2))
}

// FILE UPLOAD CONFIGURATION

const storage = multer.diskStorage({

    destination: (req, file, cb) => {
        cb(null, 'uploads/')
    },

    filename: (req, file, cb) => {
        const filename = Date.now() + '-' + file.originalname
        cb(null, filename)
    }

})

const upload = multer({
    storage,

    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 1001
    },

    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/webp'
        ]

        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true)
        } else {
            cb(new Error('Only JPG, PNG and WEBP images are allowed'))
        }
    }
})

fileFilter: (req, file, cb) => {

    const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/webp'
    ]

    if (allowedTypes.includes(file.mimetype)) {
        cb(null, true)
    } else {
        cb(new Error('Only JPG, PNG and WEBP images are allowed'))
    }

}

// TRANSFORMATION INSTRUCTIONS

const transformationInstructions = {

    'General': `
        Create a luxury jewellery campaign featuring the uploaded product
        on an elegant fashion model.
    `,

    'Jewellery Sets': `
        Showcase the matching jewellery pieces together.
        Maintain their original designs and individual details.
    `,

    'Catalogue': `
        Create professional jewellery catalogue photography.
        Use a clean pure white background and elegant product composition.
    `,

    'Necklace': `
        Showcase the original necklace in an elegant editorial portrait.
        Position it naturally around the model's neck.
    `,

    'Earrings': `
        Showcase the original pair of earrings on a model.
        Make the earrings clearly visible near the ears.
    `,

    'Bracelets and Kadas': `
        Showcase the original bracelets or kadas naturally on the wrist.
        Keep the jewellery clearly visible.
    `,

    'Rings': `
        Showcase the original ring on a model's hand.
        Keep the ring design and gemstone arrangement unchanged.
    `,

    'Maang Tikka': `
        Showcase the original maang tikka at the model's hair parting.
        Keep its original structure and decorative details.
    `,

    'Gemstone Colour': `
        Create a gemstone colour variation.
        Preserve the jewellery structure, metal, settings and stone placement.
        Only change the requested gemstone colour.
    `

}

// ROOT ROUTE

app.get('/', (req, res) => {

    res.json({
        message: 'OrnaAI Backend is running',
        status: 'online'
    })

})

// AI PROVIDER MANAGEMENT

// GET ALL PROVIDER HEALTH

app.get('/api/ai/providers', authenticateToken, requireAdmin, (req, res) => {

    try {

        const providers = getProviderHealth()

        res.json({

            success: true,

            total: providers.length,

            providers

        })

    } catch (error) {

        console.error(
            'Provider Health Error:',
            error
        )

        res.status(500).json({

            success: false,

            message: 'Unable to retrieve provider health.',

            error: error.message

        })

    }

})

// RESET PROVIDER HEALTH

app.post('/api/ai/providers/:name/reset', authenticateToken, requireAdmin, (req, res) => {

    try {

        const provider = resetProviderHealth(
            req.params.name
        )

        res.json({

            success: true,

            message: 'Provider health reset successfully.',

            provider

        })

    } catch (error) {

        res.status(404).json({

            success: false,

            message: error.message

        })

    }

})

// ENABLE OR DISABLE PROVIDER

app.patch('/api/ai/providers/:name/status', authenticateToken, requireAdmin, (req, res) => {

    try {

        const { enabled } = req.body

        if (typeof enabled !== 'boolean') {

            return res.status(400).json({

                success: false,

                message: 'Enabled must be true or false.'

            })

        }

        const provider = setProviderEnabled(
            req.params.name,
            enabled
        )

        res.json({

            success: true,

            message: enabled
                ? 'Provider enabled successfully.'
                : 'Provider disabled successfully.',

            provider

        })

    } catch (error) {

        res.status(404).json({

            success: false,

            message: error.message

        })

    }

})

// GET PROJECTS

app.get('/api/projects', authenticateToken, async (req, res) => {

    try {

        const projects = JSON.parse(
            await fs.promises.readFile(projectsFile, 'utf-8')
        )

        res.json({

            success: true,

            total: projects.length,

            projects

        })

    } catch (error) {

        res.status(500).json({

            success: false,

            message: 'Unable to retrieve projects.'

        })

    }

})

// UPLOAD JEWELLERY

app.post('/api/upload', upload.single('jewellery'), (req, res) => {

    if (!req.file) {

        return res.status(400).json({

            success: false,

            message: 'Please upload a jewellery image'

        })

    }

    res.json({

        success: true,

        message: 'Jewellery image uploaded successfully',

        filename: req.file.filename,

        size: req.file.size,

        path: req.file.path

    })

})

// SINGLE IMAGE GENERATION

app.post('/api/generate', authenticateToken, upload.single('jewellery'), async (req, res) => {

    let reservationId = null

    try {

        if (!req.file) {

            return res.status(400).json({

                success: false,

                message: 'Please upload a jewellery image'

            })

        }

        const {

            transformation = 'General',

            category = 'Necklace',

            model = 'Luxury Model',

            background = 'Ivory Studio',

            outfit = 'Elegant'

        } = req.body

        const transformationPrompt =
            transformationInstructions[transformation] ||
            transformationInstructions['General']

        const prompt = `

        Create a premium luxury jewellery campaign photograph.

        TRANSFORMATION:

        ${transformation}

        ${transformationPrompt}

        PRODUCT PRESERVATION:

        Use the jewellery from reference image 0.

        Preserve the original jewellery design as closely as possible.

        Do not intentionally redesign or replace the jewellery.

        Preserve:

        - Original jewellery structure
        - Gemstone arrangement
        - Number of stones
        - Pendant shape
        - Metal colour
        - Pearl placement
        - Decorative details

        Do not invent additional jewellery.

        CREATIVE SETTINGS:

        Jewellery Category: ${category}

        Model Style: ${model}

        Background: ${background}

        Outfit: ${outfit}

        PHOTOGRAPHY STYLE:

        Professional luxury fashion photography.

        Realistic lighting.

        Elegant composition.

        Premium jewellery advertising aesthetic.

        Detailed and photorealistic.

        Create a vertical 9:16 portrait composition.

        `

        const reservation = await reserveImage(req.user.id)

        if (!reservation.success) {
            return res.status(403).json({
                success: false,
                message: reservation.message
            })
        }

        reservationId = reservation.reservationId

        const generatedImage = await generateCampaignImage(
            req.file.path,
            prompt
        )

        const filename = `ornaai-${Date.now()}.png`

        await fs.promises.writeFile(
            `generated/${filename}`,
            generatedImage
        )

        await completeImageReservation(
            req.user.id,
            reservationId
        )

        reservationId = null

        res.json({

            success: true,

            message: 'AI image generated successfully',

            transformation,

            image: `http://localhost:5000/generated/${filename}`

        })

    } catch (error) {

        console.error(
            'Image Generation Error:',
            error
        )

        if (reservationId) {
            try {
                await releaseImageReservation(
                    req.user.id,
                    reservationId
                )
            } catch (releaseError) {
                console.error(
                    'Quota Reservation Release Error:',
                    releaseError
                )
            }
        }

        res.status(500).json({

            success: false,

            message: 'Something went wrong during image generation',

            error: error.message

        })

    }

})

// CREATE PROJECT

// CREATE PROJECT AND START AI BATCH

app.post(
    '/api/projects',
    upload.fields([
        {
            name: 'images',
            maxCount: 1000
        },
        {
            name: 'brandLogo',
            maxCount: 1
        }
    ]),
    async (req, res) => {
        let reservationId = null

        try {
            const {
                brandName,
                contactName,
                email,
                phone,
                transformation,
                imageCount,
                brief,
                watermarkPosition = 'bottom-right',
                watermarkStrength = '70'
            } = req.body

            const images = req.files?.images || []
            const brandLogo = req.files?.brandLogo?.[0]

            if (
                !brandName ||
                !contactName ||
                !email ||
                !phone ||
                !transformation ||
                !brief
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Please complete all required fields.'
                })
            }

            if (images.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Please upload at least one jewellery image.'
                })
            }

            if (!brandLogo) {
                return res.status(400).json({
                    success: false,
                    message: 'Please upload your brand logo.'
                })
            }

            const validPositions = [
                'top-left',
                'top-center',
                'top-right',
                'center-left',
                'center',
                'center-right',
                'bottom-left',
                'bottom-center',
                'bottom-right'
            ]

            if (!validPositions.includes(watermarkPosition)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid watermark position.'
                })
            }

            const strength = Number(watermarkStrength)

            if (
                !Number.isFinite(strength) ||
                strength <= 0 ||
                strength > 100
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Watermark strength must be greater than 0 and no more than 100.'
                })
            }

            const projects = JSON.parse(
                await fs.promises.readFile(projectsFile, 'utf-8')
            )

            const batchResult = await createBatchFromFiles({
                brandName,
                transformation,
                brief,
                watermarkPosition,
                watermarkStrength: strength,
                brandLogo,
                files: images,
                startProcessing: process.env.ORNA_DRY_RUN !== 'true'
            })

            const project = {
                id: randomUUID(),

                batchId: batchResult.batchId,

                brandName,

                contactName,

                email,

                phone,

                transformation,

                imageCount: Number(imageCount) || images.length,

                brief,

                brandLogo: {
                    filename: brandLogo.filename,
                    path: brandLogo.path,
                    size: brandLogo.size
                },

                watermarkPosition,

                watermarkStrength: strength,

                images: images.map(file => ({
                    filename: file.filename,
                    path: file.path,
                    size: file.size
                })),

                status: 'Processing',

                createdAt: new Date().toISOString()
            }

            projects.unshift(project)

            await fs.promises.writeFile(
                projectsFile,
                JSON.stringify(projects, null, 2)
            )

            res.status(201).json({
                success: true,

                message: process.env.ORNA_DRY_RUN === 'true'
                    ? 'Your project has been submitted successfully. AI processing is disabled in dry-run mode.'
                    : 'Your project has been submitted successfully and AI processing has started.',

                project,

                batchId: batchResult.batchId,

                batchStatus: batchResult.status,

                total: batchResult.total
            })

        } catch (error) {
            console.error(
                'Project Submission Error:',
                error
            )

            res.status(500).json({
                success: false,

                message: 'Unable to submit your project.',

                error: error.message
            })
        }
    }
)

// AI CREATIVE PLAN

app.post('/api/agent/plan', async (req, res) => {

    try {

        const plan = await createCreativePlan(req.body)

        res.json(plan)

    } catch (error) {

        console.error(
            'OrnaAI Agent Error:',
            error
        )

        res.status(500).json({

            success: false,

            message: 'The Creative Agent could not create a plan.',

            error: error.message

        })

    }

})

// AI AGENT EXECUTION

app.post(
    '/api/agent/execute',
    authenticateToken,
    upload.single('jewellery'),
    async (req, res) => {
        let reservationId = null

        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: 'Please upload a jewellery image.'
                })
            }

            const {
                brandName,
                transformation,
                category,
                model,
                background,
                outfit,
                brief
            } = req.body

            if (!transformation || !brief) {
                return res.status(400).json({
                    success: false,
                    message: 'Transformation and creative brief are required.'
                })
            }

            const reservation = await reserveImage(req.user.id)

            if (!reservation.success) {
                return res.status(403).json({
                    success: false,
                    message: reservation.message
                })
            }

            reservationId = reservation.reservationId

            console.log('\nSTEP 1: JEWELLERY RECOGNITION')

            const recognitionResult = await recognizeJewellery(
                req.file.path
            )

            const recognition = recognitionResult.recognition

            console.log('\nSTEP 2: CREATIVE DIRECTOR')

            const agentResult = await createCreativePlan({
                brandName,
                transformation,
                category: category || recognition.category,
                model,
                background,
                outfit,
                brief,
                recognition
            })

            const plan = agentResult.plan

            console.log('\nSTEP 3: IMAGE GENERATION')

            const generatedImage = await generateCampaignImage(
                req.file.path,
                plan.generationPrompt
            )

            const filename = `ornaai-agent-${Date.now()}.png`
            const generatedPath = `generated/${filename}`

            await fs.promises.writeFile(
                generatedPath,
                generatedImage
            )

            await completeImageReservation(
                req.user.id,
                reservationId
            )

            reservationId = null

            console.log('\nSTEP 4: QUALITY REVIEW')

            const reviewResult = await reviewProduct(
                req.file.path,
                generatedPath,
                transformation
            )

            console.log('\nSTEP 5: CAMPAIGN STORAGE')

            const campaign = {
                id: randomUUID(),

                brandName: brandName || 'OrnaAI',

                transformation,

                recognition,

                originalImage:
                    `http://localhost:5000/uploads/${req.file.filename}`,

                generatedImage:
                    `http://localhost:5000/generated/${filename}`,

                creativePlan: plan,

                qualityReview: reviewResult.review,

                status: 'Pending Human Approval',

                createdAt: new Date().toISOString()
            }

            const campaigns = JSON.parse(
                await fs.promises.readFile(campaignsFile, 'utf8')
            )

            campaigns.unshift(campaign)

            await fs.promises.writeFile(
                campaignsFile,
                JSON.stringify(campaigns, null, 2)
            )

            console.log('\nCAMPAIGN COMPLETED SUCCESSFULLY')

            res.json({
                success: true,

                agent: 'OrnaAI Jewellery Campaign Agent',

                status: 'Campaign generated successfully',

                campaignId: campaign.id,

                campaignStatus: campaign.status,

                recognition,

                creativePlan: plan,

                qualityReview: reviewResult.review,

                originalImage: campaign.originalImage,

                generatedImage: campaign.generatedImage
            })

        } catch (error) {
            console.error(
                'Agent Execution Error:',
                error
            )

            if (reservationId) {
                try {
                    await releaseImageReservation(
                        req.user.id,
                        reservationId
                    )
                } catch (releaseError) {
                    console.error(
                        'Agent Quota Reservation Release Error:',
                        releaseError
                    )
                }
            }

            res.status(500).json({
                success: false,

                message: 'OrnaAI could not complete the campaign.',

                error: error.message
            })
        }
    }
)

// GET CAMPAIGNS

app.get('/api/campaigns', authenticateToken, async (req, res) => {

    try {

        const campaigns = JSON.parse(
            await fs.promises.readFile(campaignsFile, 'utf8')
        )

        res.json({

            success: true,

            total: campaigns.length,

            campaigns

        })

    } catch (error) {

        console.error(
            'Campaign Retrieval Error:',
            error
        )

        res.status(500).json({

            success: false,

            message: 'Unable to retrieve campaigns.',

            error: error.message

        })

    }

})

// UPDATE CAMPAIGN STATUS

app.patch('/api/campaigns/:id/status', authenticateToken, async (req, res) => {
    let reservationId = null

    try {

        const { status } = req.body

        if (!['Approved', 'Rejected'].includes(status)) {

            return res.status(400).json({

                success: false,

                message: 'Invalid campaign status.'

            })

        }

        const campaigns = JSON.parse(
            await fs.promises.readFile(campaignsFile, 'utf8')
        )

        const campaignIndex = campaigns.findIndex(
            campaign => campaign.id === req.params.id
        )

        if (campaignIndex === -1) {

            return res.status(404).json({

                success: false,

                message: 'Campaign not found.'

            })

        }

        campaigns[campaignIndex].status = status

        campaigns[campaignIndex].updatedAt =
            new Date().toISOString()

        await fs.promises.writeFile(
            campaignsFile,
            JSON.stringify(campaigns, null, 2)
        )

        res.json({

            success: true,

            message: `Campaign ${status.toLowerCase()} successfully.`,

            campaign: campaigns[campaignIndex]

        })

    } catch (error) {

        console.error(
            'Campaign Update Error:',
            error
        )

        res.status(500).json({

            success: false,

            message: 'Unable to update campaign status.',

            error: error.message

        })

    }

})

// GLOBAL ERROR HANDLER

app.use((err, req, res, next) => {

    console.error('Server Error:', err)

    res.status(400).json({

        success: false,

        message: err.message

    })

})

// START SERVER

// START SERVER WITH BATCH RECOVERY

const PORT = process.env.PORT || 5000

async function startServer() {
    try {
        await recoverInterruptedBatches({
            startProcessing: process.env.ORNA_DRY_RUN !== 'true'
        })

        app.listen(PORT, () => {
            console.log(
                `OrnaAI Backend running on http://localhost:${PORT}`
            )
        })
    } catch (error) {
        console.error(
            'Backend startup recovery failed:',
            error
        )

        process.exit(1)
    }
}

startServer()