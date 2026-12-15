import { storeFromEnv, waitlistHandler } from '../lib/waitlist.mjs';

// A deployed instance must acknowledge persistent storage before confirming a signup.
const handle = waitlistHandler(storeFromEnv());
export const POST = handle;
export const DELETE = handle;
