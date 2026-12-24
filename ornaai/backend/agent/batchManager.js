import express from 'express'
import multer from 'multer'
import fs from 'fs'
import sharp from 'sharp'
import { randomUUID } from 'crypto'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const archiver = require('archiver')
import path from 'path'

import { createCreativePlan } from './creativeAgent.js'
import { reviewProduct } from './productReview.js'
import { recognizeJewellery } from './jewelleryRecognition.js'

import './cloudflareProvider.js'
import { runAI } from './providerManager.js'

const router = express.Router()

const batchesFile = 'data/batches.json'
const campaignsFile = 'data/campaigns.json'

const MAX_FILES = 1000
const MAX_FILE_SIZE = 10 * 1024 * 1024

fs.mkdirSync('uploads', { recursive: true })
fs.mkdirSync('generated', { recursive: true })
fs.mkdirSync('data', { recursive: true })

if (!fs.existsSync(batchesFile)) {
    fs.writeFileSync(batchesFile, '[]')
}

if (!fs.existsSync(campaignsFile)) {
    fs.writeFileSync(campaignsFile, '[]')
}

// FILE UPLOAD CONFIGURATION

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/')
    },

    filename: (req, file, cb) => {
        const filename =
            `${Date.now()}-${randomUUID()}-${file.originalname}`

        cb(null, filename)
    }
})

const upload = multer({
    storage,

    limits: {
        fileSize: MAX_FILE_SIZE,
        files: MAX_FILES + 1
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

// JSON DATABASE HELPERS

const fileWriteQueues = new Map()

const batchUpdateQueue = {
    current: Promise.resolve()
}

async function readJSON(file) {
    try {
        return JSON.parse(
            await fs.promises.readFile(file, 'utf-8')
        )
    } catch (error) {
        if (error.code === 'ENOENT') {
            return []
        }

        throw error
    }
}

async function writeJSON(file, data) {
    const previousWrite =
        fileWriteQueues.get(file) || Promise.resolve()

    const currentWrite = previousWrite.then(async () => {
        const temporaryFile =
            `${file}.${randomUUID()}.tmp`

        try {
            await fs.promises.writeFile(
                temporaryFile,
                JSON.stringify(data, null, 2),
                'utf-8'
            )

            const MAX_RENAME_RETRIES = 8

            for (
                let attempt = 1;
                attempt <= MAX_RENAME_RETRIES;
                attempt++
            ) {
                try {
                    await fs.promises.rename(
                        temporaryFile,
                        file
                    )

                    console.log(
                        `JSON saved successfully: ${file}`
                    )

                    return
                } catch (error) {
                    const retryable =
                        error.code === 'EPERM' ||
                        error.code === 'EBUSY' ||
                        error.code === 'EACCES'

                    if (
                        !retryable ||
                        attempt === MAX_RENAME_RETRIES
                    ) {
                        throw error
                    }

                    const waitTime = attempt * 300

                    console.log(
                        `File temporarily locked: ${file}. Retry ${attempt}/${MAX_RENAME_RETRIES} in ${waitTime}ms`
                    )

                    await new Promise(resolve =>
                        setTimeout(resolve, waitTime)
                    )
                }
            }
        } catch (error) {
            console.error(
                `JSON write failed for ${file}:`,
                error.message
            )

            throw error
        } finally {
            try {
                await fs.promises.unlink(temporaryFile)
            } catch (error) {
                if (error.code !== 'ENOENT') {
                    console.error(
                        'Temporary file cleanup failed:',
                        error.message
                    )
                }
            }
        }
    })

    fileWriteQueues.set(
        file,
        currentWrite.catch(() => { })
    )

    return currentWrite
}

async function updateBatch(batchId, callback) {
    const previousUpdate = batchUpdateQueue.current

    let release

    batchUpdateQueue.current = new Promise(resolve => {
        release = resolve
    })

    await previousUpdate

    try {
        const batches = await readJSON(batchesFile)

        const index = batches.findIndex(
            batch => batch.id === batchId
        )

        if (index === -1) {
            throw new Error('Batch not found.')
        }

        callback(batches[index])

        await writeJSON(
            batchesFile,
            batches
        )

        return batches[index]
    } finally {
        release()
    }
}

// BATCH PROGRESS

function calculateProgress(batch) {
    const items = batch.items || []

    const total = items.length

    const completed = items.filter(
        item => item.status === 'Completed'
    ).length

    const failed = items.filter(
        item => item.status === 'Failed'
    ).length

    const processing = items.filter(
        item => item.status === 'Processing'
    ).length

    const pending = items.filter(
        item =>
            item.status === 'Pending' ||
            item.status === 'PendingRevision'
    ).length

    const finished = completed + failed

    let status = 'Queued'

    if (processing > 0) {
        status = 'Processing'
    } else if (pending > 0) {
        status = 'Queued'
    } else if (failed > 0 && completed > 0) {
        status = 'Completed with Errors'
    } else if (failed > 0 && completed === 0) {
        status = 'Failed'
    } else if (total > 0 && completed === total) {
        status = 'Completed'
    }

    return {
        total,
        completed,
        failed,
        processing,
        pending,

        progress: total === 0
            ? 0
            : Math.round((finished / total) * 100),

        status
    }
}

// IMAGE GENERATION THROUGH AI PROVIDER MANAGER

const GENERATION_TIMEOUT = 120000

async function generateImage(filePath, prompt) {
    const imageBuffer = await sharp(filePath)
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
        'Requesting image generation through AI Provider Manager.'
    )

    const { result, provider } = await runAI('image', {
        model: '@cf/black-forest-labs/flux-2-klein-4b',
        formData,
        timeout: GENERATION_TIMEOUT
    })

    console.log(
        `Image generation provider: ${provider}`
    )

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
        throw new Error(
            'Generated image is empty.'
        )
    }

    await sharp(generatedBuffer).metadata()

    console.log(
        'Image generation successful.'
    )

    return generatedBuffer
}

// BRAND WATERMARK PROCESSOR

const watermarkGravity = {
    'top-left': 'northwest',
    'top-center': 'north',
    'top-right': 'northeast',
    'center-left': 'west',
    'center': 'center',
    'center-right': 'east',
    'bottom-left': 'southwest',
    'bottom-center': 'south',
    'bottom-right': 'southeast'
}

export async function applyBrandWatermark(
    imagePath,
    logoPath,
    position = 'bottom-right',
    strength = 70
) {
    if (!logoPath || !fs.existsSync(logoPath)) {
        throw new Error('Brand logo is unavailable.')
    }

    const metadata = await sharp(imagePath).metadata()

    if (!metadata.width || !metadata.height) {
        throw new Error('Unable to read generated image dimensions.')
    }

    const opacity = Math.max(
        0,
        Math.min(100, Number(strength))
    ) / 100

    if (opacity <= 0) {
        throw new Error('Watermark strength must be greater than zero.')
    }

    const { data, info } = await sharp(logoPath)
        .rotate()
        .resize({
            width: Math.round(metadata.width * 0.15),
            height: Math.round(metadata.height * 0.10),
            fit: 'inside',
            withoutEnlargement: true
        })
        .ensureAlpha()
        .png()
        .raw()
        .toBuffer({ resolveWithObject: true })

    for (let i = 3; i < data.length; i += info.channels) {
        data[i] = Math.round(data[i] * opacity)
    }

    const logoWithOpacity = await sharp(data, {
        raw: {
            width: info.width,
            height: info.height,
            channels: info.channels
        }
    }).png().toBuffer()

    const padding = Math.round(
        Math.min(metadata.width, metadata.height) * 0.04
    )

    const positions = {
        'top-left': [padding, padding],
        'top-center': [
            Math.round((metadata.width - info.width) / 2),
            padding
        ],
        'top-right': [
            metadata.width - info.width - padding,
            padding
        ],
        'center-left': [
            padding,
            Math.round((metadata.height - info.height) / 2)
        ],
        'center': [
            Math.round((metadata.width - info.width) / 2),
            Math.round((metadata.height - info.height) / 2)
        ],
        'center-right': [
            metadata.width - info.width - padding,
            Math.round((metadata.height - info.height) / 2)
        ],
        'bottom-left': [
            padding,
            metadata.height - info.height - padding
        ],
        'bottom-center': [
            Math.round((metadata.width - info.width) / 2),
            metadata.height - info.height - padding
        ],
        'bottom-right': [
            metadata.width - info.width - padding,
            metadata.height - info.height - padding
        ]
    }

    const coordinates = positions[position]

    if (!coordinates) {
        throw new Error('Invalid watermark position.')
    }

    return sharp(imagePath)
        .composite([{
            input: logoWithOpacity,
            left: coordinates[0],
            top: coordinates[1]
        }])
        .png()
        .toBuffer()
}

// INDIVIDUAL IMAGE PROCESSING

async function processItem(batchId, itemId) {
    const batches = await readJSON(batchesFile)

    const batch = batches.find(
        entry => entry.id === batchId
    )

    if (!batch) return

    const item = batch.items.find(
        entry => entry.id === itemId
    )

    if (
        !item ||
        (
            item.status === 'Completed' &&
            !item.revisionRequested
        )
    ) return

    const isRevision = item.revisionRequested === true

    await updateBatch(batchId, currentBatch => {
        const currentItem = currentBatch.items.find(
            entry => entry.id === itemId
        )

        currentItem.status = 'Processing'
        currentItem.error = null
        currentItem.startedAt = new Date().toISOString()
    })

    try {
        let recognition = item.recognition || null

        let creativePlan = item.creativePlan || null

        let itemTransformation =
            creativePlan?.transformation || null

        // STEP 1: RECOGNIZE JEWELLERY

        if (!isRevision) {
            console.log(
                `Recognizing jewellery: ${item.originalName}`
            )

            const recognitionResult = await recognizeJewellery(
                item.path
            )

            recognition = recognitionResult.recognition

            console.log(
                'Jewellery identified:',
                recognition.productName,
                recognition.recommendedTransformation
            )

            // STEP 2: SELECT INDIVIDUAL TRANSFORMATION

            itemTransformation =
                batch.transformation === 'Gemstone Colour'
                    ? 'Gemstone Colour'
                    : recognition.recommendedTransformation

            // STEP 3: GENERATE INDIVIDUAL CREATIVE PLAN

            console.log(
                `Creating campaign plan for: ${recognition.productName}`
            )

            const planResult = await createCreativePlan({
                brandName: batch.brandName,

                transformation: itemTransformation,

                category: recognition.category,

                model: batch.model,

                background: batch.background,

                outfit: batch.outfit,

                brief: `
${batch.brief}

INDIVIDUAL PRODUCT IDENTIFICATION:

Product Name:
${recognition.productName}

Detected Category:
${recognition.category}

Metal Colour:
${recognition.metalColour}

Gemstones:
${recognition.gemstones}

Product Description:
${recognition.description}

Product Visibility:
${recognition.visibility}

Recognition Confidence:
${recognition.confidence}%

Create a campaign specifically for this identified jewellery product.

Use the detected jewellery category to determine the correct
model styling, outfit, background and composition.

Preserve the original visible jewellery design,
gemstone placement, metal colour, shape and structure.

Do not redesign or invent product details.
                `
            })

            creativePlan = {
                ...planResult.plan,
                transformation: itemTransformation
            }

            if (!creativePlan.generationPrompt) {
                throw new Error(
                    'Individual creative plan generation failed.'
                )
            }

            // SAVE RECOGNITION AND CREATIVE PLAN

            await updateBatch(batchId, currentBatch => {
                const currentItem = currentBatch.items.find(
                    entry => entry.id === itemId
                )

                currentItem.recognition = recognition
                currentItem.creativePlan = creativePlan
            })
        }

        if (!recognition || !creativePlan?.generationPrompt) {
            throw new Error(
                'Individual recognition or creative plan is unavailable.'
            )
        }

        // STEP 4: PREPARE GENERATION PROMPT

        const revisionPrompt = isRevision
            ? `${creativePlan.generationPrompt}

IMPORTANT REVISION INSTRUCTIONS:

The previous generated image did not pass quality inspection.

Quality inspection feedback:
${item.qualityReview?.feedback || 'Preserve the original jewellery design.'}

Issues identified:
${(item.qualityReview?.issues || []).join(', ')}

Correct the identified issues.

Use the original uploaded jewellery photograph as the reference.

Preserve the original jewellery design, gemstone placement,
metal colour, shape and structure.

Do not invent or redesign any jewellery details.
            `
            : creativePlan.generationPrompt

        // STEP 5: GENERATE IMAGE

        console.log(
            `Generating campaign image: ${item.originalName}`
        )

        const imageBuffer = await generateImage(
            item.path,
            revisionPrompt
        )

        const filename = isRevision
            ? `ornaai-batch-${batchId}-${itemId}-revision-${item.revisionAttempts}.png`
            : `ornaai-batch-${batchId}-${itemId}.png`

        const generatedPath =
            `generated/${filename}`

        await fs.promises.writeFile(
            generatedPath,
            imageBuffer
        )

        // STEP 6: AI QUALITY INSPECTION

        let review = null

        try {
            console.log(
                `Inspecting generated product: ${item.originalName}`
            )

            const reviewResult = await reviewProduct(
                item.path,
                generatedPath,
                itemTransformation
            )

            review = reviewResult.review
        } catch (reviewError) {
            console.error(
                'Batch quality review error:',
                reviewError.message
            )

            review = {
                score: 0,
                decision: 'HUMAN_REVIEW',
                productPreservation: 'UNCERTAIN',
                designPreserved: false,
                gemstonePreserved: false,
                metalColourPreserved: false,
                shapePreserved: false,
                visibility: 'UNCERTAIN',
                issues: [
                    'Automated quality inspection failed.'
                ],
                feedback: 'Manual product inspection required.'
            }
        }

        // STEP 7: APPLY BRAND WATERMARK

        let deliveryPath = generatedPath

        if (batch.brandLogo?.path) {
            console.log(
                `Applying brand watermark: ${item.originalName}`
            )

            const brandedBuffer = await applyBrandWatermark(
                generatedPath,
                batch.brandLogo.path,
                batch.watermarkPosition,
                batch.watermarkStrength
            )

            const brandedFilename = isRevision
                ? `ornaai-batch-${batchId}-${itemId}-revision-${item.revisionAttempts}-branded.png`
                : `ornaai-batch-${batchId}-${itemId}-branded.png`

            deliveryPath = `generated/${brandedFilename}`

            await fs.promises.writeFile(
                deliveryPath,
                brandedBuffer
            )
        }

        // STEP 8: PREPARE CAMPAIGN

        const originalImage =
            `http://localhost:5000/uploads/${item.filename}`

        const generatedImage =
            `http://localhost:5000/${deliveryPath}`

        const originalGeneratedImage =
            `http://localhost:5000/${generatedPath}`

        const campaign = {
            id: randomUUID(),

            batchId,

            brandName: batch.brandName,

            transformation: itemTransformation,

            category: recognition.category,

            recognition,

            originalImage,

            generatedImage,

            originalGeneratedImage,

            brandLogo: batch.brandLogo || null,

            watermarkPosition: batch.watermarkPosition || null,

            watermarkStrength: batch.watermarkStrength ?? null,

            creativePlan,

            qualityReview: review,

            status: 'Pending Human Approval',

            createdAt: new Date().toISOString()
        }

        const campaigns = await readJSON(campaignsFile)

        campaigns.unshift(campaign)

        await writeJSON(
            campaignsFile,
            campaigns
        )

        // STEP 9: UPDATE BATCH ITEM

        await updateBatch(batchId, currentBatch => {
            const currentItem = currentBatch.items.find(
                entry => entry.id === itemId
            )

            currentItem.status = 'Completed'

            currentItem.revisionRequested = false

            currentItem.revisionCompletedAt = isRevision
                ? new Date().toISOString()
                : null

            currentItem.generatedImage = generatedImage

            currentItem.originalGeneratedImage =
                originalGeneratedImage

            currentItem.campaignId = campaign.id

            currentItem.qualityReview = review

            currentItem.completedAt = new Date().toISOString()

            currentItem.error = null
        })

        console.log(
            `Campaign completed: ${recognition.productName}`
        )
    } catch (error) {
        console.error(
            `Batch item ${itemId} failed:`,
            error.message
        )

        await updateBatch(batchId, currentBatch => {
            const currentItem = currentBatch.items.find(
                entry => entry.id === itemId
            )

            currentItem.status = 'Failed'

            currentItem.error = error.message

            currentItem.failedAt = new Date().toISOString()

            currentItem.attempts =
                (currentItem.attempts || 0) + 1
        })
    }
}

// BATCH PROCESSING QUEUE

const processingBatches = new Set()

async function processBatch(batchId) {
    if (processingBatches.has(batchId)) return

    processingBatches.add(batchId)

    try {
        while (true) {
            const batches = await readJSON(batchesFile)

            const batch = batches.find(
                entry => entry.id === batchId
            )

            if (!batch) break

            const nextItem = batch.items.find(
                item =>
                    item.status === 'Pending' ||
                    item.status === 'PendingRevision'
            )

            if (!nextItem) break

            await processItem(
                batchId,
                nextItem.id
            )
        }

        await updateBatch(batchId, batch => {
            const progress = calculateProgress(batch)

            batch.status = progress.status

            batch.updatedAt = new Date().toISOString()

            batch.progress = progress
        })
    } catch (error) {
        console.error(
            'Batch processing error:',
            error
        )
    } finally {
        processingBatches.delete(batchId)
    }
}

// RECOVER INTERRUPTED BATCHES AFTER SERVER RESTART

export async function recoverInterruptedBatches({
    startProcessing = true
} = {}) {
    const batches = await readJSON(batchesFile)

    const batchesToResume = []

    let recoveredCount = 0

    for (const batch of batches) {
        let changed = false

        for (const item of batch.items || []) {
            if (item.status === 'Processing') {
                item.attempts = (item.attempts || 0) + 1

                if (item.attempts >= 3) {
                    item.status = 'Failed'
                    item.error = 'Maximum attempts reached after interrupted processing.'
                    item.failedAt = new Date().toISOString()
                } else {
                    item.status = 'Pending'
                    item.error = 'Processing was interrupted by a server restart. Image returned to the queue.'
                }

                recoveredCount++
                changed = true
            }
        }

        const hasPendingItems = (batch.items || []).some(
            item =>
                item.status === 'Pending' ||
                item.status === 'PendingRevision'
        )

        if (hasPendingItems) {
            batchesToResume.push(batch.id)
        }

        if (changed) {
            batch.status = 'Queued'
            batch.updatedAt = new Date().toISOString()
        }
    }

    if (recoveredCount > 0) {
        await writeJSON(batchesFile, batches)
    }

    console.log(
        `Restart recovery: ${recoveredCount} interrupted images recovered.`
    )

    if (startProcessing) {
        for (const batchId of batchesToResume) {
            setImmediate(() => {
                processBatch(batchId)
            })
        }
    }

    return {
        recoveredCount,
        resumedBatches: batchesToResume.length
    }
}

// CREATE BATCH FROM UPLOADED FILES

export async function createBatchFromFiles({
    brandName = 'OrnaAI',
    transformation = 'General',
    category = 'Necklace',
    model = 'Luxury Model',
    background = 'Ivory Studio',
    outfit = 'Elegant',
    brief = '',
    watermarkPosition = 'bottom-right',
    watermarkStrength = 70,
    brandLogo = null,
    files = [],
    startProcessing = true
}) {
    if (!Array.isArray(files) || files.length === 0) {
        throw new Error(
            'Please upload at least one product image.'
        )
    }

    if (files.length > MAX_FILES) {
        throw new Error(
            `You can upload a maximum of ${MAX_FILES} product images.`
        )
    }

    if (!watermarkGravity[watermarkPosition]) {
        throw new Error(
            'Invalid watermark position.'
        )
    }

    const strength = Number(watermarkStrength)

    if (
        !Number.isFinite(strength) ||
        strength <= 0 ||
        strength > 100
    ) {
        throw new Error(
            'Watermark strength must be greater than 0 and no more than 100.'
        )
    }

    if (!brandLogo?.path || !fs.existsSync(brandLogo.path)) {
        throw new Error(
            'Please upload a valid brand logo.'
        )
    }

    const batch = {
        id: randomUUID(),

        brandName,

        transformation,

        category,

        model,

        background,

        outfit,

        brief,

        brandLogo: {
            filename: brandLogo.filename,

            originalName:
                brandLogo.originalname ||
                brandLogo.originalName ||
                brandLogo.filename,

            path: brandLogo.path,

            size: brandLogo.size
        },

        watermarkPosition,

        watermarkStrength: strength,

        creativePlan: null,

        status: 'Queued',

        total: files.length,

        progress: {
            total: files.length,
            completed: 0,
            failed: 0,
            processing: 0,
            pending: files.length,
            progress: 0,
            status: 'Queued'
        },

        items: files.map(file => ({
            id: randomUUID(),

            filename: file.filename,

            originalName:
                file.originalname ||
                file.originalName ||
                file.filename,

            path: file.path,

            size: file.size,

            status: 'Pending',

            attempts: 0,

            revisionAttempts: 0,

            recognition: null,

            creativePlan: null,

            generatedImage: null,

            originalGeneratedImage: null,

            campaignId: null,

            qualityReview: null,

            revisionRequested: false,

            revisionCompletedAt: null,

            error: null
        })),

        createdAt: new Date().toISOString(),

        updatedAt: new Date().toISOString()
    }

    const batches = await readJSON(batchesFile)

    batches.unshift(batch)

    await writeJSON(
        batchesFile,
        batches
    )

    if (startProcessing) {
        setImmediate(() => {
            processBatch(batch.id)
        })
    }

    return {
        batchId: batch.id,

        total: batch.total,

        status: batch.status,

        batch
    }
}

// CREATE NEW BATCH

router.post(
    '/',
    upload.fields([
        {
            name: 'images',
            maxCount: MAX_FILES
        },
        {
            name: 'brandLogo',
            maxCount: 1
        }
    ]),
    async (req, res) => {
        try {
            const uploadedImages = req.files?.images || []

            const logoFile = req.files?.brandLogo?.[0] || null

            const {
                brandName = 'OrnaAI',
                transformation = 'General',
                category = 'Necklace',
                model = 'Luxury Model',
                background = 'Ivory Studio',
                outfit = 'Elegant',
                brief = '',
                watermarkPosition = 'bottom-right',
                watermarkStrength = '70'
            } = req.body

            const batchResult = await createBatchFromFiles({
                brandName,
                transformation,
                category,
                model,
                background,
                outfit,
                brief,
                watermarkPosition,
                watermarkStrength,
                brandLogo: logoFile,
                files: uploadedImages
            })

            res.status(201).json({
                success: true,

                message: 'Batch created successfully.',

                batchId: batchResult.batchId,

                total: batchResult.total,

                status: batchResult.status,

                batch: batchResult.batch
            })
        } catch (error) {
            console.error(
                'Batch Creation Error:',
                error
            )

            res.status(400).json({
                success: false,

                message: error.message
            })
        }
    }
)

// GET ALL BATCHES

router.get('/', async (req, res) => {
    try {
        const batches = await readJSON(batchesFile)

        const updatedBatches = batches.map(batch => {
            const progress = calculateProgress(batch)

            return {
                ...batch,
                status: progress.status,
                progress
            }
        })

        res.json({
            success: true,
            total: updatedBatches.length,
            batches: updatedBatches
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Unable to retrieve batches.',
            error: error.message
        })
    }
})

// GET SINGLE BATCH

router.get('/:id', async (req, res) => {
    try {
        const batches = await readJSON(batchesFile)

        const batch = batches.find(
            entry => entry.id === req.params.id
        )

        if (!batch) {
            return res.status(404).json({
                success: false,
                message: 'Batch not found.'
            })
        }

        const progress = calculateProgress(batch)

        res.json({
            success: true,

            batch: {
                ...batch,
                status: progress.status,
                progress
            }
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Unable to retrieve batch.',
            error: error.message
        })
    }
})

// DOWNLOAD COMPLETED BATCH IMAGES AS ZIP

router.get('/:id/download', async (req, res) => {
    try {
        const batches = await readJSON(batchesFile)

        const batch = batches.find(
            entry => entry.id === req.params.id
        )

        if (!batch) {
            return res.status(404).json({
                success: false,
                message: 'Batch not found.'
            })
        }

        const completedItems = (batch.items || []).filter(
            item =>
                item.status === 'Completed' &&
                item.generatedImage
        )

        if (completedItems.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No completed images are available for download.'
            })
        }

        const imageFiles = completedItems.map(item => {
            const imagePath = item.generatedImage.replace(
                /^https?:\/\/[^/]+\//,
                ''
            )

            const absolutePath = path.resolve(imagePath)

            const generatedDirectory = path.resolve('generated')

            if (
                path.dirname(absolutePath) !== generatedDirectory ||
                !fs.existsSync(absolutePath)
            ) {
                throw new Error(
                    `Generated image unavailable: ${item.originalName}`
                )
            }

            return {
                path: absolutePath,
                name: path.basename(absolutePath)
            }
        })

        res.setHeader(
            'Content-Type',
            'application/zip'
        )

        res.setHeader(
            'Content-Disposition',
            `attachment; filename="ornaai-batch-${batch.id}.zip"`
        )

        const archive = new archiver.ZipArchive({
            zlib: { level: 6 }
        })

        archive.on('error', error => {
            console.error('ZIP creation failed:', error)

            if (!res.headersSent) {
                res.status(500).json({
                    success: false,
                    message: 'Unable to create batch download.'
                })
            } else {
                res.destroy(error)
            }
        })

        archive.pipe(res)

        for (const image of imageFiles) {
            archive.file(image.path, {
                name: image.name
            })
        }

        await archive.finalize()

    } catch (error) {
        console.error('Batch Download Error:', error)

        if (!res.headersSent) {
            res.status(500).json({
                success: false,
                message: 'Unable to download batch images.',
                error: error.message
            })
        } else {
            res.destroy(error)
        }
    }
})

// AI REVISION

router.post('/:id/revise', async (req, res) => {
    try {
        const batches = await readJSON(batchesFile)

        const batch = batches.find(
            entry => entry.id === req.params.id
        )

        if (!batch) {
            return res.status(404).json({
                success: false,
                message: 'Batch not found.'
            })
        }

        let revisionCount = 0

        await updateBatch(batch.id, currentBatch => {
            currentBatch.items.forEach(item => {
                if (
                    item.qualityReview?.decision === 'REVISION_REQUIRED' &&
                    item.status === 'Completed' &&
                    (item.revisionAttempts || 0) < 3
                ) {
                    item.revisionAttempts =
                        (item.revisionAttempts || 0) + 1

                    item.status = 'PendingRevision'
                    item.revisionRequested = true
                    item.error = null

                    revisionCount++
                }
            })

            if (revisionCount > 0) {
                currentBatch.status = 'Queued'
                currentBatch.updatedAt = new Date().toISOString()
            }
        })

        if (revisionCount === 0) {
            return res.status(400).json({
                success: false,
                message: 'No images require revision, or the revision limit has been reached.'
            })
        }

        if (process.env.ORNA_DRY_RUN !== 'true') {
            setImmediate(() => {
                processBatch(batch.id)
            })
        }

        res.json({
            success: true,
            message: `${revisionCount} images added to the AI revision queue.`,
            revisionCount
        })
    } catch (error) {
        console.error('Batch Revision Error:', error)

        res.status(500).json({
            success: false,
            message: 'Unable to revise batch images.',
            error: error.message
        })
    }
})

// RETRY FAILED IMAGES

router.post('/:id/retry', async (req, res) => {
    try {
        const batches = await readJSON(batchesFile)

        const batch = batches.find(
            entry => entry.id === req.params.id
        )

        if (!batch) {
            return res.status(404).json({
                success: false,
                message: 'Batch not found.'
            })
        }

        let retryCount = 0

        await updateBatch(batch.id, currentBatch => {
            currentBatch.items.forEach(item => {
                if (
                    item.status === 'Failed' &&
                    (item.attempts || 0) < 3
                ) {
                    item.status = 'Pending'
                    item.error = null
                    retryCount++
                }
            })

            if (retryCount > 0) {
                currentBatch.status = 'Queued'
                currentBatch.updatedAt = new Date().toISOString()
            }
        })

        if (retryCount === 0) {
            return res.status(400).json({
                success: false,

                message: 'No retryable failed images found. Images can have up to three failed attempts.'
            })
        }

        if (process.env.ORNA_DRY_RUN !== 'true') {
            setImmediate(() => {
                processBatch(batch.id)
            })
        }

        res.json({
            success: true,

            message: `${retryCount} failed images added back to the queue.`,

            retryCount
        })
    } catch (error) {
        console.error(
            'Batch Retry Error:',
            error
        )

        res.status(500).json({
            success: false,

            message: 'Unable to retry failed images.',

            error: error.message
        })
    }
})

export default router
