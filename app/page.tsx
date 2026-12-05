import { Gamepad2 } from "lucide-react";
import QuartzWordmark from "@/components/quartz-wordmark";
import VisitCounter from "@/components/visit-counter";
import OctoNoseChat from "@/components/octo-nose-chat";
import SiteHeader from "@/components/site-header";
import GameCollection from "@/components/game-collection";
import { mainGames } from "@/lib/games";

export const metadata = {
  title: "Copperstudio Games — Croba Planet and Rain & Copper",
  description: "Explore the alien landscapes of Croba Planet or build a life on the Rain & Copper island. Discover five more adventures on Side Games.",
  alternates: { canonical: "/" },
  openGraph: {
    url: "/",
    title: "Copperstudio Games — Croba Planet and Rain & Copper",
    description: "Across the ice. Into the rain. Explore Croba Planet and Rain & Copper, or visit Side Games for more adventures.",
  },
};

export default function Home() {
  return (
    <>
      <a className="skip-link" href="#worlds">Skip to the games</a>
      <SiteHeader />
      <main>
        <section className="hero shell" aria-labelledby="hero-title">
          <div className="eyebrow">A LITTLE COLLECTION OF BIG ADVENTURES</div>
          <div className="hero-content">
            <h1 id="hero-title">Small games.<br /><span className="copper-text">Strange</span> worlds.</h1>
            <div className="hero-aside">
              <p>Across the ice. Into the rain.<br /> Two worlds full of strange discoveries.</p>
              <div className="hero-actions"><a className="primary-link" href="#worlds">Explore the games</a><a className="secondary-link" href="/side-games/">Explore Side Games</a></div>
            </div>
          </div>
          <div className="hero-bottom"><span>MADE TO GET A LITTLE LOST IN.</span><span><Gamepad2 size={16} aria-hidden="true" /> PLAY IN YOUR BROWSER</span></div>
          <span className="hero-crystal" aria-hidden="true"><img src="/purple-quartz-crystal.svg" width="120" height="144" alt="" /></span>
        </section>
        <section className="worlds shell" id="worlds" aria-labelledby="worlds-title">
          <div className="worlds-heading"><div><span className="eyebrow">THE COLLECTION</span><h2 id="worlds-title">Find a world that feels like you.</h2></div><p>Two worlds. All in your browser.<br /><a className="trailer-game-link" href="/side-games/">Find five more on Side Games</a></p></div>
          <GameCollection games={mainGames} />
        </section>
        <OctoNoseChat />
        <section className="play-guide shell" id="how-to-play" aria-labelledby="guide-title">
          <div className="guide-intro"><span className="eyebrow">BEFORE YOU WANDER</span><h2 id="guide-title">A small field guide.</h2><p>Pick a world. Open a new tab.<br />See where you end up.</p></div>
          <div className="guide-questions">
            <details><summary>How do I get started?<span aria-hidden="true">+</span></summary><div className="answer">Choose a game here or on <a href="/side-games/">Side Games</a> to open it in a new tab. All seven games run in your browser. Croba Planet, Rain Arena of Copper, Mosswake Creek, Blackroot Vale and Pond open directly from Copperstudio with no sign-in. The Rain &amp; Copper island and The Card Game keep their original sites and multiplayer, and may ask you to sign in with ChatGPT.</div></details>
            <details><summary>What are the controls?<span aria-hidden="true">+</span></summary><div className="answer"><p>In Croba Planet and the Rain &amp; Copper island adventure, use <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to move, the mouse or arrow keys to look, and <kbd>Space</kbd> to jump. Press <kbd>E</kbd> to interact and <kbd>Esc</kbd> to pause.</p><p>At the card table, <kbd>E</kbd> draws, <kbd>1</kbd>/<kbd>2</kbd> select cards, <kbd>R</kbd> raises or lowers your card, and <kbd>F</kbd> plays it. Press <kbd>C</kbd> to stand up or sit down.</p><p>In Rain Arena of Copper, use <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrow keys to move and the mouse or a drag to look. Left-click to attack, using <kbd>A</kbd>/<kbd>D</kbd> for horizontal cuts or holding <kbd>V</kbd> to force vertical cuts. Right-click to kick, use <kbd>E</kbd> or <kbd>K</kbd> to block, <kbd>Shift</kbd> to dash, <kbd>Space</kbd> to jump, and <kbd>Esc</kbd> to pause. In the separate 2D Worm Mode, steer with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>, the arrow keys, or hold and drag the field. Hold <kbd>Space</kbd>, <kbd>Shift</kbd>, or Boost to burrow faster and leap.</p><p>In Mosswake Creek’s Sandbox, drag or tap to paint, use <kbd>1</kbd>–<kbd>9</kbd> for tools, <kbd>B</kbd> to break pixels, <kbd>E</kbd> to erase, and <kbd>A</kbd>/<kbd>D</kbd> to pan the map. <kbd>Space</kbd> pauses. In Creek Watch, use <kbd>A</kbd>/<kbd>D</kbd>, the arrow keys, or tap the ground to walk; <kbd>E</kbd> uses a nearby station. Press <kbd>F</kbd> or use Swing to attack with an equipped weapon. At the blue signal campfire by day, use Build signal tent for 7 copper, then Build signal tower for 100 copper. Enter tower opens the dining room. Near a chair, press <kbd>E</kbd> to sit or stand. Use Leave tower room to return outside.</p><p>In Blackroot Vale, use <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrow keys to move and turn, drag to look, hold <kbd>Shift</kbd> to sprint, and press <kbd>E</kbd> near a door or Blub to interact. The Village, Forest and Field buttons jump between landmarks when a hunt is not active. Open Sound to adjust the volume or mute.</p><p>In Pond, click or tap a planet to visit it, drag to rotate the globe, and choose a terrain or pond tool from the controls. In a pond, release creature and plant cells, then zoom and pan to follow their descendants. Arrow keys move the scene cursor; <kbd>Enter</kbd> acts, <kbd>Shift</kbd> with arrows rotates or pans, <kbd>+</kbd>/<kbd>−</kbd> zooms, and <kbd>Esc</kbd> cancels the current tool.</p><p>All seven games have touch controls. The island adventure also supports standard game controllers. Each game has its own full control guide.</p></div></details>
            <details><summary>Where are my existing saves?<span aria-hidden="true">+</span></summary><div className="answer">Saves stay with the browser and website where you made them. To bring a Croba expedition here, open Saved Expeditions on the <a href="https://croba-planet-icebound.davidwebstar.chatgpt.site" target="_blank" rel="noopener noreferrer">original Croba Planet game</a>, export a JSON backup, then import it in Croba on Copperstudio. Arena records stay on the original site. Mosswake Creek’s Sandbox keeps edits in its open tab; Creek Watch has named save slots stored in this browser. Blackroot Vale keeps one manual save and one autosave in this browser. Pond has three named local save slots and backup files. To bring your Pond system here, open Backup files on the <a href="https://orbit-bloom.davidwebstar.chatgpt.site" target="_blank" rel="noopener noreferrer">original Pond game</a>, download your current system, then open the backup in Pond on Copperstudio.</div></details>
            <details><summary>Which game should I choose?<span aria-hidden="true">+</span></summary><div className="answer">Choose Croba Planet for alien wildlife, icy exploration, and deep ocean dives. Choose the Rain &amp; Copper island adventure for fishing, crafting, and strange creatures. Choose Rain &amp; Copper: The Card Game for secret hands, creature powers, and a solo or online duel across the table. Choose Rain Arena of Copper for sword combat, waves, upgrades, bosses and army battles. Choose Mosswake Creek for a pixel sandbox where you can build and break the world, plus an endless creek defense challenge. Choose Blackroot Vale for a moonlit village, a dark forest, an escape through guarded halls and a talkative goblin-orc companion. Choose Pond to build a solar system, shape planets and follow evolving creatures from water onto land.</div></details>
          </div>
        </section>
      </main>
      <footer className="site-footer shell"><a className="wordmark footer-wordmark" href="#"><img className="brand-mark" src="/copper-c.svg" width="32" height="32" alt="" aria-hidden="true" /><QuartzWordmark /></a><div className="footer-note"><p>A little curiosity goes a long way.</p><VisitCounter /></div><a className="back-top" href="#">Back to the surface</a></footer>
    </>
  );
}
