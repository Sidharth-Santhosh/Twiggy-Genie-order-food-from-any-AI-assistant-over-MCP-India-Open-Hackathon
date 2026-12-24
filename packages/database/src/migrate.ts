import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseClient } from './client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(db: DatabaseClient): Promise<void> {
  // Support running from src/ or dist/
  const candidates = [
    path.resolve(__dirname, 'schema.sql'),
    path.resolve(__dirname, '../src/schema.sql'),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error('Could not locate schema.sql');
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await db.exec(sql);
}
