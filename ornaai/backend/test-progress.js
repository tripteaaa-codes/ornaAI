import fs from 'fs'
import os from 'os'
import path from 'path'
import assert from 'assert'
import express from 'express'

const originalDirectory = process.cwd()
const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'ornaai-progress-test-')
)

async function runTest() {
    try {
        process.chdir(tempDirectory)

        fs.mkdirSync('data', { recursive: true })

        const batches = [
            {
                id: 'queued',
                items: [
                    { status: 'Pending' },
                    { status: 'Pending' }
                ]
            },
            {
                id: 'processing',
                items: [
                    { status: 'Processing' },
                    { status: 'Pending' }
                ]
            },
            {
                id: 'completed',
                items: [
                    { status: 'Completed' },
                    { status: 'Completed' }
                ]
            },
            {
                id: 'completed-errors',
                items: [
                    { status: 'Completed' },
                    { status: 'Failed' }
                ]
            },
            {
                id: 'failed',
                items: [
                    { status: 'Failed' },
                    { status: 'Failed' }
                ]
            },
            {
                id: 'revision',
                items: [
                    { status: 'PendingRevision' }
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

        const server = app.listen(5103)

        await new Promise(resolve => server.once('listening', resolve))

        const expectedResults = [
            ['queued', 'Queued', 0],
            ['processing', 'Processing', 0],
            ['completed', 'Completed', 100],
            ['completed-errors', 'Completed with Errors', 100],
            ['failed', 'Failed', 100],
            ['revision', 'Queued', 0]
        ]

        for (const [id, expectedStatus, expectedProgress] of expectedResults) {
            const response = await fetch(
                `http://localhost:5103/api/batches/${id}`
            )

            const result = await response.json()

            assert.strictEqual(response.status, 200)
            assert.strictEqual(result.batch.status, expectedStatus)
            assert.strictEqual(
                result.batch.progress.progress,
                expectedProgress
            )

            console.log(`${id}: ${expectedStatus} - verified`)
        }

        console.log('\nBATCH PROGRESS TEST PASSED')
        server.close()
    } catch (error) {
        console.error('\nBATCH PROGRESS TEST FAILED')
        console.error(error)
        process.exitCode = 1
    } finally {
        process.chdir(originalDirectory)
        fs.rmSync(tempDirectory, {
            recursive: true,
            force: true
        })
    }
}

await runTest()
process.exit(process.exitCode || 0)