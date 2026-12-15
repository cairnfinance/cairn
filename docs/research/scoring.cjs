const prompts = [
  { id: 'meaning', title: 'One share' },
  { id: 'three', title: 'Three shares', quantity: true },
  { id: 'join', title: 'Joining the pilot' },
  { id: 'five', title: 'Five shares / separate check', quantity: true },
];

function scoreVisit(visit, answers = {}) {
  const results = {};
  let answered = 0;
  let skipped = 0;

  for (const { id, quantity } of prompts) {
    const { response, hint, exposure } = answers[id] ?? {};
    if (response === 'skip') {
      skipped++;
      results[id] = 'skipped';
    } else if (response === 'incorrect' || response === 'correct') {
      answered++;
      if (response === 'incorrect') results[id] = 'incorrect';
      else if (hint) results[id] = 'assisted';
      else if (quantity && exposure !== 'hidden') {
        results[id] = exposure === 'shown' ? 'shown' : 'unknown';
      } else results[id] = 'unaided';
    } else {
      results[id] = 'unasked';
    }
  }

  return {
    results, answered, skipped, unasked: prompts.length - answered - skipped,
    pending: answered + skipped === 0,
    fiveUnaidedFirstVisit: visit === 'first' && results.five === 'unaided',
  };
}

// A classic script works on file:// without a server. Node uses the same scorer.
if (typeof module !== 'undefined') module.exports = scoreVisit;
