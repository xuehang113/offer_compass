import React, { useCallback, useEffect, useState } from 'react';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  /** 'danger' for destructive actions, 'default' otherwise. */
  tone?: 'danger' | 'default';
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

/**
 * Themed replacement for window.confirm: returns a promise plus the element to render.
 */
export const useConfirm = () => {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback((options: ConfirmOptions) =>
    new Promise<boolean>(resolve => setPending({ ...options, resolve })), []);

  const settle = useCallback((confirmed: boolean) => {
    setPending(current => {
      current?.resolve(confirmed);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') settle(false);
      if (event.key === 'Enter') settle(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending, settle]);

  const isDanger = pending?.tone === 'danger';

  const dialog = pending ? (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 90,
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'
    }}>
      <div
        style={{ position: 'absolute', inset: 0, background: 'rgba(27,35,64,0.34)', backdropFilter: 'blur(4px)' }}
        onClick={() => settle(false)}
      />
      <div className="slide-in" role="dialog" aria-modal="true" style={{
        position: 'relative', width: '100%', maxWidth: '380px',
        background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)', overflow: 'hidden'
      }}>
        <div style={{ padding: '20px 22px 6px' }}>
          <h2 style={{ fontSize: '15.5px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            {pending.title}
          </h2>
          {pending.message && (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '7px', lineHeight: 1.6 }}>
              {pending.message}
            </p>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', padding: '16px 22px 18px' }}>
          <button
            onClick={() => settle(false)}
            style={{
              padding: '7px 16px', borderRadius: 'var(--radius-sm)', fontSize: '13px', fontWeight: '500',
              color: 'var(--text-secondary)', background: 'transparent',
              border: '1px solid var(--border-default)', cursor: 'pointer', transition: 'all 0.15s'
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
          >
            {pending.cancelText || '取消'}
          </button>
          <button
            autoFocus
            onClick={() => settle(true)}
            style={{
              padding: '7px 18px', borderRadius: 'var(--radius-sm)', fontSize: '13px', fontWeight: '600',
              color: '#ffffff', border: 'none', cursor: 'pointer', transition: 'all 0.18s',
              background: isDanger ? '#e8476b' : 'var(--accent-gradient)',
              boxShadow: isDanger ? '0 4px 14px rgba(232,71,107,0.32)' : 'var(--shadow-glow)'
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-1px)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; }}
          >
            {pending.confirmText || '确认'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { confirm, dialog };
};
