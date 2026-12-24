import sharp from 'sharp'
import { applyBrandWatermark } from './agent/batchManager.js'
import fs from 'fs'

const inputImage = 'generated/watermark-production-input.png'
const logoImage = 'generated/watermark-production-logo.png'
const outputImage = 'generated/watermark-production-result.png'

async function testWatermark() {
    try {
        if (!fs.existsSync(inputImage)) {
            throw new Error('Test input image not found.')
        }

        if (!fs.existsSync(logoImage)) {
            throw new Error('Test logo not found.')
        }

        const result = await applyBrandWatermark(
            inputImage,
            logoImage,
            'bottom-right',
            70
        )

        await fs.promises.writeFile(
            outputImage,
            result
        )

        const metadata = await sharp(outputImage).metadata()

        console.log('Production watermark test successful.')
        console.log('Output:', outputImage)
        console.log('Dimensions:', metadata.width, 'x', metadata.height)
        console.log('Position: bottom-right')
        console.log('Strength: 70%')
    } catch (error) {
        console.error('Watermark test failed:', error.message)
        process.exitCode = 1
    }
}

testWatermark()