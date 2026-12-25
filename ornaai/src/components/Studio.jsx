import { useState, useEffect } from 'react'
import { Upload, ImagePlus, Sparkles, X, LoaderCircle } from 'lucide-react'

function Studio() {
    const [image, setImage] = useState(null)
    const [selectedFile, setSelectedFile] = useState(null)

    const [transformation, setTransformation] = useState('General')
    const [category, setCategory] = useState('Necklace')
    const [model, setModel] = useState('Luxury Model')
    const [background, setBackground] = useState('Ivory Studio')
    const [outfit, setOutfit] = useState('Elegant')

    const [error, setError] = useState('')
    const [uploadError, setUploadError] = useState('')
    const [isDragging, setIsDragging] = useState(false)
    const [loading, setLoading] = useState(false)
    const [result, setResult] = useState(null)

    const transformations = [
        {
            name: 'General',
            description: 'Transform any jewellery photograph into a model-worn campaign portrait.'
        },
        {
            name: 'Jewellery Sets',
            description: 'Showcase matching necklaces and earrings together on a model.'
        },
        {
            name: 'Catalogue',
            description: 'Create clean product photography against a pure white background.'
        },
        {
            name: 'Necklace',
            description: 'Create an editorial portrait featuring the original necklace.'
        },
        {
            name: 'Earrings',
            description: 'Display the original earrings as a matching pair on a model.'
        },
        {
            name: 'Bracelets and Kadas',
            description: 'Showcase bracelets and kadas naturally on a model’s wrist.'
        },
        {
            name: 'Rings',
            description: 'Display the original ring on a beautifully styled hand.'
        },
        {
            name: 'Maang Tikka',
            description: 'Showcase the maang tikka at the model’s hair parting.'
        },
        {
            name: 'Gemstone Colour',
            description: 'Change gemstone colours while keeping pearls and diamonds untouched.'
        }
    ]

    useEffect(() => {
        return () => {
            if (image) {
                URL.revokeObjectURL(image)
            }
        }
    }, [image])

    const handleFile = (file) => {
        setError('')
        setUploadError('')
        setResult(null)

        if (!file) return

        const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/webp'
        ]

        if (!allowedTypes.includes(file.type)) {
            setError('Please upload a JPG, PNG or WEBP image.')
            return
        }

        if (file.size > 10 * 1024 * 1024) {
            setError('Image size must be less than 10 MB.')
            return
        }

        setSelectedFile(file)
        setImage(URL.createObjectURL(file))
    }

    const handleImage = (e) => {
        handleFile(e.target.files[0])
        e.target.value = ''
    }

    const handleDragOver = (e) => {
        e.preventDefault()
        setIsDragging(true)
    }

    const handleDragLeave = (e) => {
        e.preventDefault()
        setIsDragging(false)
    }

    const handleDrop = (e) => {
        e.preventDefault()
        setIsDragging(false)
        handleFile(e.dataTransfer.files[0])
    }

    const removeImage = () => {
        setImage(null)
        setSelectedFile(null)
        setError('')
        setUploadError('')
        setResult(null)
    }

    const handleGenerate = async () => {
        setLoading(true)
        setUploadError('')
        setResult(null)

        try {
            if (!selectedFile) {
                throw new Error('Please select a jewellery image.')
            }

            const authResponse = await fetch(
                'http://localhost:5000/api/auth/me',
                {
                    method: 'GET',
                    credentials: 'include'
                }
            )

            if (authResponse.status === 401) {
                throw new Error(
                    'Please log in through the Agency Dashboard to generate AI images.'
                )
            }

            if (!authResponse.ok) {
                throw new Error('Unable to verify your login. Please try again.')
            }

            const authData = await authResponse.json()

            if (!authData.success || !authData.user) {
                throw new Error('Please log in to access AI generation.')
            }

            const formData = new FormData()

            formData.append('jewellery', selectedFile)
            formData.append('transformation', transformation)
            formData.append('category', category)
            formData.append('model', model)
            formData.append('background', background)
            formData.append('outfit', outfit)

            const response = await fetch(
                'http://localhost:5000/api/generate',
                {
                    method: 'POST',
                    credentials: 'include',
                    body: formData
                }
            )

            const data = await response.json()

            if (!response.ok || !data.success) {
                throw new Error(
                    data.error ||
                    data.message ||
                    'Image generation failed.'
                )
            }

            setResult(data)

        } catch (error) {
            setUploadError(error.message)
        } finally {
            setLoading(false)
        }
    }

    const selectedTransformation = transformations.find(
        (item) => item.name === transformation
    )

    return (
        <section className="studio-section" id="studio">

            <div className="studio-heading">
                <p className="studio-tag">YOUR CREATIVE SPACE</p>

                <h2>
                    The AI <span>Studio.</span>
                </h2>

                <p>
                    Transform your jewellery into extraordinary visual experiences.
                </p>
            </div>

            <div className="studio-container">

                <div className="upload-panel">

                    <div className="panel-heading">
                        <span>01</span>
                        <h3>Upload Your Jewellery</h3>
                    </div>

                    <div
                        className={`upload-box ${isDragging ? 'drag-active' : ''}`}
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                    >

                        {!image ? (
                            <label className="upload-content">

                                <ImagePlus size={42} />

                                <h3>Drop your image here</h3>

                                <p>or click to browse your files</p>

                                <span>
                                    JPG, PNG or WEBP · Maximum 10 MB
                                </span>

                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={handleImage}
                                    hidden
                                />

                            </label>
                        ) : (
                            <div className="preview-container">

                                <img
                                    src={image}
                                    alt="Uploaded jewellery"
                                />

                                <button
                                    onClick={removeImage}
                                    className="remove-image"
                                    type="button"
                                >
                                    <X size={18} />
                                </button>

                            </div>
                        )}

                    </div>

                    {error && (
                        <p className="upload-error">{error}</p>
                    )}

                    <div className="panel-heading customization-heading">
                        <span>02</span>
                        <h3>Customise Your Vision</h3>
                    </div>

                    <div className="form-group">

                        <label>Transformation Type</label>

                        <select
                            value={transformation}
                            onChange={(e) => {
                                setTransformation(e.target.value)
                                setResult(null)
                            }}
                        >
                            {transformations.map((item) => (
                                <option
                                    key={item.name}
                                    value={item.name}
                                >
                                    {item.name}
                                </option>
                            ))}
                        </select>

                        <p className="field-description">
                            {selectedTransformation.description}
                        </p>

                    </div>

                    <div className="form-group">

                        <label>Jewellery Category</label>

                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                        >
                            <option>Necklace</option>
                            <option>Earrings</option>
                            <option>Rings</option>
                            <option>Bracelets</option>
                            <option>Pendants</option>
                            <option>Jewellery Sets</option>
                            <option>Maang Tikka</option>
                            <option>Kadas</option>
                        </select>

                    </div>

                    <div className="form-group">

                        <label>AI Model</label>

                        <select
                            value={model}
                            onChange={(e) => setModel(e.target.value)}
                        >
                            <option>Luxury Model</option>
                            <option>Minimal Model</option>
                            <option>Editorial Model</option>
                            <option>No Model</option>
                        </select>

                    </div>

                    <div className="form-group">

                        <label>Background Style</label>

                        <select
                            value={background}
                            onChange={(e) => setBackground(e.target.value)}
                        >
                            <option>Ivory Studio</option>
                            <option>Luxury Black</option>
                            <option>Marble Background</option>
                            <option>Nature Inspired</option>
                            <option>Golden Background</option>
                            <option>Pure White</option>
                        </select>

                    </div>

                    <div className="form-group">

                        <label>Model Outfit</label>

                        <select
                            value={outfit}
                            onChange={(e) => setOutfit(e.target.value)}
                        >
                            <option>Elegant</option>
                            <option>Traditional</option>
                            <option>Modern</option>
                            <option>Minimal</option>
                            <option>Cream Saree</option>
                            <option>Maroon Silk</option>
                        </select>

                    </div>

                    <div className="preservation-note">
                        <Sparkles size={18} />

                        <p>
                            Original jewellery design should remain unchanged.
                        </p>
                    </div>

                    {uploadError && (
                        <p className="upload-error">
                            {uploadError}
                        </p>
                    )}

                    <button
                        className="generate-button"
                        onClick={handleGenerate}
                        disabled={!selectedFile || loading}
                    >

                        {loading ? (
                            <>
                                <LoaderCircle className="loading-icon" />
                                Creating Your Masterpiece...
                            </>
                        ) : (
                            <>
                                <Sparkles size={18} />
                                Generate AI Image
                            </>
                        )}

                    </button>

                </div>

                <div className="output-panel">

                    <div className="panel-heading">
                        <span>03</span>
                        <h3>Your Creation</h3>
                    </div>

                    {!result ? (
                        <div className="output-placeholder">

                            <div className="output-icon">
                                <Upload size={35} />
                            </div>

                            <h3>Your masterpiece starts here.</h3>

                            <p>
                                Upload your jewellery and customise your creative
                                preferences to begin.
                            </p>

                        </div>
                    ) : (
                        <div className="generated-result">

                            <h3>Your Transformation</h3>

                            <div className="comparison-container">

                                <div className="comparison-card">

                                    <span className="comparison-label">
                                        BEFORE
                                    </span>

                                    <img
                                        src={image}
                                        alt="Original jewellery"
                                    />

                                    <p>Original Photograph</p>

                                </div>

                                <div className="comparison-card">

                                    <span className="comparison-label">
                                        AFTER
                                    </span>

                                    <img
                                        src={result.image}
                                        alt="AI generated jewellery"
                                    />

                                    <p>AI Generated Photograph</p>

                                </div>

                            </div>

                            <div className="generation-success">

                                <Sparkles size={22} />

                                <h3>Your masterpiece is ready!</h3>

                                <p>{result.message}</p>

                            </div>

                            <a
                                href={result.image}
                                download={`ornaai-${transformation.toLowerCase().replace(/\s+/g, '-')}.png`}
                                className="download-button"
                            >
                                <Upload size={18} />
                                Download Your Image
                            </a>

                        </div>
                    )}

                    <div className="output-details">

                        <p>
                            TRANSFORMATION
                            <span>{transformation}</span>
                        </p>

                        <p>
                            SELECTED CATEGORY
                            <span>{category}</span>
                        </p>

                        <p>
                            AI MODEL
                            <span>{model}</span>
                        </p>

                        <p>
                            BACKGROUND
                            <span>{background}</span>
                        </p>

                        <p>
                            OUTFIT
                            <span>{outfit}</span>
                        </p>

                        <p>
                            OUTPUT FORMAT
                            <span>9:16 Portrait</span>
                        </p>

                    </div>

                </div>

            </div>

        </section>
    )
}

export default Studio