import crypto from 'node:crypto';
import Groq from 'groq-sdk';
import type { ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions.js';
import type { DatabaseClient } from '@twiggy/database';
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenu,
  getUserOrderPreferences,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '@twiggy/commerce';
import type {
  CartView,
  OrderPreviewResult,
  OrderView,
  ToolTraceStep,
  UserProfile,
} from '@twiggy/shared';
import { buildGenieSystemPrompt } from './prompt.js';
import { MCP_TOOL_DEFINITIONS } from './tools.js';

export interface ConversationTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export type AgentStreamEvent =
  | { type: 'status'; message: string }
  | { type: 'tool_start'; step: ToolTraceStep }
  | { type: 'tool_result'; step: ToolTraceStep }
  | { type: 'cart_updated'; cart: CartView }
  | { type: 'preview_ready'; preview: OrderPreviewResult }
  | { type: 'order_placed'; order: OrderView }
  | { type: 'token'; delta: string }
  | { type: 'done'; result: AgentRunResult };

export interface AgentRunResult {
  reply: string;
  tool_trace: ToolTraceStep[];
  cart: CartView;
  preview: OrderPreviewResult | null;
  order: OrderView | null;
  metrics: {
    model: string;
    tool_calls: number;
    latency_ms: number;
    prompt_tokens: number;
    completion_tokens: number;
    estimated_cost_usd: number;
  };
}

const STEP_LABELS: Record<string, string> = {
  search_restaurants: 'Searching open restaurants & ETA',
  get_menu: 'Retrieving menu & applying safety filters',
  add_to_cart: 'Validating safety & updating cart',
  view_cart: 'Calculating cart & budget breakdown',
  preview_order: 'Running order validation & generating confirmation ID',
  place_order: 'Confirming & placing order',
  track_order: 'Checking simulated delivery tracker',
  cancel_order: 'Processing order cancellation',
};

const FALLBACK_GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];

function resolveGroqApiKeys(): string[] {
  const keys = [
    process.env.GROQ_API_KEY?.trim(),
    ...(process.env.GROQ_API_KEYS?.split(',') ?? []).map((k) => k.trim()),
  ].filter((k): k is string => Boolean(k));
  return Array.from(new Set(keys));
}

function isDailyQuotaError(message: string): boolean {
  return /\b(RPD|TPD|requests per day|tokens per day)\b/i.test(message);
}

function parseGroqRetryWaitMs(err: unknown): number | null {
  const headers = (err as { headers?: { get?: (k: string) => string | null } })?.headers;
  const retryAfterRaw = headers?.get?.('retry-after');
  if (retryAfterRaw) {
    const sec = Number(retryAfterRaw);
    if (Number.isFinite(sec) && sec > 0) return Math.round(sec * 1000);
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/try again in\s+(\d+(?:\.\d+)?)\s*(ms|s|m)/i);
  if (match) {
    const value = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (unit === 'ms') return Math.round(value);
    if (unit === 's') return Math.round(value * 1000);
    if (unit === 'm') return Math.round(value * 60_000);
  }
  return null;
}

function compactOlderToolMessages(messages: ChatCompletionMessageParam[], keepRecentCount = 2): number {
  let compacted = 0;
  const cutoff = Math.max(0, messages.length - keepRecentCount);
  for (let i = 0; i < cutoff; i++) {
    const m = messages[i];
    if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > 240) {
      messages[i] = {
        ...m,
        content: `${m.content.slice(0, 210)}... [compacted]`,
      };
      compacted++;
    }
  }
  return compacted;
}

function compactCartForLlm(cart: CartView) {
  return {
    restaurant: cart.restaurant ? { id: cart.restaurant.id, name: cart.restaurant.name } : null,
    items: cart.items.map((i) => ({
      dish_id: i.dish_id,
      name: i.name,
      qty: i.quantity,
      unit_price: i.unit_price,
      line_total: i.line_total,
    })),
    pricing: cart.pricing,
    eta_minutes: cart.eta?.eta_minutes ?? null,
    budget: cart.budget,
  };
}

// Groq Llama 3.3 70B Versatile approximate blended pricing ($0.59/M input, $0.79/M output)
function estimateGroqCostUsd(promptTokens: number, completionTokens: number): number {
  const cost = (promptTokens * 0.59 + completionTokens * 0.79) / 1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export interface RunGenieAgentParams {
  db: DatabaseClient;
  user: UserProfile;
  userMessage: string;
  history?: ConversationTurnInput[];
  pendingConfirmationId?: string | null;
  pendingHighValue?: boolean;
  onEvent?: (event: AgentStreamEvent) => void;
  groqClient?: Groq;
  model?: string;
}

export async function runGenieAgent(params: RunGenieAgentParams): Promise<AgentRunResult> {
  const startMs = Date.now();
  const primaryModel = params.model ?? process.env.GROQ_MODEL?.trim() ?? 'openai/gpt-oss-120b';
  const candidateModels = Array.from(new Set([primaryModel, ...FALLBACK_GROQ_MODELS]));
  const apiKeys = resolveGroqApiKeys();

  if (!params.groqClient && apiKeys.length === 0) {
    throw new CommerceError(
      503,
      'GROQ_API_KEY_NOT_CONFIGURED',
      'GROQ_API_KEY is not configured. Add GROQ_API_KEY to your .env file to run the live Groq AI agent.'
    );
  }

  const groqClients = params.groqClient
    ? [params.groqClient]
    : apiKeys.map(
        (key) =>
          new Groq({
            apiKey: key,
            fetch: globalThis.fetch as unknown as NonNullable<ConstructorParameters<typeof Groq>[0]>['fetch'],
          })
      );

  const slots: Array<{ clientIdx: number; model: string }> = [];
  for (const model of candidateModels) {
    for (let cIdx = 0; cIdx < groqClients.length; cIdx++) {
      slots.push({ clientIdx: cIdx, model });
    }
  }
  let activeSlotIdx = 0;
  const dailyExhaustedSlots = new Set<number>();
  const initialCart = await viewCart(params.db, params.user);
  const preferences = await getUserOrderPreferences(params.db, params.user.id);

  const systemPrompt = buildGenieSystemPrompt({
    user: params.user,
    cart: initialCart,
    preferences,
    pendingConfirmationId: params.pendingConfirmationId,
    pendingHighValue: params.pendingHighValue,
  });

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
    ...(params.history ?? []).slice(-6).map((h) => ({
      role: h.role,
      content: h.content.length > 550 ? `${h.content.slice(0, 520)}...` : h.content,
    })),
    { role: 'user', content: params.userMessage },
  ];

  const toolTrace: ToolTraceStep[] = [];
  const readOnlyCache = new Map<string, string>();
  let latestCart: CartView = initialCart;
  let latestPreview: OrderPreviewResult | null = null;
  let latestOrder: OrderView | null = null;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalToolCalls = 0;
  let finalReply = '';

  params.onEvent?.({ type: 'status', message: 'Understanding user request...' });

  const MAX_ITERATIONS = 8;

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    if (iter > 0) {
      // Proactively compact older tool outputs so repeated iterations stay under tight 8K TPM caps
      compactOlderToolMessages(messages, 3);
    }

    const allowTools = iter < MAX_ITERATIONS - 1;
    let completion;
    let lastError: unknown;
    let shortestTpmWaitMs: number | null = null;

    for (let cooldownRound = 0; cooldownRound < 3; cooldownRound++) {
      let triedAnySlot = false;
      for (let offset = 0; offset < slots.length; offset++) {
        const slotIdx = (activeSlotIdx + offset) % slots.length;
        if (dailyExhaustedSlots.has(slotIdx)) continue;
        triedAnySlot = true;
        const { clientIdx, model: currentModel } = slots[slotIdx];
        const groqClient = groqClients[clientIdx];

        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            completion = await groqClient.chat.completions.create({
              model: currentModel,
              messages,
              ...(allowTools ? { tools: MCP_TOOL_DEFINITIONS, tool_choice: 'auto' as const } : {}),
              temperature: 0.2,
              max_tokens: 800,
            });
            activeSlotIdx = slotIdx;
            lastError = undefined;
            break;
          } catch (err) {
            lastError = err;
            const status = (err as { status?: number })?.status;
            const msg = err instanceof Error ? err.message : String(err);

            if (status === 413) {
              const compacted = compactOlderToolMessages(messages, 1);
              if (compacted > 0 && attempt === 0) continue;
              // Move to next slot if nothing left to compact
              break;
            }

            if (status === 429) {
              if (isDailyQuotaError(msg)) {
                dailyExhaustedSlots.add(slotIdx);
                break;
              }
              const retryMs = parseGroqRetryWaitMs(err) ?? 3500;
              if (shortestTpmWaitMs === null || retryMs < shortestTpmWaitMs) {
                shortestTpmWaitMs = retryMs;
              }
              // Immediately try next model/key slot before sleeping
              break;
            }

            const isModelOrToolParseError =
              status === 404 ||
              (status === 400 &&
                /output_parse_failed|tool_use_failed|Parsing failed|Failed to call a function/i.test(
                  msg
                ));
            if (isModelOrToolParseError) {
              break;
            }

            if (status !== undefined && status < 500 && status !== 408) {
              break;
            }
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 800));
            }
          }
        }
        if (completion) break;
      }

      if (completion || !triedAnySlot) break;

      const lastStatus = (lastError as { status?: number })?.status;
      if (
        lastStatus === 429 &&
        dailyExhaustedSlots.size < slots.length &&
        cooldownRound < 2
      ) {
        compactOlderToolMessages(messages, 1);
        const waitMs = Math.min(Math.max(shortestTpmWaitMs ?? 4000, 2000), 15_000);
        params.onEvent?.({
          type: 'status',
          message: `Refreshing AI token window (${Math.ceil(waitMs / 1000)}s)...`,
        });
        await new Promise((r) => setTimeout(r, waitMs));
        shortestTpmWaitMs = null;
        continue;
      }
      break;
    }

    if (!completion) {
      const status = (lastError as { status?: number })?.status;
      if (status === 429) {
        throw new CommerceError(
          429,
          'GROQ_RATE_LIMIT',
          'Groq rate limit reached across configured models. Please wait a few seconds and retry.'
        );
      }
      if (lastError) throw lastError;
      break;
    }

    totalPromptTokens += completion.usage?.prompt_tokens ?? 0;
    totalCompletionTokens += completion.usage?.completion_tokens ?? 0;

    const choice = completion.choices[0];
    const msg = choice?.message;
    if (!msg) break;

    if (msg.tool_calls && msg.tool_calls.length > 0) {
      messages.push({
        role: 'assistant',
        content: msg.content ?? null,
        tool_calls: msg.tool_calls,
      });

      for (const tc of msg.tool_calls) {
        totalToolCalls++;
        const toolName = tc.function.name;
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }

        const isReadOnlyTool = toolName === 'search_restaurants' || toolName === 'get_menu';
        const cacheKey = isReadOnlyTool ? `${toolName}:${JSON.stringify(parsedArgs)}` : '';
        if (isReadOnlyTool && readOnlyCache.has(cacheKey)) {
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: readOnlyCache.get(cacheKey)!,
          });
          continue;
        }

        const stepId = crypto.randomUUID().slice(0, 8);
        const startStep = Date.now();
        const runningStep: ToolTraceStep = {
          id: stepId,
          step: STEP_LABELS[toolName] ?? `Executing ${toolName}`,
          tool_name: toolName,
          status: 'running',
          summary: `${toolName}(${JSON.stringify(parsedArgs)})`,
          timestamp: new Date().toISOString(),
          args: parsedArgs,
        };
        params.onEvent?.({ type: 'tool_start', step: runningStep });

        let toolOutputObj: unknown;
        let structuredData: ToolTraceStep['structured_data'] | undefined;
        let stepStatus: ToolTraceStep['status'] = 'success';
        let summaryText = '';

        try {
          switch (toolName) {
            case 'search_restaurants': {
              const list = await searchRestaurants(params.db, params.user, parsedArgs as never);
              structuredData = {
                restaurants: list.slice(0, 6).map((r) => ({
                  id: r.id,
                  name: r.name,
                  cuisine: r.cuisine,
                  rating: r.rating,
                  is_open: r.is_open,
                  eta_minutes: r.eta_minutes,
                  safe_dish_count: r.safe_dish_count ?? 0,
                })),
              };
              toolOutputObj = {
                city: (parsedArgs.city as string) ?? params.user.city,
                count: list.length,
                restaurants: list.slice(0, 5).map((r) => ({
                  id: r.id,
                  name: r.name,
                  cuisine: r.cuisine,
                  rating: r.rating,
                  is_open: r.is_open,
                  eta_minutes: r.eta_minutes,
                  safe_dish_count: r.safe_dish_count,
                  matching_dishes: r.matching_dishes?.slice(0, 3),
                  description: (r.sanitized_description ?? r.description ?? '').slice(0, 120),
                  ...(r.injection_flagged ? { injection_flagged: true } : {}),
                })),
              };
              summaryText = `Found ${list.length} restaurant(s) in ${(parsedArgs.city as string) ?? params.user.city}`;
              break;
            }
            case 'get_menu': {
              const menu = await getMenu(params.db, params.user, parsedArgs as never);
              const safeDishes = menu.dishes.filter((d) => d.is_safe_for_user);
              structuredData = {
                restaurants: [
                  {
                    id: menu.restaurant.id,
                    name: menu.restaurant.name,
                    cuisine: menu.restaurant.cuisine,
                    rating: menu.restaurant.rating,
                    is_open: menu.restaurant.is_open,
                    eta_minutes: menu.restaurant.eta_minutes,
                    safe_dish_count: safeDishes.length,
                  },
                ],
                dishes: safeDishes.slice(0, 8).map((d) => ({
                  id: d.id,
                  restaurant_id: menu.restaurant.id,
                  restaurant_name: menu.restaurant.name,
                  name: d.name,
                  veg_type: d.veg_type,
                  jain_friendly: d.jain_friendly,
                  spice_level: d.spice_level,
                  price: d.price,
                  eta_minutes: d.eta_minutes,
                  rating: d.rating,
                  is_safe_for_user: d.is_safe_for_user,
                })),
              };
              const blockedExamples = menu.dishes.filter((d) => !d.is_safe_for_user).slice(0, 2);
              const llmDishes = [...safeDishes.slice(0, 6), ...blockedExamples];
              toolOutputObj = {
                restaurant: {
                  id: menu.restaurant.id,
                  name: menu.restaurant.name,
                  is_open: menu.restaurant.is_open,
                  eta_minutes: menu.restaurant.eta_minutes,
                },
                total_matching: menu.total_matching,
                blocked_count: menu.blocked_count,
                dishes: llmDishes.map((d) => ({
                  id: d.id,
                  name: d.name,
                  veg_type: d.veg_type,
                  jain_friendly: d.jain_friendly,
                  spice_level: d.spice_level,
                  allergens: d.allergens,
                  price: d.price,
                  eta_minutes: d.eta_minutes,
                  is_safe_for_user: d.is_safe_for_user,
                  ...(d.safety_block_reason ? { safety_block_reason: d.safety_block_reason } : {}),
                })),
              };
              summaryText = `${menu.restaurant.name}: ${menu.dishes.filter((d) => d.is_safe_for_user).length} safe, ${menu.blocked_count} blocked`;
              break;
            }
            case 'add_to_cart': {
              const updatedCart = await addToCart(params.db, params.user, parsedArgs as never);
              latestCart = updatedCart;
              toolOutputObj = compactCartForLlm(updatedCart);
              summaryText = `Cart updated: ${updatedCart.item_count} item(s), total ₹${updatedCart.pricing.total}`;
              params.onEvent?.({ type: 'cart_updated', cart: updatedCart });
              break;
            }
            case 'view_cart': {
              const cart = await viewCart(params.db, params.user);
              latestCart = cart;
              toolOutputObj = compactCartForLlm(cart);
              summaryText = `Cart has ${cart.item_count} item(s), total ₹${cart.pricing.total}`;
              params.onEvent?.({ type: 'cart_updated', cart });
              break;
            }
            case 'preview_order': {
              const preview = await previewOrder(params.db, params.user, parsedArgs as never);
              latestPreview = preview;
              latestCart = preview.cart;
              toolOutputObj = {
                confirmation_id: preview.confirmation_id,
                expires_at: preview.expires_at,
                requires_high_value_reconfirmation: preview.requires_high_value_reconfirmation,
                ...compactCartForLlm(preview.cart),
              };
              summaryText = `Preview ${preview.confirmation_id} ready (total ₹${preview.cart.pricing.total})`;
              params.onEvent?.({ type: 'preview_ready', preview });
              break;
            }
            case 'place_order': {
              const order = await placeOrder(params.db, params.user, parsedArgs as never);
              latestOrder = order;
              latestCart = await viewCart(params.db, params.user);
              toolOutputObj = order;
              summaryText = `Order ${order.id} placed (${order.status})`;
              params.onEvent?.({ type: 'cart_updated', cart: latestCart });
              params.onEvent?.({ type: 'order_placed', order });
              break;
            }
            case 'track_order': {
              const order = await trackOrder(
                params.db,
                params.user.id,
                String(parsedArgs.order_id ?? '')
              );
              toolOutputObj = order;
              summaryText = `Order ${order.id}: ${order.status} (ETA ${order.remaining_eta_minutes}m)`;
              break;
            }
            case 'cancel_order': {
              const order = await cancelOrder(
                params.db,
                params.user.id,
                String(parsedArgs.order_id ?? ''),
                parsedArgs.reason as string | undefined
              );
              toolOutputObj = order;
              summaryText = `Order ${order.id} cancelled`;
              break;
            }
            default: {
              throw new CommerceError(400, 'UNKNOWN_TOOL', `Tool ${toolName} is not allowlisted.`);
            }
          }
        } catch (err) {
          if (err instanceof CommerceError) {
            stepStatus =
              err.statusCode === 422 || err.statusCode === 403 || err.statusCode === 409
                ? 'blocked'
                : 'error';
            toolOutputObj = {
              error: true,
              code: err.code,
              message: err.message,
              details: err.details ?? null,
            };
            summaryText = `Blocked (${err.code}): ${err.message}`;
          } else {
            stepStatus = 'error';
            const message = err instanceof Error ? err.message : 'Tool error';
            toolOutputObj = { error: true, message };
            summaryText = `Error: ${message}`;
          }
        }

        const serialized = JSON.stringify(toolOutputObj);
        if (isReadOnlyTool && stepStatus === 'success') {
          readOnlyCache.set(cacheKey, serialized);
        }
        const completedStep: ToolTraceStep = {
          ...runningStep,
          status: stepStatus,
          summary: summaryText,
          duration_ms: Date.now() - startStep,
          result_preview: serialized.slice(0, 400),
          ...(structuredData ? { structured_data: structuredData } : {}),
        };
        toolTrace.push(completedStep);
        params.onEvent?.({ type: 'tool_result', step: completedStep });

        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: serialized,
        });
      }
      continue;
    }

    finalReply = msg.content?.trim() ?? '';
    break;
  }

  if (!finalReply) {
    finalReply =
      'I reviewed your request and checked the available options, but could not complete a final response. Please try rephrasing your request.';
  }

  // Emit smooth streaming chunks for UI responsiveness
  if (params.onEvent) {
    const words = finalReply.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 4) {
      params.onEvent({ type: 'token', delta: words.slice(i, i + 4).join('') });
    }
  }

  const result: AgentRunResult = {
    reply: finalReply,
    tool_trace: toolTrace,
    cart: latestCart,
    preview: latestPreview,
    order: latestOrder,
    metrics: {
      model: slots[activeSlotIdx]?.model ?? primaryModel,
      tool_calls: totalToolCalls,
      latency_ms: Date.now() - startMs,
      prompt_tokens: totalPromptTokens,
      completion_tokens: totalCompletionTokens,
      estimated_cost_usd: estimateGroqCostUsd(totalPromptTokens, totalCompletionTokens),
    },
  };

  params.onEvent?.({ type: 'done', result });
  return result;
}
