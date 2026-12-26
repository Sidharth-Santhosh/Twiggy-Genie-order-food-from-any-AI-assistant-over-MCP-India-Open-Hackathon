export const routeLoaders = {
  '/auth': () => import('../pages/AuthPage').then((m) => ({ default: m.AuthPage })),
  '/profile': () => import('../pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
  '/workspace': () => import('../pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })),
  '/restaurants': () =>
    import('../pages/RestaurantsPage').then((m) => ({ default: m.RestaurantsPage })),
  '/orders': () => import('../pages/OrdersPage').then((m) => ({ default: m.OrdersPage })),
  '/cart': () => import('../pages/CartPage').then((m) => ({ default: m.CartPage })),
} as const;

export type PreloadableRoute = keyof typeof routeLoaders;

const preloaded = new Set<string>();

export function preloadRoute(path: string): void {
  const loader = routeLoaders[path as PreloadableRoute];
  if (!loader || preloaded.has(path)) return;
  preloaded.add(path);
  void loader().catch(() => {
    preloaded.delete(path);
  });
}

export function preloadAllRoutes(): void {
  for (const path of Object.keys(routeLoaders)) {
    preloadRoute(path);
  }
}
