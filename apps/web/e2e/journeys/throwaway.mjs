import { PrismaClient } from '@prisma/client';

const MARK = 'NRPG journeys: throwaway database';

/**
 * The journeys load the app's tables again, so they run only on a database made for them: an empty one, which this marks
 * with a schema and a comment of its own, or one marked before. Any other is refused with nothing changed.
 *
 * @param {{ $queryRawUnsafe: (sql: string) => Promise<any>, $executeRawUnsafe: (sql: string) => Promise<any> }} db
 */
export async function throwaway(db) {
  const rows = await db.$queryRawUnsafe(
    `SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'journey'
       AND obj_description(oid, 'pg_namespace') = '${MARK}') AS marked, (SELECT count(*)::int
       FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema')) AS tables`,
  );
  if (rows[0].marked) return;
  if (rows[0].tables > 0) {
    throw new Error(
      'This database holds tables and is not the throwaway one. Use an empty database.',
    );
  }
  await db.$executeRawUnsafe('CREATE SCHEMA journey');
  await db.$executeRawUnsafe(`COMMENT ON SCHEMA journey IS '${MARK}'`);
}

if (process.argv[1]?.endsWith('throwaway.mjs')) {
  const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  try {
    await throwaway(db);
  } finally {
    await db.$disconnect();
  }
}
