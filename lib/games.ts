import { CloudRain, Layers, Orbit, Pickaxe, Snowflake, Swords, Trees } from "lucide-react";

export const games = [
  {
    number: "01", shortName: "Croba Planet", name: "Croba Planet", label: "Beyond the familiar", genre: "Alien exploration",
    description: [
      "Your spaceship lies broken on an alien glacier, and the only way to understand this world is to step outside. Cross windblown ice islands, swim beneath their spiked undersides, and follow blue coral and glowing plants into a deep cobalt ocean. Beyond the frozen coast, the Violet Spruce Forest offers a completely different landscape to explore.",
      "This is a first-person expedition built around curiosity and survival. Watch your suit’s warmth and integrity, plan each dive around your oxygen, and use your map to learn the way back. Sunrise, sunset and moonlight change the ocean and landscape, with the time of day preserved in your expedition save. Explore Jellyfish Spires, a deep volcanic basin of fractured stone, glowing jellies and blue-and-plum marine gardens, or swim through an overgrown alien submarine. Climb the orange coastal ledges from the waterline to a crest lookout. Young Crobonic Squid share the water with armored wildlife, Cliffwing families cross the skies, and the Crobon Whale sometimes visits the Blue Ocean. Cross sculpted snow and ice, leaving footprints as you travel. Occasional snowstorms change the Arctic landscape. Head west to explore Sulfuric Land’s broad mineral plains, erupting turquoise pools and Root-Fig gardens, where peaceful Flower Slugs shelter among the cacti. The expanded Salt Cave lies below. Compact phone controls leave more room to see the world.",
      "Cross the basalt arches of Sulfur Arch Canyon, or dive into the clear Arctic channel past hollow cobalt tube coral and kelp rooted on rocks. The Creature Gallery lets you inspect moving previews of all 18 creatures.",
    ],
    highlights: [
      { title: "Go deeper", text: "Dive through the blue ocean into the 154-metre Jellyfish Spires basin, with a lamp to light the rocks and drifting jellies." },
      { title: "Keep a field log", text: "Find three discoveries, record wildlife in your bestiary, and identify alien plants in your field guide." },
      { title: "Find your way back", text: "Reach the surface for air and recover near heat beacons. After a rescue, watch the DNA recovery drone return to your starter ship." },
    ],
    image: "/images/croba-concept-realistic.webp",
    alt: "Realistic concept art of a wrecked orange spacecraft on a fractured alien glacier beside a cobalt ocean, with blue coral beneath clear water",
    imageWidth: 1561, imageHeight: 1008,
    caption: "CROBA PLANET / CONCEPT ART",
    href: "/games/croba-planet/", color: "ice",
    features: ["Explore", "Discover", "Survive"], Icon: Snowflake,
  },
  {
    number: "02", shortName: "Rain & Copper", name: "Rain & Copper", label: "Something is growing", genre: "Island adventure",
    description: [
      "Rain falls through the birch trees, ducks wander beside the water, and a fishing hut waits on the shore. Start a named world and make this chunky, first-person island your own: gather wood, cast a line, craft new equipment, and build a little shelter. It is a place for quiet wandering — until you notice the strange pink growth spreading through the grass.",
      "The island’s friendly surface hides a much stranger adventure. Meet the living Tri infection and its creatures, discover unusual weapons and fishing-rod upgrades, and unlock portals into copper ruins and icy realms. Bring winter to Mosswake to enter the Cold Tower, where stained glass lights a library and the floors above hold challenges. Explore at your own pace, return to your saved world, or invite a second player on the same Wi-Fi.",
    ],
    highlights: [
      { title: "Make yourself at home", text: "Chop birches, collect materials, craft gear, and place planks, walls, and tables." },
      { title: "Follow the strange", text: "Learn about the island’s creatures, investigate portals, and face the dangers beyond them." },
      { title: "Come back or bring a friend", text: "Progress saves in this browser. Export a backup, or host a two-player world on the same Wi-Fi." },
    ],
    image: "/images/rain-and-copper.jpg",
    alt: "Rain and Copper concept artwork with a copper portal, a giant, and pink creatures on a green island",
    imageWidth: 1620, imageHeight: 971,
    caption: "FROM THE WORLD OF RAIN & COPPER",
    href: "https://rain-and-copper-island.davidwebstar.chatgpt.site", color: "copper",
    features: ["Craft", "Fish", "Adventure"], Icon: CloudRain,
  },
  {
    number: "03", shortName: "The Card Game", name: "Rain & Copper: The Card Game", label: "Take a seat. Keep a secret.", genre: "Creature card duel",
    description: [
      "Take a seat at an oak table in a warm wooden room, with a fireplace, red carpet, and a rival across from you. This first-person card duel brings eleven Rain and Copper creatures into a twenty-one-card deck, from the familiar Duck to the Copper Giant and the dangerous Tri.",
      "Start each round with a secret creature, draw another, then play one for its power while keeping the other hidden. Outlast your opponent or hold the stronger creature at the final reveal; the first player to three tokens wins. Play solo against the Watcher, an AI opponent, or invite a friend with a room code. Stand up to explore the room, scatter the physical cards, customize your outfit, or choose a song on the jukebox.",
    ],
    highlights: [
      { title: "Draw. Keep. Outwit.", text: "Learn eleven creature powers, protect your secret hand, and win three tokens. Even the Duck can beat the Tri at the final reveal." },
      { title: "Share the table", text: "Duel the solo AI or invite one friend online with a six-character room code. Both players need access to the game." },
      { title: "Make yourself comfortable", text: "Walk around the wooden room, choose your character’s outfit, and listen to eight songs from Rain and Copper." },
    ],
    image: "/images/rain-copper-card-room-realistic.webp",
    alt: "Realistic concept art of a warm wooden card room, with creature cards on an oak table, a glowing fireplace, lanterns, and a copper jukebox",
    imageWidth: 1561, imageHeight: 1008,
    caption: "THE CARD ROOM / CONCEPT ART",
    href: "https://wooden-room-red-carpet.davidwebstar.chatgpt.site", color: "tabletop",
    features: ["Cards", "Solo", "Online duel"], Icon: Layers,
  },
  {
    number: "04", shortName: "Rain Arena", name: "Rain Arena of Copper", label: "Aim. Cut. Survive.", genre: "Voxel arena combat",
    description: [
      "Step into the Tri Bonefields, where infected pink ground stretches between scattered bones, giant teeth, and watching eyes. This first-person voxel sword fighter brings the Tri creatures from Rain & Copper into an arena built for close combat. Aim your blade at an enemy’s body and choose horizontal or vertical cuts, then block, dash, or kick to make room for your next strike.",
      "Choose a two-chapter, twelve-fight Story, Endless Waves for upgrades between fights, Survival for continuous danger, Practice to learn an opponent, or War Mode to build red and blue armies. Fight in the Tri Bonefields, the copper Colosseum, the Drill Mine or Copper Hills, with its passing steam train and giant drill hound’s walkable interior. In 2D Worm Mode, burrow through destructible ground in one of five forms, eat pixels to heal and build your own five-wave challenge.",
      "City Destruction opens a separate first-person voxel city. Take delivery, mining and demolition jobs, drive cars and explore caves beneath the streets. Buildings and rubble break into real blocks. Pick Zombie Survival from the mode menu to explore the same city while zombies chase you. Your city career, arena records and custom worm waves save in this browser.",
    ],
    highlights: [
      { title: "Cut where you aim", text: "Place your strikes on an enemy’s body and switch between horizontal and vertical sword cuts." },
      { title: "Choose your battle", text: "Follow the Story, clear waves, survive continuous attacks, practise an opponent, or build two armies in War Mode." },
      { title: "Explore a breakable city", text: "Take jobs, save up for a car or try to survive a zombie chase. Switch to 2D Worm Mode for a different kind of destruction." },
    ],
    image: "/images/tri-arena-right-hand.webp",
    alt: "Realistic first-person concept art of a copper sword facing a pink one-eyed Tri creature with blue legs in a purple arena filled with bones and giant teeth",
    imageWidth: 1672, imageHeight: 941,
    caption: "RAIN ARENA OF COPPER / CONCEPT ART",
    href: "/games/tri-arena/", color: "arena",
    features: ["Combat", "Eight modes", "City sandbox"], Icon: Swords,
  },
  {
    number: "05", shortName: "Mosswake Creek", name: "Rain & Copper: Mosswake Creek", label: "Build. Break. Make it rain.", genre: "2D sandbox & creek defense",
    description: [
      "Return to Mosswake’s birch-lined pond, with its copper-roofed hut, dock, and wandering ducks. Paint falling copper and sand, pour flowing water, build basalt dams, and chip the landscape apart pixel by pixel. Explore fifteen connected areas with grassy banks and stretches of paved road, change the rain, and place rows of connected houses in normal and Tri variants.",
      "Enter Creek Watch as a faceless figure in a copper robe. Start at a blue campfire, build a signal tent for 7 copper, then a signal tower for 100 copper. Each day gives you 160 seconds to prepare before raids of up to 78 seconds. Hire archers and hammer-carrying builders at the tents: guards gather and deliver copper, while builder orders keep repairing and upgrading existing walls at the normal prices. Turn reinforced walls into 200-copper towers with raised archer platforms. Arrows arc under gravity, and moving targets can dodge them. Chop tall birches and sell wood at the bridge market. Survive endless raids, including infectious Tri Flyers from night 40 and Ichor Sprayers from both sides. Opus and Flyers can hurt you and knock copper loose. The completed signal tower opens a wooden dining room with a long red-clothed table and four usable copper chairs. Named saves keep your watch, builder orders and paid work; Sandbox edits last for the tab.",
    ],
    highlights: [
      { title: "Build and break", text: "Pour materials, shape the water, place scenery, and chip away individual pixels with a brush as small as one pixel." },
      { title: "After dark", text: "Control the sky, let the Tri spread, and place portals that release Tri Blobs at night." },
      { title: "Hold the creek", text: "Command builders, train archers and upgrade wall towers. Save the watch, including paid repairs and work already underway." },
    ],
    image: "/images/mosswake-creek-gameplay.webp",
    alt: "Pixel art gameplay of Mosswake Creek with a copper-roofed fishing hut, birch trees, ducks, and a pond above layers of sand and copper ore",
    imageWidth: 768, imageHeight: 396,
    caption: "MOSSWAKE CREEK / GAMEPLAY",
    href: "/games/mosswake-creek/", color: "sandbox",
    features: ["Sandbox", "Pixel physics", "Creek Watch"], Icon: Pickaxe,
  },
  {
    number: "06", shortName: "Blackroot Vale", name: "Blackroot Vale", label: "Follow the lights. Watch the road.", genre: "Dark-fantasy exploration",
    description: [
      "Lanterns glow through the windows of Thornwick, a moonlit village at the edge of an enormous evergreen forest. Step inside seven furnished houses, meet households with human and creature ancestry, and follow the forest trail to Pine Hollow Cabin and its gloved resident. Watch paired Opsing Guards arrive from South Field to inspect village houses, then return along the road. Cross the barren field to study the ruined tower, or explore the rooms and open landscapes with keyboard or touch.",
      "The Opsing Rider sometimes approaches from the tower; watch for his warning and shelter in a house. Three sword strikes send you to The Under Neath, where Blub — the son of a goblin and an orc — shares your cell. Help him escape the guards and return through the tower and Ashen Battlefield. Reunite outside and he follows your journey, stopping for meals that help him recover and give him clean village clothes. Explore the four-eyed ruler’s throne room and painted history. A manual save and autosave now preserve the adventure in this browser, including your location, doors, the Rider and Blub’s progress.",
    ],
    highlights: [
      { title: "Explore by lantern light", text: "Visit seven furnished village houses, a towering evergreen forest and the barren South Field. Landmark buttons help you find your way between hunts." },
      { title: "Escape The Under Neath", text: "Shelter from the mounted Rider, or find your way out of the cells and branching halls while avoiding the tower guards’ spears." },
      { title: "Return to your journey", text: "Follow Blub’s escape and recovery, save manually, or resume the latest local autosave when you return." },
    ],
    image: "/games/blackroot-vale/art/village.webp",
    alt: "A moonlit medieval village beside an enormous evergreen forest, with wet cobblestones, slate roofs and warm lantern-lit windows",
    imageWidth: 1536, imageHeight: 1024,
    caption: "BLACKROOT VALE / THORNWICK ARTWORK",
    href: "/games/blackroot-vale/", color: "forest",
    features: ["Explore", "Escape", "Companions"], Icon: Trees,
  },
  {
    number: "07", shortName: "Pond", name: "Pond", label: "From starlight to tiny life", genre: "Planet & evolution sandbox",
    description: [
      "Start with a sun and empty orbits, then create planets with your own stone and water colors. Visit a globe, carve basins into its surface, and let rain fill them. Place a pond and dive into a little underwater world where the next inhabitants are yours to design.",
      "Choose Carbon or Silicon creature and plant cells, then watch their descendants inherit and mutate shapes, colors and behavior. Silicon life brings crystal armor, crystalline algae and a preference for warmer habitats. Inspect articulated bodies with inherited limbs, horns, frills and back spines. Swimmers form schools, land animals travel in herds, and thirsty creatures seek water. Established small species can found five larger evolutionary lineages with their own family trees. Suitable creatures can venture onto land, find mates and lay eggs, while shore plants grow from algae into grass and trees. After three generations on isolated islands, eligible lineages can produce ocean descendants, including whale-like and mosasaur-like swimmers that form pods and give birth in the water. Follow an animal, inspect its ancestors, or compare population and inherited-trait histories across planets. Optional species-call recording keeps its audio in this browser. Pause, fast-forward or advance one second at a time. Three local save slots and downloadable backups keep your evolving system ready for another visit.",
    ],
    highlights: [
      { title: "Shape a living world", text: "Choose your sun and planets, carve terrain, place ponds, and experiment with rain, storms and changing seasons." },
      { title: "Follow generations", text: "Choose Carbon or Silicon life, then trace inherited traits through family trees. Silicon descendants can develop crystal armor and prefer warmth." },
      { title: "Keep your system", text: "Use three named save slots in this browser, or download a backup to move your world between websites and devices." },
    ],
    image: "/images/pond-gameplay.jpg",
    alt: "Gameplay of Pond showing a tan planet with a blue pond and a glowing atmosphere against a starfield",
    imageWidth: 928, imageHeight: 440,
    caption: "POND / GAMEPLAY",
    href: "/games/pond/", color: "pond",
    features: ["Planets", "Evolution", "Sandbox"], Icon: Orbit,
  },
] as const;

export type Game = (typeof games)[number];

export const mainGames = games.filter((game) => game.number === "01" || game.number === "02");
export const sideGames = games.filter((game) => game.number !== "01" && game.number !== "02");
