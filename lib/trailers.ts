export const trailers = [
  {
    id: "croba",
    title: "Croba Planet",
    description: "Blue oceans. Alien skies. A world waiting to be explored.",
    format: "Game footage · Human-made music",
    duration: "0:49",
    width: 1280,
    height: 720,
    video: "/trailers/croba-planet-human-music.mp4",
    poster: "/trailers/croba-planet-poster.jpg",
    game: "/games/croba-planet/",
  },
  {
    id: "rain-copper",
    title: "Rain & Copper",
    description: "A quiet island, copper hills and something stranger beyond.",
    format: "Game footage · Human-made music",
    duration: "0:42",
    width: 1280,
    height: 720,
    video: "/trailers/rain-and-copper-human-music.mp4",
    poster: "/trailers/rain-and-copper-poster.jpg",
    game: "https://rain-and-copper-island.davidwebstar.chatgpt.site",
  },
] as const;

export type Trailer = (typeof trailers)[number];
