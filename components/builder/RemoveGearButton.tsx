"use client";

import RemoveItemControl from "@/components/builder/RemoveItemControl";
import { removeGear } from "@/lib/tracked-build-actions";

type Props = {
  itemId: string;
  buildId: string;
};

export default function RemoveGearButton({
  itemId,
  buildId,
}: Props) {
  return (
    <form action={removeGear}>
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="buildId" value={buildId} />

      <RemoveItemControl type="submit" />
    </form>
  );
}

