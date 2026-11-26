import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Shared trigger look for the themed date, time and select fields. */
export const triggerStyle = (open: boolean, invalid?: boolean, compact?: boolean): React.CSSProperties => ({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  padding: compact ? '7px 11px' : '9px 12px',
  borderRadius: 'var(--radius-sm)',
  border: `1px solid ${invalid ? '#fca5a5' : open ? 'var(--accent)' : 'var(--border-default)'}`,
  background: compact ? 'var(--bg-primary)' : 'var(--bg-secondary)',
  boxShadow: open ? '0 0 0 3px var(--accent-glow)' : 'none',
  color: 'var(--text-primary)',
  fontSize: '13px',
  textAlign: 'left',
  cursor: 'pointer',
  outline: 'none',
  transition: 'border-color 0.15s, box-shadow 0.15s'
});

/** Places a panel next to its trigger, flipping above when there is no room below. */
export const panelStyle = (rect: DOMRect, width: number, height: number): React.CSSProperties => {
  const gap = 6;
  const openUp = rect.bottom + gap + height > window.innerHeight && rect.top - gap - height > 0;
  return {
    position: 'fixed',
    top: openUp ? rect.top - gap - height : rect.bottom + gap,
    left: Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8)),
    width: `${width}px`,
    zIndex: 1200,
    background: 'var(--bg-card)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-lg)',
    padding: '12px',
    animation: 'popIn 0.12s ease-out'
  };
};

/** Anchors a popover to a trigger and closes it on outside click, Escape, scroll or resize. */
export const usePopover = (open: boolean, close: () => void) => {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    setRect(anchorRef.current.getBoundingClientRect());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (anchorRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
    };
    const reposition = () => {
      if (anchorRef.current) setRect(anchorRef.current.getBoundingClientRect());
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, close]);

  return { anchorRef, panelRef, rect };
};

export const CaretGlyph: React.FC<{ open: boolean }> = ({ open }) => (
  <svg
    width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);
