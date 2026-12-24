// Yerel geliştirme sunucusu: statik dosyalar + api/intent (Vercel'deki ile aynı fonksiyon).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
try { process.loadEnvFile(join(root, '.env')); } catch { /* .env isteğe bağlı */ }
const api = await import('../api/intent.js');
const port = Number(process.env.PORT ?? 3000);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const PUBLIC = /^\/(index\.html|style\.css|favicon\.svg|js\/[\w.-]+|vendor\/[\w.-]+)$/;

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/api/intent') {
    const handler = api[req.method];
    if (!handler) return res.writeHead(405).end();
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await handler(new Request(`http://${req.headers.host}${path}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    return res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
  }
  const file = path === '/' ? '/index.html' : path;
  if (!PUBLIC.test(file)) return res.writeHead(404).end('Bulunamadı');
  let data;
  try { data = await readFile(join(root, normalize(file))); }
  catch { return res.writeHead(404).end('Bulunamadı'); }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
