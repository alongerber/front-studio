// Offline validation by default. The write path only records measurements in Postgres.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cfg } from '../lib/config.js';
import { prepare, record } from '../lib/noa-snapshot.js';
export { prepare, record };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const flags = process.argv.slice(2);
  if (!flags.length) console.log(JSON.stringify(prepare(input), null, 2));
  else {
    if (flags.length !== 1 || flags[0] !== '--record' || cfg.environment !== 'production')
      throw new Error('Expected --record with production reporting database');
    console.log('Recorded ad rows:', await record(input));
  }
}
