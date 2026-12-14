import { ArrowUpRight } from "lucide-react";

function Hero() {
    return (
        <section className="hero" id="home">

            <div className="hero-content">
                <p className="eyebrow">
                    THE FUTURE OF JEWELLERY PHOTOGRAPHY
                </p>

                <h1>
                    Every jewel.
                    <br />
                    A <span>masterpiece.</span>
                </h1>

                <p className="hero-description">
                    Transform ordinary jewellery photographs into
                    extraordinary luxury campaigns with the power
                    of artificial intelligence.
                </p>

                <div className="hero-buttons">
                    <a href="#studio" className="primary-btn">
                        Explore AI Studio
                        <ArrowUpRight size={18} />
                    </a>

                    <a href="#categories" className="secondary-btn">
                        Discover Collections
                    </a>
                </div>

                <div className="hero-caption">
                    <span>01 — 04</span>
                    <span>CRAFTED FOR MODERN JEWELLERS</span>
                </div>
            </div>

            <div className="hero-image">
                <div className="image-overlay">
                    <p>THE ART OF ELEGANCE</p>
                    <span>Reimagining luxury, one jewel at a time.</span>
                </div>
            </div>

        </section>
    );
}

export default Hero;