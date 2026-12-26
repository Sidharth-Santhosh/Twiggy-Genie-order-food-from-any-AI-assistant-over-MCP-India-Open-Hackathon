import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, PackageCheck, Radio, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, API_BASE, ApiError, getStoredToken } from '../lib/api';
import { fetchOrdersCached, getCachedOrders, setCachedOrders } from '../lib/cache';
import type { OrderStatus, OrderView } from '../types';

const PIPELINE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export function OrdersPage() {
  const { user } = useAuth();
  const initialOrders = getCachedOrders(user?.id);
  const [orders, setOrders] = useState<OrderView[]>(initialOrders ?? []);
  const [orderTab, setOrderTab] = useState<'all' | 'current' | 'past'>('all');
  const [loading, setLoading] = useState(initialOrders === null);
  const [error, setError] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  useEffect(() => {
    const cached = getCachedOrders(user?.id);
    if (cached) {
      setOrders(cached);
      setLoading(false);
    }

    fetchOrdersCached(user?.id)
      .then((fresh) => {
        setOrders(fresh);
      })
      .catch((err) => {
        if (!cached) {
          setError(err instanceof ApiError ? err.message : 'Failed to load orders');
        }
      })
      .finally(() => setLoading(false));

    const token = getStoredToken();
    if (!token) return;

    const es = new EventSource(
      `${API_BASE}/api/orders/stream/events?token=${encodeURIComponent(token)}`
    );

    es.onopen = () => setSseConnected(true);
    es.addEventListener('orders', (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data) as { orders: OrderView[] };
        setOrders(data.orders);
        setCachedOrders(user?.id, data.orders);
      } catch {
        // ignore
      }
    });
    es.addEventListener('order_update', (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data) as { order: OrderView };
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === data.order.id);
          const next = exists
            ? prev.map((o) => (o.id === data.order.id ? data.order : o))
            : [data.order, ...prev];
          setCachedOrders(user?.id, next);
          return next;
        });
      } catch {
        // ignore
      }
    });
    es.onerror = () => setSseConnected(false);

    return () => {
      es.close();
    };
  }, [user?.id]);

  const handleCancel = async (orderId: string) => {
    setError(null);
    try {
      const res = await api.cancelOrder(orderId, 'Cancelled by user');
      setOrders((prev) => {
        const next = prev.map((o) => (o.id === orderId ? res.order : o));
        setCachedOrders(user?.id, next);
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel order.');
    }
  };

  return (
    <div className="w-full px-4 py-10 sm:px-6 lg:px-10 xl:px-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#152218] dark:text-[#ECF5EE]">
            Your Orders & Live Delivery
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#9BB5A4]">
            Real-time delivery updates streamed directly to your browser.
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
            sseConnected
              ? 'border-emerald-300 bg-emerald-50 text-[#1BA672] dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-[#6EE79D]'
              : 'border-slate-200 bg-white text-slate-500 dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#9BB5A4]'
          }`}
        >
          <Radio className="h-3.5 w-3.5" />
          {sseConnected ? 'Live Updates Active' : 'Connecting...'}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-12 flex justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1E6F3D] dark:border-[#4ADE80] border-t-transparent" />
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-[#DDE8E0] bg-white p-12 text-center shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
          <PackageCheck className="mx-auto h-10 w-10 text-slate-400 dark:text-[#7A9684]" />
          <p className="mt-3 font-display text-lg font-bold text-[#152218] dark:text-[#ECF5EE]">
            No orders yet
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#9BB5A4]">
            Use Order Concierge or Restaurants to place your first meal order.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="inline-flex rounded-full bg-[#E7F3EA] p-1 border border-[#DDE8E0] dark:bg-[#122017] dark:border-[#233A2B]">
            {([
              { id: 'all', label: `All (${orders.length})` },
              {
                id: 'current',
                label: `Current (${orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length})`,
              },
              {
                id: 'past',
                label: `Past (${orders.filter((o) => ['DELIVERED', 'CANCELLED'].includes(o.status)).length})`,
              },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOrderTab(tab.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  orderTab === tab.id
                    ? 'bg-[#1E6F3D] text-white shadow-xs dark:bg-[#238649]'
                    : 'text-[#55685B] hover:text-[#152218] dark:text-[#9BB5A4] dark:hover:text-[#ECF5EE]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {orders
            .filter((o) =>
              orderTab === 'current'
                ? !['DELIVERED', 'CANCELLED'].includes(o.status)
                : orderTab === 'past'
                  ? ['DELIVERED', 'CANCELLED'].includes(o.status)
                  : true
            )
            .map((order) => {
            const activeIdx = PIPELINE.indexOf(order.status);
            return (
              <div
                key={order.id}
                className="rounded-3xl border border-[#DDE8E0] bg-white p-6 text-[#152218] shadow-xs dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE]"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-[#233A2B] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                        {order.id}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                          order.status === 'CANCELLED'
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-300'
                            : order.status === 'DELIVERED'
                              ? 'bg-emerald-100 text-[#1BA672] dark:bg-emerald-950/80 dark:text-[#6EE79D]'
                              : 'bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]'
                        }`}
                      >
                        {order.status}
                      </span>
                      <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700 dark:bg-[#182B1F] dark:text-[#9BB5A4]">
                        SIMULATED PROGRESS
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-display text-lg font-bold">
                      {order.restaurant_name} ({order.restaurant_id})
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-[#9BB5A4]">
                      Delivering to: {order.delivery_address}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-lg font-bold">₹{order.pricing.total}</div>
                    <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-600 dark:text-[#9BB5A4]">
                      <Clock className="h-3.5 w-3.5" />
                      {order.status === 'DELIVERED'
                        ? 'Delivered'
                        : order.status === 'CANCELLED'
                          ? 'Cancelled'
                          : `~${order.remaining_eta_minutes} mins remaining`}
                    </div>
                  </div>
                </div>

                {/* Progress Timeline */}
                {order.status !== 'CANCELLED' ? (
                  <div className="my-5 grid grid-cols-5 gap-2">
                    {PIPELINE.map((stage, idx) => {
                      const reached = idx <= activeIdx;
                      return (
                        <div key={stage} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              reached
                                ? 'bg-emerald-600 dark:bg-[#4ADE80]'
                                : 'bg-slate-200 dark:bg-[#1F3426]'
                            }`}
                          />
                          <div
                            className={`flex items-center gap-1 font-mono text-[10px] font-semibold ${
                              reached
                                ? 'text-emerald-800 dark:text-[#6EE79D]'
                                : 'text-slate-400 dark:text-[#627C6B]'
                            }`}
                          >
                            {reached && <CheckCircle2 className="h-3 w-3 shrink-0" />}
                            <span className="truncate">{stage.replace(/_/g, ' ')}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="my-4 flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:bg-red-950/60 dark:text-red-200">
                    <XCircle className="h-4 w-4" />
                    Order cancelled at {new Date(order.cancelled_at ?? order.updated_at).toLocaleTimeString()}
                  </div>
                )}

                {/* Items & Cancel */}
                <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
                  <div className="space-y-1 text-xs text-slate-700 dark:text-[#C8DDD0]">
                    {order.items.map((it) => (
                      <div key={it.dish_id}>
                        <span className="font-mono font-semibold">{it.quantity}×</span> {it.name} (₹
                        {it.line_total})
                      </div>
                    ))}
                    <div className="pt-1 font-mono text-[11px] text-slate-500 dark:text-[#7A9684]">
                      Confirmation ID: {order.confirmation_id} • {order.eta.eta_label}
                    </div>
                  </div>

                  {order.can_cancel && (
                    <button
                      type="button"
                      onClick={() => handleCancel(order.id)}
                      className="rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60"
                    >
                      Cancel Order
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
