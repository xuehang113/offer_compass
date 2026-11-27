import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { panelStyle, triggerStyle, usePopover, isPhone, SheetBackdrop } from './Popover';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MONTH_LABEL = (year: number, month: number) => `${year} 年 ${month + 1} 月`;

const pad = (value: number) => String(value).padStart(2, '0');

export const toDateKey = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const fromDateKey = (key: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
};

const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);
const shiftMonth = (date: Date, delta: number) => new Date(date.getFullYear(), date.getMonth() + delta, 1);
const shiftDays = (date: Date, delta: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + delta);
  return next;
};

const navButtonStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  width: '26px', height: '26px', borderRadius: '8px',
  border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)',
  color: 'var(--text-secondary)', cursor: 'pointer', padding: 0
};

const Chevron: React.FC<{ direction: 'left' | 'right' }> = ({ direction }) => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points={direction === 'left' ? '15 18 9 12 15 6' : '9 18 15 12 9 6'} />
  </svg>
);

const CalendarGlyph: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

const ClockGlyph: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </svg>
);

interface DateFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  min?: string;
  max?: string;
  /** Shown under the calendar, e.g. 今天 / 明天. */
  shortcuts?: Array<{ label: string; value: string }>;
}

export const DateField: React.FC<DateFieldProps> = ({ value, onChange, placeholder = '选择日期', invalid, min, max, shortcuts }) => {
  const [open, setOpen] = useState(false);
  const close = React.useCallback(() => setOpen(false), []);
  const { anchorRef, panelRef, rect } = usePopover(open, close);

  const selected = fromDateKey(value);
  const todayKey = toDateKey(new Date());
  const [visible, setVisible] = useState<Date>(() => startOfMonth(selected || new Date()));

  useEffect(() => {
    if (open) setVisible(startOfMonth(fromDateKey(value) || new Date()));
  }, [open, value]);

  const blocked = (key: string) => Boolean((min && key < min) || (max && key > max));

  const cells = React.useMemo(() => {
    const first = startOfMonth(visible);
    const lead = first.getDay();
    return Array.from({ length: 42 }, (_, index) => shiftDays(first, index - lead));
  }, [visible]);

  const pick = (date: Date) => {
    const key = toDateKey(date);
    if (blocked(key)) return;
    onChange(key);
    setOpen(false);
  };

  const label = selected
    ? `${toDateKey(selected)} 周${WEEKDAYS[selected.getDay()]}`
    : placeholder;

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen(current => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="field-trigger"
        style={triggerStyle(open, invalid)}
      >
        <span className={selected ? 'num' : undefined} style={{ color: selected ? 'var(--text-primary)' : 'var(--text-faint)' }}>
          {label}
        </span>
        <span style={{ color: open ? 'var(--accent)' : 'var(--text-muted)', display: 'flex' }}><CalendarGlyph /></span>
      </button>

      {open && rect && createPortal(
        <>
        <SheetBackdrop />
        <div ref={panelRef} role="dialog" aria-label="选择日期" style={panelStyle(rect, 268, 300)}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
            <button type="button" onClick={() => setVisible(current => shiftMonth(current, -1))} style={navButtonStyle} aria-label="上个月" className="cal-nav">
              <Chevron direction="left" />
            </button>
            <span className="num" style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              {MONTH_LABEL(visible.getFullYear(), visible.getMonth())}
            </span>
            <button type="button" onClick={() => setVisible(current => shiftMonth(current, 1))} style={navButtonStyle} aria-label="下个月" className="cal-nav">
              <Chevron direction="right" />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', marginBottom: '2px' }}>
            {WEEKDAYS.map((day, index) => (
              <span key={day} style={{
                textAlign: 'center', fontSize: '11px', fontWeight: '600', padding: '4px 0',
                color: index === 0 || index === 6 ? 'var(--text-faint)' : 'var(--text-muted)'
              }}>
                {day}
              </span>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
            {cells.map(date => {
              const key = toDateKey(date);
              const inMonth = date.getMonth() === visible.getMonth();
              const isSelected = key === value;
              const isToday = key === todayKey;
              const disabled = blocked(key);
              return (
                <button
                  key={key}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(date)}
                  className="num cal-day"
                  style={{
                    height: '30px', borderRadius: '8px', border: 'none', padding: 0,
                    fontSize: '12.5px',
                    fontWeight: isSelected || isToday ? '700' : '500',
                    cursor: disabled ? 'default' : 'pointer',
                    background: isSelected ? 'var(--accent)' : 'transparent',
                    color: disabled
                      ? 'var(--text-faint)'
                      : isSelected
                        ? '#ffffff'
                        : isToday
                          ? 'var(--accent-ink)'
                          : inMonth ? 'var(--text-primary)' : 'var(--text-faint)',
                    opacity: disabled ? 0.45 : 1,
                    transition: 'background 0.12s, color 0.12s'
                  }}
                  onMouseEnter={event => {
                    if (disabled || isSelected) return;
                    event.currentTarget.style.background = 'var(--accent-light)';
                  }}
                  onMouseLeave={event => {
                    if (isSelected) return;
                    event.currentTarget.style.background = 'transparent';
                  }}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>

          {shortcuts && shortcuts.length > 0 && (
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '10px',
              paddingTop: '10px', borderTop: '1px solid var(--border-subtle)'
            }}>
              {shortcuts.map(shortcut => (
                <button
                  key={shortcut.label}
                  type="button"
                  className="cal-chip"
                  onClick={() => { if (!blocked(shortcut.value)) { onChange(shortcut.value); setOpen(false); } }}
                  style={{
                    padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: '500',
                    cursor: 'pointer',
                    border: `1px solid ${shortcut.value === value ? 'transparent' : 'var(--border-default)'}`,
                    background: shortcut.value === value ? 'var(--accent)' : 'var(--bg-secondary)',
                    color: shortcut.value === value ? '#ffffff' : 'var(--text-secondary)'
                  }}
                >
                  {shortcut.label}
                </button>
              ))}
            </div>
          )}
        </div>
        </>,
        document.body
      )}
    </>
  );
};

const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour));
const MINUTES = ['00', '10', '15', '20', '30', '40', '45', '50'];

/** Sentinel value meaning "only the date matters". */
export const ANY_TIME = 'any';
const ANY_TIME_LABEL = '不限';

interface TimeFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  /** Offers a 不限 choice for arrangements without a settled clock time. */
  allowAny?: boolean;
}

export const TimeField: React.FC<TimeFieldProps> = ({ value, onChange, placeholder = '选择时间', invalid, allowAny }) => {
  const [open, setOpen] = useState(false);
  const close = React.useCallback(() => setOpen(false), []);
  const { anchorRef, panelRef, rect } = usePopover(open, close);
  const hourListRef = useRef<HTMLDivElement>(null);

  const isAny = value === ANY_TIME;
  const [hour, minute] = value && !isAny ? value.split(':') : ['', ''];

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const list = hourListRef.current;
      const active = list?.querySelector<HTMLElement>('[data-active="1"]');
      if (!list || !active) return;
      list.scrollTop = active.offsetTop - list.clientHeight / 2 + active.offsetHeight / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const set = (nextHour: string, nextMinute: string) => onChange(`${nextHour}:${nextMinute}`);

  const columnStyle: React.CSSProperties = {
    maxHeight: isPhone() ? '38vh' : '186px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px', paddingRight: '2px'
  };

  const optionStyle = (active: boolean): React.CSSProperties => ({
    padding: '6px 0', borderRadius: '8px', border: 'none', cursor: 'pointer',
    fontSize: '12.5px', fontWeight: active ? '700' : '500',
    background: active ? 'var(--accent)' : 'transparent',
    color: active ? '#ffffff' : 'var(--text-primary)',
    transition: 'background 0.12s'
  });

  const hover = (event: React.MouseEvent<HTMLButtonElement>, active: boolean, enter: boolean) => {
    if (active) return;
    event.currentTarget.style.background = enter ? 'var(--accent-light)' : 'transparent';
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen(current => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="field-trigger"
        style={triggerStyle(open, invalid)}
      >
        <span className={value && !isAny ? 'num' : undefined} style={{ color: value ? 'var(--text-primary)' : 'var(--text-faint)' }}>
          {isAny ? ANY_TIME_LABEL : (value || placeholder)}
        </span>
        <span style={{ color: open ? 'var(--accent)' : 'var(--text-muted)', display: 'flex' }}><ClockGlyph /></span>
      </button>

      {open && rect && createPortal(
        <>
        <SheetBackdrop />
        <div ref={panelRef} role="dialog" aria-label="选择时间" style={panelStyle(rect, 172, allowAny ? 282 : 244)}>
          {allowAny && (
            <button
              type="button"
              className="sheet-btn"
              onClick={() => { onChange(ANY_TIME); setOpen(false); }}
              style={{
                width: '100%', marginBottom: '8px', padding: '6px 0', borderRadius: '8px',
                fontSize: '12.5px', fontWeight: isAny ? '700' : '500', cursor: 'pointer',
                border: `1px solid ${isAny ? 'transparent' : 'var(--border-default)'}`,
                background: isAny ? 'var(--accent)' : 'var(--bg-secondary)',
                color: isAny ? '#ffffff' : 'var(--text-secondary)'
              }}
            >
              {ANY_TIME_LABEL}
            </button>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <p className="eyebrow" style={{ color: 'var(--text-muted)', marginBottom: '6px', textAlign: 'center' }}>时</p>
              <div ref={hourListRef} style={columnStyle}>
                {HOURS.map(item => {
                  const active = item === hour;
                  return (
                    <button key={item} type="button" data-active={active ? '1' : '0'} className="num time-opt"
                      onClick={() => set(item, minute || '00')}
                      style={optionStyle(active)}
                      onMouseEnter={event => hover(event, active, true)}
                      onMouseLeave={event => hover(event, active, false)}>
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="eyebrow" style={{ color: 'var(--text-muted)', marginBottom: '6px', textAlign: 'center' }}>分</p>
              <div style={columnStyle}>
                {MINUTES.map(item => {
                  const active = item === minute;
                  return (
                    <button key={item} type="button" className="num time-opt"
                      onClick={() => set(hour || '10', item)}
                      style={optionStyle(active)}
                      onMouseEnter={event => hover(event, active, true)}
                      onMouseLeave={event => hover(event, active, false)}>
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="sheet-btn"
            onClick={close}
            style={{
              width: '100%', marginTop: '10px', padding: '7px 0', borderRadius: 'var(--radius-sm)',
              border: 'none', background: 'var(--accent)', color: '#ffffff',
              fontSize: '12.5px', fontWeight: '600', cursor: 'pointer'
            }}
          >
            完成
          </button>
        </div>
        </>,
        document.body
      )}
    </>
  );
};
