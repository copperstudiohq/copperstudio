# Copperstudio Games

The public Copperstudio Games landing page for [copperstudio.nl](https://copperstudio.nl). Built with Next.js and exported as static HTML, CSS, JavaScript, and local images/fonts. The footer reads a shared visit counter from a small AWS service; browsing the games page needs no sign-in.

## Development and build

Use Node.js 24 (see `.nvmrc`) and npm:

```sh
npm ci
npm run dev
```

For a production build and type check:

```sh
npm run build
npm run typecheck
npm test
```

The complete deployable site is written to `out/`. To preview it, serve that directory with any local static HTTP server. Asset URLs target the domain root; the site is configured for a custom domain rather than a GitHub project subpath.

## GitHub Pages

Set the repository's **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The included workflow builds and checks pushes to `main`, uploads `out/`, and deploys through the `github-pages` environment. It can also be run manually. A failed build or type check prevents deployment. The workflow uses GitHub's automatic token and needs no repository secrets.

Configure **copperstudio.nl** as the repository's Pages custom domain before updating DNS. The exported `CNAME` records the intended domain, but GitHub ignores CNAME files for Actions deployments, so the Pages setting is required. Follow [GitHub's custom-domain DNS instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site); preserve unrelated mail and verification records. Enable **Enforce HTTPS** after GitHub provisions the certificate. `public/.nojekyll` is included in the export and artifact.

The prepared Route 53 change batch is in [`infra/route53-records.json`](infra/route53-records.json). Before applying it, verify that the selected public hosted zone is the zone delegated for `copperstudio.nl`, review the existing records, and preserve unrelated records.

## Browsing the collection

The Pictures section has separate Croba and Rain & Copper collections. Croba uses selected artwork from the Create The Croba Incident chat, stored as WebP files in `public/images/gallery/croba/`. Select an image to open its full-size copy. The Rain & Copper collection is ready for future pictures.

The main menu opens a separate **Photos & Videos** page at [`/photos-videos/`](https://copperstudio.nl/photos-videos/). It presents the original Croba Planet gameplay trailer, Rain & Copper trailer and extended one-minute Croba Planet trailer, in two columns on desktop and stacked on phones, with native playback controls. The original Croba and Rain & Copper trailers also appear beneath their game pictures on the main page. `lib/trailers.ts` supplies both placements, so each movie has one shared static URL and the accessible player IDs remain unique. The animated Croba movie remains unused and is not published on the website. The trailers are H.264/AAC MP4 files, including the extended Croba Planet trailer with its supplied Sulfur soundtrack. All use native playback and fullscreen controls. Poster images display immediately; `preload="none"` keeps the videos from downloading until visitors choose to play them. No autoplay, video service or new backend is used.

`public/trailers/` contains the spoiler-light Croba Blue Ocean cut (48.7 seconds, game version 259) and Rain & Copper cut (42 seconds, game version 355). The gameplay footage shows Croba's Arctic shallows and Blue Kelp Forest, and Rain & Copper's island ducks and the worlds beyond the portal. Both videos have `[HUMAN-MADE MUSIC]` on screen at the beginning and end. Croba uses the supplied BeepBox composition, and Rain & Copper uses the game's Night Mode song. The refresh copies the existing AAC streams. To replace a trailer, export H.264/yuv420p MP4 with AAC audio and faststart metadata, retain the credit, and replace its poster alongside the video. Verify decoding and browser playback before publishing.

The Mosswake Creek card has its own 42-second trailer directly beneath its game picture. The native MP4 and poster are in `public/trailers/mosswake-creek.mp4` and `public/trailers/mosswake-creek-poster.jpg`. It uses Rain & Copper's Day song before the final blood moon sequence, then Tri Lord's Remains as all four Creek Watch Tri types attack and the defenses collapse. The beginning and ending retain the human-made music credit. Like the other players, it has native controls, inline phone playback and `preload="none"`; opening the page does not automatically download or play the video.

The homepage features Croba Planet and the Rain & Copper island. The separate Side Games page at `/side-games/` holds The Card Game, Rain Arena of Copper, Mosswake Creek, Blackroot Vale and Pond. Shared navigation links all three areas, and `lib/games.ts` with `components/game-collection.tsx` keeps each game’s full description, artwork and play links in one place. Both game pages keep the copper and quartz identity, game jump menus, readable overviews and prominent Play links. Each game’s expandable details retain its longer description and feature highlights. The layout adapts from a two-column collection to single-column phone cards; Mosswake Creek, Blackroot Vale and Pond have wider desktop features. Secondary cover images load lazily. Octo’s chat includes keyboard guidance, a visible input limit and accessible links that announce a new tab.

## Octo Nose chat

The section below the games reuses Octo Nose's local conversation rules and original nose, Tri, and Croba dialogue from Axolotl Major, Rain & Copper, and Tri Arena. Its static portrait is rendered from Rain & Copper's `dist/octo-rounded-model.js` through the game's `createOctoNose()` model wrapper, preserving its original 16×16 pixel cloth texture on the robe and scarf. The lossless WebP is rendered at 2560×1440; the landing page loads only that image. A bundled library adds source-checked answers about all seven games, including recipes, card powers, oxygen, saves, bosses and Mosswake Creek's two modes. Local question matching tolerates common spelling mistakes and scores specific topics rather than choosing a random tip. It is a rule-based character and game guide, rather than a general-purpose language model; unsupported questions receive honest suggestions for things Octo can answer.

Octo remembers the current game through follow-up questions and small talk. If a question needs a game name, answering that clarification continues the original question. He can compare games, recommend one from stated interests and constraints, and adjust when a preference changes. He cannot inspect live game stats or control another game.

All chat replies are computed in the visitor's browser. The chat has no AI API, backend, model download, microphone, dialogue bridge, or per-message service charges. It does not change the existing visit counter's billing. Updating the original games' dialogue does not automatically update the bundled website copy.

Conversation memory lives only in the current page, with at most 24 visible messages and 300 characters per input. Remembered interests, recent fact IDs and pending clarification are bounded. Refreshing the page or choosing **Clear chat** resets the conversation, remembered name and interests. Messages are rendered as text and are never sent to a service or stored in cookies or local storage. The optional **Read aloud** setting starts off and uses only an English voice that the browser reports as local; it remains unavailable when there is no local voice. Text chat works either way.

`lib/octo-chat.mjs` coordinates conversation; `lib/octo-understanding.mjs` normalizes and matches questions; `lib/octo-knowledge.mjs` holds the curated answers and provenance; `lib/octo-advice.mjs` handles interests and comparisons. `lib/octo-dialogue.mjs` keeps the original character lines, and `components/octo-nose-chat.tsx` provides the accessible interface. `npm test` covers game routing, contextual dialogues, typo matching, input bounds, and local-only speech behavior alongside the visit counter tests.

## Shared visit counter

The footer shows total website visits since the counter launched. Each tab session counts once; refreshing that tab reads the latest total without incrementing it. This measures visits rather than unique people or completed game plays. With browser session storage disabled, each page load can count again. Automated visits and deliberate repeat requests can affect the total.

The public endpoint in `config/visits.json` is an AWS Lambda Function URL in `eu-west-1`. DynamoDB stores one aggregate number, updated atomically. The application stores no visitor IDs, cookies, IP addresses, or browsing history. Failure to load the counter shows an unavailable state while the rest of the site keeps working.

The CloudFormation generator embeds `infra/visit-counter/handler.cjs` directly. Lambda Node.js 24 supplies AWS SDK v3. Tests exercise the handler without network access. To provision or update the counter with an authenticated AWS CLI:

```sh
node infra/visit-counter/template.mjs outputs/visit-counter-template.json
aws cloudformation deploy --region eu-west-1 \
  --stack-name copperstudio-visit-counter \
  --template-file outputs/visit-counter-template.json \
  --capabilities CAPABILITY_IAM
aws cloudformation describe-stacks --region eu-west-1 \
  --stack-name copperstudio-visit-counter \
  --query 'Stacks[0].Outputs'
```

Set `config/visits.json` to the `CounterUrl` output before publishing. The URL is public and contains no credentials. Backend changes require the CloudFormation deployment; GitHub Actions deploys the static site only. The table is retained across stack deletion or replacement so routine deployments preserve the count. Lambda concurrency is limited to 2, table throughput to 20 read/write units per second, and application logs are retained for 7 days. These are small, usage-billed AWS resources; throughput limits are not a spending cap.

Local previews intentionally cannot increment the live counter because its origins are restricted to the two production domains. The public API accepts only a fixed read or +1 operation, with no client-selected counter or increment amount. CORS is browser protection rather than authentication. Avoid automatically retrying failed POSTs: an uncertain response can still represent a successful increment.

## Game access and assets

Croba Planet, **Rain Arena of Copper** (also known as Tri Arena), Mosswake Creek, Blackroot Vale and Pond run directly from this GitHub Pages site with no sign-in or game backend. Their files are served from `public/games/croba-planet/`, `public/games/tri-arena/`, `public/games/mosswake-creek/`, `public/games/blackroot-vale/`, and `public/games/pond/`. No paid service is added for these games. The landing page's existing AWS visit counter is separate and unchanged.

The Rain & Copper island and The Card Game retain their original hosted sites and multiplayer services. Their sign-in, sharing settings, saved data and multiplayer behavior stay with those sites; publishing this landing page does not grant access to them.

The Croba export preserves the original client game and uses local DM Sans and Space Grotesk variable fonts, with their OFL licenses in `assets/fonts/`. The Arena export excludes its generated `server/` Worker and substitutes a no-network `octo-dialogue-sync.js` compatibility module. Octo keeps his bundled lines and local chat; updates from the private cross-game dialogue bridge are unavailable on this static copy. The game's menu-linked model viewers remain included. Arena canonical metadata points to its Copperstudio URL.

The current Croba refresh includes the gentler 154-metre Jellyfish Spires basin, fractured stone and rounded charcoal gravel, blue-and-plum marine gardens, purple Crobon moss and an overgrown, swimmable alien submarine. Updated canyon and water lighting, detailed purple and green moss, weathered ocean boulders, smoother rock edges and climbable orange coastal aprons, finer sand and isopod surfaces, water ambience, a bundled squid chase call and a regional music track are included. The new track plays in Blue Ocean and Jellyfish Spires; Shell Field does not play this track. Local font files and their OFL licenses remain included. The audio follows the existing sound and pause controls and adds no service. Orange ledges share their rendered geometry with walking, jumping and underwater contact. Saved cliff positions retain support, and older swimmers embedded in the new rock recover sideways at their current depth. Normal movement keys remain unchanged.

Browser saves belong to their website origin. Croba expeditions on the old Site can be exported as JSON in **Saved Expeditions** and imported on Copperstudio. Neither Croba saves nor Arena records/preferences transfer automatically; the original sites keep their existing browser data.

**Blackroot Vale** is hosted at [`/games/blackroot-vale/`](https://copperstudio.nl/games/blackroot-vale/). Its complete static client includes vendored Three.js, material textures, paintings and 55 local Blub MP3 clips. The current update adds Pine Hollow Cabin and its resident, distinct household hands and door closing, and Blub’s meals and three-meal recovery. One manual save and one autosave now preserve the adventure on the same browser and origin: saves include the player, doors and gates, the Rider and Blub’s progress. Autosave runs every 8 seconds while visible and at transitions/pagehide; the newest readable slot resumes automatically. New game replaces only the autosave. There is no JSON export or cloud storage. Paired village patrols now inspect two randomly chosen houses before returning to South Field; they do not damage or capture the player or Blub. Nearby status announces the inspections. Saves retain the patrol cooldown, while loading restarts its scheduling rather than the active route. The woodland resident has detailed gloves, clothes and boots, with a deep hood and face wrap beneath a witch hat and a refined short robe. All 44 source checks pass.

**Pond** is hosted at [`/games/pond/`](https://copperstudio.nl/games/pond/) with no sign-in or backend. Create a solar system, shape and water planets, and follow evolving animals and algae from a pond onto land. Procedural 3D animal bodies and inspector close-ups show inherited proportions, extra limbs, horns, frills and back spines. Social traits produce schools and herds with shared danger warnings; thirsty land animals seek shores or inherit longer tongues and rain-catching head cups. Five established small species can found five larger lineages with separate population slots and a dedicated evolution tree. Planet-placement labels identify inner and outer orbits that cannot sustain life. Selecting a creature marks matching species, and mature grass can establish up to 15 trees per planet. Expanded world surfaces leave more room to travel; newly placed ponds are smaller, while saved ponds retain their shores. Explore land opens the part of the globe facing the camera. Local weather, inherited traits, family lineages and population history are simulated in the browser. Optional species calls record only after **Record call** requests microphone permission. Clips are limited to 4 seconds and 96 KiB each, with at most 8 recorded species per planet. Playback starts off after page reload; **Enable calls**, **Record call** or **Play call** enables it. Clips stay local and are included when manually saving or downloading a backup. Octo’s website chat never accesses the microphone. Three named save slots stay on the same browser and website; **Backup files** downloads or opens a portable `.pond.json` world. To move a world from the original Pond site, download its backup there and open it here. The static export retains the build’s content-hashed runtime files and uses relative launchers so it works under `/games/pond/`. Entry launchers select the current release; the previous runtime directories remain available for open tabs and existing version links. After opening a backup, save it to a slot to keep it on this website. The cover is an actual globe-view gameplay capture. Source updates remain manual and separate from the original hosted game.

**Rain & Copper: Mosswake Creek** is hosted directly at [`/games/mosswake-creek/`](https://copperstudio.nl/games/mosswake-creek/) with no sign-in. `public/games/mosswake-creek/` contains a static build of the original `copper-rain` game. It has no third-party runtime dependencies or network services. Sandbox edits stay in the current tab. The separate endless Creek Watch mode has named save slots stored locally in the same browser profile and game address; use **Save slots** during play and **Creek Watch saves → Load** from the main menu. The card image is an actual Sandbox gameplay capture.

The current Creek copy includes Sandbox **Day / Night / Auto** sky controls (80-second days and 36-second nights) and placeable Tri Portals that spawn creatures after dark. Both modes span fifteen areas with autumn-orange birches mixed into the groves. Paved road stretches sit level with the grassy terrain and have worn lane markings, gravel shoulders, and roadside reflectors. The asphalt glistens during rain and storms. Creek Watch starts on the lake bridge with 160-second days and raids lasting up to 78 seconds. Saves from the five-area map keep their positions relative to Mosswake Pond. Lightly textured fog runs between standing birches and fades unevenly just above their leaves. Open areas use the normal backdrop. On the final chop, the fog around the falling tree starts fading out and clears over about a second. Pink vines wrap around the trunks, spread through the canopies, and hang between the birches near both portals. Pink clumps on those birches swell twice like a heartbeat, then settle. Felling a birch brings its clumps down with it and removes the strands that connected it to other trees. Two recruiting camps sit on each bank between the tower and the portals, with a map marker for each bank's pair. Recruits shelter in their tents when Tri Opus approach and return when it is safe. Guards cost 3 copper and fill both banks evenly, with no fixed roster cap. After three total recruits, a separate training button upgrades a guard for 4 copper; veterans have greater range and double damage.

Creek Watch's Tri Opus are pink, one-eyed creatures with long blue arms that walk toward the tower and pulse against its defenses. Waves grow larger and tougher over the early nights and continue until the tower falls. Daytime pigeons drop copper when guards hunt them and return at dawn. Sandbox portals spawn limbless Tri Blobs, and Tri Opus can be placed from the Tri creature palette. Rows of three connected abandoned houses have weathered cyan siding, boarded windows and centered wooden doors. Pink vines cover the walls, roof and ground. Some clumps swell and settle slowly as if breathing, while others beat twice and rest like a heartbeat. The Tri variant uses the game’s converted palette. Both Sandbox palettes include a placeable **House Row**. The current `index.html` is a standalone bundle with embedded CSS and game modules; the separate source modules remain included for future manual updates.

From night 40 onward, two small, hunched Tri Flyers with four clawed wing-arms crawl out of each portal, then fly over defenses and dive onto soldiers. Each landing can infect one friendly guard, removing it from the army and creating a pink, hunched hostile soldier with the same movement and attacks as Tri Opus. Infected guards drop any carried copper for the player; they do not return to the friendly roster at dawn. Archers can shoot airborne flyers, including those crossing from the opposite bank; melee reaches low flyers. Ichor Sprayers now arrive from both portals on night 20 and every night from 30 onward. Both sprayers, airborne arrows, flyer flight/landing states and infections are kept in version-one named saves; legacy saves, including an already-active single sprayer, remain loadable. The [Tri Flyer model viewer](https://copperstudio.nl/games/mosswake-creek/tri-flyer.html) shows flying, crawling and landing poses using the actual game renderer.

Soldier arrows now launch upward and travel through the air under gravity. Short wooden arrows turn along their velocity and damage a creature or hunt a pigeon only on physical impact. Soldiers lead moving targets, but veterans aim more tightly and distance/flying targets increase error. Targets can move clear, and a stray arrow can hit another enemy. Arrows stick briefly in terrain; friendly soldiers are unharmed. Version-one saves retain position, velocity, remaining lifetime and aiming state. Old visual-only arrow traces expire without repeating their already-applied damage.

Hired guards automatically gather coins across the whole map during daylight, carry them back to the player, and drop them at the player’s feet for pickup. Coins enter the player’s total after delivery, not remotely. Guards budget enough time to return to their defenses before night; if a delivery cannot be completed safely, they keep the coins for the next day. Ringing the bell early recalls the guards, and the raid begins once they are back. Guard positions, carried coins, and pending recalls survive save/load, including existing save slots.

Build both forward palisades for 5 copper each to unlock the bridge market. Rowan sells a Sword and a Repair Kit; Bram sells a Copper Sword and a Copper Battle Hammer. Use E at a stall to shop, then F or Swing to attack with the equipped weapon. Purchased gear and forward defenses are stored in Watch save slots. Both vendors pay 2 copper per wood. Tall foreground birches are exclusive to Creek Watch. Press **E** or choose **Chop birch** to see the keeper pull out an axe and swing. Three chops fell the tree and yield 3–5 wood.

The keeper starts each day with 5 health. Tri Opus and crawling Flyers can deal 1 damage and knock loose up to 1 copper. A diving Flyer can knock loose up to 2 copper. Pick the coins back up after they land. The watch ends when the keeper runs out of health or the signal goes out. Existing named saves remain loadable. New saves keep health, wood, tree progress and knocked-loose coins.

All four wall positions can become wall towers. Build, reinforce and fully repair the palisade, then use **Build wall tower · 200 copper** at that wall. Each tower has 30 health and an elevated archer platform for two existing guards at their bank's outermost standing defense. Guards keep gathering and delivering copper by day, then return to their posts; arrows launch from the platform. Damaged or destroyed towers retain the upgrade and can be repaired at the usual cost. Tower tiers and health persist in version-one named saves, including compatible older slots.

The same recruiting tents offer **Hire builder · 3 copper**. Workers leave the actual tent on foot. Use **Builder orders** to type **fix walls** or choose **Repair defenses**; the order stays active each day until **stop repairs**. Walls and wall towers cost 2 copper per repair (1 with a Repair Kit); the signal costs 3. Charge once when the first health point is restored after on-site work, then finish that paid repair at 1 health per 2 seconds. Partial repairs keep their payment through stopped orders, recall, night and save/load. Full repairs clear the payment; fresh damage needs a new fee. Insufficient funds pause unpaid work, and workers resume automatically when they can afford it. Repair orders only repair existing defenses. Workers return before night. Version-one saves preserve orders and unfinished payments; older slots load with builders waiting for an order.

Builder orders also support **upgrade walls** or **auto upgrade**, with an **Upgrade walls** button. This persistent order repairs damaged defenses first, then upgrades existing walls on the builder’s bank: reinforcement costs **5 copper**, and a reinforced wall becomes a wall tower for **200 copper**. Each upgrade requires four full seconds of work at the wall, then spends its exact price and applies the next tier together. Workers wait for enough copper and return before night. Empty wall sites still need an initial build. **Stop work** or **stop upgrades** cancels further work. Named saves keep the order and an unfinished upgrade’s timer; a completed upgrade cannot charge again after loading.

Upgrade the signal tower during daylight for 100 copper. The one-time upgrade makes the tower wider and taller and unlocks an enterable, windowless dining room with wooden walls, a larger centered entrance, a long red-clothed table in front of the door and more floor space; use the tower button to enter and Leave tower room to return outside. The four chairs support sitting: approach one and press E or Sit, then press E or move to stand up. A/D, arrow keys and ground taps move inside. The outside watch pauses indoors. Named saves retain the upgrade, room location and seated chair, and existing save slots remain compatible. Bridge stalls have layered wood, cloth and copper textures, and Rowan and Bram have detailed pixel-art portraits embedded in the standalone game.

Game updates are manual. To update Mosswake Creek, take a source snapshot, run its existing `npm run bundle:local` command, then copy the complete `dist/` contents into its public directory, keeping relative module and stylesheet paths intact. Building in a temporary copy preserves the authoring project when other work is in progress. To refresh Blackroot Vale, copy its complete static dist contents, retain the vendor license and local audio, and run its source tests and static-resource checks. For Croba and Arena, exclude generated backend output and deployment metadata; retain Croba's local font declarations/assets and Arena's no-network dialogue adapter when refreshing the client files. Run the source game's relevant tests, this repository's export tests, the site build and browser smoke checks before publishing. Source projects and original hosted versions remain separate from these published copies.

The November 24 Croba refresh passed all 14 new cliff checks and 73 non-world checks across geometry, borders, protected entrances, terrain and save support. The combined selection passed 90 of 95 checks; five world-test failures reproduce against the previous published files using the same tests. They cover older oxygen/rescue, floe entry, discovery, centipede and crab-spawn expectations. All 334 syntax checks and 1,240 local resource references pass. Save formats, main controls and all six audio assets are unchanged. Arena, Mosswake and Blackroot still match their previously validated exports; the two multiplayer games keep their original sites.

Pond’s November 24 frozen snapshot passed all 52 source tests, its static build, 14 syntax checks and 33 resource checks. Both previous published revisions’ generated slots and backups, plus the real earlier browser-test backup, import successfully; legacy shores survive simulation and backup roundtrips. Renderer checks covered 576 animals and 180 trees with 182,484 finite canvas calls. Microphone success, rejection and cancellation paths use test mocks; browser QA checks the recording controls without requesting actual microphone access. Browser checks also complete Croba’s real-physics water-to-crest route and import, inspect, manually save and reload Pond’s tree/mutation fixture.

The supplied SVG logos, artwork, and responsive layout are preserved from the existing Copperstudio page. The DM Sans and DM Serif fonts are served locally; their SIL Open Font License texts are retained in `public/fonts/`.

## November 25 refresh

Pond uses the frozen `bc82a9d76a7c910cbc41b5ae81d045c3fea458a7` source and runtime `a08a7a85d679`. All 61 source tests, the static build, 14 syntax checks and 34 local resource checks pass. All three older runtimes remain available. Older generated saves and both earlier browser-test backups import and roundtrip with their terrain, trees and recorded calls intact. Renderer checks cover 360 animals and 270 trees. The game descriptions and Octo’s local guidance now explain large lineages, social groups, drinking adaptations and orbit habitability.

Croba is frozen at `e8181e1950f75626ef8b3d79e0c9de263369fad9`, including the saved 24-minute day/night cycle, revised wildlife surfaces and rendering work, and compact phone status, Tools drawer, quick slots and movement stick. Its 391-file client retains the website’s local fonts and all six unchanged audio assets. Octo’s guide describes the cycle and the new phone controls.

The site build dependency is pinned to [Next.js 16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6), with the lockfile updated. Hosting remains a static GitHub Pages export.

Croba verification is deliberately scoped: all 54 focused non-controller checks, 338 module syntax checks, two inline-script checks and 1,254 local resource references pass. The controller run has nine exact previously published failures and one mock-listener timing artifact; the latter passes with native event dispatch ordering. The earlier graphics snapshot’s full suite passed 1,463 of 1,535 checks: 65 failures reproduce older invariants, six assert superseded visual details, and one heavy integration file terminates in both old and new environments. This refresh does not claim a clean full Croba suite. Native browser checks additionally verify the compact phone HUD, Tools-to-backpack action and named expedition save/reload, plus Pond’s five-branch evolution tree, creature inspector and named save/reload with its 15 trees.


## November 28 refresh and media page

The gallery is its own page, separate from the main game collection. It retains the original 48.7-second Croba Blue Ocean cut and 42-second Rain & Copper cut, including their existing music credits. The new shared header links both pages. Native video controls, inline phone playback and `preload="none"` remain in both placements. The gallery shares the existing visit counter and its per-tab session guard; no new backend or counter resource is provisioned.

The game refresh uses these source snapshots:

| Game | Source | Included changes |
| --- | --- | --- |
| Croba Planet | v235, `e066199bdc10e831fef0c68d9288b4824b4290d9` | Cliffwings, occasional snowstorms, western Sulfuric Land and Salt Cave expansion, Crobon Whale |
| Rain Arena of Copper | v63, `e708408a00a39502fb44a481497b95898195cd00` | Five modes including Story, Copper Hills and its train, giant drill hound interior |
| Mosswake Creek | Stable local `copper-rain` snapshot | Fifteen areas, current campfire → 7-copper tent → 100-copper tower progression, woodcutting and player damage; latest published roads, forest fog and Tri growth retained |
| Blackroot Vale | v54, `5b57675d2b25c0e0fbc6bf3086292a4bb3219a3b` | Already matches the latest source |
| Pond | v52, `44829d6c7bf40bd56ab19ef6a345ea6e67ac2750`, runtime `c9c830e4a02a` | Island lineages can produce ocean descendants; previous runtime versions retained |

All 199 website tests pass. Source validation covers 207 focused Croba feature/save/weather tests, 1,115 Arena tests, 199 Mosswake tests, 44 Blackroot tests and 63 Pond tests plus its build. Static checks cover 571 JavaScript modules and eight inline scripts. Four older Pond runtimes and the previous rich browser backup import, simulate and roundtrip. The Croba number is a focused selection, not a claim that every historical source test passes. Octo's guide follows the updated rules, and explicit Pond questions retain their game context when they mention islands. The builder-return save test now derives its deadline from the expanded map's travel distance.

## November 30 refresh

This manual refresh uses immutable source commits from successful published deployments:

| Game | Source | Included changes |
| --- | --- | --- |
| Croba Planet | v239, `a76fcbd013bf207531ec080bd5e334f41810dcc4` | DNA recovery drone after rescue, continuous forest and Icy Basin borders, reanchored Cliffwing nests and subtle underwater copper flecks |
| Rain Arena of Copper | v72, `8315ceae9d0e947e58398ed44bbb3338dad22a2f` | Separate 2D Worm Mode with five forms, destructible ground, pixel feeding and repairs, helpers, cosmetics, boss-only Easy and five Custom Waves |
| Blackroot Vale | v55, `725135cc2f196bcc326a57a732669cbb0560102c` | Pine Hollow resident wears a deep hood and face wrap beneath a witch hat |
| Pond | v54, `c06c10016a088c5ada4ff7229d952c1f80749e5a`, runtime `af47fb9651ef` | Inherited Carbon/Silicon creature and plant basis, crystal armor and warm-habitat traits; old saves default to Carbon |
| Mosswake Creek | Unchanged | All 38 authoring files match the previously validated snapshot; no rebuild needed |

The website descriptions, controls and local Octo guide follow these releases. Previous Pond runtimes remain available for existing tabs and version links. Croba's bundled fonts and Arena's no-network dialogue adapter are preserved. Rain & Copper and The Card Game retain their original multiplayer sites. The separate Photos & Videos page and the original trailers remain in both their gallery and game placements; the animated Croba trailer stays unused. This refresh adds no service or scheduled updater.

Validation: all 213 website tests, the production export and TypeScript checks pass. Source checks pass for Arena's changed Worm/UI/worker selection (243), Pond (66, plus its build), and Blackroot (44). Croba's selected checks pass 83 of 92; the same nine forest/prepared-world assertions also fail against the previous published snapshot's own tests. The new border and drone checks pass. This does not claim a clean full Croba or Arena source suite. All 603 game JavaScript modules and eight inline scripts parse, and static resource/adapter checks pass. Generated saves from five previous Pond runtimes import, simulate and roundtrip as Carbon. The previous rich browser fixture was no longer available and was not retested. Native browser checks cover Worm start/controls/pause, Silicon cell release, Croba expedition startup, Blackroot's Forest landmark, updated Octo answers and the separate media page.

## December 5 Croba refresh

Croba Planet uses published v256, immutable source commit `36fc0302332ea730062aeadb7a55e522e0980a9a`. The export is copied and audited against that immutable commit without changing the source game. The export adds Root-Fig cactus gardens and peaceful Flower Slugs, including their first-garden refuge, colony movement and sulfur-worm predation. Sulfuric Land has level mineral plains around its sunken geyser pools, with border geometry grounded against the new terrain. Revised glacial surfaces, snow footprints, explorer suit/glove details, Red Fish anatomy, squid skin and seabed patrols, and Cliffwing flight are included. The bestiary now has 18 species.

Local fonts and OFL licenses, save mechanisms, original multiplayer links and all existing trailer placements remain intact. Only Croba's static client, website description and local Octo advice are refreshed. No new backend, cloud AI, dependency update or automatic updater is introduced.

Validation: all 220 website tests, production build and TypeScript checks pass. The immutable v256 source passes 28 focused Sulfur terrain, cactus and Flower Slug checks, including old-expedition cohort defaults, saved growth and settled colony homes. All 388 Croba JavaScript modules and seven inline scripts parse. All 449 exported client files match the selected source or the deliberately retained local font/style files, and every built copy matches its export. This is focused release coverage, not a clean full historical Croba suite claim.

The supplied creature photo has been removed from the Photos & Videos page and its public assets. Its original Downloads file is unchanged. The two existing trailers remain on this separate page and beside their games.

The extended Croba Planet trailer is published at `public/trailers/croba-sulfur-lands.mp4` with a JPEG poster from the open Sulfur Canyon. The 60-second, 1280 × 720, 30 fps cut contains 1,800 frames from game version 263. New shots show the eastern geothermal terraces, foaming geysers and the canyon’s orange banks and turquoise pools. Its only on-screen title is CROBA PLANET. Its soundtrack was rendered locally from the supplied `sulfur.json` at the original 150 BPM. The native 48-second BeepBox loop repeats for another 12 seconds, with a 1.5-second ending fade. The Videos section uses the shared player with `preload="none"` and inline playback.

The southern-spring shot now includes a recording-only worm-and-Cliffwing encounter at 30–37.5 seconds. It stages the existing native 100-metre worm’s connected leap pose and a native four-wing Cliffwing: the bird approaches, enters the moving mouth and folds into the throat before the worm dives. This choreography is confined to the trailer recording project; the published game AI and source are unchanged.

The refreshed video and poster URLs include content revisions so the page can load the latest assets even if a visitor previously watched an older cut. The extended trailer copies the existing stereo AAC soundtrack.

## December 6 game refresh

| Game | Source | Current website release |
| --- | --- | --- |
| Croba Planet | v263, `d7ce9d74230b47e36019bb6f41b0114e7f281739` | Sulfur Arch Canyon, clear Arctic shelves and cobalt tube coral, rock-rooted kelp, and a Creature Gallery with 18 animated previews |
| Rain Arena of Copper | v89, `0b40d8ef4a8cbd0c307ca0d8de4321b1413d0e01` | City Destruction and Zombie Survival, with city jobs, vehicle purchases, underground mining and browser saves |
| Mosswake Creek | Local authoring build | Site files match the existing offline build byte for byte |
| Blackroot Vale | v55 | Site files match the current release |
| Pond | v54, runtime `af47fb9651ef` | Current and older runtime files match the validated export |
| Rain & Copper | v355 | Original multiplayer site, with Cold Tower details in the website guide |
| The Card Game | v13 | Original multiplayer site |

Croba’s static export includes its local fonts. Arena’s static export uses the local Octo dialogue adapter and shows the updated mode count. The game descriptions and Octo guide cover the new modes, locations and controls. The gallery uses the already published gameplay cuts and picture collection.

Validation includes 220 website tests, production build and TypeScript checks, and 398 Arena City and Worm Mode checks. Croba passes 48 of 51 selected source checks. The same three kelp and Red Fish fixture assertions also fail against v262.
