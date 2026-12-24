import jwt from 'jsonwebtoken'
import fs from 'fs'

const usersFile = 'data/users.json'
const COOKIE_NAME = 'ornaai_session'

export const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 8 * 60 * 60 * 1000
}

export function createToken(user) {
    return jwt.sign(
        {
            sub: user.id,
            role: user.role
        },
        process.env.JWT_SECRET,
        {
            expiresIn: '8h'
        }
    )
}

export function clearSession(res) {
    res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/'
    })
}

export function authenticateToken(req, res, next) {
    try {
        const token = req.cookies?.[COOKIE_NAME]

        if (!token) {
            return res.status(401).json({
                success: false,
                message: 'Please log in to access this resource.'
            })
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        )

        const users = JSON.parse(
            fs.readFileSync(usersFile, 'utf8')
        )

        const user = users.find(
            item => item.id === decoded.sub && item.active
        )

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Your account is inactive or unavailable.'
            })
        }

        req.user = {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            imageAllowance: user.imageAllowance,
            imagesUsed: user.imagesUsed
        }

        next()
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: 'Your session is invalid or has expired.'
        })
    }
}

export function requireAdmin(req, res, next) {
    if (req.user?.role !== 'admin') {
        return res.status(403).json({
            success: false,
            message: 'Administrator access required.'
        })
    }

    next()
}

export { COOKIE_NAME }