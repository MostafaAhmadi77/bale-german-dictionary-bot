// Standalone Node server for 33Bayan API (replaces Vercel). No dependencies.
import http from 'node:http';
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const apiDir = path.resolve('api');
const handlers = {};
for (const f of readdirSync(apiDir).filter((f) => f.endsWith('.js'))) {
  handlers[f.replace(/\.js$/, '')] = (await import(pathToFileURL(path.join(apiDir, f)))).default;
}

function enhance(req, res, url) {
  req.query = Object.fromEntries(url.searchParams);
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { if (!res.getHeader('content-type')) res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); return res; };
  res.send = (b) => { if (typeof b === 'object' && !Buffer.isBuffer(b)) return res.json(b); res.end(b); return res; };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/api\/([\w-]+)\/?$/);
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', '*');
  if (req.method === 'OPTIONS') return res.end();
  if (!m || !handlers[m[1]]) { res.statusCode = 404; return res.end('not found'); }
  enhance(req, res, url);
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  try { req.body = raw && (req.headers['content-type'] || '').includes('json') ? JSON.parse(raw) : raw; } catch { req.body = raw; }
  try { await handlers[m[1]](req, res); }
  catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: 'server error' }); }
}).listen(PORT, () => console.log(`33Bayan API on :${PORT}`));
