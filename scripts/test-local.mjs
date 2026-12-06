/**
 * Runs the full automated test suite against a real MongoDB server on this computer.
 *   npm run test:local        (or double-click test-windows.bat)
 *
 * It starts a temporary MongoDB (the same engine the launcher uses), runs every server test
 * against it, saves the full output to test-results.txt, and removes the temporary database.
 * It does not touch the app's own data in .localdb.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test-results.txt');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

if (!fs.existsSync(path.join(ROOT, 'node_modules', 'mongodb-memory-server')) || !fs.existsSync(path.join(ROOT, 'server', 'node_modules', 'vitest'))) {
  console.error('Packages are not installed yet. Run start-windows.bat (or npm start) once first, then run this again.');
  process.exit(1);
}

const { MongoMemoryServer } = await import('mongodb-memory-server');
console.log('\nStarting a temporary MongoDB for the tests...');
const mongo = await MongoMemoryServer.create();
const uri = mongo.getUri('campus_lost_found_test');
console.log(`MongoDB ${mongo.instanceInfo?.instance?.binaryOpts?.version ?? ''} is running. Running the tests (2 to 4 minutes)...\n`);

const log = fs.createWriteStream(OUT);
log.write(`Campus Lost & Found test run, ${new Date().toString()}\nNode ${process.version}, ${process.platform}, real MongoDB at ${uri.replace(/\/\/.*@/, '//')}\n\n`);

const code = await new Promise((resolve) => {
  const child = spawn(npm, ['--prefix', 'server', 'test', '--', '--reporter=verbose'], {
    cwd: ROOT,
    env: { ...process.env, TEST_MONGO_URI: uri, FORCE_COLOR: '0' },
    shell: process.platform === 'win32',
  });
  const both = (chunk) => {
    process.stdout.write(chunk);
    log.write(chunk);
  };
  child.stdout.on('data', both);
  child.stderr.on('data', both);
  child.on('close', resolve);
});

log.end();
await mongo.stop();
console.log(`\n${code === 0 ? 'All tests passed.' : 'Some tests failed.'} Full results saved to test-results.txt`);
process.exit(code ?? 1);
