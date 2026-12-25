import { randomUUID } from 'crypto'
import { updateUsers } from './userStore.js'

export async function reserveImage(userId) {
    return updateUsers(users => {
        const user = users.find(
            item => item.id === userId && item.active
        )

        if (!user) {
            return {
                success: false,
                message: 'User account is unavailable.'
            }
        }

        if (user.role === 'admin') {
            return {
                success: true,
                unlimited: true,
                reservationId: null
            }
        }

        const allowance = Number(user.imageAllowance)
        const used = Number(user.imagesUsed || 0)

        const reservationExpiry = 2 * 60 * 60 * 1000

        const reserved = (user.reservedImages || []).filter(item => {
            const createdAt = new Date(item.createdAt).getTime()

            return (
                Number.isFinite(createdAt) &&
                Date.now() - createdAt < reservationExpiry
            )
        })

        user.reservedImages = reserved

        if (!Number.isInteger(allowance) || allowance < 0) {
            return {
                success: false,
                message: 'Your image allowance is not configured.'
            }
        }

        if (used + reserved.length >= allowance) {
            return {
                success: false,
                message: 'Your image generation allowance has been exhausted.'
            }
        }

        const reservationId = randomUUID()

        user.reservedImages.push({
            id: reservationId,
            createdAt: new Date().toISOString()
        })

        return {
            success: true,
            unlimited: false,
            reservationId
        }
    })
}

export async function completeImageReservation(userId, reservationId) {
    if (!reservationId) return

    return updateUsers(users => {
        const user = users.find(item => item.id === userId)

        if (!user) {
            throw new Error('User account not found.')
        }

        const reservations = user.reservedImages || []

        const index = reservations.findIndex(
            item => item.id === reservationId
        )

        if (index === -1) {
            throw new Error('Image reservation not found.')
        }

        reservations.splice(index, 1)

        user.reservedImages = reservations
        user.imagesUsed = Number(user.imagesUsed || 0) + 1
    })
}

export async function releaseImageReservation(userId, reservationId) {
    if (!reservationId) return

    return updateUsers(users => {
        const user = users.find(item => item.id === userId)

        if (!user) return

        user.reservedImages = (
            user.reservedImages || []
        ).filter(item => item.id !== reservationId)
    })
}