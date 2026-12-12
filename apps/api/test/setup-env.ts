import * as fs from 'fs';
import * as path from 'path';

function readTestUrl(): string | undefined {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const file = path.resolve(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return undefined;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*TEST_DATABASE_URL\s*=\s*(.*?)\s*$/);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  return undefined;
}

const url = readTestUrl();
if (!url) {
  throw new Error('Refusing to run tests: TEST_DATABASE_URL is not set.');
}

let dbName = '';
try {
  dbName = new URL(url).pathname.replace(/^\//, '');
} catch {
  throw new Error('Refusing to run tests: TEST_DATABASE_URL is not a valid URL.');
}

if (!dbName.endsWith('_test')) {
  throw new Error(
    `Refusing to run tests: database "${dbName}" does not end in _test.`,
  );
}

process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url;

process.env.AUDIT_ANCHOR_BUCKET = 'startexel-audit-anchors-test';
process.env.AUDIT_ANCHOR_LOCK_MODE = 'GOVERNANCE';
process.env.AUDIT_ANCHOR_RETENTION_DAYS = '1';
