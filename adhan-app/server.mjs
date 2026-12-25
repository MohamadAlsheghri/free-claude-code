// A small local server that sends the same security headers as the real host (public/_headers).
// For trying the app on this computer and for the browser tests, not for production.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./public/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};
const readHeaders = (root) => readFileSync(join(root, '_headers'), 'utf8').split('\n')
  .filter((line) => /^\s+\S/.test(line))
  .map((line) => line.trim().split(/:\s(.*)/s).slice(0, 2));

export function start(port = 0, root = ROOT) {
  const headers = readHeaders(root);
  const server = createServer((request, response) => {
    for (const [name, value] of headers) response.setHeader(name, value);
    const refuse = (status) => response.writeHead(status, { 'Content-Type': 'text/plain' }).end();
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405);
    let file;
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (path === '/index.html') return response.writeHead(308, { Location: '/' }).end(); // as Cloudflare Pages does
      file = join(root, path.endsWith('/') ? `${path}index.html` : path);
      const hidden = file.slice(root.length).split(sep).some((part) => /^[._]/.test(part));
      if (!file.startsWith(root) || hidden || file.includes('\0') || !statSync(file).isFile()) return refuse(404);
    } catch {
      return refuse(404);
    }
    response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    response.setHeader('Content-Length', statSync(file).size);
    if (request.method === 'HEAD') return response.end();
    return createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await start(Number(process.env.PORT ?? 8080));
  console.log(`http://localhost:${server.address().port}`);
}
