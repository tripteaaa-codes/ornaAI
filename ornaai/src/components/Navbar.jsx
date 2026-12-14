import { Search, User, Menu } from 'lucide-react'

function Navbar() {
  return (
    <nav className="navbar">
      <div className="logo">
        ORNAI<span>BY OPENSAWCE</span>
      </div>

      <div className="nav-links">
        <a href="#home">Home</a>
        <a href="#categories">Collections</a>
        <a href="#features">About</a>
        <a href="#studio">Studio</a>
      </div>

      <div className="nav-icons">
        <Search />
        <User />
        <Menu />
      </div>
    </nav>
  )
}

export default Navbar