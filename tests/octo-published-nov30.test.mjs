import test from 'node:test';
import assert from 'node:assert/strict';
import { createOctoChat, replyAsOcto } from '../lib/octo-chat.mjs';

const urls = {
  arena: 'https://copperstudio.nl/games/tri-arena/',
  croba: 'https://copperstudio.nl/games/croba-planet/',
  pond: 'https://copperstudio.nl/games/pond/',
  blackroot: 'https://copperstudio.nl/games/blackroot-vale/',
};

function fact(question, id, game, memory = createOctoChat()) {
  const answer = replyAsOcto(memory, question);
  assert.equal(memory.lastFact, id, question);
  assert.equal(answer.command, null, question);
  assert.equal(answer.links[0]?.href, urls[game], question);
  return answer.reply;
}

test('named Worm Mode controls reach the side-view game without requiring an arena title', () => {
  for (const question of ['Worm Mode controls', 'How do I steer in 2D Worm Mode?', 'How do I move my worm in Arena?']) {
    const answer = fact(question, 'arena-worm-controls', 'arena');
    assert.match(answer, /card in the arena mode menu.*separate side-view game/);
    assert.match(answer, /WASD or arrow keys, or hold and drag/);
    assert.match(answer, /Space, Shift or Boost.*energy regenerates when released/);
    assert.match(answer, /Escape, P or Pause.*Changing tabs pauses.*explicitly resume/);
    assert.doesNotMatch(answer, /Space to jump|right mouse to kick/);
  }
});

test('worm context supports control and save follow-ups, then explicit sword controls leave that context', () => {
  const memory = createOctoChat();
  fact('Worm Mode controls', 'arena-worm-controls', 'arena', memory);
  assert.match(fact('How do I boost?', 'arena-worm-controls', 'arena', memory), /Hold Space, Shift or Boost/);
  assert.match(fact('How do I save it?', 'arena-worm-custom-saves', 'arena', memory), /active worm runs are not saved for reload/);
  const sword = replyAsOcto(memory, 'Arena keyboard controls');
  assert.match(sword.reply, /sword combat.*Hold E or K to block, Shift to dash, Space to jump, and right mouse to kick/);
});

test('worm food and physical damage advice distinguishes edible pixels from armor and explosions', () => {
  const answer = fact('How do I heal my worm in Arena?', 'arena-worm-feeding-terrain', 'arena');
  assert.match(answer, /actual enemy, tree or rock pixels.*heal your worm/);
  assert.match(answer, /Intact armor, empty space and distant explosion kills give no food healing/);
  assert.match(answer, /visible holes.*Full Repair restores the hull.*destroyed drill cannot cut until repaired/);
  assert.match(answer, /food cannot revive a destroyed worm/);
});

test('worm terrain recovery follows active play and does not promise universal ground healing', () => {
  const answer = fact('How do tunnels recover in Worm Mode?', 'arena-worm-feeding-terrain', 'arena');
  assert.match(answer, /Removed ground returns after 10 seconds of active play/);
  assert.match(answer, /pause and upgrade choices freeze recovery/);
  assert.match(answer, /Fresh ground also heals in Easy mode/);
});

test('worm helper advice requires the real upgrade and explains the ten-helper run limit', () => {
  const answer = fact('How do I earn little worms in Worm Mode?', 'arena-worm-upgrades', 'arena');
  assert.match(answer, /pauses every 30 seconds of active play.*upgrade choice/);
  assert.match(answer, /first reward includes Mini Worm.*one helper, up to ten/);
  assert.match(answer, /Helpers follow, fight.*eat tree or rock pixels to heal and repair/);
  assert.match(answer, /Customize little worm only changes the preview.*does not award one/);
  assert.match(answer, /hidden tabs do not advance survival time.*new run resets earned helpers/);
});

test('five worm forms have physical outlines while hats and trails remain cosmetic', () => {
  const answer = fact('What forms can I choose in Worm Mode?', 'arena-worm-forms', 'arena');
  assert.match(answer, /five forms: Copper Drill Worm, normal pink earth worm, Frost Grub, Giant Centipede and Rogue Conveyor/);
  assert.match(answer, /physical pixel outline.*wounds and collision holes match/);
  assert.match(answer, /same health, movement, feeding, upgrades and cutting reach/);
  assert.match(answer, /Hats and trails are cosmetic.*Appearance choices stay on this device across retries/);
});

test('Easy worm guidance explains boss-only play and fresh-ground repair without survival rewards', () => {
  const answer = fact('How does Easy work in Worm Mode?', 'arena-worm-easy', 'arena');
  assert.match(answer, /starts at wave 3.*every upgrade maxed and ten customized little worms/);
  assert.match(answer, /no ordinary enemies, boss reinforcements or timed upgrade choices/);
  assert.match(answer, /fresh ground.*heals health and repairs missing worm pixels/);
  assert.match(answer, /Explosions, empty tunnels and recovering soil do not heal/);
  assert.match(answer, /Easy records are separate from Survival records/);
});

test('Custom Waves saves setups with the source limits rather than claiming resumable live runs', () => {
  for (const question of ['How do I save Custom Waves in Arena?', 'What happens to Worm Mode records after reload?']) {
    const answer = fact(question, 'arena-worm-custom-saves', 'arena');
    assert.match(answer, /exactly five waves from six ordinary enemy types and eight bosses/);
    assert.match(answer, /1–200 enemies, with at most 99 of one type/);
    assert.match(answer, /no timed upgrades or boss reinforcements.*wave five finishes/);
    assert.match(answer, /twenty named setups on this device.*reusing a name replaces/);
    assert.match(answer, /unsaved draft remains playable if storage is blocked/);
    assert.match(answer, /active worm runs are not saved for reload.*Retry restarts/);
  }
});

test('arena catalogue lists six choices while preserving solo War and Story checkpoint rules', () => {
  assert.match(replyAsOcto(createOctoChat(), 'Arena modes').reply,
    /six mode choices are Story, Endless Waves, Survival, Practice, War Mode and 2D Worm Mode/);
  assert.match(replyAsOcto(createOctoChat(), 'Does Arena have multiplayer?').reply, /solo arena game.*War Mode is an army sandbox/);
  assert.match(replyAsOcto(createOctoChat(), 'How does Arena Story mode work?').reply, /twelve curated fights.*Retry this fight.*checkpoint/);
});

test('Pond cell-basis guidance separates creature and plant choices and shows inherited tradeoffs', () => {
  for (const question of ['How do Carbon and Silicon differ in Pond?', 'How does crystal armor work in Pond?']) {
    const answer = fact(question, 'pond-cell-basis', 'pond');
    assert.match(answer, /First cell designer.*Carbon or Silicon under Cell basis.*Plant cell traits has a separate basis choice/);
    assert.match(answer, /basis stays inherited.*algae and grass/);
    assert.match(answer, /protects against bites but slows movement and reduces thirst on land/);
    assert.match(answer, /thickness can evolve.*15°C above the base comfort setting.*more energy in the cold/);
    assert.match(answer, /crystalline algae and sharp-bladed grass.*faster in warm habitats.*View lineage/);
  }
});

test('older Pond save questions reach the Carbon default without changing existing backup advice', () => {
  const answer = fact('Do older Pond saves become silicon?', 'pond-cell-basis', 'pond');
  assert.match(answer, /life from older saves defaults to Carbon/);
  assert.doesNotMatch(answer, /new save format|convert.*silicon|cloud save|migration required/i);
  const saves = replyAsOcto(createOctoChat(), 'How do I save and export Pond?');
  assert.match(saves.reply, /three manual Save slots.*IndexedDB.*older browser saves remain loadable/);
  assert.match(saves.reply, /Download backup and Open backup.*calls start off after reloading/);
});

test('Croba recovery drone is a post-rescue visual with persistent ship parking and unchanged systems', () => {
  const answer = fact('What does the recovery drone do in Croba?', 'croba-recovery-drone', 'croba');
  assert.match(answer, /Normal rescue still returns you.*preserves your discoveries.*then visualizes DNA sampling/);
  assert.match(answer, /parks on the starter ship’s cockpit roof.*new or loaded expeditions/);
  assert.match(answer, /does not change survival, collision, inventory or saves/);
  assert.match(answer, /active expedition time.*freezes while paused/);
});

test('Blackroot resident appearance answers do not become Octo hood replies or repeat removed anatomy', () => {
  for (const question of ['Who lives at Pine Hollow Cabin in Blackroot?', 'Why does the Pine Hollow resident wear a deep hood in Blackroot?']) {
    const answer = fact(question, 'blackroot-pine-hollow', 'blackroot');
    assert.match(answer, /deep hood and cloth face wrap beneath a crooked felt witch hat/);
    assert.match(answer, /roughly every two minutes.*outhouse door opens outward/);
    assert.doesNotMatch(answer, /auburn|braid|eyes visible|I am Octo Nose/i);
  }
  assert.match(replyAsOcto(createOctoChat(), 'Tell me about your hood').reply, /I am Octo Nose.*hood stays on/);
});

test('new guide topics retain session privacy, species-call separation and no remote commands', () => {
  const memory = createOctoChat();
  fact('Worm Mode controls', 'arena-worm-controls', 'arena', memory);
  const command = replyAsOcto(memory, 'Can you control Worm Mode for me?');
  assert.equal(command.command, null);
  assert.match(command.reply, /cannot.*control another game/);
  const privacy = replyAsOcto(memory, 'Does this chat send data or use paid AI?');
  assert.match(privacy.reply, /local pattern-matching.*no paid AI calls.*does not access your microphone/);
  assert.match(privacy.reply, /page session; reloading clears them/);
  const calls = fact('How do I record a species call in Pond?', 'pond-species-calls', 'pond', memory);
  assert.match(calls, /only that click asks your browser for microphone permission/);
  const microphone = replyAsOcto(memory, 'Does Octo listen to my microphone?');
  assert.match(microphone.reply, /does not access your microphone/);
});
