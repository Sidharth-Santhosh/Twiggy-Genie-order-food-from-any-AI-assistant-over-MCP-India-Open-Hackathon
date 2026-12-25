import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { getDatabase, importDataset, runMigrations } from '@twiggy/database';
import { createTwiggyMcpRouter } from '@twiggy/mcp';
import { errorHandler } from './middleware.js';
import { createApiRouter } from './routes.js';

const __apiDir = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__apiDir, '../../..');
dotenv.config({ path: path.join(REPO_ROOT, '.env') });

export async function createApiApp(options?: { skipAutoSeed?: boolean }) {
  const db = getDatabase();
  await runMigrations(db);

  if (!options?.skipAutoSeed) {
    const countRes = await db.query<{ count: string | number }>(
      'SELECT COUNT(*) AS count FROM restaurants'
    );
    if (Number(countRes.rows[0]?.count ?? 0) === 0) {
      const candidates = [
        path.resolve(process.cwd(), 'data/twiggy_genie_v1'),
        path.resolve(REPO_ROOT, 'data/twiggy_genie_v1'),
      ];
      const datasetDir = candidates.find((p) => fs.existsSync(p));
      if (!datasetDir) {
        throw new Error(`Dataset directory not found in ${candidates.join(' or ')}`);
      }
      const seeded = await importDataset(db, datasetDir);
      console.log(
        `Auto-seeded dataset (${db.mode}): ${seeded.restaurantCount} restaurants, ${seeded.dishCount} dishes.`
      );
    }
  }

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(',') ?? '*',
      credentials: true,
      exposedHeaders: ['mcp-session-id'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', limiter);

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'twiggy-commerce-api',
      db_mode: db.mode,
      groq_configured: Boolean(process.env.GROQ_API_KEY?.trim()),
    });
  });

  app.use('/api', createApiRouter(db));
  app.use('/mcp', createTwiggyMcpRouter(db));

  app.use(errorHandler);

  return { app, db };
}

const isMain =
  process.argv[1] && /apps\/api\/(src|dist)\/index\.(ts|js)$/.test(process.argv[1].replace(/\\/g, '/'));

if (isMain || process.env.START_API_SERVER === 'true') {
  const port = Number(process.env.PORT || 4000);
  createApiApp()
    .then(({ app }) => {
      app.listen(port, () => {
        console.log(`Twiggy Commerce API + MCP listening on http://localhost:${port}`);
        console.log(`  REST API: http://localhost:${port}/api`);
        console.log(`  MCP Endpoint: http://localhost:${port}/mcp`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Twiggy API:', err);
      process.exit(1);
    });
}
