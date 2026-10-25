#!/usr/bin/env node
/**
 * One command to run Campus Lost & Found on your own computer (Windows, macOS, Linux).
 *
 *   npm start                 install (first time), start everything, open http://localhost:3000
 *   npm run rebuild           rebuild the website after you change its code
 *   npm run reset-demo        wipe local data and load fresh demo data
 *
 * What it does:
 *  1. Checks Node.js, installs packages the first time.
 *  2. Creates server/.env with fresh secret keys if it doesn't exist.
 *  3. Starts a local MongoDB (saved in ./.localdb), unless MONGO_URI points to your own database.
 *  4. Loads campus data and demo items on the first run.
 *  5. Builds the website (first run only) and starts the API (port 4000) and website (port 3000).
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'server');
const WEB = path.join(ROOT, 'web');
const IS_WIN = process.platform === 'win32';
const args = new Set(process.argv.slice(2));
const children = [];
let mongo = null;

const c = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = c('1');
const green = c('32');
const yellow = c('33');
const red = c('31');
const dim = c('2');

function step(msg) {
  console.log(`${green('>')} ${msg}`);
}

function fail(msg) {
  console.error(`\n${red('Could not start:')} ${msg}\n`);
  shutdown(1);
}

const needsShell = (cmd) => IS_WIN && cmd.endsWith('.cmd');

/**
 * Runs a command and waits for it without blocking this process. (Blocking here would stop the
 * local database's output from being read; on Windows the database then freezes mid-setup.)
 */
function run(cmd, cmdArgs, cwd, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, cmdArgs, { cwd, stdio: 'inherit', shell: needsShell(cmd), env: { ...process.env, ...env } });
    child.on('error', (err) => fail(`could not run "${cmd}": ${err.message}`));
    child.on('exit', (code) => {
      if (code !== 0) fail(`"${cmd} ${cmdArgs.join(' ')}" failed in ${path.relative(ROOT, cwd) || '.'}. Scroll up for the reason.`);
      resolve();
    });
  });
}

function canBind(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', (err) => resolve(err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT'));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, host);
  });
}

function answers(port, host) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host });
    const done = (v) => {
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(600, () => done(false));
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
  });
}

/**
 * Free on every address the browser might use for "localhost". On Windows, localhost often
 * means ::1 (IPv6), so another app on [::1]:3000 would otherwise catch the browser's requests.
 */
async function portFree(port) {
  if ((await answers(port, '127.0.0.1')) || (await answers(port, '::1'))) return false;
  return (await canBind(port, '0.0.0.0')) && (await canBind(port, '::'));
}

function readEnv(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}

/** A fingerprint of the website's source, so an outdated build is never served. */
function sourceStamp() {
  const h = crypto.createHash('sha256');
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else h.update(e.name).update(fs.readFileSync(p));
    }
  };
  walk(path.join(WEB, 'src'));
  for (const f of ['package.json', 'next.config.ts']) if (fs.existsSync(path.join(WEB, f))) h.update(fs.readFileSync(path.join(WEB, f)));
  return h.digest('hex');
}

function openBrowser(url) {
  if (process.env.NO_BROWSER) return;
  const cmd = IS_WIN ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const cmdArgs = IS_WIN ? ['/c', 'start', '', url] : [url];
  try {
    spawn(cmd, cmdArgs, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // no browser available: the address is printed below
  }
}

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')) return a.address;
  }
  return null;
}

async function waitFor(url, label, ms = 120000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  fail(`${label} did not start within ${Math.round(ms / 1000)} seconds. Scroll up for errors.`);
}

function startChild(name, cmd, cmdArgs, cwd, env) {
  const child = spawn(cmd, cmdArgs, { cwd, shell: needsShell(cmd), env: { ...process.env, ...env } });
  const prefix = dim(`[${name}]`);
  const pipe = (stream, out) =>
    stream.on('data', (d) => {
      for (const line of String(d).split(/\r?\n/)) if (line.trim()) out.write(`${prefix} ${line}\n`);
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(red(`\n${name} stopped unexpectedly (exit code ${code}). Stopping everything.`));
      shutdown(1);
    }
  });
  children.push(child);
  return child;
}

let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode != null) continue;
    if (IS_WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  if (mongo) await mongo.stop({ doCleanup: false, force: false }).catch(() => {});
  process.exit(code);
}
process.on('SIGINT', () => {
  console.log('\nStopping Campus Lost & Found...');
  shutdown(0);
});
process.on('SIGTERM', () => shutdown(0));

// ---------------------------------------------------------------------------

async function main() {
  console.log(bold('\nCampus Lost & Found\n'));

  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) fail(`Node.js 20 or newer is needed (you have ${process.versions.node}). Install the LTS version from https://nodejs.org`);

  // 1. Packages
  const npm = IS_WIN ? 'npm.cmd' : 'npm';
  for (const [dir, label] of [
    [ROOT, 'launcher'],
    [SERVER, 'API server'],
    [WEB, 'website'],
  ]) {
    // Install on the first run, and again whenever package.json or the lockfile changed.
    const lock = ['package-lock.json', 'package.json']
      .filter((f) => fs.existsSync(path.join(dir, f)))
      .map((f) => fs.readFileSync(path.join(dir, f)))
      .reduce((h, b) => h.update(b), crypto.createHash('sha256'))
      .digest('hex');
    const stampFile = path.join(dir, 'node_modules', '.install-stamp');
    const have = fs.existsSync(path.join(dir, 'node_modules'));
    if (!have || !fs.existsSync(stampFile) || fs.readFileSync(stampFile, 'utf8') !== lock) {
      step(have ? `Updating packages for the ${label}...` : `Installing packages for the ${label} (first run only, takes a few minutes)...`);
      await run(npm, ['install', '--no-audit', '--no-fund'], dir);
      fs.writeFileSync(stampFile, lock);
    }
  }

  // 2. Settings file with fresh secrets
  const envFile = path.join(SERVER, '.env');
  if (!fs.existsSync(envFile)) {
    step('Creating server/.env with new secret keys...');
    let text = fs.readFileSync(path.join(SERVER, '.env.example'), 'utf8');
    text = text
      .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${crypto.randomBytes(32).toString('hex')}`)
      .replace(/^ENCRYPTION_KEY=.*$/m, `ENCRYPTION_KEY=${crypto.randomBytes(32).toString('base64')}`)
      .replace(/^MONGO_URI=.*$/m, '# MONGO_URI=  (leave commented out to use the built-in local database, or paste a MongoDB Atlas URI)');
    fs.writeFileSync(envFile, text);
  }
  const fileEnv = readEnv(envFile);

  if (!(await portFree(4000))) {
    fail('Port 4000 is already in use, maybe by an earlier copy of this app that is still running. Close that window (or restart the computer) and try again.');
  }
  // The website uses 3000, or the next free port if another app (a React or Vite project) has it.
  let webPort = 3000;
  while (!(await portFree(webPort)) && webPort < 3010) webPort += 1;
  if (webPort !== 3000) step(`Port 3000 is used by another program, so the website will run on port ${webPort}.`);

  // 3. Database
  let mongoUri = process.env.MONGO_URI || fileEnv.MONGO_URI;
  if (!mongoUri) {
    step('Starting the local database (first run downloads MongoDB, about 100 MB)...');
    const dbPath = path.join(ROOT, '.localdb');
    fs.mkdirSync(dbPath, { recursive: true });
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    let port = 27018;
    while (!(await portFree(port))) port += 1;
    try {
      mongo = await MongoMemoryServer.create({ instance: { dbPath, port, storageEngine: 'wiredTiger' } });
    } catch (err) {
      fail(`the local database could not start: ${err.message}\nYou can instead put a MongoDB Atlas connection string in server/.env as MONGO_URI=...`);
    }
    mongoUri = mongo.getUri('campus_lost_found');
  } else {
    step('Using the database in MONGO_URI.');
  }
  const appEnv = { MONGO_URI: mongoUri, NODE_ENV: 'development', WEB_ORIGIN: `http://localhost:${webPort}` };

  // 4. Demo data on first run
  const marker = path.join(ROOT, mongo ? '.local-seeded' : '.remote-seeded');
  if (args.has('--reset-demo') || !fs.existsSync(marker)) {
    step('Loading campus places, offices, item types and demo accounts...');
    await run(process.execPath, ['src/seed.js'], SERVER, appEnv);
    step('Loading demo items and 90 days of history...');
    await run(process.execPath, ['src/scripts/seed-demo.js', '--reset'], SERVER, { ...appEnv, VISION_CLIP: 'off' });
    fs.writeFileSync(marker, new Date().toISOString());
  }

  // 5. Website build: first run, or whenever the website's code changed (e.g. a newer copy unzipped over this one)
  const built = fs.existsSync(path.join(WEB, '.next', 'BUILD_ID'));
  const stampFile = path.join(WEB, '.next', 'source-stamp');
  const stamp = sourceStamp();
  const stale = built && (!fs.existsSync(stampFile) || fs.readFileSync(stampFile, 'utf8') !== stamp);
  if (args.has('--rebuild') || !built || stale) {
    step(built ? 'The website code changed, rebuilding it (about a minute)...' : 'Building the website (first run only, about a minute)...');
    await run(npm, ['run', 'build'], WEB);
    fs.writeFileSync(stampFile, stamp);
  }

  // 6. Start
  step('Starting the API and the website...');
  startChild('api', process.execPath, ['src/index.js'], SERVER, appEnv);
  await waitFor('http://127.0.0.1:4000/api/health', 'The API');
  startChild('web', npm, ['run', 'start', '--', '-p', String(webPort), '-H', '0.0.0.0'], WEB, { API_URL: 'http://127.0.0.1:4000' });
  await waitFor(`http://127.0.0.1:${webPort}/`, 'The website');
  // Make sure it's really this app answering, not another program on the same port.
  try {
    const r = await fetch(`http://127.0.0.1:${webPort}/api/health`);
    if (!r.ok || !(await r.json()).ok) throw new Error('unexpected answer');
  } catch {
    fail(`Something else is answering on port ${webPort}. Close other development servers and try again.`);
  }

  const lan = lanAddress();
  console.log(`
${bold(green('Campus Lost & Found is running.'))}

  Open:            ${bold(`http://localhost:${webPort}`)}
${lan ? `  On your phone:   http://${lan}:${webPort}  ${dim('(same Wi-Fi; Take photo opens the phone camera app)')}\n` : ''}
  Sign in with any of these. The 6-digit code appears on screen in this local version:
    student@demo.edu    finder (reported the demo items)
    owner@demo.edu      owner (try claiming an item)
    officer@demo.edu    security officer (Central Library Security Office)
    admin@demo.edu      admin (reports, campus setup)

  ${yellow('Keep this window open.')} Press Ctrl+C to stop.
`);
  openBrowser(`http://localhost:${webPort}`);
}

main().catch((err) => fail(err.stack || err.message));
