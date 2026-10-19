"use client";

import { useRef, type ReactNode } from "react";

/**
 * Spatial UI: children are stacked layers that tilt in 3D with the pointer.
 * Each child should set its own depth with style={{ transform: "translateZ(…)" }}.
 * Respects prefers-reduced-motion (no tilt).
 */
export function TiltStage({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  function onMove(e: React.PointerEvent) {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 12}deg)`;
  }

  function reset() {
    if (ref.current) ref.current.style.transform = "rotateY(-8deg) rotateX(6deg)";
  }

  return (
    <div className={`stage ${className}`} onPointerMove={onMove} onPointerLeave={reset}>
      <div ref={ref} className="stage-layer relative" style={{ transform: "rotateY(-8deg) rotateX(6deg)" }}>
        {children}
      </div>
    </div>
  );
}
