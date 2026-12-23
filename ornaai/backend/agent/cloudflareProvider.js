import { registerProvider } from './providerManager.js'

const API_URL = 'https://api.cloudflare.com/client/v4'

async function executeCloudflare({
    model,
    payload,
    formData,
    timeout = 120000
}) {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
    const apiToken = process.env.CLOUDFLARE_API_TOKEN

    if (!accountId || !apiToken) {
        throw new Error(
            'Cloudflare credentials are not configured.'
        )
    }

    if (!model) {
        throw new Error('Cloudflare AI model is not specified.')
    }

    const controller = new AbortController()

    const timeoutId = setTimeout(
        () => controller.abort(),
        timeout
    )

    try {
        const headers = {
            Authorization: `Bearer ${apiToken}`
        }

        const requestOptions = {
            method: 'POST',
            headers,
            signal: controller.signal
        }

        if (formData) {
            // IMAGE GENERATION REQUEST

            requestOptions.body = formData

        } else {
            // TEXT AND VISION REQUEST

            headers['Content-Type'] = 'application/json'

            requestOptions.body = JSON.stringify(payload)
        }

        const response = await fetch(
            `${API_URL}/accounts/${accountId}/ai/run/${model}`,
            requestOptions
        )

        const responseBuffer = Buffer.from(
            await response.arrayBuffer()
        )

        if (!response.ok) {
            const responseText = responseBuffer.toString('utf-8')

            let errorMessage = responseText.slice(0, 500)

            try {
                const errorResult = JSON.parse(responseText)

                errorMessage = errorResult.errors
                    ?.map(error => error.message)
                    .join(', ') || errorMessage

            } catch {
                // Keep original response text.
            }

            if (
                errorMessage.toLowerCase().includes('daily free allocation') ||
                errorMessage.toLowerCase().includes('used up your daily') ||
                errorMessage.toLowerCase().includes('neurons') ||
                errorMessage.toLowerCase().includes('quota')
            ) {
                throw new Error(
                    `CLOUDFLARE_QUOTA_EXHAUSTED: ${errorMessage}`
                )
            }

            const error = new Error(
                `Cloudflare API error (${response.status}): ${errorMessage}`
            )

            error.status = response.status

            const retryAfter = response.headers.get('retry-after')

            if (retryAfter) {
                error.retryAfter = Number(retryAfter) * 1000
            }

            throw error
        }

        if (!responseBuffer.length) {
            throw new Error(
                'Cloudflare returned an empty response.'
            )
        }

        // IMAGE RESPONSE

        if (formData) {
            const contentType =
                response.headers.get('content-type') || ''

            if (contentType.includes('application/json')) {
                const responseText = responseBuffer.toString('utf-8')

                let result

                try {
                    result = JSON.parse(responseText)
                } catch {
                    throw new Error(
                        'Cloudflare returned invalid image response JSON.'
                    )
                }

                if (!result.success || !result.result?.image) {
                    throw new Error(
                        'Cloudflare did not return a generated image.'
                    )
                }

                return result
            }

            // BINARY IMAGE RESPONSE

            return {
                success: true,
                result: {
                    image: responseBuffer.toString('base64')
                }
            }
        }

        // TEXT AND VISION RESPONSE

        const responseText = responseBuffer.toString('utf-8')

        let result

        try {
            result = JSON.parse(responseText)

        } catch {
            throw new Error(
                `Cloudflare returned an invalid response: ${responseText.slice(0, 300)}`
            )
        }

        if (result.success === false) {
            const errorMessage = result.errors
                ?.map(error => error.message)
                .join(', ') || 'Cloudflare AI request failed.'

            if (
                errorMessage.toLowerCase().includes('daily free allocation') ||
                errorMessage.toLowerCase().includes('used up your daily') ||
                errorMessage.toLowerCase().includes('neurons') ||
                errorMessage.toLowerCase().includes('quota')
            ) {
                throw new Error(
                    `CLOUDFLARE_QUOTA_EXHAUSTED: ${errorMessage}`
                )
            }

            throw new Error(errorMessage)
        }

        return result

    } finally {
        clearTimeout(timeoutId)
    }
}

// REGISTER CLOUDFLARE PROVIDER

registerProvider({
    name: 'Cloudflare',

    capabilities: [
        'text',
        'vision',
        'image'
    ],

    execute: executeCloudflare
})

export { executeCloudflare }