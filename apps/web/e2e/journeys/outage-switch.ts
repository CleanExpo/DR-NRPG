import { PrismaClient } from '@prisma/client';

import { localDatabase } from './isolated-env';

/** Tables a journey may ask the database to refuse, one test's rows at a time. */
const TABLES = [
  'users',
  'public_claims',
  'contact_enquiries',
  'user_preferences',
  'contractor_preferences',
  'background_jobs',
];

/**
 * Lets one test make the database refuse its own rows (UNI-4253). A row holding a marker listed in journey.outage is
 * refused, so an outage in one test never touches another.
 */
export default async function outageSwitch() {
  const db = new PrismaClient({ datasourceUrl: localDatabase() });
  const run = (sql: string) => db.$executeRawUnsafe(sql);
  try {
    // First, before anything is changed: the schema exists only in a database throwaway.mjs has checked and marked.
    await run('CREATE TABLE IF NOT EXISTS journey.outage (marker text PRIMARY KEY)');
    await run('DELETE FROM journey.outage');
    await run(`
      CREATE OR REPLACE FUNCTION journey.refuse() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM journey.outage WHERE position(marker IN to_jsonb(NEW)::text) > 0) THEN
          RAISE EXCEPTION 'journey outage';
        END IF;
        RETURN NEW;
      END $$`);
    for (const table of TABLES) {
      await run(`DROP TRIGGER IF EXISTS journey_refuse ON "${table}"`);
      await run(
        `CREATE TRIGGER journey_refuse BEFORE INSERT OR UPDATE ON "${table}" FOR EACH ROW EXECUTE FUNCTION journey.refuse()`,
      );
    }
  } finally {
    await db.$disconnect();
  }
}
