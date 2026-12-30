import test from 'node:test';
import assert from 'node:assert/strict';
import { createTable } from '../js/table.js';
import { getLegalBids } from '../js/engine.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function randomSouthMove(game) {
  if (game.phase === 'bidding') {
    const bid = pick(getLegalBids(game).slice(0, 4));
    return bid.type === 'PASS' ? { actionType: 'pass' } : { actionType: 'bid', ...bid };
  }
  if (game.phase === 'call_partner') {
    return { actionType: 'call_partner', card: pick(['AS', 'AH', 'KD', 'QC']) };
  }
  return { actionType: 'play_card', card: pick(game.legalCards) };
}

test('500 rounds finish legally, with consistent scoring', () => {
  const table = createTable();
  let view = table.load();
  for (let round = 0; round < 500; round++) {
    let steps = 0;
    while (view.game.phase !== 'round_over') {
      assert.ok(++steps < 500, 'round did not finish');
      view = view.game.isSouthTurn
        ? table.playHumanAction(randomSouthMove(view.game))
        : table.playAiTurn();
    }
    const s = view.game.summary;
    assert.equal(s.declarerTricks + s.defenderTricks, s.tricksPlayed);
    assert.equal(s.declarerWon, s.declarerTricks >= s.targetTricks);
    assert.notEqual(s.declarerWon, s.defenderTricks >= s.defenderTarget);
    const before = { ...view.scores };
    view = table.newRound();
    assert.deepEqual(view.scores, before);
  }
});

test('the human view never contains another hand', () => {
  const table = createTable();
  const view = table.load();
  const { hands } = table.exportMatch().game;
  const text = JSON.stringify(view);
  for (const seat of ['West', 'North', 'East']) {
    for (const card of hands[seat]) assert.ok(!text.includes(`"${card}"`));
  }
});
