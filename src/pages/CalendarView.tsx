import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Application, ApplicationTodo } from '../types';
import { applicationStore } from '../store/useAppStore';
import {
  statusConfig, todoTypeConfig, todoTypeLabel, formatTodoTime, parseDate,
  urgencyOf, urgencyTone, outcomeTone, withAlpha
} from '../utils/helpers';
import Icon from '../components/Icon';
import TodoModal from '../components/TodoModal';
import { useDayTick } from '../hooks/useDayTick';
import { useRememberedState } from '../hooks/useViewMemory';
import { useIsMobile } from '../hooks/useMediaQuery';

type ViewMode = 'week' | 'month' | 'year';

interface TodoEvent {
  id: string;
  kind: 'todo';
  application: Application;
  todo: ApplicationTodo;
  start: number;
}

interface ApplyEvent {
  id: string;
  kind: 'application';
  application: Application;
  start: number;
}

type CalendarEvent = TodoEvent | ApplyEvent;

interface DayBucket {
  todos: TodoEvent[];
  applies: ApplyEvent[];
}

interface ModalState {
  date?: string;
  editTodo?: ApplicationTodo & { applicationId: string };
}

interface DayCell {
  date: Date;
  key: string;
  inMonth: boolean;
  allowed: boolean;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MONTH_LABELS = ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月'];
const FIRST_YEAR = 2026;
const LAST_YEAR = 2027;
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, index) => FIRST_YEAR + index);
const MAX_ROWS_PER_DAY = 2;
const GRID_WEEKS = 6;
/** Arrangements have no stored length, so overlap is judged against a one-hour window. */
const ASSUMED_MINUTES = 60;
/** 22px date circle + two 19px chips + 2px gaps + 11px padding = 75px; at 74px the second chip clipped. */
const MIN_CELL_HEIGHT = 88;

const EMPTY_DAY: DayBucket = { todos: [], applies: [] };

const toDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const fromDateKey = (key: string): Date => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const startOfWeek = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());

const inYearRange = (date: Date): boolean =>
  date.getFullYear() >= FIRST_YEAR && date.getFullYear() <= LAST_YEAR;

const clampYear = (year: number): number =>
  year < FIRST_YEAR ? FIRST_YEAR : year > LAST_YEAR ? LAST_YEAR : year;

const clampDay = (date: Date): Date =>
  date.getFullYear() < FIRST_YEAR ? new Date(FIRST_YEAR, 0, 1)
    : date.getFullYear() > LAST_YEAR ? new Date(LAST_YEAR, 11, 31)
      : date;

const monthStart = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), 1);

const daysInMonthOf = (year: number, month: number): number => new Date(year, month + 1, 0).getDate();

interface Tone {
  hex: string;
  bg: string;
  border: string;
  dashed?: boolean;
}

const OVERDUE = urgencyTone.overdue;

/** Type carries the colour so a glance tells 测评 from 面试; 已逾期 adds an outline, 已完成 goes quiet. */
const todoTone = (todo: ApplicationTodo): Tone => {
  if (todo.status === 'completed') {
    return {
      hex: 'var(--text-muted)',
      bg: 'var(--bg-sunken)',
      border: todo.outcome === 'failed' ? withAlpha(OVERDUE.hex, '55') : 'transparent'
    };
  }
  const type = todoTypeConfig[todo.type];
  return {
    hex: type.hex,
    bg: type.bgHex,
    border: urgencyOf(todo.scheduledAt) === 'overdue' ? OVERDUE.hex : 'transparent'
  };
};

/** 投递 records are history, not arrangements, so they stay off every accent and read as an outline. */
const APPLY_TONE: Tone = {
  hex: 'var(--text-muted)',
  bg: 'transparent',
  border: 'var(--border-strong)',
  dashed: true
};

const toneOf = (event: CalendarEvent): Tone =>
  event.kind === 'todo' ? todoTone(event.todo) : APPLY_TONE;

const ConflictDot: React.FC<{ size?: number }> = ({ size = 6 }) => (
  <span
    aria-hidden="true"
    style={{
      flexShrink: 0, width: `${size}px`, height: `${size}px`, borderRadius: '50%',
      border: `1.5px solid ${OVERDUE.hex}`, background: 'transparent'
    }}
  />
);

const Chevron: React.FC<{ direction: 'left' | 'right' }> = ({ direction }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points={direction === 'left' ? '15 18 9 12 15 6' : '9 18 15 12 9 6'} />
  </svg>
);

const EventChip: React.FC<{ event: CalendarEvent; faded?: boolean; conflict?: boolean }> = ({ event, faded, conflict }) => {
  const tone = toneOf(event);
  const done = event.kind === 'todo' && event.todo.status === 'completed';
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '4px',
      padding: '1px 6px', borderRadius: '5px',
      background: tone.bg,
      border: tone.border === 'transparent' ? '1px solid transparent' : `1px ${tone.dashed ? 'dashed' : 'solid'} ${tone.border}`,
      fontSize: '11.5px', lineHeight: '15px', fontWeight: '500',
      opacity: faded ? 0.5 : 1, overflow: 'hidden'
    }}>
      <span style={{ flexShrink: 0, fontWeight: '700', whiteSpace: 'nowrap', color: tone.hex }}>
        {event.application.company}
      </span>
      <span style={{
        minWidth: 0, fontWeight: '500', color: tone.hex, opacity: done ? 1 : 0.78,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        textDecoration: done ? 'line-through' : 'none'
      }}>
        {event.kind === 'todo' ? event.todo.title : '投递'}
      </span>
      {conflict && <ConflictDot size={5} />}
    </div>
  );
};

const CalendarView: React.FC = () => {
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const dayPanelHeadRef = useRef<HTMLDivElement>(null);
  useDayTick();

  const [applications, setApplications] = useState<Application[]>(applicationStore.getApplications());
  const [view, setView] = useRememberedState<ViewMode>('calendar:view', 'month');
  const [visibleMonth, setVisibleMonth] = useRememberedState('calendar:month', monthStart(clampDay(new Date())));
  const [selectedDate, setSelectedDate] = useRememberedState('calendar:day', toDateKey(clampDay(new Date())));
  const [yearInView, setYearInView] = useRememberedState('calendar:year', clampYear(new Date().getFullYear()));
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState | null>(null);

  const cellRefs = useRef(new Map<string, HTMLDivElement>());
  const focusTargetRef = useRef<string | null>(null);

  useEffect(() => {
    return applicationStore.subscribe(() => setApplications(applicationStore.getApplications()));
  }, []);

  const { days, conflicts } = useMemo(() => {
    const buckets: Record<string, DayBucket> = {};
    const bucketFor = (key: string): DayBucket => {
      if (!buckets[key]) buckets[key] = { todos: [], applies: [] };
      return buckets[key];
    };
    const pending: Array<{ id: string; start: number; end: number; label: string }> = [];

    applications.forEach(application => {
      const appliedAt = parseDate(application.appliedAt);
      if (appliedAt) {
        bucketFor(toDateKey(appliedAt)).applies.push({
          id: `apply-${application.id}`, kind: 'application', application, start: appliedAt.getTime()
        });
      }
      application.todos.forEach(todo => {
        const at = parseDate(todo.scheduledAt);
        if (!at) return;
        bucketFor(toDateKey(at)).todos.push({
          id: `todo-${todo.id}`, kind: 'todo', application, todo, start: at.getTime()
        });
        if (todo.status !== 'completed') {
          pending.push({
            id: todo.id,
            start: at.getTime(),
            end: at.getTime() + ASSUMED_MINUTES * 60000,
            label: `${application.company} ${todo.title}`
          });
        }
      });
    });

    Object.values(buckets).forEach(bucket => bucket.todos.sort((a, b) => a.start - b.start));

    pending.sort((a, b) => a.start - b.start);
    const clashes: Record<string, string> = {};
    for (let i = 0; i < pending.length; i++) {
      for (let j = i + 1; j < pending.length; j++) {
        if (pending[j].start >= pending[i].end) break;
        clashes[pending[i].id] = pending[j].label;
        clashes[pending[j].id] = pending[i].label;
      }
    }

    return { days: buckets, conflicts: clashes };
  }, [applications]);

  const dayAt = (key: string): DayBucket => days[key] || EMPTY_DAY;
  const conflictOf = (event: CalendarEvent): string | undefined =>
    event.kind === 'todo' ? conflicts[event.todo.id] : undefined;
  const dayHasConflict = (key: string): boolean =>
    dayAt(key).todos.some(event => !!conflicts[event.todo.id]);

  const today = new Date();
  const todayKey = toDateKey(today);
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();

  const leading = new Date(year, month, 1).getDay();
  const cells: DayCell[] = Array.from({ length: GRID_WEEKS * 7 }, (_, index) => {
    const date = new Date(year, month, 1 - leading + index);
    return {
      date,
      key: toDateKey(date),
      inMonth: date.getMonth() === month && date.getFullYear() === year,
      allowed: inYearRange(date)
    };
  });

  const monthTodoCount = cells.filter(cell => cell.inMonth)
    .reduce((sum, cell) => sum + dayAt(cell.key).todos.length, 0);
  const monthApplyCount = cells.filter(cell => cell.inMonth)
    .reduce((sum, cell) => sum + dayAt(cell.key).applies.length, 0);
  const selectedInGrid = cells.some(cell => cell.key === selectedDate);

  const monthTotals = useMemo(() => Array.from({ length: 12 }, (_, index) => {
    const prefix = `${yearInView}-${String(index + 1).padStart(2, '0')}`;
    let todos = 0;
    let applies = 0;
    Object.entries(days).forEach(([key, bucket]) => {
      if (!key.startsWith(prefix)) return;
      todos += bucket.todos.length;
      applies += bucket.applies.length;
    });
    return { todos, applies };
  }), [days, yearInView]);

  const yearTodoCount = monthTotals.reduce((sum, item) => sum + item.todos, 0);
  const yearApplyCount = monthTotals.reduce((sum, item) => sum + item.applies, 0);

  const selectedDateObj = fromDateKey(selectedDate);
  const selectedDay = dayAt(selectedDate);
  const selectedIsEmpty = selectedDay.todos.length === 0 && selectedDay.applies.length === 0;

  const weekStart = startOfWeek(selectedDateObj);
  const weekCells = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + index);
    return { date, key: toDateKey(date), allowed: inYearRange(date) };
  });
  const weekEnd = weekCells[6].date;
  const weekTodoCount = weekCells.reduce((sum, cell) => sum + dayAt(cell.key).todos.length, 0);
  const weekApplyCount = weekCells.reduce((sum, cell) => sum + dayAt(cell.key).applies.length, 0);

  const noApplications = applications.length === 0;

  useEffect(() => {
    const key = focusTargetRef.current;
    if (!key) return;
    focusTargetRef.current = null;
    cellRefs.current.get(key)?.focus();
  }, [selectedDate, visibleMonth, view]);

  const goToDate = (date: Date) => {
    if (!inYearRange(date)) return;
    setSelectedDate(toDateKey(date));
    setVisibleMonth(monthStart(date));
  };

  const stepMonth = (delta: number) => {
    const target = new Date(year, month + delta, 1);
    if (!inYearRange(target)) return;
    const day = Math.min(selectedDateObj.getDate(), daysInMonthOf(target.getFullYear(), target.getMonth()));
    setVisibleMonth(target);
    setSelectedDate(toDateKey(new Date(target.getFullYear(), target.getMonth(), day)));
  };

  const stepWeek = (delta: number) => {
    const target = new Date(selectedDateObj.getFullYear(), selectedDateObj.getMonth(), selectedDateObj.getDate() + delta * 7);
    goToDate(target);
  };

  const openMonth = (targetYear: number, targetMonth: number) => {
    const target = new Date(targetYear, targetMonth, 1);
    if (!inYearRange(target)) return;
    const day = Math.min(selectedDateObj.getDate(), daysInMonthOf(targetYear, targetMonth));
    setVisibleMonth(target);
    setSelectedDate(toDateKey(new Date(targetYear, targetMonth, day)));
    setView('month');
  };

  const goToday = () => {
    const anchor = clampDay(new Date());
    setSelectedDate(toDateKey(anchor));
    setVisibleMonth(monthStart(anchor));
    setYearInView(clampYear(new Date().getFullYear()));
  };

  const selectDay = (cell: { date: Date; key: string; allowed: boolean }) => {
    if (!cell.allowed) return;
    setSelectedDate(cell.key);
    setVisibleMonth(monthStart(cell.date));
    // On a phone the day's list sits below the grid; bring its heading into view after a tap.
    if (mobile) {
      requestAnimationFrame(() => dayPanelHeadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    }
  };

  const openCreate = (dateKey: string) => {
    if (noApplications) return;
    setModal({ date: dateKey });
  };

  const openEdit = (event: TodoEvent) => {
    setModal({ editTodo: { ...event.todo, applicationId: event.application.id } });
  };

  const canStepMonth = (delta: number) => inYearRange(new Date(year, month + delta, 1));
  const canStepWeek = (delta: number) =>
    inYearRange(new Date(selectedDateObj.getFullYear(), selectedDateObj.getMonth(), selectedDateObj.getDate() + delta * 7));

  const arrowStyle = (enabled: boolean): React.CSSProperties => ({
    width: mobile ? '40px' : '30px', height: mobile ? '40px' : '30px', display: 'flex', alignItems: 'center', justifyContent: 'center',
    borderRadius: '50%', border: '1px solid var(--border-default)', background: 'var(--bg-secondary)',
    color: 'var(--text-secondary)', cursor: enabled ? 'pointer' : 'not-allowed',
    transition: 'all 0.15s', padding: 0, opacity: enabled ? 1 : 0.4
  });

  const pillStyle: React.CSSProperties = {
    padding: mobile ? '9px 16px' : '6px 14px', borderRadius: '20px', fontSize: '13px', fontWeight: '600',
    border: '1px solid var(--border-default)', background: 'var(--bg-secondary)',
    color: 'var(--text-secondary)', cursor: 'pointer', transition: 'all 0.15s'
  };

  const addStyle: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: '4px',
    padding: mobile ? '9px 14px' : '4px 10px', borderRadius: '20px', fontSize: mobile ? '13px' : '12px', fontWeight: '600',
    border: '1px solid var(--border-default)', background: 'var(--bg-secondary)',
    color: noApplications ? 'var(--text-faint)' : 'var(--accent-ink)',
    cursor: noApplications ? 'not-allowed' : 'pointer', transition: 'all 0.15s'
  };

  const headerCount = (todos: number, applies: number, scope: string) => (
    <>
      {scope} <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{todos}</span> 条安排
      <span style={{ color: 'var(--border-strong)', margin: '0 5px' }}>·</span>
      <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{applies}</span> 条投递
    </>
  );

  const title = view === 'month'
    ? `${month + 1} 月`
    : view === 'year'
      ? `${yearInView} 年`
      : weekStart.getMonth() === weekEnd.getMonth()
        ? `${weekStart.getMonth() + 1} 月 ${weekStart.getDate()} – ${weekEnd.getDate()} 日`
        : `${weekStart.getMonth() + 1} 月 ${weekStart.getDate()} 日 – ${weekEnd.getMonth() + 1} 月 ${weekEnd.getDate()} 日`;

  const onCellKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, cell: { date: Date; key: string }) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in steps) {
      const target = new Date(cell.date.getFullYear(), cell.date.getMonth(), cell.date.getDate() + steps[event.key]);
      if (!inYearRange(target)) return;
      event.preventDefault();
      focusTargetRef.current = toDateKey(target);
      goToDate(target);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openCreate(cell.key);
    }
  };

  const renderTodoCard = (event: TodoEvent, compact?: boolean) => {
    const tone = todoTone(event.todo);
    const done = event.todo.status === 'completed';
    const result = outcomeTone(event.todo);
    const overdue = !done && urgencyOf(event.todo.scheduledAt) === 'overdue';
    const clash = conflicts[event.todo.id];

    return (
      <div
        key={event.id}
        style={{
          display: 'flex', gap: '10px', padding: compact ? '9px 10px' : '11px 12px',
          background: 'var(--bg-primary)', border: `1px solid ${tone.border === 'transparent' ? 'var(--border-subtle)' : tone.border}`,
          borderRadius: 'var(--radius-lg)', transition: 'all 0.15s'
        }}
        onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-secondary)'; e.currentTarget.style.borderColor = tone.hex; }}
        onMouseLeave={e => {
          e.currentTarget.style.background = 'var(--bg-primary)';
          e.currentTarget.style.borderColor = tone.border === 'transparent' ? 'var(--border-subtle)' : tone.border;
        }}
      >
        <span style={{
          width: '3px', borderRadius: '2px', flexShrink: 0,
          background: tone.hex, opacity: done ? 0.45 : 1
        }} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <button
            onClick={() => openEdit(event)}
            title="编辑这个环节"
            style={{
              display: 'block', width: '100%', textAlign: 'left', padding: 0,
              background: 'none', border: 'none', cursor: 'pointer'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '7px' }}>
              <span className={event.todo.timeUnset ? undefined : 'num'} style={{ fontSize: '12px', fontWeight: '700', color: tone.hex, flexShrink: 0 }}>
                {formatTodoTime(event.todo)}
              </span>
              <span style={{
                fontSize: '13.5px', fontWeight: '600', color: 'var(--text-primary)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                textDecoration: done ? 'line-through' : 'none'
              }}>
                {event.todo.title}
              </span>
            </div>
            <div style={{ fontSize: '12px', marginTop: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ color: 'var(--text-primary)', fontWeight: '600' }}>{event.application.company}</span>
              {event.application.position && (
                <span style={{ color: 'var(--text-muted)' }}> · {event.application.position}</span>
              )}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' }}>
              {todoTypeLabel(event.todo)}
              {event.todo.round ? ` · 第 ${event.todo.round} 轮` : ''}
              <span style={{ color: overdue ? OVERDUE.hex : result.hex, fontWeight: '600' }}> · {overdue ? OVERDUE.label : result.label}</span>
            </div>
            {clash && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '4px' }}>
                <ConflictDot />
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>与「{clash}」时间重叠</span>
              </div>
            )}
          </button>
          <button
            onClick={() => navigate(`/application/${event.application.id}`)}
            style={{
              marginTop: '6px', padding: mobile ? '8px 0 2px' : 0, background: 'none', border: 'none',
              fontSize: mobile ? '13px' : '11.5px', fontWeight: '600', color: 'var(--text-muted)', cursor: 'pointer'
            }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent-ink)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; }}
          >
            {compact ? '投递 →' : '查看投递 →'}
          </button>
        </div>
      </div>
    );
  };

  const renderApplyCard = (event: ApplyEvent) => (
    <button
      key={event.id}
      onClick={() => navigate(`/application/${event.application.id}`)}
      style={{
        width: '100%', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: '10px',
        padding: '10px 12px', background: 'transparent',
        border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-lg)', transition: 'all 0.15s'
      }}
      onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-primary)'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '7px' }}>
          <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)', flexShrink: 0 }}>投递</span>
          <span style={{
            fontSize: '13.5px', fontWeight: '600', color: 'var(--text-primary)',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
          }}>
            {event.application.company}
          </span>
        </div>
        {event.application.position && (
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {event.application.position}
          </div>
        )}
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' }}>
          当前状态 · {statusConfig[event.application.status].label}
        </div>
      </div>
    </button>
  );

  const renderDayCell = (cell: DayCell, row: number, column: number) => {
    const bucket = dayAt(cell.key);
    const total = bucket.todos.length + bucket.applies.length;
    const unfinished = bucket.todos.filter(event => event.todo.status !== 'completed');
    const finished = bucket.todos.filter(event => event.todo.status === 'completed');
    // 待进行 环节 matter more than history, so they win the two chip slots.
    const ordered: CalendarEvent[] = [...unfinished, ...finished, ...bucket.applies];
    const visibleCount = total > MAX_ROWS_PER_DAY ? MAX_ROWS_PER_DAY - 1 : MAX_ROWS_PER_DAY;
    const overflow = total - visibleCount;
    const isToday = cell.key === todayKey;
    const isSelected = cell.key === selectedDate;
    const isHovered = hoverKey === cell.key || focusedKey === cell.key;
    const conflict = dayHasConflict(cell.key);

    const background = isSelected ? 'var(--accent-light)'
      : isHovered && cell.allowed ? 'var(--bg-hover)'
        : cell.inMonth ? 'transparent' : 'rgba(15,23,42,0.015)';

    return (
      <div
        key={cell.key}
        ref={node => { if (node) cellRefs.current.set(cell.key, node); else cellRefs.current.delete(cell.key); }}
        role="gridcell"
        aria-selected={isSelected}
        aria-disabled={!cell.allowed}
        aria-label={`${cell.date.getMonth() + 1} 月 ${cell.date.getDate()} 日，${bucket.todos.length} 条安排${bucket.applies.length > 0 ? `，${bucket.applies.length} 条投递` : ''}${conflict ? '，有时间重叠' : ''}`}
        tabIndex={cell.allowed && (selectedInGrid ? isSelected : cell.inMonth && cell.date.getDate() === 1) ? 0 : -1}
        onClick={() => selectDay(cell)}
        onKeyDown={cellEvent => { if (cell.allowed) onCellKeyDown(cellEvent, cell); }}
        onFocus={() => setFocusedKey(cell.key)}
        onBlur={() => setFocusedKey(current => (current === cell.key ? null : current))}
        onMouseEnter={() => setHoverKey(cell.key)}
        onMouseLeave={() => setHoverKey(current => (current === cell.key ? null : current))}
        style={{
          position: 'relative', minHeight: mobile ? '50px' : `${MIN_CELL_HEIGHT}px`, padding: mobile ? '6px 2px 5px' : '5px 7px 6px',
          cursor: cell.allowed ? 'pointer' : 'default',
          display: 'flex', flexDirection: 'column', gap: '2px', overflow: 'hidden',
          borderRight: column < 6 ? '1px solid var(--border-subtle)' : 'none',
          borderTop: row > 0 ? '1px solid var(--border-subtle)' : 'none',
          background, outlineOffset: '-2px', transition: 'background 0.15s'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
          {conflict && (
            <span style={{ position: 'absolute', left: '2px', top: '8px' }}>
              <ConflictDot />
            </span>
          )}
          <span className="num" style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: mobile ? '28px' : '22px', height: mobile ? '28px' : '22px', borderRadius: '50%',
            fontSize: mobile ? '14px' : '13px', fontWeight: isToday || isSelected ? '700' : '500',
            background: isToday ? 'var(--accent)' : 'transparent',
            color: isToday ? '#ffffff'
              : isSelected ? 'var(--accent-ink)'
                : cell.inMonth ? 'var(--text-primary)' : 'var(--text-muted)'
          }}>
            {cell.date.getDate()}
          </span>
          {!mobile && cell.allowed && isHovered && !noApplications && (
            <button
              tabIndex={-1}
              aria-label={`在 ${cell.date.getMonth() + 1} 月 ${cell.date.getDate()} 日添加环节`}
              title="添加环节"
              onClick={clickEvent => { clickEvent.stopPropagation(); openCreate(cell.key); }}
              style={{
                position: 'absolute', right: '0', top: '2px',
                width: '18px', height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                borderRadius: '50%', border: '1px solid var(--border-default)', background: 'var(--bg-secondary)',
                color: 'var(--text-muted)', fontSize: '13px', lineHeight: 1, cursor: 'pointer', padding: 0
              }}
              onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent-ink)'; e.currentTarget.style.borderColor = 'var(--accent-soft)'; }}
              onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border-default)'; }}
            >
              +
            </button>
          )}
        </div>

        {mobile ? (
          ordered.length > 0 && (
            <div aria-hidden="true" style={{
              display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '3px', marginTop: '3px',
              opacity: cell.inMonth ? 1 : 0.45
            }}>
              {ordered.slice(0, 3).map(event => (
                <span key={event.id} style={{
                  width: '6px', height: '6px', borderRadius: '50%',
                  ...(event.kind === 'todo'
                    ? { background: toneOf(event).hex }
                    : { background: 'transparent', border: '1.5px solid var(--text-faint)' })
                }} />
              ))}
              {ordered.length > 3 && <span className="num" style={{ fontSize: '11px', lineHeight: 1, color: 'var(--text-muted)' }}>+</span>}
            </div>
          )
        ) : (
          <>
            {ordered.slice(0, visibleCount).map(event => (
              <EventChip key={event.id} event={event} faded={!cell.inMonth} conflict={!!conflictOf(event)} />
            ))}

            {overflow > 0 && (
              <span style={{ fontSize: '11px', lineHeight: '14px', color: 'var(--text-muted)', paddingLeft: '6px' }}>
                还有 {overflow} 项
              </span>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="fade-in" style={mobile
      ? { flex: 1, minHeight: 0, overflowY: 'auto', background: 'var(--bg-primary)' }
      : { flex: 1, display: 'flex', minHeight: 0, background: 'var(--bg-primary)' }}
    >
      <div style={mobile ? undefined : { flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: mobile ? '12px' : '16px', flexShrink: 0,
          flexWrap: mobile ? 'wrap' : 'nowrap',
          padding: mobile ? '14px 14px 12px' : '20px 28px 16px', background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-subtle)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', ...(mobile ? { flex: '1 1 100%', minWidth: 0 } : null) }}>
            <span style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              width: '38px', height: '38px', borderRadius: '11px',
              background: 'var(--accent-light)', color: 'var(--accent)'
            }}>
              <Icon name="calendar" size={19} strokeWidth={2} />
            </span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '9px', flexWrap: mobile ? 'wrap' : 'nowrap' }}>
              <h1 style={{ fontSize: '22px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>
                {title}
              </h1>
              {view !== 'year' && (
                <span className="num" style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: '500' }}>
                  {view === 'month' ? year : weekStart.getFullYear()}
                </span>
              )}
              <span style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginLeft: '4px' }}>
                {view === 'month'
                  ? headerCount(monthTodoCount, monthApplyCount, '本月')
                  : view === 'week'
                    ? headerCount(weekTodoCount, weekApplyCount, '本周')
                    : headerCount(yearTodoCount, yearApplyCount, '全年')}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, ...(mobile ? { flex: '1 1 100%' } : null) }}>
            <div style={{ display: 'flex', gap: '4px', padding: '3px', borderRadius: '20px', background: 'var(--bg-sunken)', ...(mobile ? { flex: 1 } : null) }}>
              {(['week', 'month', 'year'] as const).map(item => (
                <button
                  key={item}
                  onClick={() => setView(item)}
                  style={{
                    padding: mobile ? '9px 0' : '5px 13px', flex: mobile ? 1 : undefined, borderRadius: '20px', fontSize: '12.5px', fontWeight: '600',
                    border: 'none', cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap',
                    background: view === item ? 'var(--bg-secondary)' : 'transparent',
                    color: view === item ? 'var(--accent-ink)' : 'var(--text-muted)',
                    boxShadow: view === item ? 'var(--shadow-sm)' : 'none'
                  }}
                >
                  {item === 'week' ? '周视图' : item === 'month' ? '月视图' : '年视图'}
                </button>
              ))}
            </div>

            {view === 'year' ? (
              <div style={{ display: 'flex', gap: '6px' }}>
                {YEARS.map(item => (
                  <button
                    key={item}
                    onClick={() => setYearInView(item)}
                    className="num"
                    style={{
                      padding: mobile ? '9px 15px' : '6px 15px', borderRadius: '20px', fontSize: '13px', fontWeight: '700',
                      border: '1px solid', borderColor: yearInView === item ? 'transparent' : 'var(--border-default)',
                      background: yearInView === item ? 'var(--accent-gradient)' : 'var(--bg-secondary)',
                      color: yearInView === item ? '#ffffff' : 'var(--text-secondary)',
                      boxShadow: yearInView === item ? 'var(--shadow-glow)' : 'none',
                      cursor: 'pointer', transition: 'all 0.15s'
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <button
                  aria-label={view === 'month' ? '上个月' : '上一周'}
                  disabled={view === 'month' ? !canStepMonth(-1) : !canStepWeek(-1)}
                  style={arrowStyle(view === 'month' ? canStepMonth(-1) : canStepWeek(-1))}
                  onClick={() => (view === 'month' ? stepMonth(-1) : stepWeek(-1))}
                  onMouseEnter={e => { if (!e.currentTarget.disabled) { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; } }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                >
                  <Chevron direction="left" />
                </button>
                <button
                  onClick={goToday}
                  style={pillStyle}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                >
                  今天
                </button>
                <button
                  aria-label={view === 'month' ? '下个月' : '下一周'}
                  disabled={view === 'month' ? !canStepMonth(1) : !canStepWeek(1)}
                  style={arrowStyle(view === 'month' ? canStepMonth(1) : canStepWeek(1))}
                  onClick={() => (view === 'month' ? stepMonth(1) : stepWeek(1))}
                  onMouseEnter={e => { if (!e.currentTarget.disabled) { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; } }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                >
                  <Chevron direction="right" />
                </button>
              </>
            )}

            {view === 'year' && (
              <button
                onClick={goToday}
                style={pillStyle}
                onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
              >
                今天
              </button>
            )}
          </div>
        </div>

        {view === 'month' && (
          <div style={{ flex: 1, padding: mobile ? '12px 12px 8px' : '16px 24px 24px', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0,
              background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-sm)', overflow: 'hidden'
            }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--border-subtle)' }}>
                {WEEKDAYS.map((day, index) => (
                  <div key={day} style={{
                    padding: '10px 0 8px', textAlign: 'center', fontSize: '12px', fontWeight: '600',
                    letterSpacing: '0.04em',
                    color: index === 0 || index === 6 ? 'var(--text-muted)' : 'var(--text-secondary)'
                  }}>
                    {day}
                  </div>
                ))}
              </div>

              <div
                role="grid"
                aria-label="月历"
                style={{
                  flex: 1, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)',
                  gridAutoRows: `minmax(${mobile ? 50 : MIN_CELL_HEIGHT}px, 1fr)`, minHeight: 0, overflowY: 'auto'
                }}
              >
                {Array.from({ length: GRID_WEEKS }, (_, row) => (
                  <div key={row} role="row" style={{ display: 'contents' }}>
                    {cells.slice(row * 7, row * 7 + 7).map((cell, column) => renderDayCell(cell, row, column))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {view === 'week' && (
          <div style={{ flex: 1, padding: mobile ? '12px 12px 8px' : '16px 24px 24px', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0,
              background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-sm)', overflow: 'hidden'
            }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--border-subtle)' }}>
                {weekCells.map((cell, index) => {
                  const isToday = cell.key === todayKey;
                  const isSelected = cell.key === selectedDate;
                  const bucket = dayAt(cell.key);
                  return (
                    <button
                      key={cell.key}
                      onClick={() => selectDay(cell)}
                      disabled={!cell.allowed}
                      style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                        padding: '9px 0 8px', cursor: cell.allowed ? 'pointer' : 'default',
                        border: 'none', borderRight: index < 6 ? '1px solid var(--border-subtle)' : 'none',
                        background: isSelected ? 'var(--accent-light)' : 'transparent',
                        transition: 'background 0.15s'
                      }}
                    >
                      <span style={{
                        fontSize: '12px', fontWeight: '600', letterSpacing: '0.04em',
                        color: index === 0 || index === 6 ? 'var(--text-muted)' : 'var(--text-secondary)'
                      }}>
                        {WEEKDAYS[index]}
                      </span>
                      <span className="num" style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        width: '24px', height: '24px', borderRadius: '50%',
                        fontSize: '13.5px', fontWeight: isToday || isSelected ? '700' : '600',
                        background: isToday ? 'var(--accent)' : 'transparent',
                        color: isToday ? '#ffffff' : isSelected ? 'var(--accent-ink)' : 'var(--text-primary)'
                      }}>
                        {cell.date.getDate()}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: 'var(--text-muted)' }}>
                        {bucket.todos.length > 0 ? `${bucket.todos.length} 条安排` : '—'}
                        {dayHasConflict(cell.key) && <ConflictDot size={5} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div style={{ flex: 1, display: mobile ? 'none' : 'grid', gridTemplateColumns: 'repeat(7, 1fr)', minHeight: 0 }}>
                {weekCells.map((cell, index) => {
                  const bucket = dayAt(cell.key);
                  return (
                    <div key={cell.key} style={{
                      display: 'flex', flexDirection: 'column', gap: '7px', minHeight: 0,
                      padding: '10px 8px 14px', overflowY: 'auto',
                      borderRight: index < 6 ? '1px solid var(--border-subtle)' : 'none',
                      background: cell.key === selectedDate ? 'var(--accent-light)' : 'transparent'
                    }}>
                      {bucket.todos.map(event => renderTodoCard(event, true))}
                      {bucket.applies.map(event => renderApplyCard(event))}
                      {bucket.todos.length === 0 && bucket.applies.length === 0 && (
                        cell.allowed && !noApplications ? (
                          <button
                            onClick={() => openCreate(cell.key)}
                            style={{
                              ...addStyle, alignSelf: 'center', marginTop: '10px',
                              borderStyle: 'dashed', color: 'var(--text-muted)'
                            }}
                            onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent-ink)'; e.currentTarget.style.borderColor = 'var(--accent-soft)'; }}
                            onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border-default)'; }}
                          >
                            + 添加环节
                          </button>
                        ) : (
                          <span style={{ alignSelf: 'center', marginTop: '10px', fontSize: '12px', color: 'var(--text-faint)' }}>—</span>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {view === 'year' && (
          <div style={{ flex: 1, padding: mobile ? '12px' : '16px 24px 24px', overflowY: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: '12px' }}>
              {MONTH_LABELS.map((label, index) => {
                const totals = monthTotals[index];
                const isCurrent = index === today.getMonth() && yearInView === today.getFullYear();
                return (
                  <button
                    key={label}
                    onClick={() => openMonth(yearInView, index)}
                    className="card-hover"
                    style={{
                      textAlign: 'left', cursor: 'pointer', padding: '15px 16px 14px',
                      background: totals.todos > 0
                        ? 'linear-gradient(150deg, var(--accent-light) 0%, var(--bg-secondary) 62%)'
                        : 'var(--bg-secondary)',
                      border: `1px solid ${isCurrent ? 'var(--accent-glow)' : 'var(--border-subtle)'}`,
                      borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-sm)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                        {label}
                      </span>
                      {isCurrent && (
                        <span style={{
                          fontSize: '11px', fontWeight: '600', padding: '1px 8px', borderRadius: '20px',
                          color: 'var(--accent)', background: 'var(--accent-light)'
                        }}>
                          本月
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '5px', marginTop: '10px' }}>
                      <span className="num" style={{
                        fontSize: '30px', fontWeight: '700', letterSpacing: '-0.05em', lineHeight: 1.05,
                        color: totals.todos > 0 ? 'var(--accent-ink)' : 'var(--text-faint)'
                      }}>
                        {totals.todos}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>条安排</span>
                    </div>
                    <div style={{ marginTop: '3px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      <span className="num">{totals.applies}</span> 条投递
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {(mobile ? view !== 'year' : view !== 'week') && (
      <aside style={mobile ? {
        margin: '4px 12px 20px', display: 'flex', flexDirection: 'column', overflow: 'hidden',
        background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xl)'
      } : {
        width: '300px', flexShrink: 0, display: 'flex', flexDirection: 'column',
        background: 'var(--bg-secondary)', borderLeft: '1px solid var(--border-subtle)'
      }}>
        <div ref={dayPanelHeadRef} style={{ padding: mobile ? '16px' : '18px 22px 15px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              {selectedDateObj.getMonth() + 1} 月 {selectedDateObj.getDate()} 日
              <span style={{ marginLeft: '8px', fontSize: '13px', fontWeight: '600', color: 'var(--text-secondary)' }}>
                {selectedDateObj.toLocaleDateString('zh-CN', { weekday: 'long' })}
              </span>
            </h2>
            {selectedDate === todayKey && (
              <span style={{
                fontSize: '11.5px', fontWeight: '600', padding: '2px 9px',
                borderRadius: '20px', color: 'var(--accent)', background: 'var(--accent-light)'
              }}>
                今天
              </span>
            )}
          </div>
          <p style={{ marginTop: '5px', fontSize: '12px', color: 'var(--text-muted)' }}>
            <span className="num">{selectedDate}</span> · {selectedDay.todos.length} 条安排
            {selectedDay.applies.length > 0 && <> · {selectedDay.applies.length} 条投递</>}
          </p>
          <button
            onClick={() => openCreate(selectedDate)}
            disabled={noApplications}
            title={noApplications ? '还没有投递记录，先添加一条投递再安排环节' : '在这一天添加环节'}
            style={{ ...addStyle, marginTop: '10px' }}
            onMouseEnter={e => { if (!noApplications) { e.currentTarget.style.borderColor = 'var(--accent-soft)'; e.currentTarget.style.background = 'var(--accent-light)'; } }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.background = 'var(--bg-secondary)'; }}
          >
            + 添加环节
          </button>
        </div>

        <div style={mobile ? { padding: '12px 12px 16px' } : { flex: 1, overflowY: 'auto', padding: '14px 18px 20px' }}>
          {selectedIsEmpty ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: mobile ? 'auto' : '100%', padding: mobile ? '24px 0' : 0, gap: '6px' }}>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13.5px', fontWeight: '500' }}>这天没有安排</p>
              <p style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                {noApplications ? '先记录一条投递，再安排测评、笔试或面试' : '在这一天添加测评、笔试或面试'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {selectedDay.todos.map(event => renderTodoCard(event))}
              {selectedDay.applies.map(event => renderApplyCard(event))}
            </div>
          )}
        </div>
      </aside>
      )}

      {modal && (
        <TodoModal
          applications={applications}
          defaultDate={modal.date}
          editTodo={modal.editTodo}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
};

export default CalendarView;
