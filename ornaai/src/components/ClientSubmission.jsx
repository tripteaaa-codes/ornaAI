import { useState } from 'react'
import './ClientSubmission.css'

function ClientSubmission() {
    const [form, setForm] = useState({
        brandName: '',
        contactName: '',
        email: '',
        phone: '',
        transformation: 'General',
        brief: ''
    })

    const [images, setImages] = useState([])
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

    const handleChange = (e) => {
        setForm({
            ...form,
            [e.target.name]: e.target.value
        })
    }

    const handleImages = (e) => {
        const selectedImages = Array.from(e.target.files)

        if (selectedImages.length > 20) {
            setMessage('You can upload a maximum of 20 images.')
            return
        }

        const invalidImages = selectedImages.filter(image =>
            !['image/jpeg', 'image/png', 'image/webp'].includes(image.type) ||
            image.size > 10 * 1024 * 1024
        )

        if (invalidImages.length > 0) {
            setMessage('Use JPG, PNG or WEBP images under 10 MB each.')
            return
        }

        setImages(selectedImages)
        setMessage('')
    }

    const handleSubmit = async (e) => {
        e.preventDefault()

        if (images.length === 0) {
            setMessage('Please upload at least one jewellery image.')
            return
        }

        setLoading(true)
        setMessage('')

        const formData = new FormData()

        Object.entries(form).forEach(([key, value]) => {
            formData.append(key, value)
        })

        formData.append('imageCount', images.length)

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
            setMessage('Your project has been submitted successfully!')

            setForm({
                brandName: '',
                contactName: '',
                email: '',
                phone: '',
                transformation: 'General',
                brief: ''
            })

            setImages([])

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
                            Select up to 20 images · JPG, PNG, WEBP · 10 MB each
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
                            {images.map((image, index) => (
                                <div key={index}>
                                    {image.name}
                                </div>
                            ))}
                        </div>
                    )}

                    <p className="image-count">
                        {images.length} image(s) selected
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