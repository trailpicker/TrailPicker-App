"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Shared native modal shell extracted from TripPlanner/ConsumableEventDialog.
// Keep native top-layer focus/inert behavior and the existing Select portal host.
export default function PlannerDialog({ open = true, id, labelledBy, onDismiss, children, size = "md", scroll = "dialog", dismissOnBackdrop = true }: {
  open?: boolean; id?: string; labelledBy: string; onDismiss: () => void; children: ReactNode;
  size?: "md" | "lg" | "xl" | "wide"; scroll?: "dialog" | "body"; dismissOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !open) return;
    if (!node.open) node.showModal();
    return () => { if (node.open) node.close(); };
  }, [open]);
  const width = { md: "max-w-md", lg: "max-w-[560px]", xl: "max-w-xl", wide: "max-w-4xl" }[size];
  return <dialog ref={ref} id={id} hidden={!open} aria-labelledby={labelledBy}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => {
      if (!dismissOnBackdrop || event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onDismiss();
    }}
    className={`m-auto w-[calc(100%-2rem)] ${width} ${scroll === "body" ? "max-h-[85dvh] overflow-hidden" : "max-h-[min(85dvh,760px)] overflow-y-auto"} rounded-2xl border border-gray-200 bg-white p-0 text-left shadow-2xl backdrop:bg-gray-950/40`}>
    {children}
  </dialog>;
}

export const plannerDialogHeader = "flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-5 py-4";
export const plannerDialogClose = "rounded-md p-2 text-gray-500 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-green-700";
