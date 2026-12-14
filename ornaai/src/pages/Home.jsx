import Navbar from "../components/Navbar"
import Hero from "../components/Hero"
import Categories from "../components/Categories"
import Features from "../components/Features"
import Footer from "../components/Footer"
import Studio from "../components/Studio"

function Home() {
    return (
        <>
            <Navbar />
            <Hero />
            <Categories />
            <Features />
            <Studio />
            <Footer />
        </>
    );
}

export default Home;