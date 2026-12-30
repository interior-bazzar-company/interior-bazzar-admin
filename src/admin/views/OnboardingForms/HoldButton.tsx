import { useEffect, useRef, useState } from "react";
import { cx } from "@/utils/cx";

/** Press-and-hold action button for destructive / sensitive writes.
 *  - Shows a smooth fill bar + remaining countdown while held.
 *  - Releasing early, dragging off, blur, or keyUp cancels cleanly. */
export function HoldButton({
  label,
  holdMs,
  tone = "brand",
  disabled = false,
  busy = false,
  onComplete,
  className,
}: {
  label: string;
  holdMs: number;
  tone?: "brand" | "danger";
  disabled?: boolean;
  busy?: boolean;
  onComplete: () => void;
  className?: string;
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const firedRef = useRef(false);

  const stop = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setProgress(0);
    firedRef.current = false;
  };

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const begin = () => {
    if (disabled || busy || holding) return;
    firedRef.current = false;
    setHolding(true);
    startRef.current = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - startRef.current) / holdMs);
      setProgress(p);
      if (p >= 1) {
        if (!firedRef.current) {
          firedRef.current = true;
          rafRef.current = null;
          setHolding(false);
          setProgress(0);
          onComplete();
        }
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const remaining = Math.max(0, ((1 - progress) * holdMs) / 1000).toFixed(1);
  const active = holding && !disabled && !busy;

  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled || busy}
      onPointerDown={begin}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={stop}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          begin();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") stop();
      }}
      className={cx(
        "relative inline-flex select-none items-center justify-center overflow-hidden rounded-lg px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2",
        tone === "danger"
          ? "border border-error-solid bg-error-solid text-white hover:bg-error-solid_hover focus:ring-error"
          : "border border-brand bg-brand-primary text-brand-secondary hover:bg-brand-secondary focus:ring-brand",
        (disabled || busy) && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "pointer-events-none absolute inset-y-0 left-0",
          tone === "danger" ? "bg-black/30" : "bg-brand-solid/35",
        )}
        style={{ width: `${Math.round(progress * 100)}%` }}
      />
      <span className="relative z-10 whitespace-nowrap tnum">
        {busy ? "Working…" : active ? `Keep holding… ${remaining}s` : label}
      </span>
    </button>
  );
}
