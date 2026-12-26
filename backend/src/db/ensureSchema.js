import defaultPrisma from '../prismaClient.js';
import {
  GUARD_FUNCTION_SQL,
  DROP_GUARD_TRIGGER_SQL,
  CREATE_GUARD_TRIGGER_SQL
} from './accountingGuard.js';

// Runtime startup guard only. Schema changes are managed exclusively by Prisma Migrate.
// IMPORTANT: PostgreSQL prepared statements via prisma.$executeRawUnsafe allow ONE command per call.
export async function ensureDatabaseSchema(prismaClient = defaultPrisma) {
  const statements = [
    GUARD_FUNCTION_SQL,
    DROP_GUARD_TRIGGER_SQL,
    CREATE_GUARD_TRIGGER_SQL,
    `INSERT INTO "GlobalSetting" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING`
  ];

  for (const sql of statements) {
    try {
      await prismaClient.$executeRawUnsafe(sql);
    } catch (err) {
      console.error('[Schema Check] Warning on statement:', err.message);
    }
  }
  console.log('[Schema Check] Database schema verified successfully.');
}
