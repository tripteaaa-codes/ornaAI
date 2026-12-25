import { useEffect, useState } from 'react'

import {
    LayoutDashboard,
    FolderOpen,
    Sparkles,
    ShieldCheck,
    Clock,
    CheckCircle,
    RefreshCw,
    XCircle,
    Eye,
    Image,
    Search,
    ChevronDown,
    ChevronUp,
    Calendar,
    Filter,
    Gem,
    Palette,
    Download,
    LogOut
} from 'lucide-react'

import './AgencyDashboard.css'

const API = 'http://localhost:5000'

function AgencyDashboard() {
    const [projects, setProjects] = useState([])
    const [campaigns, setCampaigns] = useState([])
    const [team, setTeam] = useState([])
    const [teamLoading, setTeamLoading] = useState(false)
    const [teamError, setTeamError] = useState('')
    const [showTeamForm, setShowTeamForm] = useState(false)

    const [teamForm, setTeamForm] = useState({
        name: '',
        email: '',
        password: '',
        imageAllowance: 100
    })

    const [teamSaving, setTeamSaving] = useState(false)
    const [teamMessage, setTeamMessage] = useState('')
    const [loading, setLoading] = useState(true)

    const [user, setUser] = useState(null)
    const [checkingAuth, setCheckingAuth] = useState(true)
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [loginLoading, setLoginLoading] = useState(false)
    const [loginError, setLoginError] = useState('')

    const [error, setError] = useState('')
    const [updating, setUpdating] = useState(null)
    const [downloading, setDownloading] = useState(null)
    const [search, setSearch] = useState('')
    const [statusFilter, setStatusFilter] = useState('All')
    const [categoryFilter, setCategoryFilter] = useState('All')

    const [expandedCampaign, setExpandedCampaign] = useState(null)

    // FETCH DASHBOARD DATA

    const fetchDashboard = async () => {
        try {
            setLoading(true)
            setError('')

            const [projectResponse, campaignResponse] =
                await Promise.all([
                    fetch(`${API}/api/projects`, {
                        credentials: 'include'
                    }),
                    fetch(`${API}/api/campaigns`, {
                        credentials: 'include'
                    })
                ])

            const projectResult = await projectResponse.json()
            const campaignResult = await campaignResponse.json()

            if (!projectResponse.ok || !projectResult.success) {
                throw new Error(
                    projectResult.message || 'Unable to fetch projects.'
                )
            }

            if (!campaignResponse.ok || !campaignResult.success) {
                throw new Error(
                    campaignResult.message || 'Unable to fetch campaigns.'
                )
            }

            setProjects(projectResult.projects || [])
            setCampaigns(campaignResult.campaigns || [])
        } catch (error) {
            setError(error.message)
        } finally {
            setLoading(false)
        }
    }

    // FETCH TEAM MEMBERS

    const fetchTeam = async () => {
        if (user?.role !== 'admin') return

        try {
            setTeamLoading(true)
            setTeamError('')

            const response = await fetch(`${API}/api/auth/team`, {
                credentials: 'include'
            })

            const result = await response.json()

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || 'Unable to fetch team members.'
                )
            }

            setTeam(result.team || [])

        } catch (error) {
            setTeamError(error.message)
        } finally {
            setTeamLoading(false)
        }
    }

    // CHECK EXISTING LOGIN SESSION

    useEffect(() => {
        let active = true

        const checkSession = async () => {
            try {
                const response = await fetch(`${API}/api/auth/me`, {
                    credentials: 'include'
                })

                if (!response.ok) {
                    if (active) setUser(null)
                    return
                }

                const result = await response.json()

                if (active && result.success) {
                    setUser(result.user)
                }
            } catch (error) {
                if (active) setUser(null)
            } finally {
                if (active) setCheckingAuth(false)
            }
        }

        checkSession()

        return () => {
            active = false
        }
    }, [])

    // LOAD DASHBOARD AFTER LOGIN

    useEffect(() => {
        if (user) {
            fetchDashboard()

            if (user.role === 'admin') {
                fetchTeam()
            } else {
                setTeam([])
            }
        }
    }, [user])

    // CREATE TEAM MEMBER

    const createTeamMember = async (event) => {
        event.preventDefault()

        setTeamSaving(true)
        setTeamMessage('')
        setTeamError('')

        try {
            const response = await fetch(`${API}/api/auth/team`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    ...teamForm,
                    imageAllowance: Number(teamForm.imageAllowance)
                })
            })

            const result = await response.json()

            if (!response.ok || !result.success) {
                throw new Error(result.message || 'Unable to create team member.')
            }

            setTeamMessage('Team member created successfully.')

            setTeamForm({
                name: '',
                email: '',
                password: '',
                imageAllowance: 100
            })

            setShowTeamForm(false)
            await fetchTeam()

        } catch (error) {
            setTeamError(error.message)
        } finally {
            setTeamSaving(false)
        }
    }


    // UPDATE TEAM ALLOWANCE

    const updateTeamAllowance = async (member) => {
        const value = window.prompt(
            `Enter new image allowance for ${member.name}:`,
            member.imageAllowance
        )

        if (value === null || value.trim() === '') return

        const imageAllowance = Number(value)

        if (!Number.isInteger(imageAllowance) || imageAllowance < 0) {
            setTeamError('Enter a valid non-negative whole number.')
            return
        }

        try {
            const response = await fetch(
                `${API}/api/auth/team/${member.id}/allowance`,
                {
                    method: 'PATCH',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ imageAllowance })
                }
            )

            const result = await response.json()

            if (!response.ok || !result.success) {
                throw new Error(result.message || 'Unable to update allowance.')
            }

            setTeamMessage('Image allowance updated successfully.')
            await fetchTeam()

        } catch (error) {
            setTeamError(error.message)
        }
    }


    // ACTIVATE OR DEACTIVATE TEAM MEMBER

    const toggleTeamStatus = async (member) => {
        const active = !member.active

        try {
            const response = await fetch(
                `${API}/api/auth/team/${member.id}/status`,
                {
                    method: 'PATCH',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ active })
                }
            )

            const result = await response.json()

            if (!response.ok || !result.success) {
                throw new Error(result.message || 'Unable to update account status.')
            }

            setTeamMessage(
                active
                    ? 'Team member activated.'
                    : 'Team member deactivated.'
            )

            await fetchTeam()

        } catch (error) {
            setTeamError(error.message)
        }
    }

    // LOGIN

    const handleLogin = async (event) => {
        event.preventDefault()

        setLoginLoading(true)
        setLoginError('')

        try {
            const response = await fetch(`${API}/api/auth/login`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    email,
                    password
                })
            })

            const result = await response.json()

            if (!response.ok || !result.success) {
                throw new Error(result.message || 'Login failed.')
            }

            setUser(result.user)
            setPassword('')
        } catch (error) {
            setLoginError(error.message)
        } finally {
            setLoginLoading(false)
        }
    }

    // LOGOUT

    const handleLogout = async () => {
        try {
            await fetch(`${API}/api/auth/logout`, {
                method: 'POST',
                credentials: 'include'
            })
        } catch (error) {
            console.error('Logout error:', error)
        } finally {
            setUser(null)
            setProjects([])
            setCampaigns([])
            setPassword('')
            setSearch('')
            setError('')
            setExpandedCampaign(null)
        }
    }

    // NAVBAR SEARCH

    useEffect(() => {
        const handleNavbarSearch = (event) => {
            setSearch(event.detail || '')
            setStatusFilter('All')
            setCategoryFilter('All')
        }

        window.addEventListener(
            'ornaai:search-campaigns',
            handleNavbarSearch
        )

        return () => {
            window.removeEventListener(
                'ornaai:search-campaigns',
                handleNavbarSearch
            )
        }
    }, [])

    // UPDATE CAMPAIGN STATUS

    const updateCampaignStatus = async (id, status) => {
        try {
            setUpdating(id)

            const response = await fetch(
                `${API}/api/campaigns/${id}/status`,
                {
                    method: 'PATCH',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ status })
                }
            )

            const result = await response.json()

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || 'Unable to update campaign.'
                )
            }

            setCampaigns(previous =>
                previous.map(campaign =>
                    campaign.id === id
                        ? result.campaign
                        : campaign
                )
            )
        } catch (error) {
            alert(error.message)
        } finally {
            setUpdating(null)
        }
    }

    // DOWNLOAD BATCH

    const downloadBatch = async (project) => {
        try {
            setDownloading(project.id)

            const response = await fetch(
                `${API}/api/batches/${project.batchId}/download`,
                {
                    credentials: 'include'
                }
            )

            if (!response.ok) {
                const result = await response.json()
                throw new Error(result.message || 'Download failed.')
            }

            const blob = await response.blob()
            const url = window.URL.createObjectURL(blob)

            const link = document.createElement('a')
            link.href = url
            link.download = `ornaai-batch-${project.batchId}.zip`

            document.body.appendChild(link)
            link.click()
            link.remove()

            window.URL.revokeObjectURL(url)
        } catch (error) {
            alert(error.message)
        } finally {
            setDownloading(null)
        }
    }

    // DASHBOARD STATISTICS

    const pending = campaigns.filter(
        campaign =>
            campaign.status === 'Pending Human Approval'
    ).length

    const approved = campaigns.filter(
        campaign =>
            campaign.status === 'Approved'
    ).length

    const rejected = campaigns.filter(
        campaign =>
            campaign.status === 'Rejected'
    ).length

    const stats = [
        {
            title: 'Total Projects',
            value: projects.length,
            icon: FolderOpen
        },
        {
            title: 'Pending Approval',
            value: pending,
            icon: Clock
        },
        {
            title: 'Approved Campaigns',
            value: approved,
            icon: CheckCircle
        },
        {
            title: 'AI Campaigns',
            value: campaigns.length,
            icon: Sparkles
        }
    ]

    // AVAILABLE CATEGORIES

    const categories = [
        'All',
        ...new Set(
            campaigns
                .map(campaign => campaign.transformation)
                .filter(Boolean)
        )
    ]

    // CAMPAIGN SEARCH AND FILTERING

    const filteredCampaigns = campaigns
        .filter(campaign => {
            const title =
                campaign.creativePlan?.campaignTitle || ''

            const concept =
                campaign.creativePlan?.concept || ''

            const brand =
                campaign.brandName || ''

            const transformation =
                campaign.transformation || ''

            const searchValue = search.toLowerCase()

            const matchesSearch =
                title.toLowerCase().includes(searchValue) ||
                concept.toLowerCase().includes(searchValue) ||
                brand.toLowerCase().includes(searchValue) ||
                transformation.toLowerCase().includes(searchValue)

            const matchesStatus =
                statusFilter === 'All' ||
                campaign.status === statusFilter

            const matchesCategory =
                categoryFilter === 'All' ||
                campaign.transformation === categoryFilter

            return (
                matchesSearch &&
                matchesStatus &&
                matchesCategory
            )
        })
        .sort(
            (a, b) =>
                new Date(b.createdAt) - new Date(a.createdAt)
        )

    // QUALITY REPORT VALIDATION

    const getQualityReport = review => {
        if (!review || typeof review.score !== 'number') {
            return false
        }

        if (review.score <= 0) {
            return false
        }

        if (
            review.feedback === 'Explain the comparison.' ||
            review.feedback === 'Explain the comparison'
        ) {
            return false
        }

        return true
    }

    // FORMAT DATE

    const formatDate = date => {
        if (!date) return 'Date unavailable'

        return new Date(date).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        })
    }

    // TOGGLE CAMPAIGN DETAILS

    const toggleCampaignDetails = id => {
        setExpandedCampaign(previous =>
            previous === id ? null : id
        )
    }

    // AUTHENTICATION LOADING SCREEN

    if (checkingAuth) {
        return (
            <div className="agency-auth-screen">
                <div className="agency-auth-card">
                    <h2 className="agency-auth-brand">
                        orna<span>ai.</span>
                    </h2>

                    <p>Verifying agency session...</p>
                </div>
            </div>
        )
    }

    // LOGIN SCREEN

    if (!user) {
        return (
            <div className="agency-auth-screen">
                <form
                    className="agency-auth-card"
                    onSubmit={handleLogin}
                >
                    <h2 className="agency-auth-brand">
                        orna<span>ai.</span>
                    </h2>

                    <p className="agency-auth-eyebrow">
                        CREATIVE AGENCY / SECURE ACCESS
                    </p>

                    <h1>Agency Sign In</h1>

                    <p className="agency-auth-description">
                        Sign in to manage your jewellery campaigns
                        and creative projects.
                    </p>

                    <label htmlFor="agency-email">
                        Email Address
                    </label>

                    <input
                        id="agency-email"
                        type="email"
                        placeholder="Enter your email"
                        value={email}
                        onChange={event =>
                            setEmail(event.target.value)
                        }
                        autoComplete="username"
                        required
                    />

                    <label htmlFor="agency-password">
                        Password
                    </label>

                    <input
                        id="agency-password"
                        type="password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={event =>
                            setPassword(event.target.value)
                        }
                        autoComplete="current-password"
                        required
                    />

                    {loginError && (
                        <div className="agency-auth-error">
                            {loginError}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loginLoading}
                    >
                        {loginLoading
                            ? 'Signing in...'
                            : 'Sign In'}
                    </button>
                </form>
            </div>
        )
    }

    // AGENCY DASHBOARD

    return (
        <div className="agency-dashboard">

            {/* SIDEBAR */}

            <aside className="dashboard-sidebar">

                <div className="dashboard-logo">
                    <h2>
                        orna<span>ai.</span>
                    </h2>

                    <p>CREATIVE AGENCY</p>
                </div>

                <nav>
                    <a className="active" href="#overview">
                        <LayoutDashboard size={19} />
                        Overview
                    </a>

                    <a href="#projects">
                        <FolderOpen size={19} />
                        Client Projects
                    </a>

                    <a href="#campaigns">
                        <Sparkles size={19} />
                        AI Campaigns
                    </a>

                    {user?.role === 'admin' && (
                        <a href="#team-management">
                            <ShieldCheck size={16} />
                            Team Management
                        </a>
                    )}

                    <a href="#quality">
                        <ShieldCheck size={19} />
                        Quality Inspection
                    </a>
                </nav>

                <div className="sidebar-bottom">
                    <p>POWERED BY AI</p>

                    <h4>OrnaAI Creative Director</h4>

                    <span>Agency workspace</span>
                </div>

            </aside>

            {/* MAIN DASHBOARD */}

            <main className="dashboard-main" id="overview">

                {/* HEADER */}

                <header className="dashboard-header">

                    <div>
                        <p className="dashboard-eyebrow">
                            ORNAAI / WORKSPACE
                        </p>

                        <h1>Agency Overview</h1>

                        <p>
                            Manage your jewellery campaigns and creative projects.
                        </p>
                    </div>

                    <div className="dashboard-header-actions">

                        <button
                            className="refresh-button"
                            onClick={fetchDashboard}
                            disabled={loading}
                        >
                            <RefreshCw size={16} />

                            {loading ? 'Loading...' : 'Refresh'}
                        </button>

                        <button
                            className="agency-logout-button"
                            onClick={handleLogout}
                        >
                            <LogOut size={16} />
                            Logout
                        </button>

                    </div>

                </header>

                {/* WELCOME */}

                <section className="dashboard-welcome">
                    <div>
                        <p>YOUR CREATIVE WORKSPACE</p>

                        <h2>
                            Every jewel deserves
                            <br />
                            its own masterpiece.
                        </h2>

                        <span>
                            Create, manage and deliver premium jewellery campaigns.
                        </span>
                    </div>

                    <Sparkles size={75} strokeWidth={1} />
                </section>

                {error && (
                    <div className="dashboard-error">
                        {error}
                    </div>
                )}

                {/* STATISTICS */}

                <section className="dashboard-stats">
                    {stats.map((stat, index) => {
                        const Icon = stat.icon

                        return (
                            <div className="stat-card" key={index}>
                                <div className="stat-icon">
                                    <Icon size={21} />
                                </div>

                                <p>{stat.title}</p>

                                <h2>{stat.value}</h2>
                            </div>
                        )
                    })}
                </section>

                {/* CLIENT PROJECTS */}

                <section
                    className="projects-section"
                    id="projects"
                >
                    <div className="projects-heading">
                        <div>
                            <p>PROJECT MANAGEMENT</p>
                            <h2>Recent Projects</h2>
                        </div>

                        <span>
                            {projects.length} PROJECTS
                        </span>
                    </div>

                    {loading && projects.length === 0 && (
                        <div className="dashboard-empty">
                            Loading projects...
                        </div>
                    )}

                    {!loading && projects.length === 0 && (
                        <div className="dashboard-empty">
                            <FolderOpen size={38} />

                            <h3>No projects yet</h3>

                            <p>
                                Client submissions will appear here when
                                they submit their jewellery campaigns.
                            </p>
                        </div>
                    )}

                    {projects.length > 0 && (
                        <div className="project-list">
                            {projects.map(project => (
                                <div
                                    className="project-card"
                                    key={project.id}
                                >
                                    <div>
                                        <h3>{project.brandName}</h3>

                                        <p>{project.contactName}</p>

                                        <span>
                                            {project.transformation}
                                        </span>
                                    </div>

                                    <div className="project-actions">
                                        <div className="project-status">
                                            {project.status}
                                        </div>

                                        {project.batchId && (
                                            <button
                                                className="download-batch-btn"
                                                onClick={() =>
                                                    downloadBatch(project)
                                                }
                                                disabled={
                                                    downloading === project.id
                                                }
                                            >
                                                <Download size={16} />

                                                {downloading === project.id
                                                    ? 'Preparing ZIP...'
                                                    : 'Download Images'}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                                {/* TEAM MANAGEMENT */}

                {user?.role === 'admin' && (
                    <section
                        className="team-management-section"
                        id="team-management"
                    >
                        <div className="projects-heading">
                            <div>
                                <p>ADMINISTRATION</p>
                                <h2>Team Management</h2>
                            </div>

                            <button
                                className="team-add-btn"
                                onClick={() => setShowTeamForm(!showTeamForm)}
                            >
                                {showTeamForm ? 'Close Form' : '+ Add Team Member'}
                            </button>
                        </div>

                        <div className="team-overview">
                            <div className="team-stat-card">
                                <ShieldCheck size={22} />
                                <p>Total Team Members</p>
                                <h3>{team.length}</h3>
                            </div>

                            <div className="team-stat-card">
                                <CheckCircle size={22} />
                                <p>Active Members</p>
                                <h3>{team.filter(member => member.active).length}</h3>
                            </div>

                            <div className="team-stat-card">
                                <Image size={22} />
                                <p>Total Images Used</p>
                                <h3>
                                    {team.reduce(
                                        (total, member) =>
                                            total + Number(member.imagesUsed || 0),
                                        0
                                    )}
                                </h3>
                            </div>
                        </div>

                        {teamMessage && (
                            <div className="team-success-message">
                                {teamMessage}
                            </div>
                        )}

                        {teamError && (
                            <div className="team-error-message">
                                {teamError}
                            </div>
                        )}

                        {showTeamForm && (
                            <form
                                className="team-member-form"
                                onSubmit={createTeamMember}
                            >
                                <h3>Add New Team Member</h3>

                                <div className="team-form-grid">
                                    <input
                                        type="text"
                                        placeholder="Full Name"
                                        value={teamForm.name}
                                        onChange={event =>
                                            setTeamForm({
                                                ...teamForm,
                                                name: event.target.value
                                            })
                                        }
                                        required
                                    />

                                    <input
                                        type="email"
                                        placeholder="Email Address"
                                        value={teamForm.email}
                                        onChange={event =>
                                            setTeamForm({
                                                ...teamForm,
                                                email: event.target.value
                                            })
                                        }
                                        required
                                    />

                                    <input
                                        type="password"
                                        placeholder="Password (minimum 12 characters)"
                                        value={teamForm.password}
                                        onChange={event =>
                                            setTeamForm({
                                                ...teamForm,
                                                password: event.target.value
                                            })
                                        }
                                        minLength={12}
                                        required
                                    />

                                    <input
                                        type="number"
                                        placeholder="Image Allowance"
                                        min="0"
                                        value={teamForm.imageAllowance}
                                        onChange={event =>
                                            setTeamForm({
                                                ...teamForm,
                                                imageAllowance: event.target.value
                                            })
                                        }
                                        required
                                    />
                                </div>

                                <button
                                    type="submit"
                                    className="team-submit-btn"
                                    disabled={teamSaving}
                                >
                                    {teamSaving
                                        ? 'Creating Account...'
                                        : 'Create Team Account'}
                                </button>
                            </form>
                        )}

                        <div className="team-table-container">
                            <h3>Team Members & Image Usage</h3>

                            {teamLoading ? (
                                <p>Loading team members...</p>
                            ) : team.length === 0 ? (
                                <p>No team members added yet.</p>
                            ) : (
                                <div className="team-table-scroll">
                                    <table className="team-table">
                                        <thead>
                                            <tr>
                                                <th>Member</th>
                                                <th>Email</th>
                                                <th>Status</th>
                                                <th>Allowance</th>
                                                <th>Used</th>
                                                <th>Remaining</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {team.map(member => (
                                                <tr key={member.id}>
                                                    <td>{member.name}</td>
                                                    <td>{member.email}</td>
                                                    <td>
                                                        <span className={
                                                            member.active
                                                                ? 'team-status-active'
                                                                : 'team-status-inactive'
                                                        }>
                                                            {member.active
                                                                ? 'Active'
                                                                : 'Inactive'}
                                                        </span>
                                                    </td>
                                                    <td>{member.imageAllowance}</td>
                                                    <td>{member.imagesUsed}</td>
                                                    <td>{member.imagesRemaining}</td>
                                                    <td>
                                                        <div className="team-actions">
                                                            <button
                                                                onClick={() =>
                                                                    updateTeamAllowance(member)
                                                                }
                                                            >
                                                                Edit Allowance
                                                            </button>

                                                            <button
                                                                onClick={() =>
                                                                    toggleTeamStatus(member)
                                                                }
                                                            >
                                                                {member.active
                                                                    ? 'Deactivate'
                                                                    : 'Activate'}
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {/* CAMPAIGN MANAGEMENT */}

                <section
                    className="campaigns-section"
                    id="campaigns"
                >
                    <div className="projects-heading">
                        <div>
                            <p>AI CREATIVE PRODUCTION</p>
                            <h2>Campaign Management</h2>
                        </div>

                        <span>
                            {campaigns.length} CAMPAIGNS
                        </span>
                    </div>

                    {/* CAMPAIGN STATUS OVERVIEW */}

                    <div className="campaign-overview">
                        <div>
                            <Clock size={19} />
                            <span>Pending</span>
                            <strong>{pending}</strong>
                        </div>

                        <div>
                            <CheckCircle size={19} />
                            <span>Approved</span>
                            <strong>{approved}</strong>
                        </div>

                        <div>
                            <XCircle size={19} />
                            <span>Rejected</span>
                            <strong>{rejected}</strong>
                        </div>
                    </div>

                    {/* SEARCH AND FILTERS */}

                    <div className="campaign-toolbar">
                        <div className="campaign-search">
                            <Search size={18} />

                            <input
                                type="text"
                                placeholder="Search campaigns, brands or concepts..."
                                value={search}
                                onChange={event =>
                                    setSearch(event.target.value)
                                }
                            />
                        </div>

                        <div className="campaign-filter">
                            <Filter size={17} />

                            <select
                                value={statusFilter}
                                onChange={event =>
                                    setStatusFilter(event.target.value)
                                }
                            >
                                <option value="All">
                                    All Statuses
                                </option>

                                <option value="Pending Human Approval">
                                    Pending
                                </option>

                                <option value="Approved">
                                    Approved
                                </option>

                                <option value="Rejected">
                                    Rejected
                                </option>
                            </select>
                        </div>

                        <div className="campaign-filter">
                            <Gem size={17} />

                            <select
                                value={categoryFilter}
                                onChange={event =>
                                    setCategoryFilter(event.target.value)
                                }
                            >
                                {categories.map(category => (
                                    <option
                                        key={category}
                                        value={category}
                                    >
                                        {category === 'All'
                                            ? 'All Categories'
                                            : category}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="campaign-results">
                        Showing {filteredCampaigns.length} of {campaigns.length} campaigns
                    </div>

                    {loading && campaigns.length === 0 && (
                        <div className="dashboard-empty">
                            Loading campaigns...
                        </div>
                    )}

                    {!loading && campaigns.length === 0 && (
                        <div className="dashboard-empty">
                            <Sparkles size={38} />

                            <h3>No campaigns generated yet</h3>

                            <p>
                                Your AI-generated jewellery campaigns
                                will appear here after production.
                            </p>
                        </div>
                    )}

                    {!loading &&
                        campaigns.length > 0 &&
                        filteredCampaigns.length === 0 && (
                            <div className="dashboard-empty">
                                <Search size={35} />

                                <h3>No matching campaigns</h3>

                                <p>
                                    Try changing your search or filters.
                                </p>
                            </div>
                        )}

                    {/* CAMPAIGN LIST */}

                    <div className="campaign-list">
                        {filteredCampaigns.map(campaign => {
                            const review =
                                campaign.qualityReview || {}

                            const reviewAvailable =
                                getQualityReport(review)

                            const expanded =
                                expandedCampaign === campaign.id

                            const plan =
                                campaign.creativePlan || {}

                            return (
                                <article
                                    className="campaign-card"
                                    key={campaign.id}
                                >

                                    {/* CAMPAIGN HEADER */}

                                    <div className="campaign-top">
                                        <div>
                                            <p className="campaign-label">
                                                AI CAMPAIGN
                                            </p>

                                            <h3>
                                                {plan.campaignTitle ||
                                                    `${campaign.transformation} Campaign`}
                                            </h3>

                                            <p className="campaign-brand">
                                                {campaign.brandName}
                                                {' · '}
                                                {campaign.transformation}
                                            </p>

                                            <div className="campaign-date">
                                                <Calendar size={14} />
                                                {formatDate(campaign.createdAt)}
                                            </div>
                                        </div>

                                        <span
                                            className={`campaign-status ${campaign.status === 'Approved'
                                                ? 'approved'
                                                : campaign.status === 'Rejected'
                                                    ? 'rejected'
                                                    : 'pending'
                                                }`}
                                        >
                                            {campaign.status}
                                        </span>
                                    </div>

                                    {/* IMAGE COMPARISON */}

                                    <div className="campaign-images">
                                        <div className="campaign-image-box">
                                            <div className="image-heading">
                                                <Image size={15} />
                                                Original Product
                                            </div>

                                            <img
                                                src={campaign.originalImage}
                                                alt="Original jewellery"
                                            />
                                        </div>

                                        <div className="campaign-image-box">
                                            <div className="image-heading">
                                                <Sparkles size={15} />
                                                AI Generated
                                            </div>

                                            <img
                                                src={campaign.generatedImage}
                                                alt="AI generated campaign"
                                            />
                                        </div>
                                    </div>

                                    {/* QUALITY SUMMARY */}

                                    <div
                                        className="quality-review"
                                        id="quality"
                                    >
                                        <h4>
                                            <ShieldCheck size={17} />
                                            AI Product Inspection
                                        </h4>

                                        {reviewAvailable ? (
                                            <div className="quality-summary">
                                                <div>
                                                    <span>AI DECISION</span>
                                                    <strong>
                                                        {review.decision}
                                                    </strong>
                                                </div>

                                                <div>
                                                    <span>QUALITY SCORE</span>
                                                    <strong>
                                                        {review.score}/100
                                                    </strong>
                                                </div>

                                                <div>
                                                    <span>PRODUCT PRESERVATION</span>
                                                    <strong>
                                                        {review.productPreservation}
                                                    </strong>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="quality-unavailable">
                                                <Clock size={17} />

                                                <span>
                                                    Reliable structured inspection
                                                    result is unavailable.
                                                    Human verification required.
                                                </span>
                                            </div>
                                        )}

                                        {reviewAvailable && (
                                            <div className="quality-feedback">
                                                <span>AI REVIEW FEEDBACK</span>

                                                <p>{review.feedback}</p>
                                            </div>
                                        )}
                                    </div>

                                    {/* EXPAND CAMPAIGN DETAILS */}

                                    <button
                                        className="campaign-details-toggle"
                                        onClick={() =>
                                            toggleCampaignDetails(campaign.id)
                                        }
                                    >
                                        <Eye size={17} />

                                        {expanded
                                            ? 'Hide Campaign Details'
                                            : 'View Campaign Details'}

                                        {expanded
                                            ? <ChevronUp size={18} />
                                            : <ChevronDown size={18} />}
                                    </button>

                                    {expanded && (
                                        <div className="campaign-expanded">
                                            <div className="campaign-details">
                                                <h4>
                                                    <Palette size={17} />
                                                    Creative Direction
                                                </h4>

                                                <p>
                                                    {plan.concept ||
                                                        'No campaign concept available.'}
                                                </p>

                                                <div className="creative-info">
                                                    <div>
                                                        <span>MODEL DIRECTION</span>
                                                        <p>
                                                            {plan.modelDirection || 'Not available'}
                                                        </p>
                                                    </div>

                                                    <div>
                                                        <span>OUTFIT DIRECTION</span>
                                                        <p>
                                                            {plan.outfitDirection || 'Not available'}
                                                        </p>
                                                    </div>

                                                    <div>
                                                        <span>BACKGROUND</span>
                                                        <p>
                                                            {plan.backgroundDirection || 'Not available'}
                                                        </p>
                                                    </div>

                                                    <div>
                                                        <span>LIGHTING</span>
                                                        <p>
                                                            {plan.lightingDirection || 'Not available'}
                                                        </p>
                                                    </div>

                                                    <div>
                                                        <span>COMPOSITION</span>
                                                        <p>
                                                            {plan.composition || 'Not available'}
                                                        </p>
                                                    </div>

                                                    <div>
                                                        <span>JEWELLERY PRESERVATION</span>
                                                        <p>
                                                            {plan.jewelleryPreservation || 'Not available'}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* DETAILED INSPECTION */}

                                            <div className="detailed-inspection">
                                                <h4>
                                                    <ShieldCheck size={17} />
                                                    Preservation Checklist
                                                </h4>

                                                {reviewAvailable ? (
                                                    <div className="inspection-grid">
                                                        {[
                                                            ['Design', review.designPreserved],
                                                            ['Gemstones', review.gemstonePreserved],
                                                            ['Metal Colour', review.metalColourPreserved],
                                                            ['Shape', review.shapePreserved]
                                                        ].map(([label, value]) => (
                                                            <div
                                                                className="inspection-item"
                                                                key={label}
                                                            >
                                                                {value
                                                                    ? <CheckCircle size={17} />
                                                                    : <XCircle size={17} />}

                                                                <span>{label}</span>

                                                                <strong>
                                                                    {value
                                                                        ? 'Preserved'
                                                                        : 'Not verified'}
                                                                </strong>
                                                            </div>
                                                        ))}

                                                        <div className="inspection-item">
                                                            <Eye size={17} />

                                                            <span>Visibility</span>

                                                            <strong>
                                                                {review.visibility}
                                                            </strong>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <p>
                                                        Detailed inspection data
                                                        is unavailable for this campaign.
                                                    </p>
                                                )}

                                                {reviewAvailable &&
                                                    review.issues?.length > 0 && (
                                                        <div className="quality-issues">
                                                            <span>IDENTIFIED ISSUES</span>

                                                            <ul>
                                                                {review.issues.map((issue, index) => (
                                                                    <li key={index}>
                                                                        {issue}
                                                                    </li>
                                                                ))}
                                                            </ul>
                                                        </div>
                                                    )}

                                                {plan.reviewChecklist?.length > 0 && (
                                                    <div className="campaign-checklist">
                                                        <span>CREATIVE REVIEW CHECKLIST</span>

                                                        <ul>
                                                            {plan.reviewChecklist.map((item, index) => (
                                                                <li key={index}>
                                                                    {item}
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {/* CAMPAIGN ACTIONS */}

                                    <div className="campaign-actions">
                                        <p>
                                            {campaign.status === 'Pending Human Approval'
                                                ? 'Human approval required before final delivery.'
                                                : `Campaign ${campaign.status.toLowerCase()}.`}
                                        </p>

                                        {campaign.status === 'Pending Human Approval' && (
                                            <div className="action-buttons">
                                                <button
                                                    className="approve-button"
                                                    onClick={() =>
                                                        updateCampaignStatus(
                                                            campaign.id,
                                                            'Approved'
                                                        )
                                                    }
                                                    disabled={updating === campaign.id}
                                                >
                                                    <CheckCircle size={16} />

                                                    {updating === campaign.id
                                                        ? 'Updating...'
                                                        : 'Approve Campaign'}
                                                </button>

                                                <button
                                                    className="reject-button"
                                                    onClick={() =>
                                                        updateCampaignStatus(
                                                            campaign.id,
                                                            'Rejected'
                                                        )
                                                    }
                                                    disabled={updating === campaign.id}
                                                >
                                                    <XCircle size={16} />
                                                    Reject
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                </article>
                            )
                        })}
                    </div>

                </section>

            </main>

        </div>
    )
}

export default AgencyDashboard