import '../../src/loadEnv.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import prisma from '../../src/prismaClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');

const SCHEMA_PATH = path.join(BACKEND_ROOT, 'prisma', 'schema.prisma');
const MIGRATIONS_DIR = path.join(BACKEND_ROOT, 'prisma', 'migrations');
const LOCK_PATH = path.join(MIGRATIONS_DIR, 'migration_lock.toml');
const INIT_SQL_PATH = path.join(MIGRATIONS_DIR, '0000_init', 'migration.sql');
const INDEX_MIGRATION_PATH = path.join(
  MIGRATIONS_DIR,
  '20261226000001_add_18_composite_indexes',
  'migration.sql'
);
const CONCURRENTLY_SQL_PATH = path.join(
  BACKEND_ROOT,
  'prisma',
  'sql',
  'create_18_indexes_concurrently.sql'
);
const ENSURE_SCHEMA_PATH = path.join(BACKEND_ROOT, 'src', 'db', 'ensureSchema.js');
const PRISMA_CLI_PATH = path.join(BACKEND_ROOT, 'node_modules', 'prisma', 'build', 'index.js');

const EXPECTED_18_COMPOSITE_INDEXES = [
  'BookingEquipment_person_id_idx',
  'BookingEquipment_equipment_id_ended_reason_idx',
  'KioskAccessLog_method_at_idx',
  'OneTimeAccountPool_payment_method_code_status_id_idx',
  'OneTimeAccountPool_assigned_order_ref_status_idx',
  'Payment_source_ref_idx',
  'Payment_status_source_method_booking_ref_idx',
  'ProductOrder_user_id_created_at_idx',
  'ProductOrder_order_status_payment_status_payment_deadline_idx',
  'Reservation_booking_ref_idx',
  'Reservation_session_id_status_archived_at_idx',
  'Reservation_user_id_created_at_idx',
  'Reservation_status_billing_status_is_paid_idx',
  'Reservation_created_at_idx',
  'User_phone_idx',
  'User_merged_into_user_id_idx',
  'UserPass_user_id_status_expires_at_idx',
  'UserPass_status_expires_at_idx'
];

function assertUtf8NoBom(filePath) {
  const buf = fs.readFileSync(filePath);
  const hasUtf8Bom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  const hasUtf16Le = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe;
  const hasUtf16Be = buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff;
  assert.equal(hasUtf8Bom, false, `${filePath} must not contain UTF-8 BOM`);
  assert.equal(hasUtf16Le, false, `${filePath} must not be UTF-16LE`);
  assert.equal(hasUtf16Be, false, `${filePath} must not be UTF-16BE`);
  return buf.toString('utf8');
}

function runPrismaCli(args, dbUrl) {
  return spawnSync(process.execPath, [PRISMA_CLI_PATH, ...args], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: dbUrl },
    encoding: 'utf8'
  });
}

test('Round 2A-5: migration files and CONCURRENTLY script exist, are UTF-8 no BOM, and align on all 18 indexes', () => {
  for (const p of [LOCK_PATH, INIT_SQL_PATH, INDEX_MIGRATION_PATH, CONCURRENTLY_SQL_PATH]) {
    assert.ok(fs.existsSync(p), `Missing required migration artifact: ${p}`);
  }

  const lockContent = assertUtf8NoBom(LOCK_PATH);
  assert.match(lockContent, /provider\s*=\s*"postgresql"/);

  assertUtf8NoBom(INIT_SQL_PATH);
  const indexMigrationSql = assertUtf8NoBom(INDEX_MIGRATION_PATH);
  const concurrentlySql = assertUtf8NoBom(CONCURRENTLY_SQL_PATH);

  assert.equal(
    /^\s*(BEGIN|COMMIT)\b/im.test(concurrentlySql),
    false,
    'create_18_indexes_concurrently.sql must not contain BEGIN/COMMIT transactions'
  );

  const migrationMatches = [...indexMigrationSql.matchAll(/CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+"([^"]+)"/gi)].map(
    (m) => m[1]
  );
  const concurrentlyMatches = [
    ...concurrentlySql.matchAll(/CREATE\s+INDEX\s+CONCURRENTLY\s+IF\s+NOT\s+EXISTS\s+"([^"]+)"/gi)
  ].map((m) => m[1]);

  const expectedSet = new Set(EXPECTED_18_COMPOSITE_INDEXES);
  assert.equal(migrationMatches.length, 18, `Expected 18 IF NOT EXISTS indexes in migration.sql, got ${migrationMatches.length}`);
  assert.equal(
    concurrentlyMatches.length,
    18,
    `Expected 18 CONCURRENTLY IF NOT EXISTS indexes in concurrently.sql, got ${concurrentlyMatches.length}`
  );
  assert.deepEqual(new Set(migrationMatches), expectedSet);
  assert.deepEqual(new Set(concurrentlyMatches), expectedSet);
});

test('Round 2A-5: ensureSchema.js contains only trigger guard and GlobalSetting default row (no dual-track DDL)', () => {
  const ensureSrc = fs.readFileSync(ENSURE_SCHEMA_PATH, 'utf8');
  const lineCount = ensureSrc.trimEnd().split(/\r?\n/).length;
  assert.ok(lineCount < 60, `ensureSchema.js must stay slim (< 60 lines), got ${lineCount}`);

  assert.equal(/CREATE\s+TABLE/i.test(ensureSrc), false, 'ensureSchema.js must not contain CREATE TABLE DDL');
  assert.equal(/ALTER\s+TABLE/i.test(ensureSrc), false, 'ensureSchema.js must not contain ALTER TABLE DDL');
  assert.equal(/CREATE\s+(?:UNIQUE\s+)?INDEX/i.test(ensureSrc), false, 'ensureSchema.js must not contain CREATE INDEX DDL');
  assert.equal(/UPDATE\s+"GlobalSetting"/i.test(ensureSrc), false, 'ensureSchema.js must not UPDATE GlobalSetting');
  assert.equal(/DELETE\s+FROM\s+"BannedIP"/i.test(ensureSrc), false, 'ensureSchema.js must not DELETE from BannedIP');

  assert.match(ensureSrc, /GUARD_FUNCTION_SQL/);
  assert.match(ensureSrc, /DROP_GUARD_TRIGGER_SQL/);
  assert.match(ensureSrc, /CREATE_GUARD_TRIGGER_SQL/);
  assert.match(ensureSrc, /INSERT\s+INTO\s+"GlobalSetting"\s*\("id"\)\s*VALUES\s*\(1\)\s*ON\s+CONFLICT\s*\("id"\)\s*DO\s+NOTHING/i);
});

test('Round 2A-5: Prisma schema, migrations, and live _test DB have zero drift and all 18 indexes exist', async () => {
  const testDbUrl = process.env.TEST_DATABASE_URL || '';
  assert.ok(testDbUrl, 'TEST_DATABASE_URL must be set');
  const dbName = testDbUrl.split('?')[0].split('/').pop();
  assert.ok(dbName && dbName.endsWith('_test'), `TEST_DATABASE_URL DB "${dbName}" must end with _test`);

  const validateRes = runPrismaCli(['validate'], testDbUrl);
  assert.equal(validateRes.status, 0, `prisma validate failed:\n${validateRes.stdout}\n${validateRes.stderr}`);

  const statusRes = runPrismaCli(['migrate', 'status'], testDbUrl);
  assert.equal(statusRes.status, 0, `prisma migrate status failed:\n${statusRes.stdout}\n${statusRes.stderr}`);
  assert.equal(/not yet been applied|failed/i.test(`${statusRes.stdout}\n${statusRes.stderr}`), false);

  const diffRes = runPrismaCli(
    ['migrate', 'diff', '--from-url', testDbUrl, '--to-schema-datamodel', SCHEMA_PATH, '--exit-code'],
    testDbUrl
  );
  assert.equal(
    diffRes.status,
    0,
    `Prisma migrate diff detected schema drift (exit ${diffRes.status}):\n${diffRes.stdout}\n${diffRes.stderr}`
  );

  const rows = await prisma.$queryRaw`
    SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
  `;
  const existing = new Set(rows.map((r) => r.indexname));
  const missing = EXPECTED_18_COMPOSITE_INDEXES.filter((idx) => !existing.has(idx));
  assert.deepEqual(missing, [], `Missing composite indexes in pg_indexes: ${missing.join(', ')}`);
});
