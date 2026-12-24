import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import assert from 'assert'

const backendDir = path.dirname(fileURLToPath(import.meta.url))
const originalDirectory = process.cwd()

const tempDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), 'ornaai-dry-run-')
)

async function runDryRun() {
    try {
        const uploadsDir = path.join(tempDir, 'uploads')
        const generatedDir = path.join(tempDir, 'generated')
        const dataDir = path.join(tempDir, 'data')

        await fs.promises.mkdir(uploadsDir, { recursive: true })
        await fs.promises.mkdir(generatedDir, { recursive: true })
        await fs.promises.mkdir(dataDir, { recursive: true })

        const sourceImage = path.join(
            backendDir,
            'generated',
            'watermark-production-input.png'
        )

        const sourceLogo = path.join(
            backendDir,
            'generated',
            'watermark-production-logo.png'
        )

        assert(fs.existsSync(sourceImage), 'Test product image not found.')
        assert(fs.existsSync(sourceLogo), 'Test brand logo not found.')

        const imagePath = path.join(
            uploadsDir,
            'watermark-production-input.png'
        )

        const logoPath = path.join(
            uploadsDir,
            'watermark-production-logo.png'
        )

        await fs.promises.copyFile(sourceImage, imagePath)
        await fs.promises.copyFile(sourceLogo, logoPath)

        const imageStats = await fs.promises.stat(imagePath)
        const logoStats = await fs.promises.stat(logoPath)

        process.chdir(tempDir)

        const { createBatchFromFiles } = await import(
            pathToFileURL(
                path.join(backendDir, 'agent', 'batchManager.js')
            ).href
        )

        const result = await createBatchFromFiles({
            brandName: 'OrnaAI Dry Run',
            transformation: 'Earrings',
            category: 'Earrings',
            model: 'Luxury Model',
            background: 'Ivory Studio',
            outfit: 'Elegant Traditional',
            brief: 'Dry-run integration test only.',
            watermarkPosition: 'bottom-right',
            watermarkStrength: 70,

            brandLogo: {
                filename: 'watermark-production-logo.png',
                originalname: 'watermark-production-logo.png',
                path: logoPath,
                size: logoStats.size
            },

            files: [{
                filename: 'watermark-production-input.png',
                originalname: 'watermark-production-input.png',
                path: imagePath,
                size: imageStats.size
            }],

            startProcessing: false
        })

        const batchesPath = path.join(dataDir, 'batches.json')

        assert(
            fs.existsSync(batchesPath),
            'Batch data file was not created.'
        )

        const batches = JSON.parse(
            await fs.promises.readFile(batchesPath, 'utf8')
        )

        assert.strictEqual(batches.length, 1)
        
        const batch = batches[0]

        assert.strictEqual(batch.brandName, 'OrnaAI Dry Run')
        assert.strictEqual(batch.transformation, 'Earrings')
        assert.strictEqual(batch.watermarkPosition, 'bottom-right')
        assert.strictEqual(Number(batch.watermarkStrength), 70)
        assert(batch.brandLogo, 'Brand logo metadata is missing.')
        assert.strictEqual(batch.items.length, 1)
        assert.strictEqual(batch.status, 'Queued')
        assert.strictEqual(batch.items[0].status, 'Pending')

        console.log('\nDRY-RUN TEST PASSED')
        console.log('Client brand information: verified')
        console.log('Product image: verified')
        console.log('Brand logo: verified')
        console.log('Watermark position: verified')
        console.log('Watermark strength: 70% verified')
        console.log('Batch creation: verified')
        console.log('Batch status: Queued')
        console.log('Item status: Pending')
        console.log('AI processing: NOT STARTED')
        console.log('Production data: NOT MODIFIED')

    } catch (error) {
        console.error('\nDRY-RUN TEST FAILED')
        console.error(error.message)
        process.exitCode = 1
    } finally {
        process.chdir(originalDirectory)

        await fs.promises.rm(tempDir, {
            recursive: true,
            force: true
        })
    }
}

await runDryRun()