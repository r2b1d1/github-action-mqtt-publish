// ncc ends its bundle with a blank line; keep a single final newline
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'dist/index.js';
writeFileSync(file, readFileSync(file, 'utf8').replace(/\n+$/, '\n'));
