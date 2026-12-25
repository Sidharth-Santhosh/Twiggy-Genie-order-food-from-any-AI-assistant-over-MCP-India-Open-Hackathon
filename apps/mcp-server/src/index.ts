import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { getDatabase, runMigrations } from '@twiggy/database';
import { createTwiggyMcpRouter } from '@twiggy/mcp';

const __mcpDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__mcpDir, '../../../.env') });

export async function createStandaloneMcpApp() {
  const db = getDatabase();
  await runMigrations(db);

  const app = express();
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(',') ?? '*',
      exposedHeaders: ['mcp-session-id'],
    })
  );

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'twiggy-mcp-server', db_mode: db.mode });
  });

  app.use('/mcp', createTwiggyMcpRouter(db));
  return { app, db };
}

const isMain =
  process.argv[1] &&
  /apps\/mcp-server\/(src|dist)\/index\.(ts|js)$/.test(process.argv[1].replace(/\\/g, '/'));

if (isMain || process.env.START_MCP_SERVER === 'true') {
  const port = Number(process.env.MCP_PORT || 4001);
  createStandaloneMcpApp()
    .then(({ app }) => {
      app.listen(port, () => {
        console.log(`Twiggy Remote MCP Server listening on http://localhost:${port}/mcp`);
      });
    })
    .catch((err) => {
      console.error('Failed to start MCP server:', err);
      process.exit(1);
    });
}
