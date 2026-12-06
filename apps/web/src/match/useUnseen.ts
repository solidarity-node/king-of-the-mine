import { useEffect, useState } from "react";
import type { ClickBatcher } from "@kingofthemine/core";

/** The gems mined by hand that the last read of the match does not count yet: the screen adds them to the stock. */
export function useUnseen(batcher: ClickBatcher): number {
  const [unseen, setUnseen] = useState(batcher.unseen);
  useEffect(() => batcher.subscribe(() => setUnseen(batcher.unseen)), [batcher]);
  return unseen;
}
