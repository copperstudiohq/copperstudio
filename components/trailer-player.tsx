import type { Trailer } from "@/lib/trailers";

type TrailerPlayerProps = {
  trailer: Trailer;
  placement: "gallery" | "game";
};

export default function TrailerPlayer({ trailer, placement }: TrailerPlayerProps) {
  const titleId = `${placement}-${trailer.id}-trailer-title`;
  const descriptionId = `${placement}-${trailer.id}-trailer-description`;
  const inGallery = placement === "gallery";

  return (
    <figure className={inGallery ? "trailer-card" : "game-trailer"}>
      <video
        controls
        playsInline
        preload="none"
        poster={trailer.poster}
        width={trailer.width}
        height={trailer.height}
        aria-labelledby={titleId}
        aria-describedby={inGallery ? descriptionId : undefined}
      >
        <source src={trailer.video} type="video/mp4" />
        <a href={trailer.video}>Watch the {trailer.title} trailer</a>
      </video>
      {inGallery ? (
        <figcaption>
          <div className="trailer-title-row">
            <h2 id={titleId}>{trailer.title}</h2>
            <span className="trailer-duration" aria-label={`Duration ${trailer.duration}`}>{trailer.duration}</span>
          </div>
          <p id={descriptionId}>{trailer.description}</p>
          <span className="trailer-format">{trailer.format}</span>
          <a className="trailer-game-link" href={trailer.game} target="_blank" rel="noopener noreferrer">Play {trailer.title}<span className="sr-only"> (opens in a new tab)</span></a>
        </figcaption>
      ) : (
        <figcaption>
          <span id={titleId}>{trailer.title} trailer</span>
          <span>{trailer.duration}</span>
        </figcaption>
      )}
    </figure>
  );
}
