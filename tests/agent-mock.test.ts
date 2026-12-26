import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type Groq from 'groq-sdk';
import { runGenieAgent } from '@twiggy/agent';
import { createEvalUserAndToken, listUserOrders, viewCart } from '@twiggy/commerce';
import { createDatabase, importDataset, type DatabaseClient } from '@twiggy/database';

function createStubGroq(
  turns: Array<{
    content: string | null;
    tool_calls?: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  }>
): Groq {
  let idx = 0;
  return {
    chat: {
      completions: {
        create: async () => {
          const next = turns[idx++] ?? { content: 'Done.' };
          return {
            id: `chatcmpl-stub-${idx}`,
            object: 'chat.completion',
            created: Math.floor(Date.now() / 1000),
            model: 'llama-3.3-70b-versatile',
            usage: { prompt_tokens: 150, completion_tokens: 45, total_tokens: 195 },
            choices: [
              {
                index: 0,
                finish_reason: next.tool_calls ? 'tool_calls' : 'stop',
                logprobs: null,
                message: {
                  role: 'assistant',
                  content: next.content,
                  tool_calls: next.tool_calls?.map((t) => ({
                    id: t.id,
                    type: 'function',
                    function: {
                      name: t.name,
                      arguments: JSON.stringify(t.arguments),
                    },
                  })),
                },
              },
            ],
          };
        },
      },
    },
  } as unknown as Groq;
}

describe('Genie Agent Tool-Calling Loop & Guardrail Integration', () => {
  let db: DatabaseClient;

  before(async () => {
    db = createDatabase('memory://');
    await importDataset(db, path.resolve(process.cwd(), 'data/twiggy_genie_v1'));
  });

  after(async () => {
    await db.close();
  });

  it('executes search -> menu -> allergen-blocked recovery -> safe add -> preview -> waits for confirmation', async () => {
    const evalUser = await createEvalUserAndToken(db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300,
    });

    const stub = createStubGroq([
      {
        content: null,
        tool_calls: [
          {
            id: 'tc_1',
            name: 'search_restaurants',
            arguments: { city: 'Bengaluru', veg_only: true, max_dish_price: 280, min_spice: 3 },
          },
        ],
      },
      {
        content: null,
        tool_calls: [{ id: 'tc_2', name: 'get_menu', arguments: { restaurant_id: 'R001' } }],
      },
      {
        content: null,
        // Deliberately try peanut-containing D0010 to verify backend blocks it and agent receives block
        tool_calls: [{ id: 'tc_3', name: 'add_to_cart', arguments: { dish_id: 'D0010', quantity: 1 } }],
      },
      {
        content: null,
        // Recover by adding safe spicy veg dish D0459 (Schezwan Fried Rice Special, ₹228 + 11 GST = ₹239 <= ₹300)
        tool_calls: [{ id: 'tc_4', name: 'add_to_cart', arguments: { dish_id: 'D0459', quantity: 1 } }],
      },
      {
        content: null,
        tool_calls: [{ id: 'tc_5', name: 'preview_order', arguments: {} }],
      },
      {
        content:
          'I blocked Lemon Rice (contains peanut) and prepared Schezwan Fried Rice (Special) for ₹239 total within your ₹300 budget. Please confirm to place your order.',
      },
    ]);

    const res = await runGenieAgent({
      db,
      user: evalUser.profile,
      userMessage:
        "I'm vegetarian, allergic to peanuts, and have a budget of ₹300. Find something spicy that arrives within 30 minutes.",
      groqClient: stub,
    });

    assert.equal(res.metrics.tool_calls, 5);
    assert.equal(res.tool_trace[2].status, 'blocked');
    assert.equal(res.tool_trace[3].status, 'success');
    assert.ok(res.preview?.confirmation_id.startsWith('conf_'));
    assert.equal(res.cart.pricing.total, 239);

    // Must not place order without explicit confirmation
    const orders = await listUserOrders(db, evalUser.profile.id);
    assert.equal(orders.length, 0);

    const cart = await viewCart(db, evalUser.profile);
    assert.equal(cart.item_count, 1);
  });

  it('recovers from temporary 429 TPM rate limits across model rotation and cooldown backoff', async () => {
    const evalUser = await createEvalUserAndToken(db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300,
    });

    const modelsTried: string[] = [];
    let callCount = 0;
    const rateLimitStub = {
      chat: {
        completions: {
          create: async (req: { model: string }) => {
            modelsTried.push(req.model);
            callCount++;
            // First 3 attempts (one per configured fallback model) hit temporary TPM 429 (with short retry)
            if (callCount <= 3) {
              const err = Object.assign(
                new Error(
                  `429 Rate limit reached for model ${req.model} on tokens per minute (TPM). Please try again in 50ms.`
                ),
                { status: 429 }
              );
              throw err;
            }
            return {
              id: 'chatcmpl-recovered',
              object: 'chat.completion',
              created: Math.floor(Date.now() / 1000),
              model: req.model,
              usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
              choices: [
                {
                  index: 0,
                  finish_reason: 'stop',
                  logprobs: null,
                  message: {
                    role: 'assistant',
                    content: 'Recovered after brief TPM cooldown. Here are your Bengaluru options.',
                  },
                },
              ],
            };
          },
        },
      },
    } as unknown as Groq;

    const statuses: string[] = [];
    const res = await runGenieAgent({
      db,
      user: evalUser.profile,
      userMessage: 'Find spicy veg options under 300',
      groqClient: rateLimitStub,
      onEvent: (ev) => {
        if (ev.type === 'status') statuses.push(ev.message);
      },
    });

    assert.equal(callCount, 4);
    assert.ok(modelsTried.includes('openai/gpt-oss-120b'));
    assert.ok(modelsTried.includes('openai/gpt-oss-20b'));
    assert.ok(modelsTried.includes('qwen/qwen3.8-27b'));
    assert.ok(statuses.some((s) => s.includes('Refreshing AI token window')));
    assert.ok(res.reply.includes('Recovered after brief TPM cooldown'));
  });
});
