import fs from 'fs/promises'
import assert from 'assert'

const testFile = 'data/users.quota-test.json'

await fs.mkdir('data', { recursive: true })

const testUsers = [
    {
        id: 'admin-test',
        role: 'admin',
        active: true,
        imagesUsed: 0,
        imageAllowance: null
    },
    {
        id: 'team-test',
        role: 'team',
        active: true,
        imagesUsed: 0,
        imageAllowance: 2,
        reservedImages: []
    }
]

await fs.writeFile(
    testFile,
    JSON.stringify(testUsers, null, 2)
)

process.env.ORNA_USERS_FILE = testFile

const {
    reserveImage,
    completeImageReservation,
    releaseImageReservation
} = await import('./agent/quotaManager.js')

try {
    const admin = await reserveImage('admin-test')
    assert.equal(admin.success, true)
    assert.equal(admin.unlimited, true)
    console.log('PASS: Admin has unlimited generation')

    const first = await reserveImage('team-test')
    const second = await reserveImage('team-test')

    assert.equal(first.success, true)
    assert.equal(second.success, true)
    console.log('PASS: Team member can reserve within allowance')

    const third = await reserveImage('team-test')
    assert.equal(third.success, false)
    console.log('PASS: Allowance limit is enforced')

    await releaseImageReservation('team-test', first.reservationId)

    const fourth = await reserveImage('team-test')
    assert.equal(fourth.success, true)
    console.log('PASS: Releasing a reservation restores availability')

    await completeImageReservation('team-test', second.reservationId)

    let users = JSON.parse(await fs.readFile(testFile, 'utf8'))
    let team = users.find(user => user.id === 'team-test')

    assert.equal(team.imagesUsed, 1)
    console.log('PASS: Successful generation increments usage')

    await releaseImageReservation('team-test', fourth.reservationId)

    const finalReservation = await reserveImage('team-test')
    assert.equal(finalReservation.success, true)

    await completeImageReservation(
        'team-test',
        finalReservation.reservationId
    )

    const exhausted = await reserveImage('team-test')
    assert.equal(exhausted.success, false)
    console.log('PASS: Fully used allowance blocks further generation')

    console.log('\nALL QUOTA TESTS PASSED')

} finally {
    await fs.rm(testFile, { force: true })
    await fs.rm(`${testFile}.tmp`, { force: true })
}