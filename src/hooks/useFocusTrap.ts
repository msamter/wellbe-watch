import { RefObject, useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => {
    if (el.closest('[inert], [aria-hidden="true"]')) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

/**
 * Lightweight WCAG 2.1 dialog focus trap with initial focus placement and focus return on close.
 * Safe in sandboxed iframes (guards all focus operations against errors).
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean
): void {
  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const prevFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Defer one frame so animating sheets / lazy mounts are in the DOM before focusing
    const rafId = window.requestAnimationFrame(() => {
      try {
        const el = containerRef.current;
        if (!el) return;
        if (!el.contains(document.activeElement)) {
          el.focus({ preventScroll: true });
        }
      } catch {
        // Ignore focus errors inside restricted iframes
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const el = containerRef.current;
      if (!el) return;

      const focusables = getFocusableElements(el);
      if (focusables.length === 0) {
        e.preventDefault();
        try {
          el.focus({ preventScroll: true });
        } catch {
          // Ignore focus errors
        }
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!current || current === el || current === first || !el.contains(current)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (!current || current === last || !el.contains(current)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', onKeyDown, true);
      if (prevFocused && prevFocused.isConnected) {
        try {
          prevFocused.focus({ preventScroll: true });
        } catch {
          // Ignore focus restoration errors
        }
      }
    };
  }, [containerRef, active]);
}
