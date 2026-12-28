import type {
  ChatMessageItem,
  ConversationItem,
  DishItem,
  OrderView,
  RestaurantItem,
  UserProfile,
} from '../types';
import { api } from './api';

interface CacheEntry<T> {
  value: T;
  updatedAt: number;
}

export interface MenuSnapshot {
  restaurant: RestaurantItem;
  dishes: DishItem[];
  total_matching: number;
  blocked_count: number;
  security_notice: string | null;
}

export interface PreferencesSnapshot {
  favorite_restaurants: Array<{ restaurant_id: string; name: string; order_count: number }>;
  frequent_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; count: number }>;
}

export interface EmailLogSnapshot {
  id: string;
  recipient_email: string;
  template: string;
  subject: string;
  provider: string;
  status: 'sent' | 'logged' | 'failed';
  created_at: string;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
const STORAGE_PREFIX = 'twiggy_swr_v1:';
const MAX_STALE_MS = 5 * 60 * 1000;
const FRESH_MENU_MS = 45 * 1000;

export function scopeForUser(userId?: string | null): string {
  return userId || 'anon';
}

function fullKey(scope: string, key: string): string {
  return `${scope}:${key}`;
}

export function getCached<T>(scope: string, key: string): T | null {
  const k = fullKey(scope, key);
  const now = Date.now();
  const mem = memoryCache.get(k);
  if (mem) {
    if (now - mem.updatedAt <= MAX_STALE_MS) {
      return mem.value as T;
    }
    memoryCache.delete(k);
  }
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${k}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (now - parsed.updatedAt <= MAX_STALE_MS) {
      memoryCache.set(k, parsed);
      return parsed.value;
    }
    sessionStorage.removeItem(`${STORAGE_PREFIX}${k}`);
  } catch {
    // ignore storage errors
  }
  return null;
}

export function setCached<T>(scope: string, key: string, value: T): void {
  const k = fullKey(scope, key);
  const entry: CacheEntry<T> = { value, updatedAt: Date.now() };
  memoryCache.set(k, entry);
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${k}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

export function isFresh(scope: string, key: string, maxAgeMs = FRESH_MENU_MS): boolean {
  const k = fullKey(scope, key);
  const mem = memoryCache.get(k);
  return Boolean(mem && Date.now() - mem.updatedAt <= maxAgeMs);
}

export async function dedupeFetch<T>(
  scope: string,
  key: string,
  fetcher: () => Promise<T>
): Promise<T> {
  const k = fullKey(scope, key);
  const pending = inFlight.get(k) as Promise<T> | undefined;
  if (pending) return pending;

  const promise = fetcher()
    .then((result) => {
      setCached(scope, key, result);
      return result;
    })
    .finally(() => {
      inFlight.delete(k);
    });

  inFlight.set(k, promise);
  return promise;
}

export function clearSafetyDependentCaches(userId?: string | null): void {
  const prefixes = [
    `${scopeForUser(userId)}:menu:`,
    `${scopeForUser(userId)}:restaurants:`,
    'anon:menu:',
    'anon:restaurants:',
  ];
  for (const key of Array.from(memoryCache.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      memoryCache.delete(key);
    }
  }
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const storageKey = sessionStorage.key(i);
      if (!storageKey || !storageKey.startsWith(STORAGE_PREFIX)) continue;
      const inner = storageKey.slice(STORAGE_PREFIX.length);
      if (prefixes.some((p) => inner.startsWith(p))) {
        sessionStorage.removeItem(storageKey);
      }
    }
  } catch {
    // ignore
  }
}

export function invalidateOrdersAndEmailsCache(userId?: string | null): void {
  const scope = scopeForUser(userId);
  const targets = [
    fullKey(scope, 'orders'),
    fullKey(scope, 'emails'),
    fullKey(scope, 'preferences'),
  ];
  for (const key of targets) {
    memoryCache.delete(key);
    try {
      sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    } catch {
      // ignore
    }
  }
}

export function clearAllUserCaches(): void {
  memoryCache.clear();
  inFlight.clear();
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const storageKey = sessionStorage.key(i);
      if (storageKey && storageKey.startsWith(STORAGE_PREFIX)) {
        sessionStorage.removeItem(storageKey);
      }
    }
  } catch {
    // ignore
  }
}

export function buildRestaurantsCacheKey(params: Record<string, string | number | boolean | undefined>): string {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return `restaurants:${JSON.stringify(entries)}`;
}

export function getCachedRestaurants(
  userId: string | null | undefined,
  params: Record<string, string | number | boolean | undefined>
): RestaurantItem[] | null {
  return getCached<RestaurantItem[]>(scopeForUser(userId), buildRestaurantsCacheKey(params));
}

export function fetchRestaurantsCached(
  userId: string | null | undefined,
  params: Record<string, string | number | boolean | undefined>
): Promise<RestaurantItem[]> {
  const scope = scopeForUser(userId);
  const key = buildRestaurantsCacheKey(params);
  return dedupeFetch(scope, key, async () => {
    const res = await api.searchRestaurants(params);
    return res.restaurants;
  });
}

export function getCachedMenu(userId: string | null | undefined, restaurantId: string): MenuSnapshot | null {
  return getCached<MenuSnapshot>(scopeForUser(userId), `menu:${restaurantId}`);
}

export function fetchMenuCached(
  userId: string | null | undefined,
  restaurantId: string
): Promise<MenuSnapshot> {
  return dedupeFetch(scopeForUser(userId), `menu:${restaurantId}`, () => api.getMenu(restaurantId));
}

export function prefetchMenu(userId: string | null | undefined, restaurantId: string): void {
  const scope = scopeForUser(userId);
  const key = `menu:${restaurantId}`;
  if (isFresh(scope, key, FRESH_MENU_MS)) return;
  void fetchMenuCached(userId, restaurantId).catch(() => {});
}

export function getCachedOrders(userId: string | null | undefined): OrderView[] | null {
  return getCached<OrderView[]>(scopeForUser(userId), 'orders');
}

export function setCachedOrders(userId: string | null | undefined, orders: OrderView[]): void {
  setCached(scopeForUser(userId), 'orders', orders);
}

export function fetchOrdersCached(userId: string | null | undefined): Promise<OrderView[]> {
  return dedupeFetch(scopeForUser(userId), 'orders', async () => {
    const res = await api.listOrders();
    return res.orders;
  });
}

export function getCachedConversations(userId: string | null | undefined): ConversationItem[] | null {
  return getCached<ConversationItem[]>(scopeForUser(userId), 'conversations');
}

export function fetchConversationsCached(
  userId: string | null | undefined
): Promise<ConversationItem[]> {
  return dedupeFetch(scopeForUser(userId), 'conversations', async () => {
    const res = await api.listConversations();
    return res.conversations;
  });
}

export function getCachedMessages(
  userId: string | null | undefined,
  conversationId: string
): ChatMessageItem[] | null {
  return getCached<ChatMessageItem[]>(scopeForUser(userId), `messages:${conversationId}`);
}

export function setCachedMessages(
  userId: string | null | undefined,
  conversationId: string,
  messages: ChatMessageItem[]
): void {
  setCached(scopeForUser(userId), `messages:${conversationId}`, messages);
}

export function fetchMessagesCached(
  userId: string | null | undefined,
  conversationId: string
): Promise<ChatMessageItem[]> {
  return dedupeFetch(scopeForUser(userId), `messages:${conversationId}`, async () => {
    const res = await api.getConversationMessages(conversationId);
    return res.messages;
  });
}

const prefetchedUsers = new Set<string>();

export function prefetchAuthenticatedTabs(user: UserProfile): void {
  if (prefetchedUsers.has(user.id)) return;
  prefetchedUsers.add(user.id);

  const scope = scopeForUser(user.id);
  const defaultRestaurantParams = {
    city: user.city || 'Bengaluru',
    only_open: false,
    limit: 50,
  };

  void Promise.allSettled([
    fetchRestaurantsCached(user.id, defaultRestaurantParams),
    fetchOrdersCached(user.id),
    dedupeFetch<PreferencesSnapshot>(scope, 'preferences', () => api.getPreferences()),
    dedupeFetch<EmailLogSnapshot[]>(scope, 'emails', async () => (await api.getEmailLogs()).emails),
    fetchConversationsCached(user.id).then((convs) => {
      if (convs[0]?.id) {
        return fetchMessagesCached(user.id, convs[0].id);
      }
      return [];
    }),
  ]);
}

export function resetPrefetchedUsers(): void {
  prefetchedUsers.clear();
}
