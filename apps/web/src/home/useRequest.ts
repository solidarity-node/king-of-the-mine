import { useState } from "react";
import { messageOf } from "@kingofthemine/core";

/** Runs a request of the home page, shows its error, and opens the match it returns, if any. */
export type RunRequest = (request: () => Promise<unknown>, openMatch?: (id: number) => void) => Promise<void>;

/** The requests of a screen: one error at a time, cleared when the next request starts. */
export function useRequest(): { error: string | null; run: RunRequest } {
  const [error, setError] = useState<string | null>(null);
  const run: RunRequest = async (request, openMatch) => {
    setError(null);
    try {
      const result = await request();
      if (typeof result === "number" && openMatch) openMatch(result);
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return { error, run };
}
