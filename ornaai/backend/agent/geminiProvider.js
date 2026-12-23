import { GoogleGenAI } from '@google/genai'
import { registerProvider } from './providerManager.js'

const API_KEY = process.env.GEMINI_API_KEY

const MODEL =
    process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'

if (!API_KEY) {
    console.warn(
        'Gemini provider not registered: GEMINI_API_KEY is missing.'
    )
} else {
    const ai = new GoogleGenAI({
        apiKey: API_KEY
    })

    function convertPart(part) {
        if (typeof part === 'string') {
            return { text: part }
        }

        if (part.text) {
            return { text: part.text }
        }

        if (part.type === 'image_url') {
            const imageUrl =
                typeof part.image_url === 'string'
                    ? part.image_url
                    : part.image_url?.url

            const match = imageUrl?.match(
                /^data:(image\/[^;]+);base64,(.+)$/
            )

            if (!match) {
                throw new Error(
                    'Gemini requires base64 image data.'
                )
            }

            return {
                inlineData: {
                    mimeType: match[1],
                    data: match[2]
                }
            }
        }

        if (part.inlineData) {
            return {
                inlineData: part.inlineData
            }
        }

        throw new Error(
            'Unsupported Gemini content part.'
        )
    }

    async function executeGemini({
        payload,
        timeout = 120000
    }) {
        const controller = new AbortController()

        const timeoutId = setTimeout(
            () => controller.abort(),
            timeout
        )

        try {
            const messages = payload?.messages || []

            const systemMessage = messages.find(
                message => message.role === 'system'
            )

            const userMessages = messages.filter(
                message => message.role !== 'system'
            )

            const contents = userMessages.map(message => {
                const content = message.content

                const parts = Array.isArray(content)
                    ? content.map(convertPart)
                    : [{ text: String(content || '') }]

                return {
                    role: message.role === 'assistant'
                        ? 'model'
                        : 'user',
                    parts
                }
            })

            const responseFormat =
                payload?.response_format

            const config = {
                abortSignal: controller.signal,
                temperature: payload?.temperature ?? 0.4,
                maxOutputTokens:
                    payload?.max_tokens ?? 1500
            }

            if (systemMessage) {
                config.systemInstruction =
                    systemMessage.content
            }

            if (responseFormat?.type === 'json_schema') {
                config.responseMimeType = 'application/json'

                config.responseJsonSchema =
                    responseFormat.json_schema.schema
            }

            const response =
                await ai.models.generateContent({
                    model: MODEL,
                    contents,
                    config
                })

            const responseText = response.text

            if (!responseText) {
                throw new Error(
                    'Gemini returned an empty response.'
                )
            }

            return {
                success: true,
                result: {
                    response: responseText
                }
            }

        } catch (error) {
            const geminiError = new Error(
                controller.signal.aborted
                    ? 'Gemini request timed out.'
                    : `Gemini API error: ${
                        error.message || 'Request failed.'
                    }`
            )

            const status =
                error.status ??
                error.statusCode ??
                error.response?.status

            geminiError.status = status ?? error.code
            geminiError.statusCode = status
            geminiError.code = error.code
            geminiError.apiStatus =
                error.error?.status ??
                error.statusText ??
                error.code

            geminiError.retryAfter =
                error.retryAfter ??
                error.response?.headers?.['retry-after']

            if (controller.signal.aborted) {
                geminiError.status = 408
                geminiError.code = 'TIMEOUT'
            }

            throw geminiError

        } finally {
            clearTimeout(timeoutId)
        }
    }

    registerProvider({
        name: 'Gemini',

        capabilities: [
            'text',
            'vision'
        ],

        execute: executeGemini
    })

    console.log(
        `Gemini provider registered. Model: ${MODEL}`
    )
}

export {}