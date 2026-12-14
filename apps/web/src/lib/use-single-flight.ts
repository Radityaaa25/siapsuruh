"use client";

import { useCallback, useRef, useState } from "react";

export function useSingleFlight() {
  const running = useRef(false);
  const [pending, setPending] = useState(false);

  const run = useCallback(async (action: () => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    try {
      await action();
      return true;
    } finally {
      running.current = false;
      setPending(false);
    }
  }, []);

  return { pending, run };
}
