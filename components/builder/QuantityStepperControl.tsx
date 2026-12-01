"use client";

/** Shared Builder and Inventory quantity pill. Mutation policy stays with its caller. */
export default function QuantityStepperControl({quantityLabel, onChange, decreaseDisabled=false, increaseDisabled=false, isPending=false, decreaseLabel="Decrease quantity", increaseLabel="Increase quantity", wide=false, onSetQuantity, quantityInputLabel="Set quantity"}: {
    quantityLabel: string | number; onChange: (delta: number) => void;
    decreaseDisabled?: boolean; increaseDisabled?: boolean; isPending?: boolean;
    decreaseLabel?: string; increaseLabel?: string; wide?: boolean; onSetQuantity?: (quantity: number) => void; quantityInputLabel?: string;
}) {
    return (
        <div
            className={`
            builder-quantity-stepper flex items-center rounded-full border border-gray-300 bg-white shrink-0
            transition
            ${isPending ? "opacity-60" : ""}
            `}
        >
            <button
                type="button"
                onClick={() => onChange(-1)}
                disabled={decreaseDisabled}
                aria-label={decreaseLabel}
                className="
                w-6 h-6 max-md:w-9 max-md:h-9
                flex items-center justify-center
                text-gray-500
                hover:text-red-600
                disabled:opacity-30
                disabled:hover:text-gray-500
                transition
                cursor-pointer
                "
            >
                −
            </button>

            {onSetQuantity ? <input key={String(quantityLabel)} type="text" inputMode="decimal" aria-label={quantityInputLabel}
                title="Type a quantity, then press Enter" defaultValue={quantityLabel} disabled={isPending}
                className="w-16 min-w-0 rounded-sm bg-transparent px-0.5 text-center text-xs font-semibold tabular-nums text-gray-700 focus:outline-1 focus:outline-blue-500"
                onFocus={e=>e.currentTarget.select()}
                onBlur={e=>{const raw=e.currentTarget.value.trim();const next=Number(raw);if(raw&&/^\d+(?:\.\d{0,3})?$/.test(raw)&&Number.isFinite(next)&&next>=0&&next<=10000&&next!==Number(quantityLabel))onSetQuantity(next);else e.currentTarget.value=String(quantityLabel);}}
                onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur();}else if(e.key==="Escape"){e.preventDefault();e.currentTarget.value=String(quantityLabel);e.currentTarget.blur();}}} /> : <span className={`${wide ? "min-w-6 px-1" : "w-6"} text-center text-xs font-semibold text-gray-700 select-none`}>
                {quantityLabel}
            </span>}

            <button
                type="button"
                onClick={() => onChange(1)}
                aria-label={increaseLabel}
                disabled={increaseDisabled}
                className="
                w-6 h-6 max-md:w-9 max-md:h-9
                flex items-center justify-center
                text-gray-500
                hover:text-green-700
                disabled:opacity-30
                disabled:hover:text-gray-500
                transition
                cursor-pointer
                "
            >
                +
            </button>
        </div>
    );
}


