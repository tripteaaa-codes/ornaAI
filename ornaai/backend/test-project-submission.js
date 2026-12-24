import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import assert from 'assert'

const backendDir = path.dirname(fileURLToPath(import.meta.url))
const originalDirectory = process.cwd()

const tempDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), 'ornaai-http-test-')
)

const port = '5101'
let serverStarted = false

async function runTest() {
    try {
        for (const folder of ['uploads', 'generated', 'data']) {
            await fs.promises.mkdir(
                path.join(tempDir, folder),
                { recursive: true }
            )
        }

        const imageSource = path.join(
            backendDir,
            'generated',
            'watermark-production-input.png'
        )

        const logoSource = path.join(
            backendDir,
            'generated',
            'watermark-production-logo.png'
        )

        assert(fs.existsSync(imageSource), 'Test image missing.')
        assert(fs.existsSync(logoSource), 'Test logo missing.')

        process.chdir(tempDir)

        process.env.PORT = port
        process.env.ORNA_DRY_RUN = 'true'

        await import(
            pathToFileURL(
                path.join(backendDir, 'server.js')
            ).href
        )

        let response

        for (let attempt = 0; attempt < 30; attempt++) {
            try {
                response = await fetch(
                    `http://localhost:${port}/`
                )
                break
            } catch {
                await new Promise(resolve =>
                    setTimeout(resolve, 300)
                )
            }
        }

        assert(response, 'Test server did not start.')

        const form = new FormData()

        form.append('brandName', 'OrnaAI HTTP Test')
        form.append('contactName', 'Test Contact')
        form.append('email', 'dryrun@example.com')
        form.append('phone', '9999999999')
        form.append('transformation', 'Earrings')
        form.append('imageCount', '1')
        form.append('brief', 'HTTP integration test only.')
        form.append('watermarkPosition', 'bottom-right')
        form.append('watermarkStrength', '70')

        const imageBuffer = await fs.promises.readFile(imageSource)
        const logoBuffer = await fs.promises.readFile(logoSource)

        form.append(
            'images',
            new Blob([imageBuffer], { type: 'image/png' }),
            'test-product.png'
        )

        form.append(
            'brandLogo',
            new Blob([logoBuffer], { type: 'image/png' }),
            'test-brand-logo.png'
        )

        const submission = await fetch(
            `http://localhost:${port}/api/projects`,
            {
                method: 'POST',
                body: form
            }
        )

        const result = await submission.json()

        assert.strictEqual(submission.status, 201)
        assert.strictEqual(result.success, true)
        assert.strictEqual(
            result.message,
            'Your project has been submitted successfully. AI processing is disabled in dry-run mode.'
        )
        assert.strictEqual(result.project.brandName, 'OrnaAI HTTP Test')
        assert.strictEqual(result.project.transformation, 'Earrings')
        assert.strictEqual(result.project.watermarkPosition, 'bottom-right')
        assert.strictEqual(result.project.watermarkStrength, 70)
        assert.strictEqual(result.batchStatus, 'Queued')
        assert.strictEqual(result.total, 1)

        const projects = JSON.parse(
            await fs.promises.readFile(
                path.join(tempDir, 'data', 'projects.json'),
                'utf8'
            )
        )

        const batches = JSON.parse(
            await fs.promises.readFile(
                path.join(tempDir, 'data', 'batches.json'),
                'utf8'
            )
        )

        assert.strictEqual(projects.length, 1)
        assert.strictEqual(batches.length, 1)
        assert.strictEqual(projects[0].batchId, batches[0].id)
        assert.strictEqual(batches[0].status, 'Queued')
        assert.strictEqual(batches[0].items[0].status, 'Pending')

        assert(
            fs.existsSync(
                path.join(tempDir, 'uploads', projects[0].images[0].filename)
            )
        )

        assert(
            fs.existsSync(
                path.join(tempDir, 'uploads', projects[0].brandLogo.filename)
            )
        )

        console.log('\nHTTP INTEGRATION TEST PASSED')
        console.log('HTTP project submission: verified')
        console.log('Multipart image upload: verified')
        console.log('Brand logo upload: verified')
        console.log('Project record: verified')
        console.log('Batch record: verified')
        console.log('Project and batch relationship: verified')
        console.log('Watermark settings: verified')
        console.log('Batch status: Queued')
        console.log('Item status: Pending')
        console.log('AI processing: NOT STARTED')
        console.log('Production data: NOT MODIFIED')

    } catch (error) {
        console.error('\nHTTP INTEGRATION TEST FAILED')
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

await runTest()
process.exit(process.exitCode || 0)