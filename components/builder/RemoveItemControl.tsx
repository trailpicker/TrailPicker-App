"use client";

/** Exact Builder remove affordance, also used for inventory draft records. */
export default function RemoveItemControl({type="button", title="Remove item", label=title, onClick, disabled=false}: {
  type?: "button" | "submit"; title?: string; label?: string; onClick?: () => void; disabled?: boolean;
}) {
  return (
      <button
        className="
          ml-2
          text-gray-400
          hover:text-red-600
          disabled:opacity-30 disabled:hover:text-gray-400
          text-2xl
          font-semibold
          cursor-pointer
          transition
        "
        type={type}
        title={title}
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
      >
        ×
      </button>
  );
}
