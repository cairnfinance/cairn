import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { EFFORT, MODEL, askHandler, modelFromEnv, rules, shape } from './lib/ask.mjs';
import { waitlistHandler } from './lib/waitlist.mjs';

const types = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8',
};
// Only plain names inside public/ with a known type: no dot files, no "..", nothing encoded.
function publicFile(path) {
  const name = path.endsWith('/') ? path + 'index.html' : path;
  const ext = /^(?:\/[\w-]+)+(?:\.[\w-]+)*\.([a-z0-9]+)$/.exec(name)?.[1];
  return types[ext] && ['public' + name, types[ext]];
}

// Only for this preview: without an API key, the Claude Code program installed on this computer answers. The website never does this.
// On Windows an npm install puts a .cmd file on the PATH, which Node cannot start without a shell. The real program sits next to it.
function claudeCode(assets) {
  const names = process.platform === 'win32' ? ['claude.exe', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe'] : ['claude'];
  const program = process.env.PATH.split(delimiter).flatMap(dir => names.map(name => join(dir, name))).find(existsSync);
  if (!program) return null;
  const args = ['-p', '--model', MODEL, '--effort', EFFORT, '--system-prompt', rules(assets), '--json-schema', JSON.stringify(shape(assets)),
    '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--safe-mode', '--restricted', '--no-session-persistence'];
  // What a Claude Code session leaves behind for its children would change or block this one.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('CLAUDE')));
  return async prompt => {
    const running = promisify(execFile)(program, args, { env, cwd: tmpdir(), timeout: 60000, windowsHide: true });
    running.child.stdin.on('error', () => {}).end(prompt); // it may stop before it has read everything
    const { stdout } = await running.catch(() => ({ stdout: '{}' }));
    // With "verbose" in somebody's settings this is a list of events, and the answer is the last one.
    const { structured_output } = [].concat(JSON.parse(stdout)).at(-1);
    if (!structured_output) throw new Error('Claude Code gave no answer. Run "claude" in a terminal to see if it works.');
    return structured_output;
  };
}

// Reads the assets again for every question, like every other file here. Nobody else can reach this server, so there is no limit.
async function ask(request) {
  const { assets } = JSON.parse(await readFile(new URL('public/data/assets.json', import.meta.url)));
  return askHandler(modelFromEnv(assets) ?? claudeCode(assets), async () => {}, assets)(request);
}

// The preview is loopback-only. It never opens the production database.
// `local` mints on the private network that contracts/scripts/play-network.mjs starts, instead of the public test network.
export function previewServer({ local = false } = {}) {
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
      const handle = { '/api/waitlist': api, '/api/ask': ask }[url.pathname];
      if (handle) {
        if (!['POST', 'DELETE'].includes(req.method)) return end(405, 'Method not allowed');
        let bytes = 0;
        const body = [];
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > (handle === ask ? 65536 : 4096)) return end(413, 'Too large');
          body.push(chunk);
        }
        const response = await handle(new Request(url, {
          method: req.method, headers: req.headers, body: Buffer.concat(body),
        }));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) return end(405, 'Method not allowed');
      const file = publicFile(url.pathname);
      if (local && url.pathname === '/data/network.json') file[0] = 'contracts/.local/network.json';
      const data = file && await readFile(new URL(file[0], import.meta.url)).catch(() => null);
      if (!data) return end(404, 'Not found');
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
  previewServer({ local: process.argv[2] === 'local' }).listen(port, '127.0.0.1', () => {
    console.log('Preview at http://127.0.0.1:' + port + '/ (temporary in-memory signups only)');
  });
}
