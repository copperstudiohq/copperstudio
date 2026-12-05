import { Gamepad2 } from "lucide-react";
import GameCollection from "@/components/game-collection";
import SiteHeader from "@/components/site-header";
import VisitCounter from "@/components/visit-counter";
import { sideGames } from "@/lib/games";

export const metadata = {
  title: "Side Games — Copperstudio Games",
  description: "Play The Card Game, Rain Arena of Copper, Mosswake Creek, Blackroot Vale and Pond. Five more browser games from Copperstudio.",
  alternates: { canonical: "/side-games/" },
  openGraph: {
    url: "/side-games/",
    title: "Side Games — Copperstudio Games",
    description: "Card duels, arena battles, creek defense, forest adventures and evolving worlds. Explore five side games from Copperstudio.",
  },
};

export default function SideGames() {
  return (
    <>
      <a className="skip-link" href="#worlds">Skip to the side games</a>
      <SiteHeader sideGamesPage />
      <main>
        <section className="hero shell" aria-labelledby="hero-title">
          <div className="eyebrow">MORE FROM COPPERSTUDIO</div>
          <div className="hero-content">
            <h1 id="hero-title">Side <span className="copper-text">games.</span></h1>
            <div className="hero-aside">
              <p>Take a seat. Enter the arena.<br /> Defend the creek, follow a forest trail,<br /> or grow a living world.</p>
              <div className="hero-actions"><a className="primary-link" href="#worlds">Explore side games</a><a className="secondary-link" href="/#worlds">Back to main games</a></div>
            </div>
          </div>
          <div className="hero-bottom"><span>FIVE MORE WAYS TO GET LOST.</span><span><Gamepad2 size={16} aria-hidden="true" /> PLAY IN YOUR BROWSER</span></div>
        </section>
        <section className="worlds shell" id="worlds" aria-labelledby="worlds-title">
          <div className="worlds-heading"><div><span className="eyebrow">THE SIDE COLLECTION</span><h2 id="worlds-title">Find your next game.</h2></div><p>Five games. All in your browser.<br /><a className="trailer-game-link" href="/#octo-nose">Ask Octo for a hint</a></p></div>
          <GameCollection games={sideGames} />
        </section>
      </main>
      <footer className="site-footer shell">
        <div className="footer-note"><p>A little curiosity goes a long way.</p><VisitCounter /></div>
        <a className="trailer-game-link" href="/#worlds">Back to the main games</a>
      </footer>
    </>
  );
}
