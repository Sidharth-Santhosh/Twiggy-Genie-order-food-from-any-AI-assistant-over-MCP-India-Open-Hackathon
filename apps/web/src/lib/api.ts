import type {
  CartView,
  ChatMessageItem,
  ConversationItem,
  DietType,
  DishItem,
  OrderPreviewResult,
  OrderView,
  RestaurantItem,
  ToolTraceStep,
  UserProfile,
} from '../types';

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

if (API_BASE && typeof window !== 'undefined') {
  // Pre-warm the persistent Render API dyno in the background as soon as the app opens
  void fetch(`${API_BASE}/health`, { mode: 'cors', priority: 'low' as RequestPriority }).catch(() => {});
}

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  else localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown> | null;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown> | null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers ?? {});
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    const errObj = (data.error as { code?: string; message?: string; details?: Record<string, unknown> } | undefined) ?? {};
    throw new ApiError(
      res.status,
      errObj.code ?? `HTTP_${res.status}`,
      errObj.message ?? `Request failed (${res.status})`,
      errObj.details ?? null
    );
  }

  return data as T;
}

export interface McpToolSummary {
  name: string;
  title?: string;
  description?: string;
}

export const api = {
  signup(body: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: DietType;
    allergens: string[];
    default_budget: number | null;
  }) {
    return apiFetch<{ user: UserProfile; token: string; expires_at: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  login(body: { email: string; password: string }) {
    return apiFetch<{ user: UserProfile; token: string; expires_at: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  exchangeSupabaseToken(accessToken: string) {
    return apiFetch<{ user: UserProfile; token: string; expires_at: string; is_new_user: boolean }>(
      '/api/auth/supabase',
      {
        method: 'POST',
        body: JSON.stringify({ access_token: accessToken }),
      }
    );
  },

  logout() {
    return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getProfile() {
    return apiFetch<{ user: UserProfile }>('/api/profile');
  },

  updateProfile(body: Partial<Pick<UserProfile, 'name' | 'address' | 'city' | 'diet' | 'allergens' | 'default_budget'>>) {
    return apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  getPreferences() {
    return apiFetch<{
      favorite_restaurants: Array<{ restaurant_id: string; name: string; order_count: number }>;
      frequent_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; count: number }>;
    }>('/api/preferences');
  },

  getEmailLogs() {
    return apiFetch<{
      emails: Array<{
        id: string;
        recipient_email: string;
        template: string;
        subject: string;
        provider: string;
        status: 'sent' | 'logged' | 'failed';
        created_at: string;
      }>;
    }>('/api/profile/emails');
  },

  createEvalToken(body: { diet: DietType; allergens: string[]; city: string; budget?: number }) {
    return apiFetch<{ token: string; user_id: string; expires_at: string; profile: UserProfile }>(
      '/api/eval/token',
      { method: 'POST', body: JSON.stringify(body) }
    );
  },

  searchRestaurants(params: Record<string, string | number | boolean | undefined>) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<{ count: number; restaurants: RestaurantItem[] }>(`/api/restaurants?${qs.toString()}`);
  },

  getMenu(restaurantId: string, params: Record<string, string | number | boolean | undefined> = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<{
      restaurant: RestaurantItem;
      dishes: DishItem[];
      total_matching: number;
      blocked_count: number;
      security_notice: string | null;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${qs.toString()}`);
  },

  getCart() {
    return apiFetch<{ cart: CartView }>('/api/cart');
  },

  addToCart(body: { dish_id: string; quantity?: number; replace_cart?: boolean }) {
    return apiFetch<{ cart: CartView }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updateCartItem(dishId: string, quantity: number) {
    return apiFetch<{ cart: CartView }>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
  },

  clearCart() {
    return apiFetch<{ cart: CartView }>('/api/cart', { method: 'DELETE' });
  },

  previewOrder(body: { delivery_address?: string; max_budget?: number; allow_budget_override?: boolean } = {}) {
    return apiFetch<{ preview: OrderPreviewResult }>('/api/orders/preview', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  placeOrder(body: { confirmation_id: string; confirm_high_value?: boolean; allow_budget_override?: boolean }) {
    return apiFetch<{ order: OrderView }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  listOrders() {
    return apiFetch<{ orders: OrderView[] }>('/api/orders');
  },

  cancelOrder(orderId: string, reason?: string) {
    return apiFetch<{ order: OrderView }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  listConversations() {
    return apiFetch<{ conversations: ConversationItem[] }>('/api/conversations');
  },

  createConversation(title?: string) {
    return apiFetch<{ conversation: ConversationItem }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  },

  getConversationMessages(conversationId: string) {
    return apiFetch<{ messages: ChatMessageItem[] }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages`
    );
  },

  async streamAgentChat(
    body: { conversation_id?: string; message: string },
    handlers: {
      onStatus?: (message: string) => void;
      onToolStart?: (step: ToolTraceStep) => void;
      onToolResult?: (step: ToolTraceStep) => void;
      onCartUpdated?: (cart: CartView) => void;
      onPreviewReady?: (preview: OrderPreviewResult) => void;
      onOrderPlaced?: (order: OrderView) => void;
      onToken?: (delta: string) => void;
      onComplete?: (payload: {
        conversation_id: string;
        reply: string;
        tool_trace: ToolTraceStep[];
        cart: CartView;
        preview: OrderPreviewResult | null;
        order: OrderView | null;
        metrics: {
          model: string;
          tool_calls: number;
          latency_ms: number;
          estimated_cost_usd: number;
        };
      }) => void;
    }
  ): Promise<void> {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/api/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ...body, stream: true }),
    });

    if (!res.ok) {
      const text = await res.text();
      let msg = `Request failed (${res.status})`;
      let code = `HTTP_${res.status}`;
      try {
        const parsed = JSON.parse(text) as { error?: { code?: string; message?: string } };
        if (parsed.error?.message) msg = parsed.error.message;
        if (parsed.error?.code) code = parsed.error.code;
      } catch {
        // ignore
      }
      throw new ApiError(res.status, code, msg);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('Streaming response body unavailable');

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const lines = chunk.split('\n');
        let eventName = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        const payload = JSON.parse(dataLine);

        if (eventName === 'status') handlers.onStatus?.(payload.message);
        else if (eventName === 'tool_start') handlers.onToolStart?.(payload.step);
        else if (eventName === 'tool_result') handlers.onToolResult?.(payload.step);
        else if (eventName === 'cart_updated') handlers.onCartUpdated?.(payload.cart);
        else if (eventName === 'preview_ready') handlers.onPreviewReady?.(payload.preview);
        else if (eventName === 'order_placed') handlers.onOrderPlaced?.(payload.order);
        else if (eventName === 'token') handlers.onToken?.(payload.delta);
        else if (eventName === 'complete') handlers.onComplete?.(payload);
        else if (eventName === 'error') throw new ApiError(500, 'STREAM_ERROR', payload.error);
      }
    }
  },

  async testMcpTools(): Promise<{
    tools: McpToolSummary[];
    latency_ms: number;
    endpoint: string;
  }> {
    const token = getStoredToken();
    if (!token) {
      throw new ApiError(401, 'MISSING_TOKEN', 'Sign in first to obtain a Bearer token for /mcp.');
    }

    const endpoint = `${API_BASE}/mcp`;
    const startedAt = performance.now();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/list',
        params: {},
      }),
    });

    const rawText = await res.text();
    let payload: {
      result?: { tools?: McpToolSummary[] };
      error?: { code?: number | string; message?: string };
    } = {};

    try {
      payload = rawText ? JSON.parse(rawText) : {};
    } catch {
      const dataLines = rawText
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .filter(Boolean);
      const lastLine = dataLines[dataLines.length - 1];
      if (lastLine) {
        payload = JSON.parse(lastLine);
      }
    }

    if (!res.ok || payload.error) {
      throw new ApiError(
        res.status || 500,
        String(payload.error?.code ?? `HTTP_${res.status}`),
        payload.error?.message ?? `MCP endpoint returned HTTP ${res.status}`
      );
    }

    const tools = payload.result?.tools ?? [];
    if (tools.length === 0) {
      throw new ApiError(502, 'EMPTY_MCP_TOOLS', 'Connected to /mcp, but no tools were returned.');
    }

    return {
      tools,
      latency_ms: Math.max(1, Math.round(performance.now() - startedAt)),
      endpoint: API_BASE ? endpoint : `${window.location.origin}/mcp`,
    };
  },
};
