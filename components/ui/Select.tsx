"use client";

import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption = { value: string; label: string; detail?: string; description?: string; icon?: ReactNode; disabled?: boolean };
export type SelectProps = {
  label?: string;
  ariaLabel?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  hideLabel?: boolean;
  placeholder?: string;
  variant?: "default" | "action" | "analysis";
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  /** Optional wider menu without enlarging the trigger. */
  menuMinWidth?: number;
  align?: "left" | "right";
  id?: string;
  triggerRef?: Ref<HTMLButtonElement>;
  invalid?: boolean;
  required?: boolean;
  showSelectedDetail?: boolean;
  /** Native-field adapter can retain the surrounding layout's trigger classes. */
  preserveTriggerStyle?: boolean;
};
type Position = { top: number; left: number; width: number; maxHeight: number };
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2";
const GAP = 6;
const MARGIN = 8;

/** One single-selection control. Optional icons, details and disabled options. */
export default function Select({ label, ariaLabel, value, options, onChange, disabled = false, hideLabel = false,
  placeholder = "Select…", variant = "default", className = "", buttonClassName = "", menuClassName = "", menuMinWidth, align = "left",
  id: suppliedId, triggerRef: externalRef, invalid, required, showSelectedDetail = true, preserveTriggerStyle = false }: SelectProps) {
  const id = useId();
  const listId = `${id}-options`;
  const valueId = `${id}-value`;
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<Position>({ top: 0, left: 0, width: 180, maxHeight: 320 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  useImperativeHandle(externalRef, () => triggerRef.current!, []);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const startIndex = useRef(0);
  const search = useRef({ text: "", time: 0 });
  const enabled = options.flatMap((o, index) => o.disabled ? [] : [index]);
  const open = Boolean(host) && !disabled && enabled.length > 0;
  // Invalidate the previous open state before committing disabled/empty controls.
  if (host && !open) setHost(null);
  const selected = options.find(option => option.value === value);
  const selectedIndex = options.findIndex(option => option.value === value && !option.disabled);
  const triggerStyle = variant === "action"
    ? "border-green-200 bg-green-50 px-2.5 py-1.5 text-xs font-semibold text-green-900 hover:border-green-400 hover:bg-green-100"
    : variant === "analysis"
      ? "min-h-10 border-green-200 bg-white px-3 py-2 text-sm font-semibold text-green-950 hover:border-green-400 hover:bg-green-50"
      : "border-gray-200 bg-white px-3 py-2 text-sm font-normal text-gray-900 hover:border-gray-300";

  function getPosition(): Position {
    const rect = triggerRef.current?.getBoundingClientRect();
    const panel = panelRef.current;
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
    const width = Math.max(0, Math.min(Math.max(rect?.width || 180, menuMinWidth ?? 0), viewportWidth - 2 * MARGIN));
    const height = Math.min(320, panel?.scrollHeight || options.length * 48 + 10);
    if (!rect) return { top: MARGIN, left: MARGIN, width, maxHeight: height };
    const below = viewportHeight - rect.bottom - MARGIN - GAP;
    const above = rect.top - MARGIN - GAP;
    const flip = below < height && above > below;
    const maxHeight = Math.max(0, Math.min(height, flip ? above : below));
    const left = Math.max(MARGIN, Math.min(align === "right" ? rect.right - width : rect.left, viewportWidth - MARGIN - width));
    return { top: Math.max(MARGIN, Math.min(flip ? rect.top - maxHeight - GAP : rect.bottom + GAP, viewportHeight - MARGIN - maxHeight)), left, width, maxHeight };
  }

  function close(restoreFocus = true) {
    setHost(null);
    search.current = { text: "", time: 0 };
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }

  function show(last = false) {
    if (disabled || !enabled.length) return;
    const trigger = triggerRef.current;
    if (!trigger || trigger.matches(":disabled")) return;
    startIndex.current = selectedIndex >= 0 ? selectedIndex : enabled[last ? enabled.length - 1 : 0];
    setPosition(getPosition());
    // A portal to body is inert behind a modal dialog. Keep it inside the
    // owning dialog; a manual popover additionally escapes its scroll clipping.
    setHost(trigger.closest<HTMLDialogElement>("dialog[open]") ?? document.body);
  }

  /* eslint-disable react-hooks/set-state-in-effect -- Position and focus depend on measured external DOM geometry. */
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    if (typeof panel.showPopover === "function" && !panel.matches(":popover-open")) {
      try { panel.showPopover(); } catch { close(false); return; }
    }
    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger?.isConnected || trigger.matches(":disabled") || (host?.tagName === "DIALOG" && !(host as HTMLDialogElement).open)) { close(false); return; }
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) { close(false); return; }
      const next = getPosition();
      setPosition(old => old.top === next.top && old.left === next.left && old.width === next.width && old.maxHeight === next.maxHeight ? old : next);
    };
    // Measure after the top-layer element is shown, not while it is display:none.
    const next = getPosition();
    // Layout measurement must settle before paint.
    setPosition(next);
    const target = enabled.includes(startIndex.current) ? startIndex.current : enabled[0];
    optionRefs.current[target]?.focus({ preventScroll: true });
    optionRefs.current[target]?.scrollIntoView?.({ block: "nearest" });
    function outside(event: Event) {
      const target = event.target;
      if (target instanceof Node && !panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) close(false);
    }
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    host?.addEventListener("close", outside);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : undefined;
    if (triggerRef.current) observer?.observe(triggerRef.current);
    observer?.observe(panel);
    const visibility = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
      if (entries.some(entry => !entry.isIntersecting)) close(false);
    }) : undefined;
    if (triggerRef.current) visibility?.observe(triggerRef.current);
    // Portaled options are outside a disabled fieldset, so explicitly close
    // when an ancestor disables the trigger during an in-flight operation.
    const fieldsets = typeof MutationObserver === "function" ? new MutationObserver(() => {
      if (triggerRef.current?.matches(":disabled")) close(false);
    }) : undefined;
    for (let ancestor = triggerRef.current?.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.tagName === "FIELDSET") fieldsets?.observe(ancestor, { attributes: true, attributeFilter: ["disabled"] });
    }
    return () => {
      fieldsets?.disconnect();
      observer?.disconnect();
      visibility?.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      host?.removeEventListener("close", outside);
      if (typeof panel.hidePopover === "function" && panel.matches(":popover-open")) panel.hidePopover();
    };
    // Opening owns focus; changing a label or parent value must not steal it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, host]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // If options disappear or are disabled during an open menu, recover focus.
  useLayoutEffect(() => {
    if (!open) return;
    const next = getPosition();
    // Re-measure real DOM geometry after the option list changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPosition(old => old.top === next.top && old.left === next.left && old.width === next.width && old.maxHeight === next.maxHeight ? old : next);
    const index = optionRefs.current.indexOf(document.activeElement as HTMLButtonElement);
    if (!enabled.includes(index) && document.activeElement !== triggerRef.current) optionRefs.current[enabled[0]]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options]);

  function choose(index: number) {
    const option = options[index];
    if (disabled || !option || option.disabled) return;
    if (triggerRef.current?.matches(":disabled")) { close(false); return; }
    close();
    if (option.value !== value) onChange(option.value);
  }

  function onOptionKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let target: number | undefined;
    const current = enabled.indexOf(index);
    if (event.key === "ArrowDown") target = enabled[(current + 1) % enabled.length];
    else if (event.key === "ArrowUp") target = enabled[(current - 1 + enabled.length) % enabled.length];
    else if (event.key === "Home") target = enabled[0];
    else if (event.key === "End") target = enabled[enabled.length - 1];
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
    else if (event.key === "Tab") { close(); return; } // Resume natural tab order from the trigger.
    else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const now = event.timeStamp;
      const char = event.key.toLocaleLowerCase();
      const previous = now - search.current.time < 600 ? search.current.text : "";
      const term = previous && [...previous].every(c => c === char) ? char : previous + char;
      search.current = { text: term, time: now };
      const order = [...enabled.slice(current + 1), ...enabled.slice(0, current + 1)];
      target = order.find(i => options[i].label.toLocaleLowerCase().startsWith(term));
    } else return;
    event.preventDefault();
    if (target !== undefined) { optionRefs.current[target]?.focus({ preventScroll: true }); optionRefs.current[target]?.scrollIntoView?.({ block: "nearest" }); }
  }

  return <span className={`block min-w-0 ${className}`}>
    {label && <span className={hideLabel ? "sr-only" : "block text-xs font-medium text-gray-600"}>{label}</span>}
    {/* Native form validation is mirrored on the accessible proxy button. */}
    {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
    <button ref={triggerRef}
      id={suppliedId} type="button" disabled={disabled} aria-label={ariaLabel ?? label} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={open ? listId : undefined} aria-invalid={invalid || undefined} aria-describedby={valueId}
      onClick={() => open ? close() : show()}
      onKeyDown={event => { if (!open && ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) { event.preventDefault(); show(event.key === "ArrowUp"); } }}
      className={`${label && !hideLabel ? "mt-1 " : ""}flex w-full min-w-0 items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50 ${preserveTriggerStyle ? "font-normal" : `rounded-lg border ${triggerStyle}`} ${FOCUS_RING} ${buttonClassName}`}>
      <span className="flex min-w-0 items-center gap-2">
        {selected?.icon && <span className="shrink-0" aria-hidden="true">{selected.icon}</span>}
        <span className="min-w-0"><span id={valueId} className={`block truncate ${!selected ? "text-gray-400" : ""}`}>{selected?.label ?? placeholder}{required && <span className="sr-only"> (required)</span>}</span>{showSelectedDetail && (selected?.detail || selected?.description) && <span className="block truncate text-[11px] font-normal text-gray-500">{selected.detail ?? selected.description}</span>}</span>
      </span>
      <ChevronDown className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
    {open && host && createPortal(<div ref={panelRef} id={listId} role="listbox" aria-label={ariaLabel ?? label ?? "Options"}
      popover="manual" style={{ position: "fixed", inset: "auto", margin: 0, ...position, overflowY: "auto" }}
      className={`z-[999] rounded-xl border border-slate-200 bg-white p-1 shadow-[0_16px_48px_-12px_rgba(15,23,42,0.25)] ${menuClassName}`}>
      {options.map((option, index) => <button key={`${option.value}:${index}`} ref={element => { optionRefs.current[index] = element; }} type="button" role="option" tabIndex={-1}
        disabled={option.disabled} aria-selected={option.value === value} onKeyDown={event => onOptionKey(event, index)} onClick={() => choose(index)}
        className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm ${FOCUS_RING} ${option.value === value ? "bg-green-50 font-semibold text-green-900" : "text-gray-700 hover:bg-gray-50"} disabled:cursor-not-allowed disabled:opacity-40`}>
        {option.icon && <span className="shrink-0" aria-hidden="true">{option.icon}</span>}
        <span className="min-w-0 flex-1"><span className={menuMinWidth ? "block whitespace-normal break-words" : "block truncate"}>{option.label}</span>{(option.detail || option.description) && <span className="block truncate text-[11px] font-normal text-gray-500">{option.detail ?? option.description}</span>}</span>
        {option.value === value && <Check className="h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />}
      </button>)}
    </div>, host)}
  </span>;
}



