import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { importDataset, type DatabaseClient } from '@twiggy/database';
import { createApiApp } from '../apps/api/src/index.js';

describe('Adversarial Security, REST API & Multi-User Isolation', () => {
  let server: http.Server;
  let db: DatabaseClient;
  let baseUrl = '';

  before(async () => {
    process.env.DATABASE_URL = 'memory://';
    const created = await createApiApp({ skipAutoSeed: true });
    db = created.db;
    await importDataset(db, path.resolve(process.cwd(), 'data/twiggy_genie_v1'));

    server = created.app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test port');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    await db.close();
  });

  it('prevents SQL injection on search and enforces strict Zod validation', async () => {
    const res = await fetch(
      `${baseUrl}/api/restaurants?city=Bengaluru&query=${encodeURIComponent("'; DROP TABLE users; --")}`
    );
    assert.equal(res.status, 200);
    const data = (await res.json()) as { restaurants: unknown[] };
    assert.equal(data.restaurants.length, 0);

    // Invalid diet on /api/eval/token rejected with 400
    const badEval = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'carnivore', allergens: [], city: 'Delhi' }),
    });
    assert.equal(badEval.status, 400);
  });

  it('enforces budget limits, cart conflict handling, and cross-user isolation over REST', async () => {
    const t1Res = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 300 }),
    });
    const { token: tokenA } = (await t1Res.json()) as { token: string };

    const t2Res = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 }),
    });
    const { token: tokenB } = (await t2Res.json()) as { token: string };

    // User A adds D0001 (₹343 + 17 GST = ₹360 > ₹300 budget) -> add_to_cart succeeds, preview_order rejects BUDGET_EXCEEDED!
    const addRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    assert.equal(addRes.status, 201);

    const previewExceed = await fetch(`${baseUrl}/api/orders/preview`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(previewExceed.status, 422);
    const exceedBody = (await previewExceed.json()) as { error: { code: string } };
    assert.equal(exceedBody.error.code, 'BUDGET_EXCEEDED');

    // Swap to cheaper item D0009? Wait D0009 has gluten/tree_nut, user A only allergic to peanut -> ₹228 + 11 GST = ₹239 <= 300!
    // First test CONFLICT_RESTAURANT by adding a dish from R019 without replace_cart
    const conflictRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ dish_id: 'D0459', quantity: 1 }),
    });
    assert.equal(conflictRes.status, 409);

    // Replace cart with D0459 (Schezwan Fried Rice Special, veg, spice 5, ₹228 + ₹11 = ₹239 <= ₹300)
    const replaceRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ dish_id: 'D0459', quantity: 1, replace_cart: true }),
    });
    assert.equal(replaceRes.status, 201);

    const previewOk = await fetch(`${baseUrl}/api/orders/preview`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(previewOk.status, 200);
    const { preview } = (await previewOk.json()) as { preview: { confirmation_id: string } };

    // User B adds an item to their own cart and tries to place using User A's confirmation ID
    await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ dish_id: 'D0459', quantity: 1 }),
    });

    const hijackRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ confirmation_id: preview.confirmation_id }),
    });
    assert.equal(hijackRes.status, 403);

    // User A places legitimately
    const placeRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ confirmation_id: preview.confirmation_id }),
    });
    assert.equal(placeRes.status, 201);
    const { order } = (await placeRes.json()) as { order: { id: string } };

    // User B cannot track or cancel User A's order
    const trackHijack = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(trackHijack.status, 403);
  });

  it('returns 503 with honest message when agent chat runs without GROQ_API_KEY', async () => {
    const oldKey = process.env.GROQ_API_KEY;
    const oldKeys = process.env.GROQ_API_KEYS;
    delete process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEYS;

    const tRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Delhi', budget: 400 }),
    });
    const { token } = (await tRes.json()) as { token: string };

    const chatRes = await fetch(`${baseUrl}/api/agent/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message: 'order something spicy' }),
    });
    assert.equal(chatRes.status, 503);

    if (oldKey) process.env.GROQ_API_KEY = oldKey;
    if (oldKeys) process.env.GROQ_API_KEYS = oldKeys;
  });
});
