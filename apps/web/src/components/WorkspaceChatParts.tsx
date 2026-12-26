import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Store,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';
import type {
  CartView,
  ToolTraceDishCard,
  ToolTraceRestaurantCard,
  ToolTraceStep,
} from '../types';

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

function renderInlineFormatting(text: string): ReactNode[] {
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

export function FormattedMessage({ content, isUser }: { content: string; isUser: boolean }) {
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

export function ToolStepCard({ step }: { step: ToolTraceStep }) {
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

export function InteractiveActionShelf({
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

export function VerificationSummary({ trace }: { trace: ToolTraceStep[] }) {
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
