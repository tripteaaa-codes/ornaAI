import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const originalDirectory = process.cwd()

const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'ornaai-retry-revision-test-')
)

let server

try {
    fs.mkdirSync(path.join(tempDirectory, 'data'), {
        recursive: true
    })

    fs.mkdirSync(path.join(tempDirectory, 'uploads'), {
        recursive: true
    })

    fs.mkdirSync(path.join(tempDirectory, 'generated'), {
        recursive: true
    })

    const batches = [
        {
            id: 'retry-test',
            status: 'Failed',
            items: [
                {
                    id: 'retry-eligible',
                    status: 'Failed',
                    attempts: 1
                },
                {
                    id: 'retry-limit',
                    status: 'Failed',
                    attempts: 3
                }
            ]
        },
        {
            id: 'revision-test',
            status: 'Completed',
            items: [
                {
                    id: 'revision-eligible',
                    status: 'Completed',
                    attempts: 0,
                    revisionAttempts: 0,
                    revisionRequested: false,
                    qualityReview: {
                        decision: 'REVISION_REQUIRED',
                        feedback: 'Test feedback'
                    },
                    recognition: {
                        productName: 'Test Earrings'
                    },
                    creativePlan: {
                        generationPrompt: 'Test prompt'
                    }
                },
                {
                    id: 'revision-limit',
                    status: 'Completed',
                    attempts: 0,
                    revisionAttempts: 3,
                    revisionRequested: false,
                    qualityReview: {
                        decision: 'REVISION_REQUIRED'
                    }
                }
            ]
        }
    ]

    fs.writeFileSync(
        path.join(tempDirectory, 'data', 'batches.json'),
        JSON.stringify(batches, null, 2)
    )

    fs.writeFileSync(
        path.join(tempDirectory, 'data', 'campaigns.json'),
        '[]'
    )

    process.chdir(tempDirectory)

    process.env.PORT = '5102'
    process.env.ORNA_DRY_RUN = 'true'

    const { default: express } = await import('express')

    const batchRouter = (
        await import('./agent/batchManager.js')
    ).default

    const app = express()

    app.use('/api/batches', batchRouter)

    server = await new Promise(resolve => {
        const listener = app.listen(5102, () => {
            resolve(listener)
        })
    })

    const baseURL = 'http://localhost:5102/api/batches'

    // TEST RETRY ROUTE

    const retryResponse = await fetch(
        `${baseURL}/retry-test/retry`,
        { method: 'POST' }
    )

    const retryResult = await retryResponse.json()

    assert.equal(retryResponse.status, 200)
    assert.equal(retryResult.retryCount, 1)

    let savedBatches = JSON.parse(
        fs.readFileSync(
            path.join(tempDirectory, 'data', 'batches.json'),
            'utf-8'
        )
    )

    let retryBatch = savedBatches.find(
        batch => batch.id === 'retry-test'
    )

    assert.equal(retryBatch.items[0].status, 'Pending')
    assert.equal(retryBatch.items[1].status, 'Failed')
    assert.equal(retryBatch.status, 'Queued')

    // TEST RETRY LIMIT

    const retryAgainResponse = await fetch(
        `${baseURL}/retry-test/retry`,
        { method: 'POST' }
    )

    assert.equal(retryAgainResponse.status, 400)

    retryBatch = JSON.parse(
        fs.readFileSync(
            path.join(tempDirectory, 'data', 'batches.json'),
            'utf-8'
        )
    ).find(batch => batch.id === 'retry-test')

    assert.equal(retryBatch.status, 'Queued')

    // TEST REVISION ROUTE

    const revisionResponse = await fetch(
        `${baseURL}/revision-test/revise`,
        { method: 'POST' }
    )

    const revisionResult = await revisionResponse.json()

    assert.equal(revisionResponse.status, 200)
    assert.equal(revisionResult.revisionCount, 1)

    savedBatches = JSON.parse(
        fs.readFileSync(
            path.join(tempDirectory, 'data', 'batches.json'),
            'utf-8'
        )
    )

    const revisionBatch = savedBatches.find(
        batch => batch.id === 'revision-test'
    )

    assert.equal(
        revisionBatch.items[0].status,
        'PendingRevision'
    )

    assert.equal(
        revisionBatch.items[0].revisionAttempts,
        1
    )

    assert.equal(
        revisionBatch.items[1].status,
        'Completed'
    )

    assert.equal(revisionBatch.status, 'Queued')

    // TEST REVISION LIMIT

    const revisionAgainResponse = await fetch(
        `${baseURL}/revision-test/revise`,
        { method: 'POST' }
    )

    assert.equal(revisionAgainResponse.status, 400)

    // TEST MISSING BATCH

    const missingResponse = await fetch(
        `${baseURL}/missing-batch/retry`,
        { method: 'POST' }
    )

    assert.equal(missingResponse.status, 404)

    console.log('\nRETRY AND REVISION TEST PASSED')
    console.log('Eligible failed image retry: verified')
    console.log('Maximum retry protection: verified')
    console.log('Eligible image revision: verified')
    console.log('Maximum revision protection: verified')
    console.log('Missing batch handling: verified')
    console.log('Dry-run AI protection: enabled')
    console.log('AI processing: NOT STARTED')
    console.log('Production data: NOT MODIFIED')

} catch (error) {
    console.error('\nRETRY AND REVISION TEST FAILED')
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

process.exit(process.exitCode || 0)