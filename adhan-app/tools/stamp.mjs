// Record the SHA-256 of every released file in sw.js. Run `npm run stamp` after any change in
// public/. With --check, only report whether the record is current.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const skip = /^(sw\.js|_headers|.*LICENSE.*)$/;

const files = {};
const version = createHash('sha256');
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = `${entry.parentPath}/${entry.name}`.slice(root.length).replaceAll('\\', '/').replace(/^\/+/, '');
  if (!skip.test(path)) files[path] = '';
}
const sorted = Object.keys(files).sort();
for (const path of sorted) {
  files[path] = createHash('sha256').update(readFileSync(root + path)).digest('base64');
  version.update(`${path}\0${files[path]}\0`);
}

const block = [
  '/* build:start */',
  `const VERSION = '${version.digest('hex').slice(0, 12)}';`,
  'const FILES = {',
  ...sorted.map((path) => `  '${path}': '${files[path]}',`),
  '};',
  '/* build:end */',
].join('\n');

const old = readFileSync(`${root}sw.js`, 'utf8');
const updated = old.replace(/\/\* build:start \*\/[\s\S]*?\/\* build:end \*\//, () => block);
if (process.argv.includes('--check')) {
  if (updated !== old) {
    console.error('sw.js is out of date: run `npm run stamp`');
    process.exit(1);
  }
} else if (updated !== old) {
  writeFileSync(`${root}sw.js`, updated);
  console.log(`stamped ${sorted.length} files`);
}
