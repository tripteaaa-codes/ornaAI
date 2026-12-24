import 'dotenv/config'
import bcrypt from 'bcryptjs'
import fs from 'fs'
import { randomUUID } from 'crypto'
import readline from 'readline/promises'
import { stdin as input, stdout as output } from 'process'

const usersFile = 'data/users.json'

const rl = readline.createInterface({
    input,
    output
})

async function createAdmin() {
    try {
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is missing from .env')
        }

        fs.mkdirSync('data', { recursive: true })

        const users = fs.existsSync(usersFile)
            ? JSON.parse(fs.readFileSync(usersFile, 'utf8'))
            : []

        if (users.some(user => user.role === 'admin')) {
            console.log('An administrator account already exists.')
            return
        }

        const email = (
            await rl.question('Enter administrator email: ')
        ).trim().toLowerCase()

        const password = await rl.question(
            'Enter administrator password (minimum 12 characters): '
        )

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new Error('Please enter a valid email address.')
        }

        if (password.length < 12) {
            throw new Error('Password must contain at least 12 characters.')
        }

        const passwordHash = await bcrypt.hash(password, 12)

        users.push({
            id: randomUUID(),
            name: 'Administrator',
            email,
            passwordHash,
            role: 'admin',
            active: true,
            imageAllowance: null,
            imagesUsed: 0,
            createdAt: new Date().toISOString()
        })

        fs.writeFileSync(
            usersFile,
            JSON.stringify(users, null, 2)
        )

        console.log('Administrator account created successfully.')
    } catch (error) {
        console.error('Admin setup failed:', error.message)
    } finally {
        rl.close()
    }
}

await createAdmin()