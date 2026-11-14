/*
 * Boot helper for Umami on Railway. Installed as /app/scripts/railway-admin.mjs so it
 * loads Umami's own Prisma client and adapter exactly like scripts/check-db.js does.
 *
 *   node scripts/railway-admin.mjs wait-db      wait until Postgres answers (cold start)
 *   node scripts/railway-admin.mjs admin        replace the seeded admin/umami password
 *   node scripts/railway-admin.mjs --self-test  build-time check (no database needed)
 *
 * Umami's first migration seeds the user "admin" with the password "umami". Before the
 * server starts, this script replaces that password with UMAMI_ADMIN_PASSWORD (generated
 * at deploy), so the default login never works on a public domain.
 *
 * Deploy-form values never stop the boot: an unusable UMAMI_ADMIN_PASSWORD keeps the
 * stored password, or, if the default password would stay, locks the admin login with a
 * marker no password matches, and the log says how to fix it.
 */
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const BCRYPT_PATH = '/opt/railway/bcryptjs/index.js';
// Seeded by prisma/migrations/01_init (src/lib/password.ts: SYSTEM_USER_ID / SYSTEM_USER_PASSWORD_HASH).
const SYSTEM_USER_ID = '41e2b680-648e-4b09-bcd7-3e2b10c06264';
const SEEDED_HASH = '$2b$10$BUli0c.muyCW1ErNJc3jL.vFRFtFJWrT8/GcR4A.sUdCznaXiqFXa';
const SEEDED_PASSWORD = 'umami';
const LOCK_PREFIX = '!railway-locked!'; // not a bcrypt hash: no password matches it
const SALT_ROUNDS = 10; // src/lib/password.ts
const BCRYPT_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const PASSWORD_MIN = 8; // Umami's own minimum (api/me/password)
const PASSWORD_MAX_BYTES = 72; // bcrypt ignores everything after 72 bytes
const DB_WAIT_SECONDS = 600;
const ADMIN_ATTEMPTS = 5;

const log = (msg) => console.log(`[railway-umami] ${msg}`);
const warn = (msg) => console.log(`[railway-umami] WARNING: ${msg}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadBcrypt() {
  const mod = await import(BCRYPT_PATH);
  const bcrypt = mod.default ?? mod;
  if (typeof bcrypt.hashSync !== 'function' || typeof bcrypt.compareSync !== 'function') {
    throw new Error(`bcryptjs at ${BCRYPT_PATH} has no hashSync/compareSync`);
  }
  return bcrypt;
}

function createClient() {
  const url = new URL(process.env.DATABASE_URL);
  const adapter = new PrismaPg({ connectionString: url.toString() }, { schema: url.searchParams.get('schema') });
  return new PrismaClient({ adapter });
}

function parseBool(raw, fallback, name) {
  const value = String(raw ?? '').trim().toLowerCase();
  if (value === '') return fallback;
  if (['true', '1', 'yes', 'on'].includes(value)) return true;
  if (['false', '0', 'no', 'off'].includes(value)) return false;
  warn(`${name}='${raw}' is not true/false; using ${fallback}`);
  return fallback;
}

function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) return `shorter than ${PASSWORD_MIN} characters`;
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) return `longer than ${PASSWORD_MAX_BYTES} bytes`;
  if (password === SEEDED_PASSWORD) return 'the public default';
  return null;
}

function matches(bcrypt, password, stored) {
  return BCRYPT_PATTERN.test(stored) && bcrypt.compareSync(password, stored);
}

export function decide(bcrypt, stored, password, sync) {
  const isSeeded = stored === SEEDED_HASH || matches(bcrypt, SEEDED_PASSWORD, stored);
  const isLocked = stored.startsWith(LOCK_PREFIX);
  if (!isSeeded && !isLocked && !sync) {
    if (typeof password === 'string' && matches(bcrypt, password, stored)) {
      return { action: 'keep', reason: 'the admin password matches UMAMI_ADMIN_PASSWORD' };
    }
    return { action: 'keep', reason: 'the admin password was changed in Umami and is kept (set UMAMI_ADMIN_PASSWORD_SYNC=true to apply UMAMI_ADMIN_PASSWORD)' };
  }
  const problem = passwordProblem(password);
  if (problem === null) {
    if (matches(bcrypt, password, stored)) return { action: 'keep', reason: 'the admin password already matches UMAMI_ADMIN_PASSWORD' };
    return { action: 'set', hash: bcrypt.hashSync(password, SALT_ROUNDS), reason: 'admin password set from UMAMI_ADMIN_PASSWORD' };
  }
  const fix = 'Set UMAMI_ADMIN_PASSWORD to 8-72 characters on the Umami service and redeploy.';
  if (isSeeded) {
    return { action: 'set', hash: LOCK_PREFIX + randomBytes(16).toString('hex'), warn: true,
      reason: `UMAMI_ADMIN_PASSWORD is ${problem}. The admin login is LOCKED (the default admin/umami is disabled). ${fix}` };
  }
  if (isLocked) return { action: 'keep', warn: true, reason: `UMAMI_ADMIN_PASSWORD is ${problem}; the admin login stays LOCKED. ${fix}` };
  return { action: 'keep', warn: true, reason: `UMAMI_ADMIN_PASSWORD is ${problem}; keeping the stored admin password. ${fix}` };
}

async function applyAdmin(bcrypt) {
  const prisma = createClient();
  try {
    const user = await prisma.user.findUnique({ where: { id: SYSTEM_USER_ID }, select: { username: true, password: true, deletedAt: true } });
    if (!user || user.deletedAt) {
      log('the seeded admin account does not exist (deleted); nothing to change');
      return;
    }
    const sync = parseBool(process.env.UMAMI_ADMIN_PASSWORD_SYNC, false, 'UMAMI_ADMIN_PASSWORD_SYNC');
    const result = decide(bcrypt, user.password, process.env.UMAMI_ADMIN_PASSWORD, sync);
    if (result.action === 'set') {
      await prisma.user.update({ where: { id: SYSTEM_USER_ID }, data: { password: result.hash } });
    }
    (result.warn ? warn : log)(`${result.reason} (user "${user.username}")`);
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

async function admin() {
  const bcrypt = await loadBcrypt();
  for (let attempt = 1; ; attempt++) {
    try {
      await applyAdmin(bcrypt);
      return;
    } catch (error) {
      if (attempt >= ADMIN_ATTEMPTS) throw new Error(`could not check the admin password: ${error.message}`);
      warn(`admin password check failed (${error.message}); retrying`);
      await sleep(5000);
    }
  }
}

async function waitForDb() {
  const deadline = Date.now() + DB_WAIT_SECONDS * 1000;
  let lastError = '';
  let lastLog = 0;
  while (Date.now() < deadline) {
    const prisma = createClient();
    try {
      await prisma.$queryRaw`SELECT 1`;
      log('Postgres is ready');
      return;
    } catch (error) {
      lastError = String(error.message).split('\n').pop();
    } finally {
      await prisma.$disconnect().catch(() => {});
    }
    if (Date.now() - lastLog > 30000) {
      log(`waiting for Postgres (${lastError})`);
      lastLog = Date.now();
    }
    await sleep(3000);
  }
  warn(`Postgres did not answer within ${DB_WAIT_SECONDS} s (${lastError}); continuing`);
}

async function selfTest() {
  const bcrypt = await loadBcrypt();
  if (!bcrypt.compareSync(SEEDED_PASSWORD, SEEDED_HASH)) throw new Error('seeded hash check failed');
  const set = decide(bcrypt, SEEDED_HASH, 'a-good-password', false);
  if (set.action !== 'set' || !bcrypt.compareSync('a-good-password', set.hash)) throw new Error('rotation failed');
  const lock = decide(bcrypt, SEEDED_HASH, 'short', false);
  if (lock.action !== 'set' || !lock.hash.startsWith(LOCK_PREFIX) || lock.hash.length > 60
    || bcrypt.compareSync('', lock.hash) || bcrypt.compareSync(SEEDED_PASSWORD, lock.hash)) throw new Error('lock failed');
  if (decide(bcrypt, lock.hash, 'a-good-password', false).action !== 'set') throw new Error('unlock failed');
  if (decide(bcrypt, set.hash, 'other-password', false).action !== 'keep') throw new Error('UI-managed password overwritten');
  if (decide(bcrypt, set.hash, 'other-password', true).action !== 'set') throw new Error('sync failed');
  if (decide(bcrypt, set.hash, 'x', true).action !== 'keep') throw new Error('invalid sync value replaced a password');
  if (typeof PrismaClient !== 'function' || typeof PrismaPg !== 'function') throw new Error('Prisma client not found');
  console.log('railway-umami admin helper works (bcryptjs, Prisma client, password rules)');
}

const command = process.argv[2];
const run = command === '--self-test' ? selfTest : command === 'wait-db' ? waitForDb : command === 'admin' ? admin : null;
if (!run) {
  console.error('usage: railway-admin.mjs wait-db | admin | --self-test');
  process.exit(2);
}
run().catch((error) => {
  console.error(`[railway-umami] ERROR: ${error.message}`);
  process.exit(1);
});
