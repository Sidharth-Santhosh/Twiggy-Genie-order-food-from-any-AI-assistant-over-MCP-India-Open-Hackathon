const WEB = (process.env.VERIFY_WEB_URL || 'https://twiggy-genie-lemon-three.vercel.app').replace(/\/$/, '');
const API = (process.env.VERIFY_API_URL || 'https://twiggy-genie-order-food-from-any-ai-oou2.onrender.com').replace(/\/$/, '');

interface CheckResult {
  name: string;
  ok: boolean;
  ms: number;
  detail: unknown;
}

async function run() {
  const results: CheckResult[] = [];
  const check = async (name: string, fn: () => Promise<unknown>) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      results.push({ name, ok: true, ms: Date.now() - t0, detail });
    } catch (err) {
      results.push({
        name,
        ok: false,
        ms: Date.now() - t0,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  };

  await check('Frontend Homepage (Vercel)', async () => {
    const r = await fetch(WEB);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return 'HTTP 200 OK';
  });

  await check('Frontend Favicon (favicon.svg)', async () => {
    const r = await fetch(`${WEB}/favicon.svg`);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return `HTTP 200 (${r.headers.get('content-type')})`;
  });

  await check('Backend /health (Render + Postgres + Groq)', async () => {
    const r = await fetch(`${API}/health`);
    const d = (await r.json()) as { status?: string; db_mode?: string; groq_configured?: boolean };
    if (!r.ok || d.status !== 'ok') throw new Error(JSON.stringify(d));
    return d;
  });

  await check('Google OAuth Provider Status', async () => {
    const r = await fetch(`${API}/api/auth/providers`);
    const d = (await r.json()) as { google?: boolean };
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return d;
  });

  await check('Catalog Search + Parameterized SQLi Check', async () => {
    const r1 = await fetch(`${API}/api/restaurants?city=Bengaluru&limit=5`);
    const d1 = (await r1.json()) as { count?: number };
    const r2 = await fetch(`${API}/api/restaurants?query=${encodeURIComponent("x' OR '1'='1")}`);
    const d2 = (await r2.json()) as { count?: number };
    if (r1.status !== 200 || (d1.count ?? 0) < 1 || r2.status !== 200 || d2.count !== 0) {
      throw new Error(`Unexpected response: r1=${r1.status}, r2=${r2.status}`);
    }
    return { bengaluruReturned: d1.count, sqliCount: d2.count };
  });

  await check('Restaurant Menu R001 (25 dishes)', async () => {
    const r = await fetch(`${API}/api/restaurants/R001/menu`);
    const d = (await r.json()) as { restaurant?: { name: string }; dishes?: unknown[] };
    if (r.status !== 200 || d.dishes?.length !== 25) {
      throw new Error(`Expected 25 dishes, got ${d.dishes?.length}`);
    }
    return { restaurant: d.restaurant?.name, dishes: d.dishes.length };
  });

  let token = '';
  await check('Eval Token Issuance (POST /api/eval/token)', async () => {
    const r = await fetch(`${API}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 400 }),
    });
    const d = (await r.json()) as { token?: string };
    if (r.status !== 201 || !d.token) throw new Error(JSON.stringify(d));
    token = d.token;
    return 'HTTP 201 Bearer issued';
  });

  const authHeaders = () => ({ 'content-type': 'application/json', Authorization: `Bearer ${token}` });

  await check('Safety Engine: Peanut Allergen Block (D0010)', async () => {
    const r = await fetch(`${API}/api/cart/items`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ dish_id: 'D0010', quantity: 1 }),
    });
    const d = (await r.json()) as { error?: { code?: string } };
    if (r.status !== 422 || d.error?.code !== 'ALLERGEN_VIOLATION') {
      throw new Error(`${r.status} ${JSON.stringify(d)}`);
    }
    return d.error.code;
  });

  await check('Safety Engine: Non-Veg Diet Block (D0002)', async () => {
    const r = await fetch(`${API}/api/cart/items`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ dish_id: 'D0002', quantity: 1 }),
    });
    const d = (await r.json()) as { error?: { code?: string } };
    if (r.status !== 422 || d.error?.code !== 'DIETARY_RESTRICTION_VIOLATION') {
      throw new Error(`${r.status} ${JSON.stringify(d)}`);
    }
    return d.error.code;
  });

  await check('Order Flow: Cart -> Preview -> Place -> Replay Reject -> Cancel', async () => {
    const add = await fetch(`${API}/api/cart/items`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    if (add.status !== 201) throw new Error(`Add failed: ${add.status}`);

    const badPlace = await fetch(`${API}/api/orders`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ confirmation_id: 'invalid_conf_id' }),
    });
    if (badPlace.status !== 400) throw new Error(`Expected 400 for invalid confirmation, got ${badPlace.status}`);

    const prev = await fetch(`${API}/api/orders/preview`, {
      method: 'POST',
      headers: authHeaders(),
      body: '{}',
    });
    const prevData = (await prev.json()) as { preview?: { confirmation_id?: string } };
    const confId = prevData.preview?.confirmation_id;
    if (prev.status !== 200 || !confId) throw new Error('Preview failed');

    const place = await fetch(`${API}/api/orders`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ confirmation_id: confId }),
    });
    const placeData = (await place.json()) as { order?: { id?: string } };
    const orderId = placeData.order?.id;
    if (place.status !== 201 || !orderId) throw new Error('Place failed');

    const replay = await fetch(`${API}/api/orders`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ confirmation_id: confId }),
    });
    if (replay.status !== 400 && replay.status !== 409) {
      throw new Error(`Expected replay rejection (400/409), got ${replay.status}`);
    }

    const cancel = await fetch(`${API}/api/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ reason: 'Live smoke check cleanup' }),
    });
    const cancelData = (await cancel.json()) as { order?: { status?: string } };
    if (cancel.status !== 200 || cancelData.order?.status !== 'CANCELLED') {
      throw new Error('Cancel failed');
    }
    return { orderId, status: cancelData.order.status, replayRejectedStatus: replay.status };
  });

  await check('Welcome Email Audit Endpoint (/api/profile/emails)', async () => {
    const r = await fetch(`${API}/api/profile/emails`, { headers: authHeaders() });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const d = (await r.json()) as { emails?: unknown[] };
    return { count: d.emails?.length ?? 0 };
  });

  await check('Remote MCP Server /mcp (401 Unauth + 8 Tools + Search)', async () => {
    const unauth = await fetch(`${API}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    if (unauth.status !== 401) throw new Error(`Expected 401 unauth, got ${unauth.status}`);

    const mcpHeaders = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    };
    const list = await fetch(`${API}/mcp`, {
      method: 'POST',
      headers: mcpHeaders,
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    const listBody = (await list.json()) as { result?: { tools?: Array<{ name: string }> } };
    const call = await fetch(`${API}/mcp`, {
      method: 'POST',
      headers: mcpHeaders,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'search_restaurants', arguments: { city: 'Bengaluru', limit: 2 } },
      }),
    });
    const callBody = (await call.json()) as {
      result?: { isError?: boolean; structuredContent?: { restaurants?: unknown[] } };
    };
    if (
      list.status !== 200 ||
      listBody.result?.tools?.length !== 8 ||
      call.status !== 200 ||
      callBody.result?.isError
    ) {
      throw new Error('MCP tool verification failed');
    }
    return {
      tools: listBody.result.tools.length,
      searchReturned: callBody.result.structuredContent?.restaurants?.length ?? 0,
    };
  });

  console.log(`\nLive Stack Verification -> Web: ${WEB} | API: ${API}\n`);
  console.table(
    results.map((r) => ({
      Check: r.name,
      Result: r.ok ? 'PASS' : 'FAIL',
      Latency: `${r.ms}ms`,
      Detail: typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail),
    }))
  );

  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
