import fs from 'fs/promises'
import bcrypt from 'bcryptjs'
import readline from 'readline/promises'
import { stdin, stdout } from 'process'

const usersFile = process.env.ORNA_USERS_FILE || 'data/users.json'

function askHidden(prompt) {
    return new Promise((resolve, reject) => {
        if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
            reject(new Error('Run this utility in an interactive terminal.'))
            return
        }

        let password = ''

        stdout.write(prompt)
        stdin.setRawMode(true)
        stdin.resume()
        stdin.setEncoding('utf8')

        function restore() {
            stdin.setRawMode(false)
            stdin.pause()
            stdin.removeListener('data', handleInput)
        }

        function handleInput(char) {
            if (char === '\u0003') {
                restore()
                stdout.write('\n')
                reject(new Error('Password reset cancelled.'))
                return
            }

            if (char === '\r' || char === '\n') {
                restore()
                stdout.write('\n')
                resolve(password)
                return
            }

            if (char === '\u007f' || char === '\b') {
                password = password.slice(0, -1)
                return
            }

            if (char >= ' ') {
                password += char
            }
        }

        stdin.on('data', handleInput)
    })
}

async function main() {
    const users = JSON.parse(
        await fs.readFile(usersFile, 'utf8')
    )

    const rl = readline.createInterface({
        input: stdin,
        output: stdout
    })

    let email

    try {
        email = (
            await rl.question('Enter team member email: ')
        ).trim().toLowerCase()
    } finally {
        rl.close()
    }

    const user = users.find(
        item => item.email?.toLowerCase() === email
    )

    if (!user || user.role !== 'team') {
        throw new Error('Team member account not found.')
    }

    const password = await askHidden(
        'Enter new password (minimum 12 characters): '
    )

    if (password.length < 12) {
        throw new Error('Password must contain at least 12 characters.')
    }

    user.passwordHash = await bcrypt.hash(password, 12)

    const temporaryFile = `${usersFile}.tmp`

    await fs.writeFile(
        temporaryFile,
        JSON.stringify(users, null, 2)
    )

    await fs.rename(temporaryFile, usersFile)

    console.log('Team member password reset successfully.')
}

main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
})