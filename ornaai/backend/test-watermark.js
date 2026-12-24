import sharp from 'sharp'
import path from 'path'

const inputPath = path.join('generated', 'ornaai-agent-1798054096239.png')
const logoPath = path.join('uploads', 'ornaai-test-logo.png')
const outputPath = path.join('generated', 'watermark-premium-test.png')

async function testWatermark() {
    const metadata = await sharp(inputPath).metadata()

    const { data, info } = await sharp(logoPath)
        .resize({
            width: Math.round(metadata.width * 0.15),
            height: Math.round(metadata.height * 0.10),
            fit: 'inside',
            withoutEnlargement: true
        })
        .ensureAlpha()
        .png()
        .raw()
        .toBuffer({ resolveWithObject: true })

    for (let i = 3; i < data.length; i += info.channels) {
        data[i] = Math.round(data[i] * 0.70)
    }

    const logo = await sharp(data, {
        raw: {
            width: info.width,
            height: info.height,
            channels: info.channels
        }
    }).png().toBuffer()

    const padding = Math.round(metadata.width * 0.04)

    await sharp(inputPath)
        .composite([{
            input: logo,
            left: metadata.width - info.width - padding,
            top: metadata.height - info.height - padding
        }])
        .png()
        .toFile(outputPath)

    console.log('Premium watermark test completed:', outputPath)
}

testWatermark().catch(console.error)