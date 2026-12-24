import fs from 'fs'
import os from 'os'
import path from 'path'
import assert from 'assert'
import express from 'express'

const originalDirectory = process.cwd()

const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'ornaai-download-test-')
)

let server

async function runTest() {
    try {
        process.chdir(tempDirectory)

        fs.mkdirSync('data', { recursive: true })
        fs.mkdirSync('generated', { recursive: true })

        fs.writeFileSync('generated/branded-one.png', 'BRANDED IMAGE ONE')
        fs.writeFileSync('generated/branded-two.png', 'BRANDED IMAGE TWO')
        fs.writeFileSync('generated/original.png', 'ORIGINAL IMAGE')

        const batches = [
            {
                id: 'download-test',
                items: [
                    {
                        id: 'one',
                        status: 'Completed',
                        originalName: 'one.png',
                        generatedImage: 'http://localhost:5000/generated/branded-one.png'
                    },
                    {
                        id: 'two',
                        status: 'Completed',
                        originalName: 'two.png',
                        generatedImage: 'http://localhost:5000/generated/branded-two.png'
                    },
                    {
                        id: 'pending',
                        status: 'Pending',
                        generatedImage: null
                    },
                    {
                        id: 'failed',
                        status: 'Failed',
                        generatedImage: null
                    }
                ]
            },
            {
                id: 'empty-test',
                items: [
                    {
                        id: 'pending-only',
                        status: 'Pending',
                        generatedImage: null
                    }
                ]
            }
        ]

        fs.writeFileSync(
            'data/batches.json',
            JSON.stringify(batches, null, 2)
        )

        process.env.ORNA_DRY_RUN = 'true'

        const { default: batchRouter } =
            await import('./agent/batchManager.js')

        const app = express()

        app.use('/api/batches', batchRouter)

        server = app.listen(5104)

        await new Promise(resolve =>
            server.once('listening', resolve)
        )

        const response = await fetch(
            'http://localhost:5104/api/batches/download-test/download'
        )

        assert.strictEqual(response.status, 200)

        assert.strictEqual(
            response.headers.get('content-type'),
            'application/zip'
        )

        const zipBuffer = Buffer.from(
            await response.arrayBuffer()
        )

        assert.strictEqual(
            zipBuffer.subarray(0, 4).toString('hex'),
            '504b0304'
        )

        const zipContents = zipBuffer.toString('latin1')

        assert.ok(zipContents.includes('branded-one.png'))
        assert.ok(zipContents.includes('branded-two.png'))

        assert.ok(!zipContents.includes('original.png'))
        assert.ok(!zipContents.includes('pending'))
        assert.ok(!zipContents.includes('failed'))

        console.log('Completed branded images: verified')
        console.log('Pending images excluded: verified')
        console.log('Failed images excluded: verified')
        console.log('Original unbranded image excluded: verified')
        console.log('ZIP file signature: verified')

        const emptyResponse = await fetch(
            'http://localhost:5104/api/batches/empty-test/download'
        )

        assert.strictEqual(emptyResponse.status, 400)

        console.log('Empty batch download protection: verified')

        const missingResponse = await fetch(
            'http://localhost:5104/api/batches/missing/download'
        )

        assert.strictEqual(missingResponse.status, 404)

        console.log('Missing batch handling: verified')

        console.log('\nBATCH DOWNLOAD TEST PASSED')
        console.log('AI processing: NOT STARTED')
        console.log('Production data: NOT MODIFIED')

    } catch (error) {
        console.error('\nBATCH DOWNLOAD TEST FAILED')
        console.error(error)
        process.exitCode = 1

    } finally {
        if (server) {
            await new Promise(resolve => server.close(resolve))
        }

        process.chdir(originalDirectory)

        fs.rmSync(tempDirectory, {
            recursive: true,
            force: true
        })
    }
}

await runTest()