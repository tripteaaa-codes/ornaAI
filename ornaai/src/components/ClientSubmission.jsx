import { useState } from 'react'
import './ClientSubmission.css'

function ClientSubmission() {
    const [form, setForm] = useState({
        brandName: '',
        contactName: '',
        email: '',
        phone: '',
        transformation: 'General',
        brief: '',
        watermarkPosition: 'bottom-right',
        watermarkStrength: 70
    })

    const [images, setImages] = useState([])
    const [brandLogo, setBrandLogo] = useState(null)
    const [loading, setLoading] = useState(false)
    const [message, setMessage] = useState('')
    const [success, setSuccess] = useState(false)

    const transformations = [
        'General',
        'Jewellery Sets',
        'Catalogue',
        'Necklace',
        'Earrings',
        'Bracelets and Kadas',
        'Rings',
        'Maang Tikka',
        'Gemstone Colour'
    ]

    const watermarkPositions = [
        { value: 'top-left', label: 'Top Left' },
        { value: 'top-center', label: 'Top Center' },
        { value: 'top-right', label: 'Top Right' },
        { value: 'center-left', label: 'Center Left' },
        { value: 'center', label: 'Center' },
        { value: 'center-right', label: 'Center Right' },
        { value: 'bottom-left', label: 'Bottom Left' },
        { value: 'bottom-center', label: 'Bottom Center' },
        { value: 'bottom-right', label: 'Bottom Right' }
    ]

    const handleChange = (e) => {
        const { name, value } = e.target

        setForm(previous => ({
            ...previous,
            [name]: value
        }))
    }

    const handleImages = (e) => {
        const selectedImages = Array.from(e.target.files)

        if (selectedImages.length > 1000) {
            setMessage('You can upload a maximum of 1,000 images.')
            e.target.value = ''
            return
        }

        const invalidImages = selectedImages.filter(image =>
            !['image/jpeg', 'image/png', 'image/webp'].includes(image.type) ||
            image.size > 10 * 1024 * 1024
        )

        if (invalidImages.length > 0) {
            setMessage('Use JPG, PNG or WEBP images under 10 MB each.')
            e.target.value = ''
            return
        }

        setImages(selectedImages)
        setMessage('')
        setSuccess(false)
    }

    const handleLogo = (e) => {
        const selectedLogo = e.target.files[0]

        if (!selectedLogo) return

        if (
            !['image/jpeg', 'image/png', 'image/webp'].includes(selectedLogo.type) ||
            selectedLogo.size > 10 * 1024 * 1024
        ) {
            setMessage('Use a JPG, PNG or WEBP logo under 10 MB.')
            e.target.value = ''
            return
        }

        setBrandLogo(selectedLogo)
        setMessage('')
        setSuccess(false)
    }

    const handleSubmit = async (e) => {
        e.preventDefault()

        if (images.length === 0) {
            setMessage('Please upload at least one jewellery image.')
            return
        }

        if (!brandLogo) {
            setMessage('Please upload your brand logo for branded delivery.')
            return
        }

        setLoading(true)
        setMessage('')
        setSuccess(false)

        const formData = new FormData()

        Object.entries(form).forEach(([key, value]) => {
            formData.append(key, value)
        })

        formData.append('imageCount', images.length)
        formData.append('brandLogo', brandLogo)

        images.forEach(image => {
            formData.append('images', image)
        })

        try {
            const response = await fetch(
                'http://localhost:5000/api/projects',
                {
                    method: 'POST',
                    body: formData
                }
            )

            const result = await response.json()

            if (!response.ok) {
                throw new Error(result.message || 'Submission failed.')
            }

            setSuccess(true)
            setMessage(
                result.message || 'Your project has been submitted successfully!'
            )

            setForm({
                brandName: '',
                contactName: '',
                email: '',
                phone: '',
                transformation: 'General',
                brief: '',
                watermarkPosition: 'bottom-right',
                watermarkStrength: 70
            })

            setImages([])
            setBrandLogo(null)
            e.target.reset()

        } catch (error) {
            setSuccess(false)
            setMessage(error.message)
        }

        setLoading(false)
    }

    return (
        <section className="client-submission" id="submit-project">

            <div className="submission-heading">
                <p className="submission-eyebrow">
                    LET'S CREATE SOMETHING BEAUTIFUL
                </p>

                <h1>
                    Your vision.
                    <span> Our artistry.</span>
                </h1>

                <p>
                    Tell us about your jewellery collection.
                    Our creative team will transform your product
                    photographs into premium campaign imagery.
                </p>
            </div>

            <form className="submission-form" onSubmit={handleSubmit}>

                <div className="form-section">
                    <h2>01. Brand Information</h2>

                    <div className="form-grid">

                        <div className="form-group">
                            <label>Brand Name</label>
                            <input
                                type="text"
                                name="brandName"
                                value={form.brandName}
                                onChange={handleChange}
                                placeholder="Your jewellery brand"
                                required
                            />
                        </div>

                        <div className="form-group">
                            <label>Contact Person</label>
                            <input
                                type="text"
                                name="contactName"
                                value={form.contactName}
                                onChange={handleChange}
                                placeholder="Your full name"
                                required
                            />
                        </div>

                        <div className="form-group">
                            <label>Email Address</label>
                            <input
                                type="email"
                                name="email"
                                value={form.email}
                                onChange={handleChange}
                                placeholder="hello@yourbrand.com"
                                required
                            />
                        </div>

                        <div className="form-group">
                            <label>Phone Number</label>
                            <input
                                type="tel"
                                name="phone"
                                value={form.phone}
                                onChange={handleChange}
                                placeholder="Your contact number"
                                required
                            />
                        </div>

                    </div>
                </div>

                <div className="form-section">
                    <h2>02. Creative Direction</h2>

                    <div className="form-group">
                        <label>Choose Your Transformation</label>

                        <select
                            name="transformation"
                            value={form.transformation}
                            onChange={handleChange}
                        >
                            {transformations.map(item => (
                                <option key={item} value={item}>
                                    {item}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="form-group">
                        <label>Creative Brief</label>

                        <textarea
                            name="brief"
                            value={form.brief}
                            onChange={handleChange}
                            placeholder="Describe your desired campaign, model, outfit, background, lighting and overall aesthetic..."
                            rows="5"
                            required
                        />
                    </div>
                </div>

                <div className="form-section">
                    <h2>03. Product Photographs</h2>

                    <label className="upload-area">
                        <span className="upload-icon">＋</span>

                        <strong>
                            Upload Jewellery Images
                        </strong>

                        <span>
                            Select up to 1,000 images · JPG, PNG, WEBP · 10 MB each
                        </span>

                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            onChange={handleImages}
                        />
                    </label>

                    {images.length > 0 && (
                        <div className="selected-images">
                            {images.slice(0, 10).map((image, index) => (
                                <div key={`${image.name}-${index}`}>
                                    {image.name}
                                </div>
                            ))}

                            {images.length > 10 && (
                                <div>
                                    And {images.length - 10} more image(s)
                                </div>
                            )}
                        </div>
                    )}

                    <p className="image-count">
                        {images.length} / 1,000 image(s) selected
                    </p>
                </div>

                <div className="form-section">
                    <h2>04. Branded Delivery</h2>

                    <div className="form-group">
                        <label>Upload Your Brand Logo</label>

                        <label className="upload-area">
                            <span className="upload-icon">＋</span>

                            <strong>
                                {brandLogo ? 'Change Brand Logo' : 'Upload Brand Logo'}
                            </strong>

                            <span>
                                JPG, PNG or WEBP · Maximum 10 MB
                            </span>

                            <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={handleLogo}
                            />
                        </label>

                        {brandLogo && (
                            <div className="brand-logo-preview">
                                <span>
                                    Selected logo: {brandLogo.name}
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="watermark-settings">

                        <div className="form-group">
                            <label>Watermark Position</label>

                            <select
                                name="watermarkPosition"
                                value={form.watermarkPosition}
                                onChange={handleChange}
                            >
                                {watermarkPositions.map(position => (
                                    <option
                                        key={position.value}
                                        value={position.value}
                                    >
                                        {position.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="form-group">
                            <label>
                                Watermark Strength
                                {' '}
                                <span className="watermark-strength-value">
                                    {form.watermarkStrength}%
                                </span>
                            </label>

                            <input
                                className="watermark-range"
                                type="range"
                                name="watermarkStrength"
                                min="1"
                                max="100"
                                value={form.watermarkStrength}
                                onChange={handleChange}
                            />
                        </div>

                    </div>

                    <p className="branding-note">
                        Your brand logo will be applied to the generated
                        campaign images using your selected position and strength.
                    </p>
                </div>

                <button
                    type="submit"
                    className="submission-button"
                    disabled={loading}
                >
                    {loading
                        ? 'Submitting Project...'
                        : 'Submit Your Project →'}
                </button>

                {message && (
                    <p className={success ? 'success-message' : 'error-message'}>
                        {message}
                    </p>
                )}

            </form>
        </section>
    )
}

export default ClientSubmission