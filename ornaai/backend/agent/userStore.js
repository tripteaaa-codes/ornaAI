import fs from 'fs/promises'

const usersFile = process.env.ORNA_USERS_FILE || 'data/users.json'

let operationQueue = Promise.resolve()

export async function readUsers() {
    return JSON.parse(
        await fs.readFile(usersFile, 'utf8')
    )
}

export function updateUsers(callback) {
    const current = operationQueue.then(async () => {
        const users = await readUsers()

        const result = await callback(users)

        const temporaryFile = `${usersFile}.tmp`

        await fs.writeFile(
            temporaryFile,
            JSON.stringify(users, null, 2)
        )

        await fs.rename(temporaryFile, usersFile)

        return result
    })

    operationQueue = current.catch(() => {})

    return current
}