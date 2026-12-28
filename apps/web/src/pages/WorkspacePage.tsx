import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import {
  fetchConversationsCached,
  fetchMenuCached,
  fetchMessagesCached,
  getCachedConversations,
  getCachedMenu,
  getCachedMessages,
  invalidateOrdersAndEmailsCache,
  setCachedMessages,
} from '../lib/cache';
import {
  optimisticAddDish,
  optimisticClearCart,
  optimisticUpdateQuantity,
} from '../lib/optimisticCart';
import { WorkspaceCartRail } from '../components/WorkspaceCartRail';
import {
  FormattedMessage,
  InteractiveActionShelf,
  ToolStepCard,
  VerificationSummary,
} from '../components/WorkspaceChatParts';
import { WorkspaceMenuModal } from '../components/WorkspaceMenuModal';
import type {
  ChatMessageItem,
  ConversationItem,
  DishItem,
  OrderPreviewResult,
  OrderView,
  RestaurantItem,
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

const DIET_LABELS: Record<string, string> = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-Veg',
};

export function WorkspacePage() {
  const { user, cart, setCartDirect, refreshCart } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialConversations = getCachedConversations(user?.id);
  const initialConvId = initialConversations?.[0]?.id;
  const [conversations, setConversations] = useState<ConversationItem[]>(initialConversations ?? []);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(initialConvId);
  const [messages, setMessages] = useState<ChatMessageItem[]>(() =>
    initialConvId ? getCachedMessages(user?.id, initialConvId) ?? [] : []
  );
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
      const convs = await fetchConversationsCached(user?.id);
      setConversations(convs);
      if (convs.length > 0 && !activeConvId) {
        setActiveConvId(convs[0].id);
      }
    } catch {
      // ignore
    }
  }, [activeConvId, user?.id]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    const cachedMsgs = getCachedMessages(user?.id, activeConvId);
    if (cachedMsgs) {
      setMessages(cachedMsgs);
    }
    fetchMessagesCached(user?.id, activeConvId)
      .then((msgs) => setMessages(msgs))
      .catch(() => {
        if (!cachedMsgs) setMessages([]);
      });
  }, [activeConvId, user?.id]);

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
            setMessages((prev) => {
              const next: ChatMessageItem[] = [
                ...prev,
                {
                  id: `asst-${Date.now()}`,
                  role: 'assistant',
                  content: done.reply,
                  tool_trace: done.tool_trace,
                  created_at: new Date().toISOString(),
                },
              ];
              setCachedMessages(user?.id, done.conversation_id, next);
              return next;
            });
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
    setMenuMsg(null);
    const cached = getCachedMenu(user?.id, restaurantId);
    if (cached) {
      setSelectedMenu(cached);
      setMenuLoading(false);
    } else {
      setMenuLoading(true);
    }
    try {
      const res = await fetchMenuCached(user?.id, restaurantId);
      setSelectedMenu(res);
    } catch (err) {
      if (!cached) {
        setCartError(err instanceof ApiError ? err.message : 'Could not load restaurant menu.');
      }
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
      invalidateOrdersAndEmailsCache(user?.id);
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
      <WorkspaceCartRail
        cart={cart}
        placedOrder={placedOrder}
        cartError={cartError}
        preview={preview}
        previewCardRef={previewCardRef}
        confirmHighValue={confirmHighValue}
        onConfirmHighValueChange={setConfirmHighValue}
        cartBusy={cartBusy}
        onClearCart={() => void handleClearCart()}
        onUpdateQty={(dishId, qty) => void handleUpdateQty(dishId, qty)}
        onPreviewOrder={() => void handlePreviewOrder()}
        onPlaceOrder={() => void handlePlaceOrder()}
        onTrackOrders={() => navigate('/orders')}
      />

      {/* Inline Quick Restaurant Menu Modal */}
      <WorkspaceMenuModal
        selectedMenu={selectedMenu}
        menuLoading={menuLoading}
        menuMsg={menuMsg}
        cart={cart}
        quickBusyDishId={quickBusyDishId}
        onClose={() => setSelectedMenu(null)}
        onDoneFromModal={handleDoneFromModal}
        onUpdateQty={(dishId, qty) => void handleUpdateQty(dishId, qty)}
        onQuickAddDish={(dishId) => void handleQuickAddDish(dishId, true)}
      />
    </div>
  );
}
