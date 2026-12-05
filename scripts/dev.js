import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const api = join(root, 'apps', 'api');
const web = join(root, 'apps', 'web');
const apiOrigin = 'http://127.0.0.1:3000';
const webOrigin = 'http://127.0.0.1:3001';
const storesPath = '/api/stores?country=UA';
const reviewSecret = process.env.WARDROBE_REVIEW_SECRET || randomUUID();
const owned = new Set();
const windows = process.platform === 'win32';
let stopping = false;
let revision;
try {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  revision = createHash('sha256').update(root).update(commit).digest('hex').slice(0, 16);
} catch {
  // Running from an exported source directory does not require Git.
}

function run(args, cwd, env = process.env) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit', detached: !windows });
  owned.add(child);
  return new Promise((resolve) => {
    child.once('error', (error) => resolve({ error }));
    child.once('exit', (code, signal) => resolve({ code, signal }));
  }).finally(() => owned.delete(child));
}

async function stopOwned() {
  if (stopping) return;
  stopping = true;
  await Promise.all([...owned].map((child) => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    if (!windows) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
      return;
    }
    return new Promise((resolve) => {
      const kill = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      kill.once('error', () => { child.kill(); resolve(); });
      kill.once('exit', resolve);
    });
  }));
}

process.once('SIGINT', () => { void stopOwned(); });
process.once('SIGTERM', () => { void stopOwned(); });

async function installIfNeeded(directory, label, packages) {
  if (packages.every((name) => existsSync(join(directory, 'node_modules', name, 'package.json')))) return;
  if (!process.env.npm_execpath) throw new Error('Run npm run dev from the project root.');
  console.log(`Installing ${label} dependencies…`);
  const result = await run([process.env.npm_execpath, 'ci', '--no-audit', '--no-fund'], directory);
  if (!stopping && result.code !== 0) throw new Error(`Could not install ${label} dependencies.`);
}

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const finish = (active) => { socket.destroy(); resolve(active); };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(1000, () => finish(false));
  });
}

async function liveApi(url) {
  const response = await fetch(url + storesPath, { signal: AbortSignal.timeout(2000) });
  return response.ok && (!revision || response.headers.get('x-wherewear-dev-revision') === revision) &&
    (await response.json()).mode === 'live';
}

async function searchPage() {
  const response = await fetch(webOrigin + '/search', { signal: AbortSignal.timeout(8000) });
  return response.ok && (await response.text()).includes('WhereWear') && await liveApi(webOrigin);
}

async function waitUntilReady(check, failure, timeout = 45000) {
  const deadline = Date.now() + timeout;
  while (!stopping && Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await delay(300);
  }
  if (!stopping) throw new Error(failure);
}

async function startSite() {
  const running = [];
  const [apiActive, webActive] = await Promise.all([portInUse(3000), portInUse(3001)]);
  const apiReady = () => liveApi(apiOrigin);
  if (apiActive) {
    await waitUntilReady(apiReady, 'Port 3000 serves a different checkout or revision. Stop that WhereWear process before starting this version.', 3500);
    console.log('Using the WhereWear API already running on port 3000.');
  } else {
    await installIfNeeded(api, 'API', ['express', 'multer', 'csv-parse', 'cheerio', '@huggingface/transformers']);
    if (stopping) return;
    running.push(run(['--watch', 'src/server.js', '--live'], api, {
      ...process.env, PORT: '3000', WARDROBE_REVIEW_SECRET: reviewSecret,
      ...(revision && { WHERE_WEAR_DEV_REVISION: revision })
    }));
  }

  if (webActive) {
    await waitUntilReady(searchPage, 'Port 3001 is occupied. Stop the server using that port and run npm run dev again.', 12000);
    console.log('Using the WhereWear site already running on port 3001.');
  } else {
    await installIfNeeded(web, 'web', ['next', 'react', 'react-dom', 'sass', 'lucide-react', '@fontsource-variable/inter',
      '@supabase/ssr', '@supabase/supabase-js', 'sharp']);
    if (stopping) return;
    running.push(run([join('node_modules', 'next', 'dist', 'bin', 'next'), 'dev', '--hostname', '127.0.0.1', '--port', '3001'],
      web, { ...process.env, WHERE_WEAR_API_ORIGIN: apiOrigin, WARDROBE_REVIEW_SECRET: reviewSecret }));
  }

  const stopped = running.length ? Promise.race(running).then(({ error, code, signal }) => {
    if (!stopping) throw new Error(error?.message ?? `A WhereWear process stopped (${signal ?? code}).`);
  }) : null;
  const ready = waitUntilReady(searchPage, 'WhereWear did not become ready. Check the API and web logs above.');
  await (stopped ? Promise.race([ready, stopped]) : ready);
  if (!stopping) console.log('WhereWear is ready at http://localhost:3001');
  if (stopped) await stopped;
}

try {
  await startSite();
} catch (error) {
  if (!stopping) {
    console.error(error.message);
    process.exitCode = 1;
  }
} finally {
  await stopOwned();
}
