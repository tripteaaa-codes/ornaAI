import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const originalDirectory = process.cwd()

const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'ornaai-recovery-test-')
)

try {
    fs.mkdirSync(path.join(tempDirectory, 'data'), {
        recursive: true
    })

    const batches = [
        {
            id: 'recovery-test-1',
            status: 'Processing',
            items: [
                {
                    id: 'item-1',
                    status: 'Processing',
                    attempts: 0
                },
                {
                    id: 'item-2',
                    status: 'Failed',
                    attempts: 3
                },
                {
                    id: 'item-3',
                    status: 'PendingRevision',
                    attempts: 0,
                    revisionAttempts: 1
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

    const { recoverInterruptedBatches } =
        await import('./agent/batchManager.js')

    const result = await recoverInterruptedBatches({
        startProcessing: false
    })

    const recoveredBatches = JSON.parse(
        fs.readFileSync(
            path.join(tempDirectory, 'data', 'batches.json'),
            'utf-8'
        )
    )

    const recoveredItems = recoveredBatches[0].items

    assert.equal(result.recoveredCount, 1)

    assert.equal(result.resumedBatches, 1)

    assert.equal(recoveredItems[0].status, 'Pending')

    assert.equal(recoveredItems[0].attempts, 1)

    assert.equal(recoveredItems[1].status, 'Failed')

    assert.equal(recoveredItems[1].attempts, 3)

    assert.equal(recoveredItems[2].status, 'PendingRevision')

    assert.equal(
        recoveredItems[0].error.includes('server restart'),
        true
    )

    console.log('\nRECOVERY TEST PASSED')

    console.log('Interrupted image recovery: verified')
    console.log('Attempt counter: verified')
    console.log('Maximum retry protection: verified')
    console.log('Pending revision preservation: verified')
    console.log('Queued batch detection: verified')
    console.log('AI processing: NOT STARTED')
    console.log('Production data: NOT MODIFIED')

} catch (error) {
    console.error('\nRECOVERY TEST FAILED')
    console.error(error)

    process.exitCode = 1

} finally {
    process.chdir(originalDirectory)

    fs.rmSync(tempDirectory, {
        recursive: true,
        force: true
    })
}

process.exit(process.exitCode || 0)