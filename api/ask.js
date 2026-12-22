import data from '../public/data/assets.json' with { type: 'json' };
import { askHandler, limitFromEnv, modelFromEnv } from '../lib/ask.mjs';

// Longer than the slowest answer: two tries at the model and two counts in the store.
export const config = { maxDuration: 50 };
// Without a key, or without a store to count questions in, this answers 503 "off". It never runs without limits.
export const POST = askHandler(modelFromEnv(data.assets), limitFromEnv(), data.assets);
