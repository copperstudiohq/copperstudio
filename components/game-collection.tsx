import { Gamepad2 } from "lucide-react";
import MosswakeTrailer from "@/components/mosswake-trailer";
import TrailerPlayer from "@/components/trailer-player";
import { trailers } from "@/lib/trailers";
import type { Game } from "@/lib/games";

export default function GameCollection({ games }: { games: readonly Game[] }) {
  return (
    <>
      <nav className="game-jump-nav" aria-label="Jump to a game">{games.map((game) => <a key={game.number} href={"#game-" + game.number}>{game.shortName}</a>)}</nav>
      <div className="game-grid">
        {games.map(({ Icon, ...game }) => {
          const local = game.href.startsWith("/");
          const trailer = trailers.find((item) => item.game === game.href);
          const artwork = (
            <a className="game-art" href={game.href} target="_blank" rel="noopener noreferrer" aria-label={"Open " + game.name + " (opens in a new tab)"}>
              <img src={game.image} alt={game.alt} width={game.imageWidth} height={game.imageHeight} loading={game.number === "01" ? "eager" : "lazy"} fetchPriority={game.number === "01" ? "high" : "auto"} />
              <span className="art-label"><Icon size={16} aria-hidden="true" />{game.label}</span>
              <span className="art-caption">{game.caption}</span>
            </a>
          );
          return (
            <article className={"game-card " + game.color + (game.color === "sandbox" || game.color === "forest" || game.color === "pond" ? " game-featured" : "")} id={"game-" + game.number} key={game.name} aria-labelledby={"game-title-" + game.number}>
              {game.number === "05" || trailer ? <div className="game-media">{artwork}{trailer ? <TrailerPlayer trailer={trailer} placement="game" /> : <MosswakeTrailer />}</div> : artwork}
              <div className="game-info">
                <div className="game-category"><span>{game.genre}</span><span className="game-host">{local ? "Plays here" : "Original site"}</span></div>
                <h3 className="copper-text" id={"game-title-" + game.number}>{game.name}</h3>
                <div className="game-tags" aria-label={game.name + " themes"}>{game.features.map((feature) => <span key={feature}>{feature}</span>)}</div>
                <p className="game-overview">{game.description[0]}</p>
                <div className="game-footer"><a className="play-link" href={game.href} target="_blank" rel="noopener noreferrer" aria-label={"Play " + game.name + " (opens in a new tab)"}><Gamepad2 size={18} aria-hidden="true" />Play {game.shortName}</a><p className="game-access">{local ? "No sign-in needed." : "May ask you to sign in with ChatGPT."}<span>Opens in a new tab</span></p></div>
                <details className="game-details">
                  <summary aria-label={"More about this game: " + game.name}><span>More about this game</span><span className="details-mark" aria-hidden="true">+</span></summary>
                  <div className="game-description">
                    {game.description.slice(1).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                    <ul className="game-highlights" aria-label={game.name + " highlights"}>
                      {game.highlights.map((highlight) => <li key={highlight.title}><strong>{highlight.title}</strong><span>{highlight.text}</span></li>)}
                    </ul>
                  </div>
                </details>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
