import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const DATA_DIR = path.join(__dirname, '../data')
const PROVIDERS_FILE = path.join(DATA_DIR, 'providers.json')

const providers = new Map()
const providerHealth = new Map()

const PROVIDER_PRIORITY = [
    'Cloudflare',
    'Gemini'
]

const DEFAULT_COOLDOWN = 24 * 60 * 60 * 1000
const RATE_LIMIT_COOLDOWN = 60 * 1000
const SERVICE_COOLDOWN = 30 * 1000
const ERROR_COOLDOWN = 60 * 1000

fs.mkdirSync(DATA_DIR, { recursive: true })

function loadProviderHealth() {
    try {
        if (!fs.existsSync(PROVIDERS_FILE)) return

        const savedData = JSON.parse(
            fs.readFileSync(PROVIDERS_FILE, 'utf-8')
        )

        for (const [name, health] of Object.entries(savedData)) {
            providerHealth.set(name, health)
        }

        console.log('Provider health restored successfully.')
    } catch (error) {
        console.error('Provider health restoration failed:', error.message)
    }
}

function saveProviderHealth() {
    try {
        const data = Object.fromEntries(providerHealth)

        fs.writeFileSync(
            PROVIDERS_FILE,
            JSON.stringify(data, null, 2)
        )
    } catch (error) {
        console.error('Provider health persistence error:', error.message)
    }
}

loadProviderHealth()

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

function classifyError(error) {
    const { message, status, apiStatus } =
        getErrorDetails(error)

    if (
        message.includes('quota exceeded') ||
        message.includes('daily allocation') ||
        message.includes('neurons exhausted') ||
        message.includes('billing limit') ||
        (
            message.includes('resource exhausted') &&
            message.includes('quota')
        )
    ) {
        return 'QUOTA_EXHAUSTED'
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
        throw new Error('Invalid AI provider configuration.')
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

function isAvailable(name) {
    const health = providerHealth.get(name)

    if (!health || health.status === 'DISABLED') {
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

export function setProviderEnabled(name, enabled) {
    const health = providerHealth.get(name)

    if (!health) {
        throw new Error('Provider not found.')
    }

    if (typeof enabled !== 'boolean') {
        throw new Error('Enabled must be true or false.')
    }

    if (enabled) {
        return resetProviderHealth(name)
    }

    health.status = 'DISABLED'
    health.lastError = null
    health.cooldownUntil = null

    saveProviderHealth()

    return health
}

function getCooldown(errorType, error) {
    switch (errorType) {
        case 'QUOTA_EXHAUSTED':
        case 'MODEL_UNAVAILABLE':
            return DEFAULT_COOLDOWN

        case 'RATE_LIMITED': {
            const retryAfter = Number(error.retryAfter)

            return Number.isFinite(retryAfter) && retryAfter > 0
                ? retryAfter * 1000
                : RATE_LIMIT_COOLDOWN
        }

        case 'SERVICE_UNAVAILABLE':
            return SERVICE_COOLDOWN

        case 'TIMEOUT':
        case 'PROVIDER_ERROR':
            return ERROR_COOLDOWN

        case 'AUTHENTICATION_ERROR':
        case 'PERMISSION_ERROR':
            return DEFAULT_COOLDOWN

        default:
            return ERROR_COOLDOWN
    }
}

function handleProviderError(provider, error) {
    const errorType = classifyError(error)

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
        getCooldown(errorType, error)
    )

    return errorType
}

function getAvailableProviders(capability) {
    return [...providers.values()]
        .filter(provider =>
            provider.capabilities.includes(capability) &&
            isAvailable(provider.name)
        )
        .sort((a, b) => {
            const priorityA = PROVIDER_PRIORITY.indexOf(a.name)
            const priorityB = PROVIDER_PRIORITY.indexOf(b.name)

            return (
                (priorityA === -1 ? Infinity : priorityA) -
                (priorityB === -1 ? Infinity : priorityB)
            )
        })
}

export async function runAI(capability, input) {
    const availableProviders = getAvailableProviders(capability)

    if (availableProviders.length === 0) {
        throw new Error(
            `NO_AVAILABLE_PROVIDER: No configured provider supports ${capability}.`
        )
    }

    const errors = []

    for (const provider of availableProviders) {
        if (!isAvailable(provider.name)) continue

        try {
            console.log(
                `AI Provider selected: ${provider.name} | Capability: ${capability}`
            )

            const result = await provider.execute(input)

            updateProviderHealth(provider.name, 'AVAILABLE')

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

export async function runAIWithValidation(
    capability,
    input,
    validator
) {
    if (typeof validator !== 'function') {
        throw new Error('A response validator function is required.')
    }

    const availableProviders = getAvailableProviders(capability)

    if (availableProviders.length === 0) {
        throw new Error(
            `NO_AVAILABLE_PROVIDER: No configured provider supports ${capability}.`
        )
    }

    const errors = []
    let lastResult = null
    let lastProvider = null

    for (const provider of availableProviders) {
        if (!isAvailable(provider.name)) continue

        try {
            console.log(
                `Validated AI Provider selected: ${provider.name} | Capability: ${capability}`
            )

            const result = await provider.execute(input)

            lastResult = result
            lastProvider = provider.name

            let validated

            try {
                validated = await validator(result)
            } catch (validationError) {
                errors.push({
                    provider: provider.name,
                    type: 'INVALID_RESPONSE',
                    message: validationError.message
                })

                console.error(
                    `AI Response Validation Failed: ${provider.name}`,
                    validationError.message
                )

                console.log(
                    `Trying next provider after invalid response: ${provider.name}`
                )

                continue
            }

            updateProviderHealth(provider.name, 'AVAILABLE')

            console.log(
                `Validated AI Provider successful: ${provider.name}`
            )

            return {
                provider: provider.name,
                capability,
                result,
                validated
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
        }
    }

    const error = new Error(
        `ALL_PROVIDERS_FAILED_VALIDATION: ${JSON.stringify(errors)}`
    )

    error.lastResult = lastResult
    error.lastProvider = lastProvider
    error.validationErrors = errors

    throw error
}

export function getProviderHealth() {
    return [...providerHealth.entries()].map(([name, health]) => ({
        name,
        status: health.status,
        lastError: health.lastError,
        lastUsed: health.lastUsed,
        cooldownUntil: health.cooldownUntil
            ? new Date(health.cooldownUntil).toISOString()
            : null
    }))
}