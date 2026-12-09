"use client";

import { useEffect, useRef } from "react";
import { formatNis } from "@/lib/freelance";

/**
 * The big figure of a ticket counts up on arrival (the owner, 9/12: ״תוסיף
 * אנימציה״). The server renders the final value, so nothing shifts and a
 * reader without JavaScript or with reduced motion sees the number at once;
 * the effect only drives the text of the span - no state, no re-render.
 */
export function CountNis({ value, duration = 900, className }: { value: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = formatNis(Math.round(value * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return (
    <span ref={ref} className={className} dir="ltr">
      {formatNis(value)}
    </span>
  );
}
