// Local dev server — mimics just enough of Vercel to test the page:
//   node dev-server.js   →  http://localhost:3000
//
// Serves index.html and routes POST /api/print to the handler in api/print.js.
// Reads .env.local for RFID_API_URL / RFID_API_KEY, same as Vercel would.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Re-import the handler on every request (cache-busted) so edits to
// api/print.js take effect without restarting the server — like vercel dev.
const handlerUrl = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'api', 'print.js')).href;
async function loadHandler() {
  const mod = await import(`${handlerUrl}?v=${Date.now()}`);
  return mod.default;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

// Load .env.local if present (no dependency on dotenv).
try {
  const env = await readFile(path.join(__dirname, '.env.local'), 'utf8');
  for (const line of env.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !line.trim().startsWith('#') && !(match[1] in process.env)) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
  console.log('Loaded .env.local');
} catch {
  console.log('No .env.local found — /api/print will return mock successes.');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/print') {
    const raw = await readBody(req);
    try {
      req.body = raw ? JSON.parse(raw) : {};
    } catch {
      req.body = {};
    }

    // Minimal Vercel-style response helpers.
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (obj) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(obj));
      return res;
    };

    try {
      const handler = await loadHandler();
      await handler(req, res);
    } catch (error) {
      console.error(error);
      if (!res.writableEnded) res.status(500).json({ error: 'Internal server error.' });
    }
    return;
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    try {
      const html = await readFile(path.join(__dirname, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch {
      res.writeHead(500);
      res.end('Could not read index.html');
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
}).listen(PORT, () => {
  console.log(`Dev server running at http://localhost:${PORT}`);
});
