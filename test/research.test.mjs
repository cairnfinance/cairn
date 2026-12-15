import test from 'node:test';
import assert from 'node:assert/strict';
import scoreVisit from '../docs/research/scoring.cjs';

// Synthetic responses only. These cases are not study observations.
const calculated = { response: 'correct', exposure: 'hidden' };

test('opening a sheet or marking exposure alone leaves the study pending', () => {
  for (const answers of [undefined, { three: { exposure: 'shown' }, five: { hint: true } }]) {
    const score = scoreVisit('first', answers);
    assert.equal(score.pending, true);
    assert.equal(score.answered, 0);
    assert.equal(score.skipped, 0);
    assert.equal(score.unasked, 4);
    assert.equal(score.fiveUnaidedFirstVisit, false);
  }
});

test('an interrupted visit distinguishes a wrong answer, a skip and an unasked prompt', () => {
  const score = scoreVisit('first', {
    meaning: { response: 'correct' },
    three: { response: 'incorrect', exposure: 'shown' },
    join: { response: 'skip' },
  });
  assert.deepEqual(score.results, {
    meaning: 'unaided', three: 'incorrect', join: 'skipped', five: 'unasked',
  });
  assert.equal(score.answered, 2);
  assert.equal(score.skipped, 1);
  assert.equal(score.unasked, 1);
  assert.equal(score.fiveUnaidedFirstVisit, false);
});

test('a declined question is recorded even if no one answered a prompt', () => {
  const score = scoreVisit('first', { five: { response: 'skip', hint: true } });
  assert.equal(score.pending, false);
  assert.equal(score.answered, 0);
  assert.equal(score.skipped, 1);
  assert.equal(score.results.five, 'skipped');
  assert.equal(score.fiveUnaidedFirstVisit, false);
});

test('a correct five-share answer after a hint cannot count as unaided', () => {
  const score = scoreVisit('first', {
    three: calculated,
    five: { ...calculated, hint: true },
  });
  assert.equal(score.results.three, 'unaided');
  assert.equal(score.results.five, 'assisted');
  assert.equal(score.fiveUnaidedFirstVisit, false);
});

test('visible and unrecorded answers do not establish independent calculation', () => {
  for (const exposure of ['shown', '', undefined]) {
    const score = scoreVisit('first', { five: { response: 'correct', exposure } });
    assert.equal(score.answered, 1);
    assert.equal(score.fiveUnaidedFirstVisit, false);
  }
});

test('the separate five-share check can succeed even if three shares were shown or skipped', () => {
  for (const three of [{ response: 'correct', exposure: 'shown' }, { response: 'skip' }]) {
    const score = scoreVisit('first', { three, five: calculated });
    assert.notEqual(score.results.three, 'unaided');
    assert.equal(score.fiveUnaidedFirstVisit, true);
  }
});

test('returning and unclassified visits keep their answers outside the first-visit target', () => {
  for (const visit of ['repeat', '', undefined]) {
    const score = scoreVisit(visit, { five: calculated });
    assert.equal(score.results.five, 'unaided');
    assert.equal(score.fiveUnaidedFirstVisit, false);
  }
});
