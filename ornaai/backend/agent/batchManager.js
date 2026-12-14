import express from 'express'
import multer from 'multer'
import fs from 'fs'
import sharp from 'sharp'
import { randomUUID } from 'crypto'

import { createCreativePlan } from './creativeAgent.js'
import { reviewProduct } from './productReview.js'
import { recognizeJewellery } from './jewelleryRecognition.js'

const router = express.Router()

const API = 'https://api.cloudflare.com/client/v4'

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
        files: MAX_FILES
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
        currentWrite.catch(() => {})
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
        status = 'Processing'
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

// IMAGE GENERATION

// IMAGE GENERATION

const MAX_GENERATION_RETRIES = 3
const GENERATION_TIMEOUT = 120000

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
}

async function generateImage(filePath, prompt) {

    const imageBuffer = await sharp(filePath)
        .resize(511, 511, {
            fit: 'inside'
        })
        .jpeg()
        .toBuffer()

    const imageUrl =
        `${API}/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`

    for (
        let attempt = 1;
        attempt <= MAX_GENERATION_RETRIES;
        attempt++
    ) {

        try {

            console.log(
                `FLUX generation API attempt ${attempt}/${MAX_GENERATION_RETRIES}`
            )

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

            const response = await fetch(
                imageUrl,
                {
                    method: 'POST',

                    headers: {
                        Authorization:
                            `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`
                    },

                    body: formData,

                    signal: AbortSignal.timeout(
                        GENERATION_TIMEOUT
                    )
                }
            )

            const responseText = await response.text()

            let result

            try {

                result = JSON.parse(responseText)

            } catch {

                throw new Error(
                    'Cloudflare returned an invalid JSON response.'
                )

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
                    {
                        retryable: true
                    }
                )

            }

            if (!result.result?.image) {

                throw new Error(
                    'Cloudflare did not return a generated image.'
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

            // VALIDATE GENERATED IMAGE

            await sharp(generatedBuffer).metadata()

            console.log(
                'FLUX image generation successful.'
            )

            return generatedBuffer

        } catch (error) {

            const retryable =
                error.retryable === true ||
                error.name === 'TypeError' ||
                error.name === 'TimeoutError' ||
                error.name === 'AbortError'

            console.error(
                `FLUX generation attempt ${attempt} failed:`,
                error.message
            )

            if (
                !retryable ||
                attempt === MAX_GENERATION_RETRIES
            ) {

                throw new Error(
                    `Image generation failed after ${attempt} attempt(s): ${error.message}`
                )

            }

            const waitTime = attempt * 2000

            console.log(
                `Retrying FLUX generation in ${waitTime / 1000} seconds...`
            )

            await delay(waitTime)

        }

    }

    throw new Error(
        'Image generation failed.'
    )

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

        // STEP 7: PREPARE CAMPAIGN

        const originalImage =
            `http://localhost:5000/uploads/${item.filename}`

        const generatedImage =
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

        // STEP 8: UPDATE BATCH ITEM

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

// CREATE NEW BATCH

router.post(
    '/',
    upload.array('images', MAX_FILES),
    async (req, res) => {

        try {

            if (!req.files || req.files.length === 0) {

                return res.status(400).json({

                    success: false,

                    message: 'Please upload at least one image.'

                })

            }

            const {

                brandName = 'OrnaAI',

                transformation = 'General',

                category = 'Necklace',

                model = 'Luxury Model',

                background = 'Ivory Studio',

                outfit = 'Elegant',

                brief = ''

            } = req.body

            // NO SHARED CREATIVE PLAN.
            // EACH IMAGE GETS ITS OWN PLAN DURING PROCESSING.

            const batch = {

                id: randomUUID(),

                brandName,

                transformation,

                category,

                model,

                background,

                outfit,

                brief,

                creativePlan: null,

                status: 'Queued',

                total: req.files.length,

                progress: {

                    total: req.files.length,

                    completed: 0,

                    failed: 0,

                    processing: 0,

                    pending: req.files.length,

                    progress: 0,

                    status: 'Queued'

                },

                items: req.files.map(file => ({

                    id: randomUUID(),

                    filename: file.filename,

                    originalName: file.originalname,

                    path: file.path,

                    size: file.size,

                    status: 'Pending',

                    attempts: 0,

                    revisionAttempts: 0,

                    recognition: null,

                    creativePlan: null,

                    generatedImage: null,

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

            setImmediate(() => {
                processBatch(batch.id)
            })

            res.status(201).json({

                success: true,

                message: 'Batch created successfully.',

                batchId: batch.id,

                total: batch.total,

                status: batch.status,

                batch

            })

        } catch (error) {

            console.error(
                'Batch Creation Error:',
                error
            )

            res.status(500).json({

                success: false,

                message: 'Unable to create batch.',

                error: error.message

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

            currentBatch.status = 'Queued'

            currentBatch.updatedAt = new Date().toISOString()

        })

        if (revisionCount === 0) {

            return res.status(400).json({

                success: false,

                message: 'No images require revision, or the revision limit has been reached.'

            })

        }

        setImmediate(() => {
            processBatch(batch.id)
        })

        res.json({

            success: true,

            message: `${revisionCount} images added to the AI revision queue.`,

            revisionCount

        })

    } catch (error) {

        console.error(
            'Batch Revision Error:',
            error
        )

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

            currentBatch.status = 'Queued'

            currentBatch.updatedAt = new Date().toISOString()

        })

        if (retryCount === 0) {

            return res.status(400).json({

                success: false,

                message: 'No retryable failed images found. Images can have up to three failed attempts.'

            })

        }

        setImmediate(() => {
            processBatch(batch.id)
        })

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