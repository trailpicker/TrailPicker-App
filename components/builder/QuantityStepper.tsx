"use client";

import { useOptimistic, useTransition } from "react";
import QuantityStepperControl from "@/components/builder/QuantityStepperControl";
import { updateQuantity } from "@/lib/tracked-build-actions";

type Props = {
    itemId: string;
    buildId: string;
    quantity: number;
};

export default function QuantityStepper({
    itemId,
    buildId,
    quantity,
}: Props) {
    const [isPending, startTransition] = useTransition();

    const [optimisticQuantity, setOptimisticQuantity] = useOptimistic(
        quantity,
        (_state: number, newValue: number) => newValue
    );

    function change(delta: number) {
        const next = Math.max(1, optimisticQuantity + delta);

        startTransition(async () => {
            setOptimisticQuantity(next);

            const formData = new FormData();
            formData.append("itemId", itemId);
            formData.append("buildId", buildId);
            formData.append("delta", delta.toString());

            await updateQuantity(formData);
        });
    }

    return <QuantityStepperControl quantityLabel={optimisticQuantity} onChange={change}
        decreaseDisabled={optimisticQuantity <= 1} isPending={isPending} />;
}
