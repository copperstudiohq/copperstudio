import PhotoGallery from "@/components/photo-gallery";
import SiteHeader from "@/components/site-header";
import TrailerShowcase from "@/components/trailer-showcase";
import VisitCounter from "@/components/visit-counter";

export const metadata = {
  title: "Photos & Videos — Copperstudio Games",
  description: "Explore concept art from Croba and watch gameplay trailers from Croba Planet and Rain & Copper.",
  alternates: { canonical: "/photos-videos/" },
  openGraph: {
    url: "/photos-videos/",
    title: "Photos & Videos — Copperstudio Games",
    description: "See Croba’s caves and underwater worlds, and watch the Croba Planet and Rain & Copper gameplay trailers.",
  },
};

export default function PhotosAndVideos() {
  return (
    <>
      <a className="skip-link" href="#photos-videos">Skip to photos and videos</a>
      <SiteHeader mediaPage />
      <main className="media-page shell" id="photos-videos">
        <div className="media-heading">
          <h1>Photos &amp; <span className="copper-text">videos.</span></h1>
          <nav className="media-navigation" aria-label="On this page">
            <a className="trailer-game-link" href="#pictures">Pictures</a>
            <a className="trailer-game-link" href="#trailers">Videos</a>
          </nav>
        </div>
        <PhotoGallery />
        <TrailerShowcase />
      </main>
      <footer className="site-footer shell">
        <div className="footer-note"><p>A little curiosity goes a long way.</p><VisitCounter /></div>
        <a className="trailer-game-link" href="/#worlds">Explore the games</a>
      </footer>
    </>
  );
}
