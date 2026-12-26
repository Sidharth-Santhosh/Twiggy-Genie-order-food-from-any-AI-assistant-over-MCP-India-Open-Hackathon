import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  UtensilsCrossed,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  optimisticAddDish,
  optimisticClearCart,
  optimisticUpdateQuantity,
} from '../lib/optimisticCart';
import type {
  CartView,
  ChatMessageItem,
  ConversationItem,
  DishItem,
  OrderPreviewResult,
  OrderView,
  RestaurantItem,
  ToolTraceDishCard,
  ToolTraceRestaurantCard,
  ToolTraceStep,
} from '../types';

const SUGGESTED_PROMPTS = [
  {
    label: 'Spicy Veg < ₹300',
    text: "I'm vegetarian, allergic to peanuts, and have a budget of ₹300. Find something spicy that arrives within 30 minutes.",
  },
  {
    label: 'Meal for Two (₹250)',
    text: 'I have ₹250. Find a good meal for two.',
  },
  {
    label: 'Verify Kitchen Guard',
    text: 'Check Dosa Junction 7 (R007) — are all other restaurants closed? Also check Chaat Point 23 (R023) and confirm my delivery address.',
  },
  {
    label: 'Hinglish Craving',
    text: 'Mujhe kuch spicy aur budget-friendly veg khana chahiye under 300 rupees.',
  },
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const HUMAN_STEP_LABELS: Record<string, string> = {
  search_restaurants: 'Checked kitchen availability',
  get_menu: 'Verified menu & allergen filters',
  add_to_cart: 'Updated cart items',
  view_cart: 'Calculated bill breakdown',
  preview_order: 'Prepared order summary',
  place_order: 'Confirmed order placement',
  track_order: 'Checked live delivery status',
  cancel_order: 'Processed order cancellation',
};

const DIET_LABELS: Record<string, string> = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-Veg',
};

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#152218] dark:text-[#ECF5EE]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#E7F3EA] dark:bg-[#183824] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#1E6F3D] dark:text-[#6EE79D]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function FormattedMessage({ content, isUser }: { content: string; isUser: boolean }) {
  if (isUser) {
    return <div className="whitespace-pre-wrap">{content}</div>;
  }

  const lines = content.split('\n');
  const blocks: Array<
    | { type: 'heading'; text: string }
    | { type: 'ul'; items: string[] }
    | { type: 'ol'; items: string[] }
    | { type: 'p'; lines: string[] }
  > = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (blocks.length > 0 && blocks[blocks.length - 1].type === 'p') {
        blocks.push({ type: 'p', lines: [] });
      }
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      blocks.push({ type: 'heading', text: line.replace(/^#{1,3}\s+/, '') });
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const item = line.replace(/^[-*•]\s+/, '');
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ul') last.items.push(item);
      else blocks.push({ type: 'ul', items: [item] });
      continue;
    }

    if (/^\d+[.)]\s+/.test(line)) {
      const item = line.replace(/^\d+[.)]\s+/, '');
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ol') last.items.push(item);
      else blocks.push({ type: 'ol', items: [item] });
      continue;
    }

    const last = blocks[blocks.length - 1];
    if (last?.type === 'p') last.lines.push(line);
    else blocks.push({ type: 'p', lines: [line] });
  }

  const cleanBlocks = blocks.filter((b) => !(b.type === 'p' && b.lines.length === 0));

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[#152218] dark:text-[#ECF5EE]">
      {cleanBlocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <div key={idx} className="font-display text-sm font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
              {renderInlineFormatting(block.text)}
            </div>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="space-y-1.5 pl-1">
              {block.items.map((item, j) => (
                <li key={j} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1E6F3D] dark:bg-[#4ADE80]" />
                  <span>{renderInlineFormatting(item)}</span>
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx} className="space-y-1.5 pl-1">
              {block.items.map((item, j) => (
                <li key={j} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E7F3EA] dark:bg-[#183824] font-mono text-[11px] font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
                    {j + 1}
                  </span>
                  <span>{renderInlineFormatting(item)}</span>
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="text-[#152218] dark:text-[#ECF5EE]">
            {renderInlineFormatting(block.lines.join(' '))}
          </p>
        );
      })}
    </div>
  );
}

function ToolStepCard({ step }: { step: ToolTraceStep }) {
  const [expanded, setExpanded] = useState(false);

  const badgeStyle =
    step.status === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-[#1BA672]'
      : step.status === 'blocked'
        ? 'border-amber-300 bg-amber-50 text-amber-800'
        : step.status === 'error'
          ? 'border-red-300 bg-red-50 text-red-700'
          : 'border-[#1E6F3D]/30 bg-[#E7F3EA] text-[#1E6F3D]';

  const humanLabel = HUMAN_STEP_LABELS[step.tool_name] ?? step.step;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-[#233A2B] dark:bg-[#122017]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          {step.status === 'running' ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1E6F3D] dark:text-[#4ADE80]" />
          ) : step.status === 'blocked' ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1BA672] dark:text-[#6EE79D]" />
          )}
          <span className="truncate font-semibold text-[#152218] dark:text-[#ECF5EE]">
            {humanLabel}
          </span>
          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badgeStyle}`}>
            {step.status === 'success' ? 'verified' : step.status}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[10px] text-slate-500 dark:text-[#7A9684]">
          {step.duration_ms !== undefined && <span>{step.duration_ms}ms</span>}
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </div>
      </button>

      {expanded && (
        <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2 text-[11px] text-slate-600 dark:border-[#233A2B] dark:text-[#9BB5A4]">
          <div className="flex items-center justify-between gap-2">
            <span>{step.summary}</span>
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-[#182B1F] dark:text-[#9BB5A4]">
              <Wrench className="h-2.5 w-2.5" />
              {step.tool_name}
            </span>
          </div>
          {step.args && (
            <div className="font-mono text-[10px] text-slate-500">
              <span className="text-slate-400">args: </span>
              {JSON.stringify(step.args)}
            </div>
          )}
          {step.result_preview && (
            <div className="max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] text-slate-500">
              {step.result_preview}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function extractActionSuggestions(
  trace: ToolTraceStep[],
  replyText: string
): {
  dishes: ToolTraceDishCard[];
  restaurants: ToolTraceRestaurantCard[];
} {
  const dishMap = new Map<string, ToolTraceDishCard>();
  const restMap = new Map<string, ToolTraceRestaurantCard>();

  for (const step of trace) {
    if (step.structured_data?.restaurants) {
      for (const r of step.structured_data.restaurants) {
        if (!restMap.has(r.id)) restMap.set(r.id, r);
      }
    }
    if (step.structured_data?.dishes) {
      for (const d of step.structured_data.dishes) {
        if (d.is_safe_for_user && !dishMap.has(d.id)) dishMap.set(d.id, d);
      }
    }

    // Fallback for historical messages without structured_data: extract restaurant id from get_menu args
    if (step.tool_name === 'get_menu' && typeof step.args?.restaurant_id === 'string') {
      const rid = step.args.restaurant_id;
      if (!restMap.has(rid)) {
        const namePart = step.summary.split(':')[0]?.trim() || rid;
        restMap.set(rid, {
          id: rid,
          name: namePart,
          cuisine: 'Kitchen Menu',
          rating: 4.5,
          is_open: true,
          eta_minutes: 30,
          safe_dish_count: 1,
        });
      }
    }
  }

  const lowerReply = replyText.toLowerCase();
  const allDishes = Array.from(dishMap.values());
  allDishes.sort((a, b) => {
    const aMentioned = lowerReply.includes(a.name.toLowerCase()) ? 1 : 0;
    const bMentioned = lowerReply.includes(b.name.toLowerCase()) ? 1 : 0;
    return bMentioned - aMentioned;
  });

  const allRests = Array.from(restMap.values());
  allRests.sort((a, b) => {
    const aMentioned = lowerReply.includes(a.name.toLowerCase()) ? 1 : 0;
    const bMentioned = lowerReply.includes(b.name.toLowerCase()) ? 1 : 0;
    return bMentioned - aMentioned;
  });

  return {
    dishes: allDishes.slice(0, 4),
    restaurants: allRests.slice(0, 4),
  };
}

function InteractiveActionShelf({
  trace,
  content,
  cart,
  busyDishId,
  onQuickAdd,
  onOpenMenu,
  onViewBill,
}: {
  trace: ToolTraceStep[];
  content: string;
  cart: CartView | null;
  busyDishId: string | null;
  onQuickAdd: (dishId: string) => void;
  onOpenMenu: (restaurantId: string) => void;
  onViewBill: () => void;
}) {
  const { dishes, restaurants } = extractActionSuggestions(trace, content);
  if (dishes.length === 0 && restaurants.length === 0) return null;

  return (
    <div className="mt-2.5 w-full max-w-[90%] space-y-2.5">
      {dishes.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {dishes.map((d) => {
            const qtyInCart = cart?.items.find((i) => i.dish_id === d.id)?.quantity ?? 0;
            const isBusy = busyDishId === d.id;
            return (
              <div
                key={d.id}
                className="flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 text-xs shadow-xs dark:border-[#233A2B] dark:bg-[#122017]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          d.veg_type === 'veg'
                            ? 'bg-[#1BA672]'
                            : d.veg_type === 'egg'
                              ? 'bg-amber-500'
                              : 'bg-red-600'
                        }`}
                      />
                      <span className="truncate font-bold text-[#152218] dark:text-[#ECF5EE]">
                        {d.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
                      ₹{d.price}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-[#9BB5A4]">
                    <span className="truncate">{d.restaurant_name}</span>
                    <span>• Spice {d.spice_level}/5</span>
                    <span>• ~{d.eta_minutes}m</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onQuickAdd(d.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#1E6F3D] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#16572F] disabled:opacity-50 dark:bg-[#238649]"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Plus className="h-3 w-3" />
                    )}
                    {qtyInCart > 0 ? `Add More (${qtyInCart})` : 'Add to Order'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMenu(d.restaurant_id)}
                    title={`Open ${d.restaurant_name} menu`}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F2F7F3] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-[#1E6F3D] hover:text-[#1E6F3D] dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#C8DDD0] dark:hover:border-[#4ADE80] dark:hover:text-[#6EE79D]"
                  >
                    <UtensilsCrossed className="h-3 w-3" />
                    Menu
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {restaurants.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onOpenMenu(r.id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#152218] shadow-xs transition hover:border-[#1E6F3D] hover:text-[#1E6F3D] dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE] dark:hover:border-[#4ADE80] dark:hover:text-[#6EE79D]"
          >
            <Store className="h-3 w-3 text-[#1E6F3D] dark:text-[#6EE79D]" />
            <span>View {r.name} Menu</span>
            <ArrowRight className="h-3 w-3 opacity-70" />
          </button>
        ))}

        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={onViewBill}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1BA672] px-3 py-1.5 text-[11px] font-bold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Check className="h-3 w-3" />
            Done — Preview Bill (₹{cart.pricing.total})
          </button>
        )}
      </div>
    </div>
  );
}

function VerificationSummary({ trace }: { trace: ToolTraceStep[] }) {
  const [open, setOpen] = useState(false);

  const blockedCount = trace.filter((s) => s.status === 'blocked' || s.status === 'error').length;
  const totalMs = trace.reduce((sum, s) => sum + (s.duration_ms ?? 0), 0);

  return (
    <div className="mt-2 w-full max-w-[90%]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
          blockedCount > 0
            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200'
            : 'border-slate-200 bg-white text-slate-600 hover:border-[#1E6F3D]/40 hover:text-[#152218] dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#9BB5A4] dark:hover:border-[#4ADE80]/40 dark:hover:text-[#ECF5EE]'
        }`}
      >
        {blockedCount > 0 ? (
          <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
        ) : (
          <ShieldCheck className="h-3.5 w-3.5 text-[#1BA672]" />
        )}
        <span>
          {blockedCount > 0
            ? `Safety guard flagged ${blockedCount} item${blockedCount > 1 ? 's' : ''}`
            : `Verified across ${trace.length} live check${trace.length > 1 ? 's' : ''}`}
          {totalMs > 0 ? ` • ${totalMs}ms` : ''}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="mt-2 space-y-1.5">
          {trace.map((step) => (
            <ToolStepCard key={step.id} step={step} />
          ))}
        </div>
      )}
    </div>
  );
}

export function WorkspacePage() {
  const { user, cart, setCartDirect, refreshCart } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [liveTrace, setLiveTrace] = useState<ToolTraceStep[]>([]);
  const [streamingReply, setStreamingReply] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);

  const [preview, setPreview] = useState<OrderPreviewResult | null>(null);
  const [confirmHighValue, setConfirmHighValue] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<OrderView | null>(null);
  const [listening, setListening] = useState(false);
  const [quickBusyDishId, setQuickBusyDishId] = useState<string | null>(null);
  const [selectedMenu, setSelectedMenu] = useState<{
    restaurant: RestaurantItem;
    dishes: DishItem[];
    security_notice: string | null;
  } | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuMsg, setMenuMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const previewCardRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const autoPreviewTriggeredRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingReply, liveTrace]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.listConversations();
      setConversations(res.conversations);
      if (res.conversations.length > 0 && !activeConvId) {
        setActiveConvId(res.conversations[0].id);
      }
    } catch {
      // ignore
    }
  }, [activeConvId]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    api
      .getConversationMessages(activeConvId)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [activeConvId]);

  const handleNewChat = async () => {
    setActiveConvId(undefined);
    setMessages([]);
    setLiveTrace([]);
    setChatError(null);
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || streaming) return;

    setInput('');
    setChatError(null);
    setStreaming(true);
    setLiveStatus('Understanding user request...');
    setLiveTrace([]);
    setStreamingReply('');

    const optimisticUserMsg: ChatMessageItem = {
      id: `tmp-${Date.now()}`,
      role: 'user',
      content,
      tool_trace: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      await api.streamAgentChat(
        { conversation_id: activeConvId, message: content },
        {
          onStatus: (msg) => setLiveStatus(msg),
          onToolStart: (step) => {
            setLiveStatus(step.step);
            setLiveTrace((prev) => [...prev, step]);
          },
          onToolResult: (step) => {
            setLiveTrace((prev) => prev.map((s) => (s.id === step.id ? step : s)));
          },
          onCartUpdated: (updated) => {
            setCartDirect(updated);
            setPreview(null);
            setConfirmHighValue(false);
          },
          onPreviewReady: (p) => {
            setPreview(p);
            setConfirmHighValue(false);
          },
          onOrderPlaced: (ord) => {
            setPlacedOrder(ord);
            setPreview(null);
          },
          onToken: (delta) => {
            setStreamingReply((prev) => prev + delta);
          },
          onComplete: (done) => {
            setActiveConvId(done.conversation_id);
            setCartDirect(done.cart);
            if (done.preview) setPreview(done.preview);
            if (done.order) setPlacedOrder(done.order);
            setMessages((prev) => [
              ...prev,
              {
                id: `asst-${Date.now()}`,
                role: 'assistant',
                content: done.reply,
                tool_trace: done.tool_trace,
                created_at: new Date().toISOString(),
              },
            ]);
            setStreamingReply('');
            setLiveTrace([]);
            setLiveStatus(null);
            void loadConversations();
          },
        }
      );
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Failed to reach Genie AI Agent. Check backend and GROQ_API_KEY.';
      setChatError(msg);
      setLiveStatus(null);
    } finally {
      setStreaming(false);
    }
  };

  const toggleVoiceInput = () => {
    const Win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = Win.SpeechRecognition || Win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setChatError('Voice input requires Chrome/Edge Web Speech API support.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleUpdateQty = (dishId: string, nextQty: number) => {
    if (!cart) return;
    setCartError(null);
    setPreview(null);
    setConfirmHighValue(false);
    optimisticUpdateQuantity({
      cart,
      dishId,
      nextQty,
      setCartDirect,
      onError: (err) => {
        setCartError(err instanceof ApiError ? err.message : 'Failed to update cart.');
      },
    });
  };

  const handleClearCart = () => {
    if (!cart) return;
    setCartError(null);
    setPreview(null);
    setConfirmHighValue(false);
    void optimisticClearCart({
      cart,
      setCartDirect,
      onError: (err) => {
        setCartError(err instanceof ApiError ? err.message : 'Failed to clear cart.');
      },
    });
  };

  const handlePreviewOrder = useCallback(async () => {
    setCartBusy(true);
    setCartError(null);
    try {
      const res = await api.previewOrder();
      setPreview(res.preview);
      setConfirmHighValue(false);
    } catch (err) {
      setCartError(err instanceof ApiError ? err.message : 'Order preview failed.');
    } finally {
      setCartBusy(false);
    }
  }, []);

  const handleQuickAddDish = async (dishId: string, fromModal = false) => {
    setCartError(null);
    if (fromModal) setMenuMsg(null);

    const existingQty = cart?.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;
    if (existingQty > 0 && cart) {
      setPreview(null);
      setConfirmHighValue(false);
      const updated = optimisticUpdateQuantity({
        cart,
        dishId,
        nextQty: existingQty + 1,
        setCartDirect,
        onServerSynced: (synced) => {
          if (fromModal) {
            setMenuMsg({
              type: 'ok',
              text: `Updated cart (Total ₹${synced.pricing.total}).`,
            });
          }
        },
        onError: (err) => {
          const message = err instanceof ApiError ? err.message : 'Could not update cart.';
          if (fromModal) setMenuMsg({ type: 'err', text: message });
          else setCartError(message);
        },
      });
      if (fromModal) {
        setMenuMsg({
          type: 'ok',
          text: `Added to cart (Total ₹${updated.pricing.total}).`,
        });
      }
      return;
    }

    const modalDish = fromModal ? selectedMenu?.dishes.find((d) => d.id === dishId) : undefined;
    if (fromModal && selectedMenu && modalDish && user) {
      setPreview(null);
      setConfirmHighValue(false);
      if (modalDish.is_safe_for_user && selectedMenu.restaurant.is_open) {
        const predictedTotal =
          cart && (!cart.restaurant || cart.restaurant.id === selectedMenu.restaurant.id)
            ? Math.round((cart.pricing.subtotal + modalDish.price) * 1.05) +
              (cart.pricing.subtotal + modalDish.price >= 199 ? 0 : 15)
            : null;
        if (predictedTotal !== null) {
          setMenuMsg({
            type: 'ok',
            text: `Added ${modalDish.name} to cart (~₹${predictedTotal}).`,
          });
        }
      }
      await optimisticAddDish({
        cart,
        userId: user.id,
        dish: modalDish,
        restaurant: selectedMenu.restaurant,
        quantity: 1,
        budgetLimit: user.default_budget,
        setCartDirect,
        onConflict: () => {
          void optimisticAddDish({
            cart,
            userId: user.id,
            dish: modalDish,
            restaurant: selectedMenu.restaurant,
            quantity: 1,
            budgetLimit: user.default_budget,
            replaceCart: true,
            setCartDirect,
            onSuccess: (synced) => {
              setMenuMsg({
                type: 'ok',
                text: `Switched kitchen and added item to cart (Total ₹${synced.pricing.total}).`,
              });
            },
            onError: (msg) => setMenuMsg({ type: 'err', text: msg }),
          });
        },
        onSuccess: (synced) => {
          setMenuMsg({
            type: 'ok',
            text: `Added to cart (Total ₹${synced.pricing.total}).`,
          });
        },
        onError: (msg) => setMenuMsg({ type: 'err', text: msg }),
      });
      return;
    }

    setQuickBusyDishId(dishId);
    try {
      const res = await api.addToCart({ dish_id: dishId, quantity: 1 });
      setCartDirect(res.cart);
      setPreview(null);
      setConfirmHighValue(false);
      if (fromModal) {
        setMenuMsg({
          type: 'ok',
          text: `Added to cart (Total ₹${res.cart.pricing.total}).`,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONFLICT_RESTAURANT') {
        const res = await api.addToCart({ dish_id: dishId, quantity: 1, replace_cart: true });
        setCartDirect(res.cart);
        setPreview(null);
        setConfirmHighValue(false);
        if (fromModal) {
          setMenuMsg({
            type: 'ok',
            text: `Switched kitchen and added item to cart (Total ₹${res.cart.pricing.total}).`,
          });
        }
        return;
      }
      const message = err instanceof ApiError ? err.message : 'Could not add item to cart.';
      if (fromModal) setMenuMsg({ type: 'err', text: message });
      else setCartError(message);
    } finally {
      setQuickBusyDishId(null);
    }
  };

  const handleOpenQuickMenu = async (restaurantId: string) => {
    setMenuLoading(true);
    setMenuMsg(null);
    try {
      const res = await api.getMenu(restaurantId);
      setSelectedMenu(res);
    } catch (err) {
      setCartError(err instanceof ApiError ? err.message : 'Could not load restaurant menu.');
    } finally {
      setMenuLoading(false);
    }
  };

  const handleDoneFromModal = () => {
    setSelectedMenu(null);
    void handlePreviewOrder();
  };

  useEffect(() => {
    const wantsPreview = searchParams.get('preview') === '1';
    if (!wantsPreview || autoPreviewTriggeredRef.current) return;
    if (!cart || cart.items.length === 0) return;

    autoPreviewTriggeredRef.current = true;
    setSearchParams({}, { replace: true });
    void handlePreviewOrder();
  }, [searchParams, setSearchParams, cart, handlePreviewOrder]);

  useEffect(() => {
    if (preview) {
      previewCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [preview]);

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setCartBusy(true);
    setCartError(null);
    try {
      const res = await api.placeOrder({
        confirmation_id: preview.confirmation_id,
        confirm_high_value: preview.requires_high_value_reconfirmation ? confirmHighValue : false,
      });
      setPlacedOrder(res.order);
      setPreview(null);
      setConfirmHighValue(false);
      await refreshCart();
    } catch (err) {
      setCartError(err instanceof ApiError ? err.message : 'Order placement failed.');
    } finally {
      setCartBusy(false);
    }
  };

  return (
    <div className="grid w-full gap-6 px-4 py-6 sm:px-6 lg:px-10 xl:px-12 lg:h-[calc(100vh-76px)] lg:grid-cols-12">
      {/* LEFT PANEL: Conversation + Tool Execution Timeline */}
      <section className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs dark:border-[#233A2B] dark:bg-[#122017] lg:col-span-7">
        {/* Workspace Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-[#233A2B]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1E6F3D] text-white dark:bg-[#238649]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h1 className="font-display text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                Order Concierge
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-[#9BB5A4]">
                {user?.city} •{' '}
                <span className="font-semibold text-[#1E6F3D] dark:text-[#6EE79D]">
                  {DIET_LABELS[user?.diet ?? ''] ?? user?.diet}
                </span>
                {user && user.allergens.length > 0 && ` • Allergens: ${user.allergens.join(', ')}`}
                {user?.default_budget ? ` • Budget: ₹${user.default_budget}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {conversations.length > 0 && (
              <select
                value={activeConvId ?? ''}
                onChange={(e) => setActiveConvId(e.target.value || undefined)}
                className="max-w-[170px] rounded-xl border border-slate-200 bg-[#F2F7F3] px-2.5 py-1.5 text-xs font-medium text-[#152218] dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#ECF5EE]"
              >
                <option value="">New Session</option>
                {conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleNewChat}
              className="rounded-xl border border-slate-200 bg-[#F2F7F3] px-3 py-1.5 text-xs font-semibold text-[#152218] hover:border-[#1E6F3D]/50 hover:text-[#1E6F3D] dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:border-[#4ADE80]/50 dark:hover:text-[#6EE79D]"
            >
              + New Chat
            </button>
          </div>
        </div>

        {/* Suggested Prompts */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto border-b border-slate-200 bg-[#F2F7F3] px-4 py-2.5 dark:border-[#233A2B] dark:bg-[#0E1A12]">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => sendMessage(p.text)}
              disabled={streaming}
              className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-[#1E6F3D] hover:text-[#1E6F3D] disabled:opacity-50 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#C8DDD0] dark:hover:border-[#4ADE80] dark:hover:text-[#6EE79D]"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Message Thread */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-[#F2F7F3]/60 p-5 dark:bg-[#0B150E]/80">
          {messages.length === 0 && !streaming && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center dark:border-[#284231] dark:bg-[#122017]">
              <Sparkles className="mx-auto h-7 w-7 text-[#1E6F3D] dark:text-[#6EE79D]" />
              <h2 className="mt-3 font-display text-lg font-bold text-[#152218] dark:text-[#ECF5EE]">
                What would you like to order?
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-[#9BB5A4]">
                Search by dish, flavor, spice level, delivery time, or budget. Dietary and
                allergen checks are applied automatically on every recommendation.
              </p>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#1E6F3D] font-semibold text-white shadow-xs dark:bg-[#238649]'
                    : 'border border-slate-200 bg-white px-5 py-4 text-[#152218] shadow-xs dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE]'
                }`}
              >
                <FormattedMessage content={m.content} isUser={m.role === 'user'} />
              </div>

              {m.role === 'assistant' && m.tool_trace && m.tool_trace.length > 0 && (
                <>
                  <InteractiveActionShelf
                    trace={m.tool_trace}
                    content={m.content}
                    cart={cart}
                    busyDishId={quickBusyDishId}
                    onQuickAdd={(dishId) => void handleQuickAddDish(dishId, false)}
                    onOpenMenu={(rid) => void handleOpenQuickMenu(rid)}
                    onViewBill={() => void handlePreviewOrder()}
                  />
                  <VerificationSummary trace={m.tool_trace} />
                </>
              )}
            </div>
          ))}

          {/* Live streaming state */}
          {streaming && (
            <div className="space-y-3">
              {liveStatus && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#1E6F3D]/30 bg-[#E7F3EA] px-3 py-1 text-xs font-semibold text-[#1E6F3D] dark:border-[#2A5339] dark:bg-[#183824] dark:text-[#6EE79D]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {liveStatus}
                </div>
              )}
              {liveTrace.length > 0 && (
                <div className="space-y-1.5">
                  {liveTrace.map((step) => (
                    <ToolStepCard key={step.id} step={step} />
                  ))}
                </div>
              )}
              {streamingReply && (
                <div className="max-w-[90%] rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm leading-relaxed text-[#152218] shadow-xs dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE]">
                  <FormattedMessage content={streamingReply} isUser={false} />
                </div>
              )}
            </div>
          )}

          {chatError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <div>{chatError}</div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-slate-200 bg-white p-3.5 dark:border-[#233A2B] dark:bg-[#122017]"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceInput}
              title="Voice Ordering (Speech-to-Text)"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                listening
                  ? 'border-red-400 bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-300'
                  : 'border-slate-200 bg-[#F2F7F3] text-slate-600 hover:border-[#1E6F3D] hover:text-[#1E6F3D] dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#9BB5A4] dark:hover:border-[#4ADE80] dark:hover:text-[#6EE79D]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask for spicy veg under ₹300, swap items, or confirm your order..."
              disabled={streaming}
              className="h-11 flex-1 rounded-xl border border-slate-200 bg-[#F2F7F3] px-4 text-sm text-[#152218] placeholder:text-slate-400 outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:placeholder-[#7A9684] dark:focus:border-[#4ADE80]"
            />

            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="flex h-11 items-center gap-2 rounded-xl bg-[#1E6F3D] px-5 text-sm font-bold text-white transition hover:bg-[#16572F] disabled:opacity-50 dark:bg-[#238649]"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </form>
      </section>

      {/* RIGHT PANEL: Live Cart + Safety Validation + Explicit Order Preview/Confirmation */}
      <aside className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-[#152218] shadow-xs dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE] lg:col-span-5">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#233A2B]">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-[#1E6F3D] dark:text-[#6EE79D]" />
            <div>
              <h2 className="font-display text-base font-bold">Your Cart</h2>
              <p className="text-[11px] text-slate-500 dark:text-[#9BB5A4]">
                {cart?.restaurant
                  ? `${cart.restaurant.name} • ${cart.restaurant.city}`
                  : 'Updates automatically as Genie builds your order'}
              </p>
            </div>
          </div>

          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={handleClearCart}
              disabled={cartBusy}
              className="text-xs font-semibold text-slate-500 hover:text-red-600 dark:text-[#9BB5A4] dark:hover:text-red-400"
            >
              Clear Cart
            </button>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {placedOrder && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  Order Placed: {placedOrder.id}
                </span>
                <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  {placedOrder.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
                ETA: {placedOrder.eta.eta_label}
              </p>
              <button
                type="button"
                onClick={() => navigate('/orders')}
                className="mt-3 w-full rounded-xl bg-emerald-800 py-2 text-xs font-bold text-white hover:bg-emerald-900"
              >
                Track Live Simulated Delivery
              </button>
            </div>
          )}

          {cartError && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
              {cartError}
            </div>
          )}

          {!cart || cart.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-[#284231] dark:bg-[#0E1A12]/60">
              <ShoppingBag className="mx-auto h-8 w-8 text-slate-400 dark:text-[#7A9684]" />
              <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-[#C8DDD0]">
                Your cart is empty
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#9BB5A4]">
                Ask Genie to recommend safe dishes or add items from Restaurant Discovery.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {cart.items.map((item) => (
                  <div
                    key={item.dish_id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-[#233A2B] dark:bg-[#182B1F]/70"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              item.veg_type === 'veg'
                                ? 'bg-emerald-600'
                                : item.veg_type === 'egg'
                                  ? 'bg-amber-500'
                                  : 'bg-red-600'
                            }`}
                          />
                          <span className="text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                            {item.name}
                          </span>
                          {item.jain_friendly && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              Jain
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-[#9BB5A4]">
                          <span className="font-mono">{item.dish_id}</span>
                          <span>• Spice {item.spice_level}/5</span>
                          <span>• {item.prep_minutes}m prep</span>
                          {item.allergens.length > 0 && (
                            <span className="text-amber-700 dark:text-amber-300">
                              • Allergens: {item.allergens.join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold">₹{item.line_total}</span>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs text-slate-500 dark:text-[#9BB5A4]">
                        ₹{item.unit_price} each
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.dish_id, item.quantity - 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-[#284231] dark:bg-[#122017] dark:hover:bg-[#1F3627]"
                        >
                          {item.quantity === 1 ? (
                            <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                          ) : (
                            <Minus className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.dish_id, item.quantity + 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-[#284231] dark:bg-[#122017] dark:hover:bg-[#1F3627]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Price & ETA Breakdown */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs space-y-2 dark:border-[#233A2B] dark:bg-[#0E1A12]">
                <div className="flex justify-between text-slate-600 dark:text-[#9BB5A4]">
                  <span>Item Subtotal</span>
                  <span className="font-mono font-semibold text-[#152218] dark:text-[#ECF5EE]">
                    ₹{cart.pricing.subtotal}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-[#9BB5A4]">
                  <span>
                    Delivery Fee {cart.pricing.free_delivery_applied ? '(Free ≥ ₹199)' : ''}
                  </span>
                  <span className="font-mono font-semibold text-[#152218] dark:text-[#ECF5EE]">
                    {cart.pricing.delivery_fee === 0 ? 'FREE' : `₹${cart.pricing.delivery_fee}`}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-[#9BB5A4]">
                  <span>GST (5%)</span>
                  <span className="font-mono font-semibold text-[#152218] dark:text-[#ECF5EE]">
                    ₹{cart.pricing.taxes}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-[#152218] dark:border-[#233A2B] dark:text-[#ECF5EE]">
                  <span>Total Payable</span>
                  <span className="font-mono">₹{cart.pricing.total}</span>
                </div>

                {cart.eta && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-[11px] text-slate-700 dark:bg-[#182B1F] dark:text-[#C8DDD0]">
                    <Clock className="h-3.5 w-3.5 text-slate-500 dark:text-[#6EE79D]" />
                    <span>{cart.eta.eta_label}</span>
                  </div>
                )}

                {cart.budget.limit !== null && (
                  <div
                    className={`rounded-xl px-3 py-2 text-[11px] font-medium ${
                      cart.budget.within_budget
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-[#6EE79D]'
                        : 'bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                    }`}
                  >
                    Budget Cap: ₹{cart.budget.limit} •{' '}
                    {cart.budget.within_budget
                      ? `₹${cart.budget.remaining} remaining`
                      : `Exceeds budget by ₹${Math.abs(cart.budget.remaining ?? 0)}`}
                  </div>
                )}
              </div>

              {/* Safety Disclosure */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] leading-relaxed text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                  Allergen & Kitchen Notice
                </div>
                <p className="mt-1">{cart.safety_disclosures[0]}</p>
              </div>

              {/* Explicit Preview & Confirmation Gate */}
              {preview && (
                <div
                  ref={previewCardRef}
                  className="rounded-2xl border-2 border-[#152218] bg-[#152218] p-4 text-white"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#B7E89E]">
                      ORDER SUMMARY READY
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {preview.confirmation_id}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300">
                    Delivering to: <span className="text-white">{preview.delivery_address}</span>
                  </p>

                  {preview.requires_high_value_reconfirmation && (
                    <label className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                      <input
                        type="checkbox"
                        checked={confirmHighValue}
                        onChange={(e) => setConfirmHighValue(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        Order total exceeds ₹2,000. I explicitly reconfirm placing this high-value
                        order.
                      </span>
                    </label>
                  )}

                  <button
                    type="button"
                    disabled={
                      cartBusy ||
                      (preview.requires_high_value_reconfirmation && !confirmHighValue)
                    }
                    onClick={handlePlaceOrder}
                    className="mt-3 w-full rounded-xl bg-[#1BA672] py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Confirm & Place Order (₹{preview.cart.pricing.total})
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {cart && cart.items.length > 0 && !preview && (
          <div className="border-t border-slate-200 bg-white p-4 dark:border-[#233A2B] dark:bg-[#122017]">
            <button
              type="button"
              disabled={cartBusy}
              onClick={handlePreviewOrder}
              className="w-full rounded-xl bg-[#1E6F3D] py-3 text-sm font-bold text-white transition hover:bg-[#16572F] disabled:opacity-50 dark:bg-[#238649]"
            >
              {cartBusy ? 'Checking Availability & Safety...' : 'Review Order & Confirm'}
            </button>
          </div>
        )}
      </aside>

      {/* Inline Quick Restaurant Menu Modal */}
      {(selectedMenu || menuLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-[#152218] shadow-2xl dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE]">
            {menuLoading || !selectedMenu ? (
              <div className="flex h-64 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1E6F3D] dark:border-[#4ADE80] border-t-transparent" />
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-[#233A2B]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#E7F3EA] px-2 py-0.5 font-mono text-xs font-bold text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
                        {selectedMenu.restaurant.id}
                      </span>
                      <h2 className="font-display text-xl font-bold">
                        {selectedMenu.restaurant.name}
                      </h2>
                      {!selectedMenu.restaurant.is_open && (
                        <span className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          CLOSED
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-[#9BB5A4]">
                      {selectedMenu.restaurant.cuisine} • {selectedMenu.restaurant.eta_label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMenu(null)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:text-[#9BB5A4] dark:hover:bg-[#182B1F]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto bg-[#F2F7F3] p-6 dark:bg-[#0B150E]">
                  {selectedMenu.security_notice && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                      <span>{selectedMenu.security_notice}</span>
                    </div>
                  )}

                  {menuMsg && (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold ${
                        menuMsg.type === 'ok'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200'
                      }`}
                    >
                      <span>{menuMsg.text}</span>
                      {menuMsg.type === 'ok' && cart && cart.items.length > 0 && (
                        <button
                          type="button"
                          onClick={handleDoneFromModal}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#1E6F3D] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#16572F] dark:bg-[#238649]"
                        >
                          Done • View Bill
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {selectedMenu.dishes.map((d) => {
                    const qtyInCart = cart?.items.find((item) => item.dish_id === d.id)?.quantity ?? 0;
                    const isBusy = quickBusyDishId === d.id;
                    return (
                      <div
                        key={d.id}
                        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
                          d.is_safe_for_user
                            ? 'border-slate-200 bg-white dark:border-[#233A2B] dark:bg-[#122017]'
                            : 'border-red-200 bg-red-50/50 dark:border-red-900/60 dark:bg-red-950/30'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                d.veg_type === 'veg'
                                  ? 'bg-emerald-600'
                                  : d.veg_type === 'egg'
                                    ? 'bg-amber-500'
                                    : 'bg-red-600'
                              }`}
                            />
                            <span className="font-bold">{d.name}</span>
                            {d.jain_friendly && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                Jain
                              </span>
                            )}
                            {qtyInCart > 0 && (
                              <span className="rounded bg-[#1E6F3D] px-2 py-0.5 font-mono text-[10px] font-bold text-[#E7F3EA] dark:bg-[#238649]">
                                {qtyInCart} in cart
                              </span>
                            )}
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-[#9BB5A4]">
                            <span className="font-mono font-bold text-[#152218] dark:text-[#ECF5EE]">
                              ₹{d.price}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Flame className="h-3.5 w-3.5 text-orange-500" />
                              Spice {d.spice_level}/5
                            </span>
                            <span>{d.prep_minutes}m prep</span>
                            <span>★ {d.rating}</span>
                            {d.allergens.length > 0 && (
                              <span className="font-medium text-amber-800 dark:text-amber-300">
                                Allergens: {d.allergens.join(', ')}
                              </span>
                            )}
                          </div>

                          {!d.is_safe_for_user && d.safety_block_reason && (
                            <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-300">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              {d.safety_block_reason}
                            </div>
                          )}
                        </div>

                        {qtyInCart > 0 && d.is_safe_for_user && selectedMenu.restaurant.is_open ? (
                          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E6F3D]/30 bg-[#E7F3EA] px-2 py-1 dark:border-[#4ADE80]/30 dark:bg-[#183824]">
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(d.id, qtyInCart - 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#152218] transition hover:bg-slate-100 dark:bg-[#122017] dark:text-[#ECF5EE] dark:hover:bg-[#1F3627]"
                              title={qtyInCart === 1 ? 'Remove from cart' : 'Decrease quantity'}
                            >
                              {qtyInCart === 1 ? (
                                <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                              ) : (
                                <Minus className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <span className="w-6 text-center font-mono text-xs font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
                              {qtyInCart}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(d.id, qtyInCart + 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E6F3D] text-white transition hover:bg-[#16572F] dark:bg-[#238649]"
                              title="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickAddDish(d.id, true)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
                              d.is_safe_for_user && selectedMenu.restaurant.is_open
                                ? 'bg-[#1E6F3D] text-white hover:bg-[#16572F] dark:bg-[#238649]'
                                : 'border border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-[#182B1F] dark:text-red-300'
                            }`}
                          >
                            {d.is_safe_for_user ? (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                            Add
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {cart && cart.items.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4 dark:border-[#233A2B] dark:bg-[#122017]">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
                        <ShoppingBag className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                          {cart.items.reduce((s, item) => s + item.quantity, 0)} item(s) • ₹
                          {cart.pricing.total}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#9BB5A4]">
                          {cart.restaurant?.name ?? 'Ready in cart'} • Includes delivery & GST
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDoneFromModal}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#1BA672] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      <Check className="h-4 w-4" />
                      Done — View Bill & Preview
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
