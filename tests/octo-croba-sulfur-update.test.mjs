import test from 'node:test';
import assert from 'node:assert/strict';
import { createOctoChat, replyAsOcto } from '../lib/octo-chat.mjs';

function fact(question, id) {
  const memory = createOctoChat();
  const answer = replyAsOcto(memory, question);
  assert.equal(memory.lastFact, id, question);
  assert.equal(answer.command, null, question);
  assert.equal(answer.links[0]?.href, 'https://copperstudio.nl/games/croba-planet/', question);
  return answer.reply;
}

test('Sulfur Land route guidance reaches the real Shell Field arch and current flat peninsula', () => {
  const answer = fact('How do I reach the sulfur lands in Croba?', 'croba-sulfur-route');
  assert.match(answer, /Shell Field’s northern orange cliff.*shallow ramp north/);
  assert.match(answer, /sector map.*western peninsula.*level at 1\.36 metres/);
  assert.match(answer, /apart from recessed ponds and the entry ramp.*saves remain compatible/);
});

test('Sulfur geyser guidance explains warnings, the active clock and reduced motion', () => {
  const answer = fact('How do geysers work in Croba?', 'croba-sulfur-geysers');
  assert.match(answer, /Eleven shallow mineral ponds/);
  assert.match(answer, /24-second cycle.*bubbling warns before an 8\.5–11\.5 metre jet/);
  assert.match(answer, /pauses with your expedition.*reduced motion keeps short quiet jets/);
});

test('Root-Fig advice distinguishes decorative cacti from edible plants', () => {
  const answer = fact('Can I eat Root-Fig cacti in Croba?', 'croba-root-fig-cacti');
  assert.match(answer, /124 fixed Root-Fig cacti.*western peninsula/);
  assert.match(answer, /decorative and passable.*not another food source/);
});

test('Flower Slug habitat questions answer the creature rather than Octo’s sewer address', () => {
  for (const question of ['Where do Flower Slugs live in Croba?', 'Where do Flower Slugs live?']) {
    const answer = fact(question, 'croba-flower-slugs');
    assert.match(answer, /Twenty-four Flower Slugs.*Root-Fig gardens/);
    assert.match(answer, /protected refuge for slugs.*sulfur worms cannot eat them.*one grown resident can crawl/);
    assert.match(answer, /recover.*90 seconds.*preserving family and growth progress/);
    assert.doesNotMatch(answer, /My home|Axolotl Major|sewer alcove/);
  }
  assert.match(replyAsOcto(createOctoChat(), 'Octo, where do you live?').reply, /My home in Axolotl Major/);
});

test('Sulfur Worm advice explains jump priority, committed strikes and escape', () => {
  const answer = fact('How do I escape sulfur worms in Croba?', 'croba-sulfur-worms');
  assert.match(answer, /Three 100-metre adult.*Jumping there alerts them for 45 seconds/);
  assert.match(answer, /Rising sand warns for two seconds.*last sensed position/);
  assert.match(answer, /Dodge sideways, stop jumping.*end tracking after four seconds/);
  assert.match(answer, /65 suit integrity.*young worms remain harmless/);
});

test('Sulfur Maw Lizard sizes retain the distinction between body and total length', () => {
  const answer = fact('How big are Sulfur Maw Lizards in Croba?', 'croba-sulfur-lizards');
  assert.match(answer, /Ten are 50 centimetres long overall/);
  assert.match(answer, /one-metre body plus their tail, about 1\.54 metres overall/);
  assert.match(answer, /six short jointed legs, four amber eyes.*retreat from close explorers/);
});

test('current water visibility guidance preserves local waterlines and normal dive equipment', () => {
  const answer = fact('Why is Croba water murkier now?', 'croba-water-visibility');
  assert.match(answer, /shorter sightlines.*marine snow.*distant terrain fades/);
  assert.match(answer, /ponds and cave pools.*own waterlines.*dry cave air stays clear/);
  assert.match(answer, /existing dive lamp.*cyan copper flecks/);
});
