import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { waitlistHandler } from './lib/waitlist.mjs';

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/site.css', ['site.css', 'text/css; charset=utf-8']],
  ['/site.js', ['site.js', 'text/javascript; charset=utf-8']],
  ['/waitlist.js', ['waitlist.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/motion.js', ['motion.js', 'text/javascript; charset=utf-8']],
  ['/hand.js', ['hand.js', 'text/javascript; charset=utf-8']],
  ...['turn-1', 'turn-2', 'turn-3', 'turn-4', 'compact-1', 'compact-2'].map(
    id => ['/media/' + id + '.webp', ['media/' + id + '.webp', 'image/webp']]),
  ['/media/hand.webp', ['media/hand.webp', 'image/webp']],
  ['/fonts/intertight.woff2', ['fonts/intertight.woff2', 'font/woff2']],
  ['/fonts/jetbrainsmono.woff2', ['fonts/jetbrainsmono.woff2', 'font/woff2']],
  ['/examples.js', ['examples.js', 'text/javascript; charset=utf-8']],
  ['/img/sky.webp', ['img/sky.webp', 'image/webp']],
  ['/img/og.png', ['img/og.png', 'image/png']],
]);

// The preview is loopback-only. It never opens the production database.
export function previewServer() {
  const records = new Map();
  const api = waitlistHandler({
    put: (record, ttl) => {
      const id = record.email;
      const row = { record, until: Date.now() + ttl * 1000 };
      records.set(id, row);
    },
    remove: id => records.delete(id),
  });
  const cleanup = setInterval(() => {
    for (const [id, row] of records) if (row.until <= Date.now()) records.delete(id);
  }, 60000).unref();

  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    const end = (status, msg) => { res.writeHead(status); res.end(msg); };
    if (req.headers.host !== host) return end(403, 'Invalid host');
    try {
      const url = new URL(req.url, 'http://' + host);
      if (url.pathname === '/api/waitlist') {
        if (!['POST', 'DELETE'].includes(req.method)) return end(405, 'Method not allowed');
        let bytes = 0;
        const body = [];
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 4096) return end(413, 'Too large');
          body.push(chunk);
        }
        const response = await api(new Request(url, {
          method: req.method, headers: req.headers, body: Buffer.concat(body),
        }));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) return end(405, 'Method not allowed');
      const file = files.get(url.pathname);
      if (!file) return end(404, 'Not found');
      const data = await readFile(new URL('public/' + file[0], import.meta.url));
      res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      end(400, 'Bad request');
    }
  });
  server.on('close', () => { clearInterval(cleanup); records.clear(); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3193);
  previewServer().listen(port, '127.0.0.1', () => {
    console.log('Preview at http://127.0.0.1:' + port + '/ (temporary in-memory signups only)');
  });
}
