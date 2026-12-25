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
  let activeModelIdx = 0;
  const apiKey = process.env.GROQ_API_KEY?.trim();

  if (!params.groqClient && !apiKey) {
    throw new CommerceError(
      503,
      'GROQ_API_KEY_NOT_CONFIGURED',
      'GROQ_API_KEY is not configured. Add GROQ_API_KEY to your .env file to run the live Groq AI agent.'
    );
  }

  const groq =
    params.groqClient ??
    new Groq({
      apiKey,
      fetch: globalThis.fetch as unknown as NonNullable<ConstructorParameters<typeof Groq>[0]>['fetch'],
    });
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
    ...(params.history ?? []).slice(-12).map((h) => ({
      role: h.role,
      content: h.content,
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
    const allowTools = iter < MAX_ITERATIONS - 1;
    let completion;
    let lastError: unknown;
    while (activeModelIdx < candidateModels.length) {
      const currentModel = candidateModels[activeModelIdx];
      let switchedModel = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          completion = await groq.chat.completions.create({
            model: currentModel,
            messages,
            ...(allowTools ? { tools: MCP_TOOL_DEFINITIONS, tool_choice: 'auto' as const } : {}),
            temperature: 0.2,
            max_tokens: 1200,
          });
          lastError = undefined;
          break;
        } catch (err) {
          lastError = err;
          const status = (err as { status?: number })?.status;
          const msg = err instanceof Error ? err.message : String(err);
          const isFallbackError =
            status === 429 ||
            status === 404 ||
            (status === 400 &&
              /output_parse_failed|tool_use_failed|Parsing failed|Failed to call a function/i.test(
                msg
              ));

          if (isFallbackError && activeModelIdx + 1 < candidateModels.length) {
            activeModelIdx += 1;
            switchedModel = true;
            break;
          }

          const isRetryable =
            status === 413 ||
            status === 429 ||
            status === 400 ||
            (status !== undefined && status >= 500) ||
            status === undefined;
          if (!isRetryable || attempt === 1) break;
          if (status === 413) {
            // Compact older tool results in context so fallback models with tight TPM (e.g. 7,000) succeed
            let compacted = 0;
            for (let mIdx = 0; mIdx < messages.length - 2; mIdx++) {
              const m = messages[mIdx];
              if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > 350) {
                messages[mIdx] = {
                  ...m,
                  content: `${m.content.slice(0, 280)}... [compacted for token limit]`,
                };
                compacted++;
              }
            }
            if (compacted === 0 && activeModelIdx + 1 < candidateModels.length) {
              activeModelIdx += 1;
              switchedModel = true;
              break;
            }
          }
          await new Promise((r) => setTimeout(r, 1200));
        }
      }
      if (completion) break;
      if (!switchedModel) break;
    }
    if (!completion) {
      const status = (lastError as { status?: number })?.status;
      if (status === 429) {
        throw new CommerceError(
          429,
          'GROQ_RATE_LIMIT',
          'Groq free-tier rate limit reached across configured models. Please try again in a few minutes.'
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
                restaurants: list.slice(0, 8).map((r) => ({
                  id: r.id,
                  name: r.name,
                  cuisine: r.cuisine,
                  rating: r.rating,
                  price_band: r.price_band,
                  is_open: r.is_open,
                  eta_minutes: r.eta_minutes,
                  eta_label: r.eta_label,
                  safe_dish_count: r.safe_dish_count,
                  matching_dishes: r.matching_dishes,
                  description: r.sanitized_description ?? r.description,
                  injection_flagged: r.injection_flagged,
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
              const llmDishes = [...safeDishes.slice(0, 10), ...blockedExamples];
              toolOutputObj = {
                restaurant: {
                  id: menu.restaurant.id,
                  name: menu.restaurant.name,
                  is_open: menu.restaurant.is_open,
                  eta_label: menu.restaurant.eta_label,
                  security_notice: menu.security_notice,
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
              toolOutputObj = updatedCart;
              summaryText = `Cart updated: ${updatedCart.item_count} item(s), total ₹${updatedCart.pricing.total}`;
              params.onEvent?.({ type: 'cart_updated', cart: updatedCart });
              break;
            }
            case 'view_cart': {
              const cart = await viewCart(params.db, params.user);
              latestCart = cart;
              toolOutputObj = cart;
              summaryText = `Cart has ${cart.item_count} item(s), total ₹${cart.pricing.total}`;
              params.onEvent?.({ type: 'cart_updated', cart });
              break;
            }
            case 'preview_order': {
              const preview = await previewOrder(params.db, params.user, parsedArgs as never);
              latestPreview = preview;
              latestCart = preview.cart;
              toolOutputObj = preview;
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
      model: candidateModels[Math.min(activeModelIdx, candidateModels.length - 1)],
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
