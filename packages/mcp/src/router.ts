import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import { authenticateBearerToken, CommerceError } from '@twiggy/commerce';
import type { DatabaseClient } from '@twiggy/database';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { createTwiggyMcpServer } from './tools.js';

interface ActiveSession {
  userId: string;
  transport: StreamableHTTPServerTransport;
  createdAt: number;
}

export function createTwiggyMcpRouter(db: DatabaseClient): Router {
  const router = express.Router();
  const sessions = new Map<string, ActiveSession>();

  // Ensure JSON body parsing for MCP POST requests even if mounted standalone
  router.use(express.json({ limit: '1mb' }));

  async function authenticateRequest(req: Request, res: Response) {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: Missing Authorization Bearer token.' },
        id: null,
      });
      return null;
    }
    try {
      return await authenticateBearerToken(db, authHeader);
    } catch (err) {
      const msg = err instanceof CommerceError ? err.message : 'Unauthorized';
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: msg },
        id: null,
      });
      return null;
    }
  }

  router.post('/', async (req: Request, res: Response) => {
    const auth = await authenticateRequest(req, res);
    if (!auth) return;

    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    try {
      if (sessionId) {
        const existing = sessions.get(sessionId);
        if (!existing) {
          res.status(404).json({
            jsonrpc: '2.0',
            error: { code: -32000, message: 'MCP session not found or expired.' },
            id: null,
          });
          return;
        }
        if (existing.userId !== auth.user.id) {
          res.status(403).json({
            jsonrpc: '2.0',
            error: { code: -32003, message: 'Forbidden: Session belongs to a different user.' },
            id: null,
          });
          return;
        }
        await existing.transport.handleRequest(req, res, req.body);
        return;
      }

      // New stateful session on initialize
      if (isInitializeRequest(req.body)) {
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => crypto.randomUUID(),
          enableJsonResponse: true,
          onsessioninitialized: (newSessionId) => {
            sessions.set(newSessionId, {
              userId: auth.user.id,
              transport,
              createdAt: Date.now(),
            });
          },
          onsessionclosed: (closedSessionId) => {
            sessions.delete(closedSessionId);
          },
        });

        transport.onclose = () => {
          if (transport.sessionId) {
            sessions.delete(transport.sessionId);
          }
        };

        const mcpServer = createTwiggyMcpServer(db, auth.user);
        await mcpServer.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      // Stateless fallback for direct JSON-RPC calls without mcp-session-id
      const statelessTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      const statelessServer = createTwiggyMcpServer(db, auth.user);
      res.on('close', () => {
        void statelessTransport.close();
        void statelessServer.close();
      });
      await statelessServer.connect(statelessTransport);
      await statelessTransport.handleRequest(req, res, req.body);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : 'Internal MCP error',
          },
          id: null,
        });
      }
    }
  });

  router.get('/', async (req: Request, res: Response) => {
    const auth = await authenticateRequest(req, res);
    if (!auth) return;

    const sessionId = req.headers['mcp-session-id'] as string | undefined;
    if (!sessionId) {
      res.status(400).json({ error: 'Missing mcp-session-id header for SSE stream.' });
      return;
    }
    const existing = sessions.get(sessionId);
    if (!existing) {
      res.status(404).json({ error: 'MCP session not found.' });
      return;
    }
    if (existing.userId !== auth.user.id) {
      res.status(403).json({ error: 'Forbidden: Session belongs to a different user.' });
      return;
    }
    await existing.transport.handleRequest(req, res);
  });

  router.delete('/', async (req: Request, res: Response) => {
    const auth = await authenticateRequest(req, res);
    if (!auth) return;

    const sessionId = req.headers['mcp-session-id'] as string | undefined;
    if (!sessionId) {
      res.status(400).json({ error: 'Missing mcp-session-id header.' });
      return;
    }
    const existing = sessions.get(sessionId);
    if (!existing) {
      res.status(404).json({ error: 'MCP session not found.' });
      return;
    }
    if (existing.userId !== auth.user.id) {
      res.status(403).json({ error: 'Forbidden: Session belongs to a different user.' });
      return;
    }
    await existing.transport.handleRequest(req, res);
    sessions.delete(sessionId);
  });

  return router;
}
