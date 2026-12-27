#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { main } from './main.ts';

const manifest = new URL('../../../package.json', import.meta.url);
const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };

// Setting the status instead of calling process.exit lets a pipe drain first.
process.exitCode = main(process.argv.slice(2), version, {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
});
