import express from 'express'
import bcrypt from 'bcryptjs'
import { readUsers, updateUsers } from './userStore.js'
import { randomUUID } from 'crypto'

import {
    createToken,
    clearSession,
    authenticateToken,
    requireAdmin,
    COOKIE_NAME,
    cookieOptions
} from './auth.js'

const router = express.Router()

const loginAttempts = new Map()

function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        active: user.active,
        imageAllowance: user.imageAllowance,
        imagesUsed: user.imagesUsed || 0,
        imagesRemaining: user.imageAllowance === null
            ? null
            : Math.max(
                0,
                user.imageAllowance - (user.imagesUsed || 0)
            )
    }
}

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

        const users = await readUsers()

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
            user: publicUser(user)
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

router.get('/team', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const users = await readUsers()

        const team = users
            .filter(user => user.role === 'team')
            .map(publicUser)

        res.json({
            success: true,
            total: team.length,
            team
        })

    } catch (error) {
        console.error('Team List Error:', error)

        res.status(500).json({
            success: false,
            message: 'Unable to retrieve team members.'
        })
    }
})


router.post('/team', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { name, email, password, imageAllowance } = req.body

        if (
            typeof name !== 'string' ||
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            !name.trim() ||
            !email.trim() ||
            password.length < 12 ||
            !Number.isInteger(imageAllowance) ||
            imageAllowance < 0
        ) {
            return res.status(400).json({
                success: false,
                message: 'Provide a valid name, email, password of at least 12 characters, and non-negative image allowance.'
            })
        }

        const normalizedEmail = email.trim().toLowerCase()

        const passwordHash = await bcrypt.hash(password, 12)

        const newUser = {
            id: randomUUID(),
            name: name.trim(),
            email: normalizedEmail,
            passwordHash,
            role: 'team',
            active: true,
            imageAllowance,
            imagesUsed: 0,
            reservedImages: [],
            createdAt: new Date().toISOString()
        }

        const result = await updateUsers(users => {
            const existingUser = users.find(
                user => user.email === normalizedEmail
            )

            if (existingUser) {
                return {
                    success: false,
                    message: 'An account with this email already exists.'
                }
            }

            users.push(newUser)

            return {
                success: true,
                user: publicUser(newUser)
            }
        })

        if (!result.success) {
            return res.status(409).json(result)
        }

        res.status(201).json(result)

    } catch (error) {
        console.error('Team Creation Error:', error)

        res.status(500).json({
            success: false,
            message: 'Unable to create team account.'
        })
    }
})

router.patch('/team/:id/allowance', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { imageAllowance } = req.body

        if (
            !Number.isInteger(imageAllowance) ||
            imageAllowance < 0
        ) {
            return res.status(400).json({
                success: false,
                message: 'Image allowance must be a non-negative integer.'
            })
        }

        const result = await updateUsers(users => {
            const user = users.find(
                item => item.id === req.params.id && item.role === 'team'
            )

            if (!user) {
                return {
                    success: false,
                    status: 404,
                    message: 'Team member not found.'
                }
            }

            user.imageAllowance = imageAllowance

            return {
                success: true,
                user: publicUser(user)
            }
        })

        if (!result.success) {
            return res.status(result.status).json({
                success: false,
                message: result.message
            })
        }

        res.json(result)

    } catch (error) {
        console.error('Allowance Update Error:', error)

        res.status(500).json({
            success: false,
            message: 'Unable to update image allowance.'
        })
    }
})

router.patch('/team/:id/status', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { active } = req.body

        if (typeof active !== 'boolean') {
            return res.status(400).json({
                success: false,
                message: 'Active status must be true or false.'
            })
        }

        const result = await updateUsers(users => {
            const user = users.find(
                item => item.id === req.params.id && item.role === 'team'
            )

            if (!user) {
                return {
                    success: false,
                    status: 404,
                    message: 'Team member not found.'
                }
            }

            user.active = active

            return {
                success: true,
                user: publicUser(user)
            }
        })

        if (!result.success) {
            return res.status(result.status).json({
                success: false,
                message: result.message
            })
        }

        res.json(result)

    } catch (error) {
        console.error('Team Status Update Error:', error)

        res.status(500).json({
            success: false,
            message: 'Unable to update team member status.'
        })
    }
})

export default router