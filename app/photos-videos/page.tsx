import SiteHeader from "@/components/site-header";
import TrailerShowcase from "@/components/trailer-showcase";
import VisitCounter from "@/components/visit-counter";

export const metadata = {
  title: "Photos & Videos — Copperstudio Games",
  description: "Watch the Croba Planet and Rain & Copper gameplay trailers and explore the Copperstudio photo gallery.",
  alternates: { canonical: "/photos-videos/" },
  openGraph: {
    url: "/photos-videos/",
    title: "Photos & Videos — Copperstudio Games",
    description: "Croba Planet and Rain & Copper trailers, with a closer look at the photo gallery.",
  },
};

export default function PhotosAndVideos() {
  return (
    <>
      <a className="skip-link" href="#photos-videos">Skip to photos and videos</a>
      <SiteHeader mediaPage />
      <main>
        <TrailerShowcase />
      </main>
      <footer className="site-footer shell">
        <div className="footer-note"><p>A little curiosity goes a long way.</p><VisitCounter /></div>
        <a className="trailer-game-link" href="/#worlds">Explore the games</a>
      </footer>
    </>
  );
}
