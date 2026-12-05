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
    </section>
  );
}
