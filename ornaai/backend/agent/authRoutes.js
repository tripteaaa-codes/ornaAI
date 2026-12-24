import express from 'express'
import bcrypt from 'bcryptjs'
import fs from 'fs/promises'

import {
    createToken,
    clearSession,
    authenticateToken,
    COOKIE_NAME,
    cookieOptions
} from './auth.js'

const router = express.Router()
const usersFile = 'data/users.json'

const loginAttempts = new Map()

router.post('/login', async (req, res) => {
    try {
        const ip = req.ip
        const attempts = loginAttempts.get(ip)

        if (
            attempts &&
            attempts.count >= 5 &&
            Date.now() - attempts.time < 15 * 60 * 1000
        ) {
            return res.status(429).json({
                success: false,
                message: 'Too many login attempts. Try again later.'
            })
        }

        const { email, password } = req.body

        if (
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            !email.trim() ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            })
        }

        const users = JSON.parse(
            await fs.readFile(usersFile, 'utf8')
        )

        const user = users.find(
            item => item.email === email.trim().toLowerCase()
        )

        const validPassword = user
            ? await bcrypt.compare(password, user.passwordHash)
            : false

        if (!user || !validPassword || !user.active) {
            const current = loginAttempts.get(ip)

            if (
                !current ||
                Date.now() - current.time >= 15 * 60 * 1000
            ) {
                loginAttempts.set(ip, {
                    count: 1,
                    time: Date.now()
                })
            } else {
                current.count += 1
            }

            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            })
        }

        loginAttempts.delete(ip)

        const token = createToken(user)

        res.cookie(COOKIE_NAME, token, cookieOptions)

        res.json({
            success: true,
            message: 'Login successful.',
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                imageAllowance: user.imageAllowance,
                imagesUsed: user.imagesUsed
            }
        })

    } catch (error) {
        console.error('Login Error:', error)

        res.status(500).json({
            success: false,
            message: 'Unable to log in.'
        })
    }
})

router.get('/me', authenticateToken, (req, res) => {
    res.json({
        success: true,
        user: req.user
    })
})

router.post('/logout', (req, res) => {
    clearSession(res)

    res.json({
        success: true,
        message: 'Logged out successfully.'
    })
})

export default router