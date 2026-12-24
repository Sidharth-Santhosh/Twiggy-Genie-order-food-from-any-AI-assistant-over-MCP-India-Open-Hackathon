import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, PackageCheck, Radio, XCircle } from 'lucide-react';
import { api, API_BASE, ApiError, getStoredToken } from '../lib/api';
import type { OrderStatus, OrderView } from '../types';

const PIPELINE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export function OrdersPage() {
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  useEffect(() => {
    api
      .listOrders()
      .then((res) => setOrders(res.orders))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load orders'))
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
      } catch {
        // ignore
      }
    });
    es.addEventListener('order_update', (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data) as { order: OrderView };
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === data.order.id);
          return exists
            ? prev.map((o) => (o.id === data.order.id ? data.order : o))
            : [data.order, ...prev];
        });
      } catch {
        // ignore
      }
    });
    es.onerror = () => setSseConnected(false);

    return () => {
      es.close();
    };
  }, []);

  const handleCancel = async (orderId: string) => {
    setError(null);
    try {
      const res = await api.cancelOrder(orderId, 'Cancelled by user');
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel order.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#FAF8F3]">
            Orders & Simulated Delivery Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Deterministic status simulator pushed live over Server-Sent Events (SSE).
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
            sseConnected
              ? 'border-[#B9FF3B]/40 bg-[#B9FF3B]/10 text-[#B9FF3B]'
              : 'border-white/10 bg-white/5 text-slate-400'
          }`}
        >
          <Radio className="h-3.5 w-3.5" />
          {sseConnected ? 'Live SSE Simulator Connected' : 'Polling / Reconnecting'}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-400/40 bg-red-950/50 p-3.5 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-12 flex justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#B9FF3B] border-t-transparent" />
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-white/15 bg-[#0E162E] p-12 text-center">
          <PackageCheck className="mx-auto h-10 w-10 text-slate-500" />
          <p className="mt-3 font-display text-lg font-bold text-[#FAF8F3]">No orders yet</p>
          <p className="mt-1 text-sm text-slate-400">
            Ask Twiggy Genie to build and confirm your first meal order.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {orders.map((order) => {
            const activeIdx = PIPELINE.indexOf(order.status);
            return (
              <div
                key={order.id}
                className="rounded-3xl border border-white/10 bg-[#FAF8F3] p-6 text-[#0B1224] shadow-xl"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#070B19]">
                        {order.id}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                          order.status === 'CANCELLED'
                            ? 'bg-red-100 text-red-800'
                            : order.status === 'DELIVERED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-[#070B19] text-[#B9FF3B]'
                        }`}
                      >
                        {order.status}
                      </span>
                      <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700">
                        SIMULATED TRACKING
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-display text-lg font-bold">
                      {order.restaurant_name} ({order.restaurant_id})
                    </h2>
                    <p className="text-xs text-slate-600">
                      Delivering to: {order.delivery_address}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-lg font-bold">₹{order.pricing.total}</div>
                    <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-600">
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
                              reached ? 'bg-emerald-600' : 'bg-slate-200'
                            }`}
                          />
                          <div
                            className={`flex items-center gap-1 font-mono text-[10px] font-semibold ${
                              reached ? 'text-emerald-800' : 'text-slate-400'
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
                  <div className="my-4 flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                    <XCircle className="h-4 w-4" />
                    Order cancelled at {new Date(order.cancelled_at ?? order.updated_at).toLocaleTimeString()}
                  </div>
                )}

                {/* Items & Cancel */}
                <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
                  <div className="space-y-1 text-xs text-slate-700">
                    {order.items.map((it) => (
                      <div key={it.dish_id}>
                        <span className="font-mono font-semibold">{it.quantity}×</span> {it.name} (₹
                        {it.line_total})
                      </div>
                    ))}
                    <div className="pt-1 font-mono text-[11px] text-slate-500">
                      Confirmation ID: {order.confirmation_id} • {order.eta.eta_label}
                    </div>
                  </div>

                  {order.can_cancel && (
                    <button
                      type="button"
                      onClick={() => handleCancel(order.id)}
                      className="rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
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
