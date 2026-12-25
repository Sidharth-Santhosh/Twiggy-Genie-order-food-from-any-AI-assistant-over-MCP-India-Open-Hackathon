import 'dotenv/config';
import { closeDatabase, getDatabase, runMigrations } from '@twiggy/database';

async function main() {
  const db = getDatabase();
  await runMigrations(db);
  console.log(`Database migrations applied successfully (mode=${db.mode}).`);
  await closeDatabase();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
