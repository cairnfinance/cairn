import { createHash } from 'node:crypto';

const DAY = 86400;
const json = (status, data) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

export function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email) ? email : null;
}

// Keys are separate from the earlier project's waitlist. Never put an email in a URL.
export function storeFromEnv(env = process.env, send = fetch) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url?.startsWith('https://') || !token) return null;
  const key = email => 'cairn:pilot:v1:' + createHash('sha256').update(email).digest('hex');
  async function command(args) {
    const response = await send(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('Storage unavailable');
    const { result, error } = await response.json();
    if (error || (args[0] === 'SET' ? result !== 'OK' : !Number.isInteger(result))) {
      throw new Error('Storage did not confirm the change');
    }
  }
  return {
    put: (record, ttl) => command(['SET', key(record.email), JSON.stringify(record), 'EX', ttl]),
    remove: email => command(['DEL', key(email)]),
  };
}

export function waitlistHandler(store, now = () => new Date()) {
  return async request => {
    const { method, headers } = request;
    if (!['POST', 'DELETE'].includes(method)) return json(405, { error: 'Use POST or DELETE.' });
    if (headers.has('origin') && headers.get('origin') !== new URL(request.url).origin) {
      return json(403, { error: 'Use the form on the Cairn website.' });
    }
    if (headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json(415, { error: 'Submit the form from the website.' });
    }
    let body;
    try {
      const text = await request.text();
      if (text.length > 2048) throw new Error();
      body = JSON.parse(text);
    } catch {
      return json(400, { error: 'Please try sending the form again.' });
    }
    const email = normalizeEmail(body?.email);
    if (!email) return json(400, { error: 'Enter a valid email address.' });
    if (body.website) return json(200, { ok: true });
    if (method === 'POST' && body.pilotConsent !== true) {
      return json(400, { error: 'Allow us to email you about the pilot to join.' });
    }
    if (!store) return json(503, { error: 'Signups are temporarily unavailable. Please try again later.' });
    try {
      if (method === 'DELETE') {
        await store.remove(email);
      } else {
        const betaConsent = body.betaConsent === true;
        await store.put({ email, pilotConsent: true, betaConsent, joinedAt: now().toISOString() },
          (betaConsent ? 180 : 45) * DAY);
      }
      return json(200, { ok: true });
    } catch {
      return json(503, { error: 'We could not save this change. Please try again.' });
    }
  };
}
