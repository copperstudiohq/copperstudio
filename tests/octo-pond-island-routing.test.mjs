import test from 'node:test';
import assert from 'node:assert/strict';
import { findMentionedGames } from '../lib/octo-understanding.mjs';
import { createOctoChat, replyAsOcto } from '../lib/octo-chat.mjs';

test('Pond island-evolution questions reach the ocean guide instead of the other island game', () => {
  const question = 'How do island animals become ocean species in Pond?';
  assert.deepEqual(findMentionedGames(question), ['pond']);
  const answer = replyAsOcto(createOctoChat(), question);
  assert.match(answer.reply, /three generations.*swimming adaptations.*Ocean species/);
});

test('explicit franchise names and cross-game comparisons retain the island adventure', () => {
  assert.deepEqual(findMentionedGames('Tell me about the Rain & Copper island'), ['island']);
  assert.deepEqual(findMentionedGames('How do I fish on the island?'), ['island']);
  assert.deepEqual(findMentionedGames('Compare Rain & Copper island with Pond'), ['island', 'pond']);
  assert.deepEqual(findMentionedGames('Pond or the island adventure?'), ['island', 'pond']);
});
