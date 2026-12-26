import crypto from 'node:crypto';
import express, { type Router } from 'express';
import { z } from 'zod';
import { runGenieAgent, type ConversationTurnInput } from '@twiggy/agent';
import {
  addToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  createEvalUserAndToken,
  getMenu,
  getUserOrderPreferences,
  listUserEmailLogs,
  listUserOrders,
  loginUser,
  loginWithSupabaseToken,
  logoutToken,
  orderEvents,
  placeOrder,
  previewOrder,
  searchRestaurants,
  searchSafeDishesWithinConstraints,
  signupUser,
  trackOrder,
  updateCartItem,
  updateUserProfile,
  viewCart,
} from '@twiggy/commerce';
import type { DatabaseClient } from '@twiggy/database';
import {
  CITY_COORDINATES,
  normalizeCity,
  type OrderView,
  type ToolTraceStep,
  type UserProfile,
} from '@twiggy/shared';
import { optionalAuth, requireAuth, type AuthenticatedRequest } from './middleware.js';

function createGuestUser(cityInput?: string): UserProfile {
  const city = normalizeCity(cityInput);
  const coords = CITY_COORDINATES[city];
  return {
    id: 'guest',
    email: 'guest@twiggy.local',
    name: 'Guest Explorer',
    address: coords.defaultAddress,
    city,
    lat: coords.lat,
    lng: coords.lng,
    diet: 'nonveg',
    allergens: [],
    default_budget: null,
    is_eval_user: false,
    created_at: new Date().toISOString(),
  };
}

export function createApiRouter(db: DatabaseClient): Router {
  const router = express.Router();
  const auth = requireAuth(db);
  const maybeAuth = optionalAuth(db);

  // --- Evaluation Token Contract ---
  router.post('/eval/token', async (req, res, next) => {
    try {
      const result = await createEvalUserAndToken(db, req.body);
      res.status(201).json({
        token: result.token,
        user_id: result.user_id,
        expires_at: result.expires_at,
        profile: result.profile,
      });
    } catch (err) {
      next(err);
    }
  });

  // --- Auth & User Profile ---
  router.post('/auth/signup', async (req, res, next) => {
    try {
      const result = await signupUser(db, req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const result = await loginUser(db, req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/providers', (_req, res) => {
    res.json({
      google: Boolean(process.env.SUPABASE_URL?.trim()),
    });
  });

  router.post('/auth/supabase', async (req, res, next) => {
    try {
      const result = await loginWithSupabaseToken(db, req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      if (req.authJti) {
        await logoutToken(db, req.authJti);
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/profile', auth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  router.patch('/profile', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = await updateUserProfile(db, req.authUser!.id, req.body);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.get('/profile/emails', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const emails = await listUserEmailLogs(db, req.authUser!.id);
      res.json({ emails });
    } catch (err) {
      next(err);
    }
  });

  router.get('/preferences', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const preferences = await getUserOrderPreferences(db, req.authUser!.id);
      res.json(preferences);
    } catch (err) {
      next(err);
    }
  });

  // --- Restaurants & Menus ---
  router.get('/restaurants', maybeAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user =
        req.authUser ??
        createGuestUser(typeof req.query.city === 'string' ? req.query.city : undefined);

      const restaurants = await searchRestaurants(db, user, {
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
        query: typeof req.query.query === 'string' ? req.query.query : undefined,
        max_price_band: req.query.max_price_band ? Number(req.query.max_price_band) : undefined,
        min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
        max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
        only_open: req.query.only_open === 'false' ? false : true,
        veg_only: req.query.veg_only === 'true',
        jain_only: req.query.jain_only === 'true',
        max_dish_price: req.query.max_dish_price ? Number(req.query.max_dish_price) : undefined,
        min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 40,
      });

      res.json({ count: restaurants.length, restaurants });
    } catch (err) {
      next(err);
    }
  });

  router.get('/restaurants/:id', maybeAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = req.authUser ?? createGuestUser();
      const menu = await getMenu(db, user, {
        restaurant_id: req.params.id,
      });
      res.json(menu);
    } catch (err) {
      next(err);
    }
  });

  router.get('/restaurants/:id/menu', maybeAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = req.authUser ?? createGuestUser();
      const vegType = req.query.veg_type;
      const menu = await getMenu(db, user, {
        restaurant_id: req.params.id,
        veg_type:
          vegType === 'veg' || vegType === 'egg' || vegType === 'nonveg' ? vegType : undefined,
        jain_friendly:
          req.query.jain_friendly === 'true'
            ? true
            : req.query.jain_friendly === 'false'
              ? false
              : undefined,
        max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
        min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
        max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
        query: typeof req.query.query === 'string' ? req.query.query : undefined,
        safe_only: req.query.safe_only === 'true',
      });
      res.json(menu);
    } catch (err) {
      next(err);
    }
  });

  router.get('/dishes/search', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const recommendations = await searchSafeDishesWithinConstraints(db, req.authUser!, {
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        query: typeof req.query.query === 'string' ? req.query.query : undefined,
        cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
        max_total_budget: req.query.max_budget ? Number(req.query.max_budget) : undefined,
        max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
        min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
        max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
        servings: req.query.servings ? Number(req.query.servings) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 15,
      });
      res.json({ count: recommendations.length, recommendations });
    } catch (err) {
      next(err);
    }
  });

  // --- Cart ---
  router.get('/cart', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const cart = await viewCart(db, req.authUser!);
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  const AddCartSchema = z.object({
    dish_id: z.string().min(1),
    quantity: z.number().int().min(1).max(50).optional().default(1),
    special_instructions: z.string().max(200).optional(),
    replace_cart: z.boolean().optional().default(false),
  });

  router.post('/cart/items', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = AddCartSchema.parse(req.body);
      const cart = await addToCart(db, req.authUser!, input);
      res.status(201).json({ cart });
    } catch (err) {
      next(err);
    }
  });

  const UpdateCartSchema = z.object({
    quantity: z.number().int().min(0).max(50),
    special_instructions: z.string().max(200).optional(),
  });

  router.patch('/cart/items/:dishId', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = UpdateCartSchema.parse(req.body);
      const cart = await updateCartItem(db, req.authUser!, {
        dish_id: req.params.dishId,
        ...input,
      });
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/cart/items/:dishId', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const cart = await updateCartItem(db, req.authUser!, {
        dish_id: req.params.dishId,
        quantity: 0,
      });
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/cart', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const cart = await clearCart(db, req.authUser!);
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  // --- Orders & Live SSE Simulator ---
  const PreviewSchema = z.object({
    delivery_address: z.string().optional(),
    max_budget: z.number().positive().optional(),
    allow_budget_override: z.boolean().optional().default(false),
  });

  router.post('/orders/preview', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = PreviewSchema.parse(req.body ?? {});
      const preview = await previewOrder(db, req.authUser!, input);
      res.json({ preview });
    } catch (err) {
      next(err);
    }
  });

  const PlaceOrderSchema = z.object({
    confirmation_id: z.string().min(1),
    confirm_high_value: z.boolean().optional().default(false),
    allow_budget_override: z.boolean().optional().default(false),
  });

  router.post('/orders', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = PlaceOrderSchema.parse(req.body);
      const order = await placeOrder(db, req.authUser!, input);
      res.status(201).json({ order });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/stream/events', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.authUser!.id;
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const sendOrdersSnapshot = async () => {
        const orders = await listUserOrders(db, userId);
        res.write(`event: orders\ndata: ${JSON.stringify({ orders })}\n\n`);
      };

      await sendOrdersSnapshot();

      const onOrderEvent = (order: OrderView) => {
        res.write(`event: order_update\ndata: ${JSON.stringify({ order })}\n\n`);
      };
      orderEvents.on(`order:${userId}`, onOrderEvent);

      // Push simulated progress every 5s while client is connected
      const interval = setInterval(() => {
        void sendOrdersSnapshot();
      }, 5000);

      req.on('close', () => {
        clearInterval(interval);
        orderEvents.off(`order:${userId}`, onOrderEvent);
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const orders = await listUserOrders(db, req.authUser!.id);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/:id', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const order = await trackOrder(db, req.authUser!.id, req.params.id);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/cancel', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const order = await cancelOrder(db, req.authUser!.id, req.params.id, reason);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  // --- Conversations & Genie AI Agent ---
  router.get('/conversations', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const rows = await db.query<{
        id: string;
        title: string;
        created_at: string;
        updated_at: string;
      }>(
        `SELECT id, title, created_at, updated_at
         FROM conversations
         WHERE user_id = $1
         ORDER BY updated_at DESC`,
        [req.authUser!.id]
      );
      res.json({ conversations: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/conversations', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = crypto.randomUUID();
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 80)
          : 'New Craving Session';
      const inserted = await db.query(
        `INSERT INTO conversations (id, user_id, title) VALUES ($1, $2, $3) RETURNING *`,
        [id, req.authUser!.id, title]
      );
      res.status(201).json({ conversation: inserted.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.get('/conversations/:id/messages', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const conv = await db.query<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM conversations WHERE id = $1`,
        [req.params.id]
      );
      if (conv.rows.length === 0) {
        throw new CommerceError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      if (conv.rows[0].user_id !== req.authUser!.id) {
        throw new CommerceError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
      }

      const msgs = await db.query<{
        id: string;
        role: string;
        content: string;
        tool_trace: ToolTraceStep[];
        created_at: string;
      }>(
        `SELECT id, role, content, tool_trace, created_at
         FROM conversation_messages
         WHERE conversation_id = $1
         ORDER BY created_at ASC`,
        [req.params.id]
      );
      res.json({ messages: msgs.rows });
    } catch (err) {
      next(err);
    }
  });

  const ChatRequestSchema = z.object({
    conversation_id: z.string().optional(),
    message: z.string().min(1).max(2000),
    stream: z.boolean().optional().default(false),
  });

  router.post('/agent/chat', auth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = ChatRequestSchema.parse(req.body);
      const user = req.authUser!;
      const useStream =
        input.stream || req.headers.accept?.includes('text/event-stream') || false;

      let conversationId = input.conversation_id;
      if (conversationId) {
        const check = await db.query<{ user_id: string }>(
          `SELECT user_id FROM conversations WHERE id = $1`,
          [conversationId]
        );
        if (check.rows.length === 0) {
          throw new CommerceError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
        }
        if (check.rows[0].user_id !== user.id) {
          throw new CommerceError(403, 'FORBIDDEN', 'Conversation does not belong to user.');
        }
      } else {
        conversationId = crypto.randomUUID();
        const title = input.message.slice(0, 60);
        await db.query(
          `INSERT INTO conversations (id, user_id, title) VALUES ($1, $2, $3)`,
          [conversationId, user.id, title]
        );
      }

      const historyRes = await db.query<{
        role: 'user' | 'assistant';
        content: string;
      }>(
        `SELECT role, content
         FROM conversation_messages
         WHERE conversation_id = $1 AND role IN ('user', 'assistant')
         ORDER BY created_at ASC`,
        [conversationId]
      );

      // Look up latest unexpired, unused confirmation for this user so multi-turn "yes" works
      const pendingConfRes = await db.query<{
        id: string;
        requires_high_value_reconfirmation: boolean;
      }>(
        `SELECT id, requires_high_value_reconfirmation
         FROM order_confirmations
         WHERE user_id = $1 AND used_at IS NULL AND expires_at > NOW()
         ORDER BY created_at DESC
         LIMIT 1`,
        [user.id]
      );
      const pendingConf = pendingConfRes.rows[0] ?? null;

      await db.query(
        `INSERT INTO conversation_messages (id, conversation_id, role, content)
         VALUES ($1, $2, 'user', $3)`,
        [crypto.randomUUID(), conversationId, input.message]
      );

      if (useStream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();
      }

      const agentResult = await runGenieAgent({
        db,
        user,
        userMessage: input.message,
        history: historyRes.rows as ConversationTurnInput[],
        pendingConfirmationId: pendingConf?.id ?? null,
        pendingHighValue: pendingConf?.requires_high_value_reconfirmation ?? false,
        onEvent: useStream
          ? (event) => {
              res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
            }
          : undefined,
      });

      await db.query(
        `INSERT INTO conversation_messages (id, conversation_id, role, content, tool_trace)
         VALUES ($1, $2, 'assistant', $3, $4::JSONB)`,
        [
          crypto.randomUUID(),
          conversationId,
          agentResult.reply,
          JSON.stringify(agentResult.tool_trace),
        ]
      );
      await db.query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [conversationId]);

      if (useStream) {
        res.write(
          `event: complete\ndata: ${JSON.stringify({ conversation_id: conversationId, ...agentResult })}\n\n`
        );
        res.end();
      } else {
        res.json({
          conversation_id: conversationId,
          ...agentResult,
        });
      }
    } catch (err) {
      if (res.headersSent) {
        const message = err instanceof Error ? err.message : 'Agent execution error';
        res.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
        return;
      }
      next(err);
    }
  });

  return router;
}
