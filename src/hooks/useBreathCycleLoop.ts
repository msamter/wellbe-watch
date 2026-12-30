import { useEffect, useRef } from 'react';

/**
 * Shared 60fps requestAnimationFrame delta loop for calm somatic/breathing timers.
 * Keeps delta clamped to <= 0.25s so tab switches never cause sudden timer jumps.
 */
export function useBreathFrameLoop(active: boolean, onFrame: (dtSec: number) => void): void {
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    let rafId = 0;
    let lastTs = performance.now();

    const frame = (nowTs: number) => {
      const dtSec = Math.min(0.25, Math.max(0, (nowTs - lastTs) / 1000));
      lastTs = nowTs;
      onFrameRef.current(dtSec);
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [active]);
}

export function cubicEaseInOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}
