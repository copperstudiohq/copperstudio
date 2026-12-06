import Image from "next/image";

const crobaPictures = [
  { file: "burning-brine", title: "Burning Brine", alt: "Pale mineral crystals rise from a rocky floor beneath murky yellow water." },
  { file: "its-actually-cold-here", title: "It’s Actually Cold Here", alt: "A turquoise pool and distant geysers sit among root-fig plants in an orange basin." },
  { file: "arctic-shallows", title: "Arctic Shallows", alt: "Sunlight breaks through blue ice above a clear Arctic seabed.", featured: true },
  { file: "icy-basin", title: "Icy Basin", alt: "A broad snowfield surrounded by blue glacier walls.", width: 1671 },
  { file: "blue-kelp-forest", title: "Blue Kelp Forest", alt: "Tall blue kelp rises past the orange rock banks of a sandy ravine." },
  { file: "jellyfish-spires", title: "Jellyfish Spires", alt: "Purple lantern jellyfish drift between dark volcanic spires." },
  { file: "salt-cave", title: "Salt Cave", alt: "Warm light falls across mineral terraces and turquoise pools inside a cave." },
];

export default function PhotoGallery() {
  return (
    <section className="media-section" id="pictures" aria-labelledby="pictures-title">
      <h2 className="media-section-title" id="pictures-title">Pictures</h2>
      <div className="picture-groups">
        <section className="picture-group" aria-labelledby="croba-pictures-title">
          <h3 id="croba-pictures-title">Croba</h3>
          <div className="picture-grid">
            {crobaPictures.map(({ file, title, alt, width = 1672, featured }, index) => {
              const src = "/images/gallery/croba/" + file + ".webp";
              return (
                <figure className={featured ? "picture-card picture-card-featured" : "picture-card"} key={file}>
                  <a href={src} aria-label={`View ${title} at full size`}>
                    <Image src={src} alt={alt} width={width} height={941} loading={index < 2 ? "eager" : "lazy"} unoptimized />
                  </a>
                  <figcaption>{title}</figcaption>
                </figure>
              );
            })}
          </div>
        </section>
        <section className="picture-group" aria-labelledby="rain-copper-pictures-title">
          <h3 id="rain-copper-pictures-title">Rain &amp; Copper</h3>
          <p className="picture-empty">No pictures yet.</p>
        </section>
      </div>
    </section>
  );
}
