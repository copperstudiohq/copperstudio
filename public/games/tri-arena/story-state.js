/** Finite campaign data shared by the simulation, interface and cinematic renderer. */
const robots = count => Array.from({ length: count }, (_, index) => index % 4 === 3 ? 'knight' : 'copper-robot');
const miners = count => Array(count).fill('miner-bot');
const encounters = [
  ['colosseum', 1, 'The captive', 'Survive the first forced fight in the Copper Colosseum.', [], robots(3)],
  ['colosseum', 3, 'The fabricator', 'Defeat Copper Tron 1000 and its arena robots.', ['copper-tron-1000'], robots(3)],
  ['colosseum', 5, 'The copper champion', 'Bring down the Copper Giant.', ['copper-giant'], robots(4)],
  ['colosseum', 10, 'The living fortress', 'Break the Copper Fortress and defeat its crew.', ['copper-fortress'], robots(4)],
  ['colosseum', 15, 'The machine yard', 'Fight through the drill creatures guarding the last gate.', [],
    [...robots(4), 'copper-drill-worm', 'copper-head-catapult', 'copper-drill-hound']],
  ['colosseum', 30, 'The final gate', 'Destroy the Copper Mega Drill. A repair drone may be your way out.', ['copper-mega-drill'], robots(4)],
  ['mine', 1, 'A cold landing', 'Survive the miners waiting at the bottom of the Drill Mine.', [],
    [...miners(8), 'copper-drill-worm', 'copper-drill-hound']],
  ['mine', 4, 'The drone nest', 'Defeat the Copper Spider Drone and clear the tunnels.', ['copper-spider-drone'], [...miners(8), 'copper-drill-worm']],
  ['mine', 6, 'The walking mine', 'Board or dismantle the Copper Mine Walker and defeat its crew.', ['copper-mine-walker'], [...miners(8), 'copper-drill-hound']],
  ['mine', 10, 'The drill line', 'Stop the mine\u2019s Copper Mega Drill and its machines.', ['copper-mega-drill'],
    [...miners(10), 'copper-drill-worm', 'copper-drill-hound']],
  ['mine', 20, 'The deepest shaft', 'Clear the last tunnel defenders before the cavern below.', [],
    [...miners(12), 'copper-drill-worm', 'copper-drill-worm', 'copper-drill-hound', 'copper-drill-hound']],
  ['mine', 50, 'The last machine', 'Defeat Mech Spider Tank Ultra and every surviving defender to escape the mine.', ['mech-spider-tank-ultra'], []],
];

export const STORY_LEVELS = Object.freeze(encounters.map(([chapter, encounterWave, name, objective, bossIds, composition], index) =>
  Object.freeze({ index, level: index + 1, chapter, chapterLevel: index % 6 + 1, chapterTotal: 6,
    arenaId: chapter === 'mine' ? 'drill-mine' : 'colosseum', encounterWave, name, objective,
    bossIds: Object.freeze(bossIds), composition: Object.freeze(composition) })));

export const STORY_COLOSSEUM_BOSSES = Object.freeze(['copper-tron-1000', 'copper-giant', 'copper-fortress', 'copper-mega-drill']);

export const STORY_SCENES = Object.freeze(Object.fromEntries([
  ['capture', 16, [
    [0, 'CAPTURED', 'Copper robots have taken you prisoner.'],
    [4, 'THE ESCORT', 'Bound and surrounded, you are marched toward the Colosseum.'],
    [8, 'NO WAY BACK', 'The gates close behind you. The copper guards order you to fight.'],
    [12, 'FIGHT FOR YOUR FREEDOM', 'Defeat every Colosseum boss. Find a way beyond these walls.'],
  ]],
  ['escape', 28, [
    [0, 'YOUR CHANCE', 'The last arena boss falls. You leap and grab a passing repair drone.'],
    [4, 'ABOVE THE WALLS', 'Its thrusters strain as it carries you out of the Colosseum.'],
    [8, 'FAR FROM THE ARENA', 'The drone flies far across the copper wasteland. You hold on.'],
    [15, 'THE DRONE PANICS', 'Its eye flashes. The extra weight overwhelms its flight controls.'],
    [18, 'THE FALL', 'Your grip slips. A deep mine shaft opens beneath you.'],
    [25, 'THE DRILL MINE', 'You hit the depths alive. The miners have already heard you land.'],
  ]],
  ['ending', 8, [
    [0, 'THE LAST MACHINE FALLS', 'Mech Spider Tank Ultra is silent. The Drill Mine is finally clear.'],
    [4, 'FREEDOM', 'No guards. No arena. You leave the copper machines behind.'],
  ]],
].map(([id, duration, entries]) => [id, Object.freeze({ id, duration,
  beats: Object.freeze(entries.map(([at, title, caption]) => Object.freeze({ at, title, caption }))) })])));

export function setStoryLevel(story, levelIndex) {
  const level = Number.isInteger(levelIndex) ? STORY_LEVELS[levelIndex] : null;
  if (!level) throw new RangeError(`Unknown Story level: ${String(levelIndex)}`);
  Object.assign(story, { levelIndex, level: level.level, chapter: level.chapter, chapterLevel: level.chapterLevel,
    chapterTotal: level.chapterTotal, levelName: level.name, objective: level.objective });
  return level;
}

export function createStoryState() {
  const story = { scene: null, elapsed: 0, duration: 0, completed: false, defeatedBosses: [] };
  setStoryLevel(story, 0);
  return story;
}

/** Resolve a caption from the same pause-safe scene clock used by the camera. */
export function storyPresentation(story) {
  if (!story) return { title: '', caption: '', chapterLabel: '', levelLabel: '', objective: '', progress: 0 };
  const scene = Object.hasOwn(STORY_SCENES, story.scene) ? STORY_SCENES[story.scene] : null;
  const elapsed = Math.max(0, Number.isFinite(story.elapsed) ? story.elapsed : 0);
  const beat = scene?.beats.findLast(entry => entry.at <= elapsed + 1e-9) ?? scene?.beats[0];
  return { title: beat?.title ?? story.levelName, caption: beat?.caption ?? story.objective,
    chapterLabel: story.chapter === 'mine' ? 'CHAPTER II // DRILL MINE' : 'CHAPTER I // COPPER COLOSSEUM',
    levelLabel: `LEVEL ${story.chapterLevel} / ${story.chapterTotal}`, objective: story.objective,
    progress: scene ? Math.min(1, elapsed / scene.duration) : story.completed ? 1 : story.levelIndex / STORY_LEVELS.length };
}
