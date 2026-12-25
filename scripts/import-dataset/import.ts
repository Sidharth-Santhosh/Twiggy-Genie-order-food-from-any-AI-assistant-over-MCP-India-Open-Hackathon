import 'dotenv/config';
import path from 'node:path';
import { closeDatabase, getDatabase, importDataset } from '@twiggy/database';

async function main() {
  const db = getDatabase();
  const datasetDir = path.resolve(process.cwd(), 'data/twiggy_genie_v1');
  const res = await importDataset(db, datasetDir);
  console.log(
    `Imported dataset into PostgreSQL (${db.mode}): ${res.restaurantCount} restaurants, ${res.dishCount} dishes.`
  );
  await closeDatabase();
}

main().catch((err) => {
  console.error('Dataset import failed:', err);
  process.exit(1);
});
