import QuartzWordmark from "@/components/quartz-wordmark";

type SiteHeaderProps = {
  mediaPage?: boolean;
  sideGamesPage?: boolean;
};

export default function SiteHeader({ mediaPage = false, sideGamesPage = false }: SiteHeaderProps) {
  return (
    <header className="site-header shell">
      <a className="wordmark" href="/" aria-label="Copperstudio Games home">
        <img className="brand-mark" src="/copper-c.svg" width="32" height="32" alt="" aria-hidden="true" />
        <QuartzWordmark />
      </a>
      <nav aria-label="Main navigation">
        <a className="nav-link" href="/photos-videos/" aria-current={mediaPage ? "page" : undefined}>Photos &amp; videos</a>
        <a className="nav-link" href="/#worlds">The games</a>
        <a className="nav-link" href="/side-games/" aria-current={sideGamesPage ? "page" : undefined}>Side Games</a>
        <a className="nav-link" href="/#octo-nose">Ask Octo</a>
        <a className="nav-link" href="/#how-to-play">How to play</a>
      </nav>
    </header>
  );
}
