import { trailers } from "@/lib/trailers";
import TrailerPlayer from "@/components/trailer-player";

export default function TrailerShowcase() {
  return (
    <section className="trailers shell" id="photos-videos" aria-labelledby="trailers-title">
      <span id="trailers" className="media-anchor" aria-hidden="true" />
      <div className="trailers-heading">
        <div>
          <span className="eyebrow">FROM THE COLLECTION</span>
          <h1 id="trailers-title">Photos &amp; <span className="copper-text">videos.</span></h1>
        </div>
        <p>Press play. Take a closer look.<br /> Step into our worlds.</p>
      </div>
      <div className="trailer-grid">
        {trailers.map((trailer) => <TrailerPlayer key={trailer.id} trailer={trailer} placement="gallery" />)}
      </div>
      <figure className="gallery-photo" aria-labelledby="creature-photo-title">
        <a className="gallery-photo-art" href="/images/gallery/four-eyed-creature.jpg" target="_blank" rel="noopener noreferrer" aria-label="Open the full creature portrait (opens in a new tab)">
          <img src="/images/gallery/four-eyed-creature.jpg" width="166" height="236" loading="lazy" alt="Pixel art of a pink four-eyed creature with bright cyan eyes against a dark purple background" />
        </a>
        <figcaption>
          <span className="eyebrow">THE PHOTO GALLERY</span>
          <h2 id="creature-photo-title">A closer look.</h2>
          <p>Small details. Strange discoveries.</p>
          <a className="trailer-game-link" href="/images/gallery/four-eyed-creature.jpg" target="_blank" rel="noopener noreferrer">View photo<span className="sr-only"> (opens in a new tab)</span></a>
        </figcaption>
      </figure>
    </section>
  );
}
