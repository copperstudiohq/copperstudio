import { trailers } from "@/lib/trailers";
import TrailerPlayer from "@/components/trailer-player";

export default function TrailerShowcase() {
  return (
    <section className="media-section" id="trailers" aria-labelledby="trailers-title">
      <h2 className="media-section-title" id="trailers-title">Videos</h2>
      <div className="trailer-grid">
        {trailers.map((trailer) => <TrailerPlayer key={trailer.id} trailer={trailer} placement="gallery" />)}
      </div>
    </section>
  );
}
