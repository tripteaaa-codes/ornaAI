const categories = [
    {
        name: "Necklaces",
        image: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f"
    },
    {
        name: "Earrings",
        image: "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908"
    },
    {
        name: "Rings",
        image: "https://images.unsplash.com/photo-1605100804763-247f67b3557e"
    },
    {
        name: "Bracelets",
        image: "https://images.unsplash.com/photo-1611591437281-460bfbe1220a"
    }
];

function Categories() {
    return (
        <section className="categories" id="categories">

            <div className="section-heading">
                <p>EXPLORE THE COLLECTION</p>
                <h2>Beauty in every detail.</h2>
            </div>

            <div className="category-grid">
                {categories.map((item, index) => (
                    <div className="category-card" key={index}>
                        <img src={item.image} alt={item.name} />

                        <div className="category-info">
                            <h3>{item.name}</h3>
                            <span>Explore Collection ↗</span>
                        </div>
                    </div>
                ))}
            </div>

        </section>
    );
}

export default Categories;