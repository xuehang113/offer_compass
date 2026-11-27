import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CaretGlyph, panelStyle, triggerStyle, usePopover, isPhone, SheetBackdrop } from './Popover';

export interface SelectOption {
  value: string;
  label: string;
  /** Secondary line, e.g. the department behind a position. */
  hint?: string;
  /** Small leading dot, used for status colours. */
  dot?: string;
  color?: string;
  disabled?: boolean;
  disabledNote?: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  compact?: boolean;
  /** Panel width; defaults to the trigger's own width. */
  panelWidth?: number;
  ariaLabel?: string;
}

const MAX_PANEL_HEIGHT = 264;

const Select: React.FC<SelectProps> = ({
  value, options, onChange, placeholder = '请选择', invalid, compact, panelWidth, ariaLabel
}) => {
  const [open, setOpen] = useState(false);
  const close = React.useCallback(() => setOpen(false), []);
  const { anchorRef, panelRef, rect } = usePopover(open, close);
  const listRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const selectedIndex = options.findIndex(option => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  useEffect(() => {
    if (!open) return;
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
    const frame = requestAnimationFrame(() => {
      const list = listRef.current;
      const current = list?.querySelector<HTMLElement>('[data-selected="1"]');
      if (!list || !current) return;
      list.scrollTop = current.offsetTop - list.clientHeight / 2 + current.offsetHeight / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [open, selectedIndex]);

  const commit = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    setOpen(false);
  };

  const step = (delta: number) => {
    setActive(current => {
      let next = current;
      for (let i = 0; i < options.length; i++) {
        next = (next + delta + options.length) % options.length;
        if (!options[next].disabled) return next;
      }
      return current;
    });
  };

  const onTriggerKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      step(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (open && event.key === 'Enter') {
      event.preventDefault();
      commit(active);
    }
  };

  const width = panelWidth ?? (rect ? Math.max(rect.width, 180) : 220);

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen(current => !current)}
        onKeyDown={onTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className="field-trigger"
        style={triggerStyle(open, invalid, compact)}
      >
        <span style={{
          minWidth: 0, display: 'flex', alignItems: 'center', gap: '7px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          color: selected ? (selected.color || 'var(--text-primary)') : 'var(--text-faint)'
        }}>
          {selected?.dot && (
            <span style={{ flexShrink: 0, width: '6px', height: '6px', borderRadius: '50%', background: selected.dot }} />
          )}
          {selected ? selected.label : placeholder}
        </span>
        <span style={{ flexShrink: 0, display: 'flex', color: open ? 'var(--accent)' : 'var(--text-muted)' }}>
          <CaretGlyph open={open} />
        </span>
      </button>

      {open && rect && createPortal(
        <>
        <SheetBackdrop />
        <div
          ref={panelRef}
          role="listbox"
          aria-label={ariaLabel}
          style={{ ...panelStyle(rect, width, MAX_PANEL_HEIGHT), ...(isPhone() ? null : { padding: '6px' }) }}
        >
          <div ref={listRef} style={{ maxHeight: isPhone() ? '56vh' : `${MAX_PANEL_HEIGHT - 12}px`, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1px' }}>
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === active;
              return (
                <button
                  key={option.value || `empty-${index}`}
                  type="button"
                  role="option"
                  className="field-option"
                  aria-selected={isSelected}
                  data-selected={isSelected ? '1' : '0'}
                  disabled={option.disabled}
                  onClick={() => commit(index)}
                  onMouseEnter={() => !option.disabled && setActive(index)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '8px',
                    width: '100%', textAlign: 'left', padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)', border: 'none',
                    background: isSelected ? 'var(--accent-light)' : isActive && !option.disabled ? 'var(--bg-hover)' : 'transparent',
                    color: option.disabled ? 'var(--text-faint)' : isSelected ? 'var(--accent-ink)' : 'var(--text-primary)',
                    fontSize: '13px',
                    fontWeight: isSelected ? '600' : '500',
                    cursor: option.disabled ? 'default' : 'pointer',
                    transition: 'background 0.12s'
                  }}
                >
                  {option.dot && (
                    <span style={{
                      flexShrink: 0, width: '6px', height: '6px', borderRadius: '50%',
                      background: option.dot, opacity: option.disabled ? 0.4 : 1
                    }} />
                  )}
                  <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {option.label}
                    {option.hint && (
                      <span style={{ color: 'var(--text-muted)', fontWeight: '400' }}> · {option.hint}</span>
                    )}
                  </span>
                  {option.disabled && option.disabledNote && (
                    <span style={{ flexShrink: 0, fontSize: '11.5px', color: 'var(--text-faint)' }}>{option.disabledNote}</span>
                  )}
                  {isSelected && !option.disabled && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        </>,
        document.body
      )}
    </>
  );
};

export default Select;
