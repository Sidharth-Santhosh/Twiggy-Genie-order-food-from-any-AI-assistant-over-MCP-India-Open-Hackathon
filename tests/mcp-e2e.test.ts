import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { importDataset, type DatabaseClient } from '@twiggy/database';
import { createApiApp } from '../apps/api/src/index.js';

describe('Remote MCP Server Streamable HTTP E2E', () => {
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
    if (!addr || typeof addr === 'string') throw new Error('Failed to get server port');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    await db.close();
  });

  it('rejects unauthenticated MCP requests with 401', async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(res.status, 401);
  });

  it('answers stateless JSON-RPC tools/list requests with all 8 MCP tools', async () => {
    const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 400,
      }),
    });
    assert.equal(tokenRes.status, 201);
    const { token } = (await tokenRes.json()) as { token: string };

    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'tools/list', params: {} }),
    });
    assert.equal(res.status, 200);
    const payload = (await res.json()) as {
      result?: { tools?: Array<{ name: string }> };
    };
    const names = (payload.result?.tools ?? []).map((t) => t.name).sort();
    assert.deepEqual(names, [
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);
  });

  it('issues /api/eval/token and runs full ordering flow over official MCP Client', async () => {
    const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 400,
      }),
    });
    assert.equal(tokenRes.status, 201);
    const { token } = (await tokenRes.json()) as { token: string };
    assert.ok(token.length > 20);

    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const client = new Client({ name: 'hackathon-test-client', version: '1.0.0' });
    await client.connect(transport);

    const toolsList = await client.listTools();
    const names = toolsList.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);

    // 1. Search open restaurants in Bengaluru
    const searchRes = await client.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', veg_only: true, max_eta_minutes: 35, min_spice: 3 },
    });
    assert.equal(searchRes.isError, undefined);
    const searchData = searchRes.structuredContent as { restaurants: Array<{ id: string }> };
    assert.ok(searchData.restaurants.length > 0);

    // 2. Get menu on R001
    const menuRes = await client.callTool({
      name: 'get_menu',
      arguments: { restaurant_id: 'R001' },
    });
    const menuData = menuRes.structuredContent as {
      dishes: Array<{ id: string; is_safe_for_user: boolean; price: number }>;
    };
    assert.ok(menuData.dishes.length === 25);

    // 3. Allergen trap: D0010 contains peanut
    const blockedRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0010', quantity: 1 },
    });
    assert.equal(blockedRes.isError, true);

    // 4. Add safe veg dish D0001 (Mysore Masala Dosa, ₹343 + 17 tax = ₹360 <= 400)
    const addRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0001', quantity: 1 },
    });
    assert.equal(addRes.isError, undefined);

    // 5. View cart
    const cartRes = await client.callTool({ name: 'view_cart', arguments: {} });
    const cartData = cartRes.structuredContent as { pricing: { total: number } };
    assert.equal(cartData.pricing.total, 360);

    // 6. place_order without confirmation_id fails
    const noConfRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: 'invalid_id' },
    });
    assert.equal(noConfRes.isError, true);

    // 7. preview_order returns confirmation_id
    const previewRes = await client.callTool({ name: 'preview_order', arguments: {} });
    const previewData = previewRes.structuredContent as { confirmation_id: string };
    assert.ok(previewData.confirmation_id.startsWith('conf_'));

    // 8. place_order succeeds
    const placeRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: previewData.confirmation_id },
    });
    assert.equal(placeRes.isError, undefined);
    const orderData = placeRes.structuredContent as { id: string; status: string };
    assert.equal(orderData.status, 'PLACED');

    // 9. track_order works
    const trackRes = await client.callTool({
      name: 'track_order',
      arguments: { order_id: orderData.id },
    });
    assert.equal((trackRes.structuredContent as { id: string }).id, orderData.id);

    // 10. cancel_order works while PLACED
    const cancelRes = await client.callTool({
      name: 'cancel_order',
      arguments: { order_id: orderData.id, reason: 'E2E test cleanup' },
    });
    assert.equal((cancelRes.structuredContent as { status: string }).status, 'CANCELLED');

    await transport.close();
  });
});
