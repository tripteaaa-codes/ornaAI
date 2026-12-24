import { useState } from 'react'
import { Search, User, Menu, X } from 'lucide-react'

function Navbar() {
    const [menuOpen, setMenuOpen] = useState(false)
    const [searchOpen, setSearchOpen] = useState(false)
    const [searchQuery, setSearchQuery] = useState('')

    const navigateTo = (section) => {
        document.getElementById(section)?.scrollIntoView({
            behavior: 'smooth'
        })

        setMenuOpen(false)
    }

    const handleSearch = (event) => {
        event.preventDefault()

        if (!searchQuery.trim()) return

        navigateTo('campaigns')

        window.dispatchEvent(
            new CustomEvent('ornaai:search-campaigns', {
                detail: searchQuery.trim()
            })
        )

        setSearchOpen(false)
    }

    const openDashboard = () => {
        navigateTo('overview')
    }

    return (
        <nav className="navbar">
            <div
                className="logo"
                onClick={() => navigateTo('home')}
                role="button"
                tabIndex={0}
            >
                ORNAI<span>BY OPENSAWCE</span>
            </div>

            <div className={`nav-links ${menuOpen ? 'open' : ''}`}>
                <a href="#home" onClick={() => setMenuOpen(false)}>Home</a>
                <a href="#categories" onClick={() => setMenuOpen(false)}>Collections</a>
                <a href="#features" onClick={() => setMenuOpen(false)}>About</a>
                <a href="#studio" onClick={() => setMenuOpen(false)}>Studio</a>
            </div>

            <div className="nav-icons">
                <button
                    type="button"
                    aria-label="Search campaigns"
                    onClick={() => {
                        setSearchOpen(!searchOpen)
                        setMenuOpen(false)
                    }}
                >
                    <Search size={19} />
                </button>

                <button
                    type="button"
                    aria-label="Open agency dashboard"
                    onClick={openDashboard}
                >
                    <User size={19} />
                </button>

                <button
                    type="button"
                    className="menu-btn"
                    aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                    onClick={() => {
                        setMenuOpen(!menuOpen)
                        setSearchOpen(false)
                    }}
                >
                    {menuOpen ? <X size={21} /> : <Menu size={21} />}
                </button>
            </div>

            {searchOpen && (
                <form className="navbar-search" onSubmit={handleSearch}>
                    <input
                        type="search"
                        placeholder="Search campaigns or brands..."
                        value={searchQuery}
                        onChange={(event) =>
                            setSearchQuery(event.target.value)
                        }
                        autoFocus
                    />

                    <button type="submit" aria-label="Submit search">
                        <Search size={18} />
                    </button>
                </form>
            )}
        </nav>
    )
}

export default Navbar