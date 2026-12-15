import { GripHorizontal } from "lucide-react";

export default function ResizeGrip({ orientation }: { orientation: "horizontal" | "vertical" }) {
  return (
    <span className={`flex h-2.5 w-12 shrink-0 items-center justify-center text-gray-400 group-hover:text-green-800 group-focus-visible:text-green-800 ${orientation === "vertical" ? "rotate-90" : ""}`}>
      <GripHorizontal className="h-3 w-5" aria-hidden="true" />
    </span>
  );
}

// Shared separator surface; orientation changes only its axis.
export function resizeSeparatorClass(orientation: "horizontal" | "vertical", resizing: boolean) {
  return `group box-border flex shrink-0 touch-none select-none items-center justify-center border-gray-100 focus-visible:outline-2 focus-visible:outline-green-700 ${orientation === "horizontal" ? "h-3 w-full cursor-row-resize border-b" : "w-3 cursor-col-resize border-r"} ${resizing ? "bg-green-50" : "bg-white hover:bg-gray-50"}`;
}
