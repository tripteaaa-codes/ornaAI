import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const DATA_DIR = path.join(__dirname, '../data')
const PROVIDERS_FILE = path.join(DATA_DIR, 'providers.json')

const providers = new Map()
const providerHealth = new Map()

const DEFAULT_COOLDOWN = 24 * 60 * 60 * 1000
const RATE_LIMIT_COOLDOWN = 60 * 1000
const SERVICE_COOLDOWN = 30 * 1000
const ERROR_COOLDOWN = 60 * 1000

fs.mkdirSync(DATA_DIR, { recursive: true })

// LOAD PROVIDER HEALTH

function loadProviderHealth() {
    try {
        if (!fs.existsSync(PROVIDERS_FILE)) {
            return
        }

        const savedData = JSON.parse(
            fs.readFileSync(PROVIDERS_FILE, 'utf-8')
        )

        for (const [name, health] of Object.entries(savedData)) {
            providerHealth.set(name, health)
        }

        console.log('Provider health restored successfully.')

    } catch (error) {
        console.error(
            'Provider health restoration failed:',
            error.message
        )
    }
}

// SAVE PROVIDER HEALTH

function saveProviderHealth() {
    try {
        const data = Object.fromEntries(providerHealth)

        fs.writeFileSync(
            PROVIDERS_FILE,
            JSON.stringify(data, null, 2)
        )

    } catch (error) {
        console.error(
            'Provider health persistence error:',
            error.message
        )
    }
}

loadProviderHealth()

// EXTRACT ERROR DETAILS

function getErrorDetails(error) {
    let details = {}

    const message = String(error?.message || '')

    try {
        const start = message.indexOf('{')
        const end = message.lastIndexOf('}')

        if (start !== -1 && end > start) {
            details = JSON.parse(
                message.slice(start, end + 1)
            ).error || {}
        }
    } catch {
        details = {}
    }

    const rawStatus =
        error?.status ??
        error?.statusCode ??
        details.code ??
        error?.code

    const numericStatus = Number(rawStatus)

    return {
        message: message.toLowerCase(),
        status: Number.isFinite(numericStatus)
            ? numericStatus
            : null,
        apiStatus: String(
            details.status || rawStatus || ''
        ).toUpperCase()
    }
}

// CLASSIFY ERRORS

function classifyError(error) {
    const {
        message,
        status,
        apiStatus
    } = getErrorDetails(error)

    if (
        message.includes('quota exceeded') ||
        message.includes('daily allocation') ||
        message.includes('neurons exhausted') ||
        message.includes('billing limit') ||
        message.includes('resource exhausted') &&
        message.includes('quota')
    ) {
        return 'QUOTA_EXHAUSTED'
    }

    if (
        status === 429 ||
        message.includes('rate limit') ||
        message.includes('too many requests') ||
        message.includes('resource exhausted')
    ) {
        return 'RATE_LIMITED'
    }

    if (
        status === 503 ||
        apiStatus === 'UNAVAILABLE' ||
        message.includes('high demand') ||
        message.includes('temporarily unavailable')
    ) {
        return 'SERVICE_UNAVAILABLE'
    }

    if (
        status === 404 ||
        apiStatus === 'NOT_FOUND' ||
        message.includes('model not found') ||
        message.includes('no longer available')
    ) {
        return 'MODEL_UNAVAILABLE'
    }

    if (
        status === 401 ||
        message.includes('unauthorized') ||
        message.includes('invalid api key')
    ) {
        return 'AUTHENTICATION_ERROR'
    }

    if (
        status === 403 ||
        message.includes('forbidden') ||
        message.includes('permission denied')
    ) {
        return 'PERMISSION_ERROR'
    }

    if (
        status === 408 ||
        status === 504 ||
        message.includes('timeout') ||
        message.includes('abort') ||
        error?.name === 'AbortError'
    ) {
        return 'TIMEOUT'
    }

    return 'PROVIDER_ERROR'
}

// REGISTER PROVIDER

export function registerProvider({
    name,
    capabilities,
    execute
}) {
    if (
        !name ||
        !Array.isArray(capabilities) ||
        typeof execute !== 'function'
    ) {
        throw new Error(
            'Invalid AI provider configuration.'
        )
    }

    providers.set(name, {
        name,
        capabilities,
        execute
    })

    if (!providerHealth.has(name)) {
        providerHealth.set(name, {
            status: 'AVAILABLE',
            lastError: null,
            lastUsed: null,
            cooldownUntil: null
        })

        saveProviderHealth()
    }
}

// CHECK PROVIDER AVAILABILITY

function isAvailable(name) {
    const health = providerHealth.get(name)

    if (!health) return false

    if (health.status === 'DISABLED') {
        return false
    }

    if (
        health.cooldownUntil &&
        Date.now() < health.cooldownUntil
    ) {
        return false
    }

    if (
        health.cooldownUntil &&
        Date.now() >= health.cooldownUntil
    ) {
        health.status = 'AVAILABLE'
        health.cooldownUntil = null
        health.lastError = null

        saveProviderHealth()
    }

    return health.status === 'AVAILABLE'
}

// UPDATE PROVIDER HEALTH

function updateProviderHealth(
    name,
    status,
    error = null,
    cooldown = 0
) {
    const health = providerHealth.get(name)

    if (!health || health.status === 'DISABLED') {
        return
    }

    health.status = status
    health.lastError = error
    health.lastUsed = new Date().toISOString()

    health.cooldownUntil = cooldown
        ? Date.now() + cooldown
        : null

    saveProviderHealth()
}

// RESET PROVIDER HEALTH

export function resetProviderHealth(name) {
    const health = providerHealth.get(name)

    if (!health) {
        throw new Error('Provider not found.')
    }

    health.status = 'AVAILABLE'
    health.lastError = null
    health.cooldownUntil = null

    saveProviderHealth()

    return health
}

// ENABLE OR DISABLE PROVIDER

export function setProviderEnabled(name, enabled) {
    const health = providerHealth.get(name)

    if (!health) {
        throw new Error('Provider not found.')
    }

    if (typeof enabled !== 'boolean') {
        throw new Error(
            'Enabled must be true or false.'
        )
    }

    if (enabled) {
        resetProviderHealth(name)

    } else {
        health.status = 'DISABLED'
        health.lastError = null
        health.cooldownUntil = null

        saveProviderHealth()
    }

    return health
}

// COOLDOWN CONFIGURATION

function getCooldown(errorType, error) {
    switch (errorType) {
        case 'QUOTA_EXHAUSTED':
            return DEFAULT_COOLDOWN

        case 'RATE_LIMITED': {
            const retryAfter = Number(error.retryAfter)

            if (
                Number.isFinite(retryAfter) &&
                retryAfter > 0
            ) {
                return retryAfter * 1000
            }

            return RATE_LIMIT_COOLDOWN
        }

        case 'SERVICE_UNAVAILABLE':
            return SERVICE_COOLDOWN

        case 'MODEL_UNAVAILABLE':
            return DEFAULT_COOLDOWN

        case 'TIMEOUT':
            return ERROR_COOLDOWN

        case 'PROVIDER_ERROR':
            return ERROR_COOLDOWN

        default:
            return 0
    }
}

// UPDATE ERROR HEALTH

function handleProviderError(provider, error) {
    const errorType = classifyError(error)

    const cooldown = getCooldown(
        errorType,
        error
    )

    const statusMap = {
        QUOTA_EXHAUSTED: 'QUOTA_EXHAUSTED',
        RATE_LIMITED: 'RATE_LIMITED',
        SERVICE_UNAVAILABLE: 'TEMPORARILY_UNAVAILABLE',
        MODEL_UNAVAILABLE: 'MODEL_UNAVAILABLE',
        TIMEOUT: 'TEMPORARILY_UNAVAILABLE',
        AUTHENTICATION_ERROR: 'AUTHENTICATION_ERROR',
        PERMISSION_ERROR: 'PERMISSION_ERROR',
        PROVIDER_ERROR: 'TEMPORARILY_UNAVAILABLE'
    }

    updateProviderHealth(
        provider.name,
        statusMap[errorType],
        error.message,
        cooldown
    )

    return errorType
}

// RUN AI WITH AUTOMATIC FALLBACK

export async function runAI(capability, input) {
    const availableProviders = [
        ...providers.values()
    ].filter(provider =>
        provider.capabilities.includes(capability) &&
        isAvailable(provider.name)
    )

    if (availableProviders.length === 0) {
        throw new Error(
            `NO_AVAILABLE_PROVIDER: No configured provider supports ${capability}.`
        )
    }

    const errors = []

    for (const provider of availableProviders) {
        if (!isAvailable(provider.name)) {
            continue
        }

        try {
            console.log(
                `AI Provider selected: ${provider.name} | Capability: ${capability}`
            )

            const result = await provider.execute(input)

            updateProviderHealth(
                provider.name,
                'AVAILABLE'
            )

            console.log(
                `AI Provider successful: ${provider.name} | Capability: ${capability}`
            )

            return {
                provider: provider.name,
                capability,
                result
            }

        } catch (error) {
            const errorType = handleProviderError(
                provider,
                error
            )

            errors.push({
                provider: provider.name,
                type: errorType,
                message: error.message
            })

            console.error(
                `AI Provider Error: ${provider.name} | ${errorType}`,
                error.message
            )

            console.log(
                `Attempting next available provider for ${capability}...`
            )
        }
    }

    throw new Error(
        `ALL_PROVIDERS_FAILED: ${JSON.stringify(errors)}`
    )
}

// GET PROVIDER HEALTH

export function getProviderHealth() {
    return [
        ...providerHealth.entries()
    ].map(([name, health]) => ({
        name,
        status: health.status,
        lastError: health.lastError,
        lastUsed: health.lastUsed,
        cooldownUntil: health.cooldownUntil
            ? new Date(
                health.cooldownUntil
            ).toISOString()
            : null
    }))
}
