import { Sparkles, Camera, WandSparkles } from "lucide-react";

function Features() {
    return (
        <section className="features" id="featues">

            <div className="section-heading">
                <p>WHY ORNAAI</p>
                <h2>Luxury meets intelligence.</h2>
            </div>

            <div className="feature-grid">
                
                <div className="feature-card">
                    <Camera size={30} />
                    <h3>Studio Quality</h3>
                    <p>Create premium-looking visuals without expensive photography setups.</p>
                </div>

                <div className="feature-card">
                    <WandSparkles size={30} />
                    <h3>Creative Freedom</h3>
                    <p>Choose models, backgrounds, outfits and
                    photography styles.</p>
                </div>

            </div>

        </section>
    );
}

export default Features;