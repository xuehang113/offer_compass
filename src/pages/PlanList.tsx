import React, { useRef, useState } from 'react';
import { ApplicationPlan } from '../types';
import { planStore, usePlans } from '../store/planStore';
import { generateId, timeValue, withAlpha } from '../utils/helpers';
import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import ApplicationModal from '../components/ApplicationModal';
import { useConfirm } from '../components/ConfirmDialog';
import { useRememberedState, useScrollMemory } from '../hooks/useViewMemory';
import { useIsMobile, useIsTouch } from '../hooks/useMediaQuery';

type PlanFilter = 'all' | 'pending' | 'done';

const TONED_FILTERS: Array<{ value: PlanFilter; label: string; hex: string; bgHex: string }> = [
  { value: 'pending', label: '待投递', hex: '#3352d9', bgHex: '#eaeffe' },
  { value: 'done', label: '已完成', hex: '#1f9d55', bgHex: '#e8f7ee' }
];

interface EditDraft {
  company: string;
  position: string;
  notes: string;
}

const PlanList: React.FC = () => {
  const plans = usePlans();
  const mobile = useIsMobile();
  const touch = useIsTouch();
  const { confirm, dialog } = useConfirm();

  const [filter, setFilter] = useRememberedState<PlanFilter>('plans:filter', 'all');
  const scrollRef = useScrollMemory<HTMLDivElement>('plans');

  const [draftCompany, setDraftCompany] = useState('');
  const [draftPosition, setDraftPosition] = useState('');
  const [composerActive, setComposerActive] = useState(false);
  const companyRef = useRef<HTMLInputElement>(null);
  const positionRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft>({ company: '', position: '', notes: '' });
  const [editSnapshot, setEditSnapshot] = useState<EditDraft>({ company: '', position: '', notes: '' });
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const discardingRef = useRef(false);

  const [convertingPlan, setConvertingPlan] = useState<ApplicationPlan | null>(null);

  const [hoverRowId, setHoverRowId] = useState<string | null>(null);
  const [focusRowId, setFocusRowId] = useState<string | null>(null);
  const actionsVisible = (id: string) => touch || hoverRowId === id || focusRowId === id;

  const pending = plans.filter(plan => !plan.done)
    .sort((a, b) => timeValue(b.createdAt) - timeValue(a.createdAt));
  const completed = plans.filter(plan => plan.done)
    .sort((a, b) => timeValue(b.completedAt || b.createdAt) - timeValue(a.completedAt || a.createdAt));

  const showPending = filter !== 'done';
  const showCompleted = filter !== 'pending';
  const visibleCount = (showPending ? pending.length : 0) + (showCompleted ? completed.length : 0);

  // ── composer ────────────────────────────────────────────────────────────────
  const trimmedCompany = draftCompany.trim();
  const trimmedPosition = draftPosition.trim();
  const draftReady = trimmedCompany !== '';
  const draftDuplicate = draftReady && pending.some(plan =>
    plan.company.trim() === trimmedCompany && plan.position.trim() === trimmedPosition
  );

  const addDraft = () => {
    if (!draftReady) return;
    planStore.addPlan({
      id: generateId(),
      company: trimmedCompany,
      position: trimmedPosition,
      done: false,
      createdAt: new Date().toISOString()
    });
    setDraftCompany('');
    setDraftPosition('');
    companyRef.current?.focus();
  };

  const clearDraft = () => {
    if (draftCompany === '' && draftPosition === '') {
      companyRef.current?.blur();
      positionRef.current?.blur();
      return;
    }
    setDraftCompany('');
    setDraftPosition('');
  };

  // ── inline editing ──────────────────────────────────────────────────────────
  const closeEdit = () => {
    setEditingId(null);
    setEditErrors({});
  };

  /** Resolves false when the user chose to keep editing. */
  const requestCancelEdit = async (): Promise<boolean> => {
    if (JSON.stringify(editDraft) === JSON.stringify(editSnapshot)) {
      closeEdit();
      return true;
    }
    if (discardingRef.current) return false;
    discardingRef.current = true;
    const ok = await confirm({
      title: '放弃这次修改？',
      message: '还没保存的改动会丢失。',
      confirmText: '放弃',
      cancelText: '继续编辑',
      tone: 'danger'
    });
    discardingRef.current = false;
    if (ok) closeEdit();
    return ok;
  };

  const startEdit = async (plan: ApplicationPlan) => {
    if (editingId && editingId !== plan.id && !(await requestCancelEdit())) return;
    const draft = { company: plan.company, position: plan.position, notes: plan.notes || '' };
    setEditDraft(draft);
    setEditSnapshot(draft);
    setEditErrors({});
    setEditingId(plan.id);
  };

  const patchEdit = (updates: Partial<EditDraft>, errorKey?: string) => {
    setEditDraft(current => ({ ...current, ...updates }));
    if (errorKey) {
      setEditErrors(current => {
        if (!current[errorKey]) return current;
        const next = { ...current };
        delete next[errorKey];
        return next;
      });
    }
  };

  const saveEdit = (id: string) => {
    const errors: Record<string, string> = {};
    if (!editDraft.company.trim()) errors.company = '请输入公司名称';
    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }
    planStore.updatePlan(id, {
      company: editDraft.company.trim(),
      position: editDraft.position.trim(),
      notes: editDraft.notes.trim() || undefined
    });
    closeEdit();
  };

  const handleDelete = async (plan: ApplicationPlan) => {
    const ok = await confirm({
      title: `删除「${plan.company}${plan.position ? ` · ${plan.position}` : ''}」？`,
      message: '这条计划及其备注会被移除，删除后无法恢复。',
      confirmText: '删除计划',
      tone: 'danger'
    });
    if (!ok) return;
    planStore.deletePlan(plan.id);
  };

  const handleClearCompleted = async () => {
    const ok = await confirm({
      title: `清空 ${completed.length} 条已完成计划？`,
      message: '这些计划会被移除，删除后无法恢复。',
      confirmText: '清空已完成',
      tone: 'danger'
    });
    if (!ok) return;
    if (editingId && completed.some(plan => plan.id === editingId)) closeEdit();
    planStore.clearCompleted();
  };

  // ── styles ──────────────────────────────────────────────────────────────────
  const chipBase: React.CSSProperties = {
    padding: '4px 11px', borderRadius: '20px', fontSize: '12.5px', fontWeight: '500', cursor: 'pointer',
    transition: 'all 0.15s'
  };

  const chipStyle = (active: boolean, hex: string, bgHex: string): React.CSSProperties => ({
    ...chipBase,
    border: `1px solid ${active ? withAlpha(hex, '40') : 'var(--border-default)'}`,
    background: active ? bgHex : 'transparent',
    color: active ? hex : 'var(--text-secondary)'
  });

  const allChipStyle = (active: boolean): React.CSSProperties => ({
    ...chipBase,
    border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border-default)'}`,
    background: active ? 'var(--bg-sunken)' : 'transparent',
    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
    fontWeight: active ? '600' : '500'
  });

  const actionStyle: React.CSSProperties = {
    padding: mobile ? '9px 14px' : '4px 10px', borderRadius: '7px', fontSize: mobile ? '13px' : '12px', cursor: 'pointer',
    background: 'var(--bg-secondary)', border: '1px solid var(--border-default)',
    color: 'var(--text-muted)', transition: 'all 0.15s'
  };

  const cardBase: React.CSSProperties = {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)'
  };

  const ROW_COLUMNS = '20px minmax(0, 1fr) auto';

  const dashedCircleStyle: React.CSSProperties = {
    width: '20px', height: '20px', borderRadius: '50%',
    border: '1.5px dashed var(--border-strong)', flexShrink: 0
  };

  const bareInputStyle: React.CSSProperties = {
    background: 'transparent', border: 'none', outline: 'none', padding: 0,
    color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'inherit', minWidth: 0
  };

  const inputStyle = (hasError?: boolean): React.CSSProperties => ({
    width: '100%',
    background: hasError ? '#fdebef' : 'var(--bg-primary)',
    border: `1px solid ${hasError ? '#fca5a5' : 'var(--border-default)'}`,
    borderRadius: '8px',
    padding: '7px 11px',
    color: 'var(--text-primary)',
    fontSize: '13.5px',
    outline: 'none',
    transition: 'border-color 0.15s',
    fontFamily: 'inherit'
  });

  const errorStyle: React.CSSProperties = { color: '#e8476b', fontSize: '11.5px' };

  const checkboxStyle = (done: boolean): React.CSSProperties => ({
    width: '20px', height: '20px', borderRadius: '50%', padding: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    border: `1.5px solid ${done ? 'var(--accent)' : 'var(--border-strong)'}`,
    background: done ? 'var(--accent)' : 'transparent',
    cursor: 'pointer', flexShrink: 0,
    transition: 'background 0.15s, border-color 0.15s'
  });

  const sectionHeader = (label: string, count: number, trailing?: React.ReactNode) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
      <span className="eyebrow">{label}</span>
      <span className="num" style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-muted)' }}>{count}</span>
      {trailing && <div style={{ marginLeft: 'auto' }}>{trailing}</div>}
    </div>
  );

  // ── rows ────────────────────────────────────────────────────────────────────
  const renderEditor = (plan: ApplicationPlan) => (
    <form
      key={plan.id}
      onSubmit={event => { event.preventDefault(); saveEdit(plan.id); }}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        // The confirm dialog registers a window-level Escape listener as it opens, and this
        // same keystroke would still reach it and dismiss the dialog it just opened.
        event.stopPropagation();
        void requestCancelEdit();
      }}
      style={{
        ...cardBase, borderColor: 'var(--border-default)',
        display: 'grid', gridTemplateColumns: '20px minmax(0, 1fr)', gap: '13px',
        alignItems: 'start', padding: mobile ? '14px' : '14px 18px 14px 16px'
      }}
    >
      <span aria-hidden="true" style={{ ...dashedCircleStyle, marginTop: '7px' }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', minWidth: 0 }}>
        <div style={{ display: 'flex', gap: '9px', flexDirection: mobile ? 'column' : 'row' }}>
          <input
            autoFocus
            type="text"
            value={editDraft.company}
            onChange={event => patchEdit({ company: event.target.value }, 'company')}
            placeholder="公司"
            aria-label="公司"
            style={{ ...inputStyle(!!editErrors.company), flex: mobile ? '1 1 auto' : '0 0 34%' }}
          />
          <input
            type="text"
            value={editDraft.position}
            onChange={event => patchEdit({ position: event.target.value }, 'position')}
            placeholder="岗位"
            aria-label="岗位"
            style={{ ...inputStyle(!!editErrors.position), flex: 1 }}
          />
        </div>
        {(editErrors.company || editErrors.position) && (
          <p style={errorStyle}>{editErrors.company || editErrors.position}</p>
        )}
        <textarea
          value={editDraft.notes}
          onChange={event => patchEdit({ notes: event.target.value })}
          rows={2}
          placeholder="备注（可选），比如为什么想投、投递入口在哪"
          aria-label="备注"
          style={{ ...inputStyle(), resize: 'none', lineHeight: '1.5', fontSize: '13px' }}
        />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
          <button
            type="button"
            onClick={() => { void requestCancelEdit(); }}
            style={{
              padding: mobile ? '10px 18px' : '6px 14px', borderRadius: '8px', color: 'var(--text-secondary)',
              background: 'none', border: '1px solid var(--border-default)', cursor: 'pointer',
              fontSize: '13px', fontWeight: '500', transition: 'all 0.15s', fontFamily: 'inherit'
            }}
            onMouseEnter={event => { event.currentTarget.style.background = 'var(--bg-primary)'; }}
            onMouseLeave={event => { event.currentTarget.style.background = 'none'; }}
          >
            取消
          </button>
          <button
            type="submit"
            style={{
              padding: mobile ? '10px 20px' : '6px 16px', borderRadius: '8px', background: 'var(--accent)', color: '#ffffff',
              fontSize: '13px', fontWeight: '600', border: 'none', cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(47,107,255,0.28)', transition: 'all 0.15s', fontFamily: 'inherit'
            }}
            onMouseEnter={event => { event.currentTarget.style.transform = 'translateY(-1px)'; }}
            onMouseLeave={event => { event.currentTarget.style.transform = 'none'; }}
          >
            保存
          </button>
        </div>
      </div>
    </form>
  );

  const renderRow = (plan: ApplicationPlan) => {
    if (editingId === plan.id) return renderEditor(plan);

    const strike: React.CSSProperties = plan.done
      ? { textDecoration: 'line-through' }
      : {};

    return (
      <div
        key={plan.id}
        className="card-hover"
        onMouseEnter={() => setHoverRowId(plan.id)}
        onMouseLeave={() => setHoverRowId(current => (current === plan.id ? null : current))}
        onFocus={() => setFocusRowId(plan.id)}
        onBlur={event => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          setFocusRowId(current => (current === plan.id ? null : current));
        }}
        style={{
          ...cardBase,
          display: 'grid',
          ...(mobile
            ? { gridTemplateColumns: '20px minmax(0, 1fr)', gridTemplateAreas: '"check main" ". actions"', gap: '10px 12px', alignItems: 'start', padding: '14px' }
            : { gridTemplateColumns: ROW_COLUMNS, gap: '13px', alignItems: 'center', padding: '13px 18px 13px 16px' }),
          opacity: plan.done ? 0.68 : 1,
          transition: 'opacity 0.2s'
        }}
      >
        <button
          type="button"
          role="checkbox"
          className="touch-hit"
          aria-checked={plan.done}
          aria-label={`${plan.done ? '取消完成' : '标记完成'}：${plan.company}${plan.position ? ` ${plan.position}` : ''}`}
          onClick={() => planStore.togglePlan(plan.id)}
          style={{ ...checkboxStyle(plan.done), gridArea: mobile ? 'check' : undefined, marginTop: mobile ? '2px' : undefined }}
          onMouseEnter={event => {
            if (plan.done) return;
            event.currentTarget.style.borderColor = 'var(--accent)';
            event.currentTarget.style.background = 'var(--accent-light)';
          }}
          onMouseLeave={event => {
            if (plan.done) return;
            event.currentTarget.style.borderColor = 'var(--border-strong)';
            event.currentTarget.style.background = 'transparent';
          }}
        >
          {plan.done && (
            <svg
              width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#ffffff"
              strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
        </button>

        <div style={{ minWidth: 0, gridArea: mobile ? 'main' : undefined }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '7px', minWidth: 0, flexWrap: mobile ? 'wrap' : 'nowrap' }}>
            <span style={{
              ...strike,
              fontSize: '14px', fontWeight: '650', color: 'var(--text-primary)',
              whiteSpace: mobile ? 'normal' : 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              flexShrink: mobile ? 1 : 0, maxWidth: mobile ? '100%' : '42%'
            }}>
              {plan.company}
            </span>
            {plan.position && <span style={{ color: 'var(--border-strong)', flexShrink: 0 }}>·</span>}
            {plan.position && (
              <span style={{
                ...strike,
                fontSize: '13.5px', color: 'var(--text-secondary)',
                whiteSpace: mobile ? 'normal' : 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
              }}>
                {plan.position}
              </span>
            )}
          </div>
          {plan.notes && (
            <p style={{
              fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '4px',
              whiteSpace: 'pre-wrap', lineHeight: '1.5'
            }}>
              {plan.notes}
            </p>
          )}
        </div>

        <div
          style={{
            display: 'flex', gap: mobile ? '8px' : '5px', gridArea: mobile ? 'actions' : undefined, flexWrap: 'wrap',
            opacity: actionsVisible(plan.id) ? 1 : 0,
            pointerEvents: actionsVisible(plan.id) ? 'auto' : 'none',
            transition: 'opacity 0.15s'
          }}
        >
          <button
            type="button"
            onClick={() => { void startEdit(plan); }}
            style={actionStyle}
            onMouseEnter={event => {
              event.currentTarget.style.borderColor = 'var(--accent)';
              event.currentTarget.style.color = 'var(--accent)';
            }}
            onMouseLeave={event => {
              event.currentTarget.style.borderColor = 'var(--border-default)';
              event.currentTarget.style.color = 'var(--text-muted)';
            }}
          >
            编辑
          </button>
          {!plan.done && (
            <button
              type="button"
              onClick={() => setConvertingPlan(plan)}
              style={{
                ...actionStyle,
                color: 'var(--accent-ink)', background: 'var(--accent-light)', fontWeight: '600'
              }}
            >
              转为投递
            </button>
          )}
          <button
            type="button"
            onClick={() => { void handleDelete(plan); }}
            style={actionStyle}
            onMouseEnter={event => {
              event.currentTarget.style.borderColor = '#e8476b';
              event.currentTarget.style.color = '#e8476b';
            }}
            onMouseLeave={event => {
              event.currentTarget.style.borderColor = 'var(--border-default)';
              event.currentTarget.style.color = 'var(--text-muted)';
            }}
          >
            删除
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="fade-in" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg-primary)' }}>
      <PageHeader
        icon="checklist"
        title="投递计划"
        subtitle={<>
          <span className="num" style={{ color: 'var(--accent-ink)', fontWeight: '700' }}>{pending.length}</span> 项待投递
          <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
          <span className="num" style={{ color: '#1f9d55', fontWeight: '700' }}>{completed.length}</span> 项已完成
        </>}
        toolbar={
          <div className="chip-row" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span className="eyebrow">显示</span>
            <button onClick={() => setFilter('all')} style={allChipStyle(filter === 'all')}>全部</button>
            {TONED_FILTERS.map(item => (
              <button
                key={item.value}
                onClick={() => setFilter(item.value)}
                style={chipStyle(filter === item.value, item.hex, item.bgHex)}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />

      <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: mobile ? '14px 12px 20px' : '18px 30px 28px' }}>
        <form
          onSubmit={event => { event.preventDefault(); addDraft(); }}
          onFocus={() => setComposerActive(true)}
          onBlur={event => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            setComposerActive(false);
          }}
          onKeyDown={event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            clearDraft();
          }}
          style={{ marginBottom: '16px' }}
        >
          <div style={{
            ...cardBase,
            display: 'grid',
            ...(mobile
              ? { gridTemplateColumns: '20px minmax(0, 1fr)', gridTemplateAreas: '"circle inputs" ". submit"', gap: '10px 12px', alignItems: 'start', padding: '14px' }
              : { gridTemplateColumns: ROW_COLUMNS, gap: '13px', alignItems: 'center', padding: '13px 18px 13px 16px' }),
            borderColor: composerActive ? 'var(--accent)' : 'var(--border-subtle)',
            boxShadow: composerActive ? '0 0 0 3px var(--accent-glow)' : 'var(--shadow-sm)',
            transition: 'border-color 0.15s, box-shadow 0.15s'
          }}>
            <span aria-hidden="true" style={{ ...dashedCircleStyle, gridArea: mobile ? 'circle' : undefined, marginTop: mobile ? '10px' : undefined }} />

            <div style={{
              display: 'flex', minWidth: 0, gridArea: mobile ? 'inputs' : undefined,
              ...(mobile ? { flexDirection: 'column', gap: '2px' } : { alignItems: 'center', gap: '12px' })
            }}>
              <input
                ref={companyRef}
                type="text"
                value={draftCompany}
                onChange={event => setDraftCompany(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== 'Enter') return;
                  // Enter here advances to the position field instead of submitting a half-filled plan.
                  event.preventDefault();
                  if (draftCompany.trim() !== '') positionRef.current?.focus();
                }}
                placeholder="公司"
                aria-label="计划投递的公司"
                style={{ ...bareInputStyle, ...(mobile ? { padding: '8px 0' } : { flex: '0 0 30%' }), fontWeight: '600' }}
              />
              <span style={{ width: mobile ? '100%' : '1px', height: mobile ? '1px' : '18px', background: 'var(--border-default)', flexShrink: 0 }} />
              <input
                ref={positionRef}
                type="text"
                value={draftPosition}
                onChange={event => setDraftPosition(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== 'Enter') return;
                  // Implicit form submission is blocked while the submit button is disabled,
                  // so the shortcut is wired up explicitly instead.
                  event.preventDefault();
                  addDraft();
                }}
                placeholder="岗位（可不填），回车记下"
                aria-label="计划投递的岗位"
                style={{ ...bareInputStyle, ...(mobile ? { padding: '8px 0' } : { flex: 1 }) }}
              />
            </div>

            <button
              type="submit"
              disabled={!draftReady}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: mobile ? '11px 15px' : '7px 15px', borderRadius: 'var(--radius-sm)',
                ...(mobile ? { gridArea: 'submit', justifyContent: 'center' } : null),
                background: 'var(--accent-gradient)', color: '#ffffff',
                fontSize: '13px', fontWeight: '600', border: 'none',
                cursor: draftReady ? 'pointer' : 'not-allowed',
                boxShadow: 'var(--shadow-glow)', transition: 'all 0.18s',
                opacity: draftReady ? 1 : 0.45,
                fontFamily: 'inherit'
              }}
              onMouseEnter={event => {
                if (!draftReady) return;
                event.currentTarget.style.boxShadow = 'var(--shadow-glow-hover)';
                event.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={event => {
                event.currentTarget.style.boxShadow = 'var(--shadow-glow)';
                event.currentTarget.style.transform = 'none';
              }}
            >
              <Icon name="checklist" size={14} strokeWidth={2.2} />
              记下
            </button>
          </div>

          {draftDuplicate && (
            <p style={{ color: 'var(--apricot)', fontSize: '12px', marginTop: '8px', paddingLeft: '2px' }}>
              已有一条相同的待投递计划，仍然可以再记一条。
            </p>
          )}
        </form>

        {plans.length === 0 ? (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            padding: '86px 0', textAlign: 'center'
          }}>
            <p style={{ color: 'var(--text-secondary)', fontWeight: '600', fontSize: '15px' }}>还没有投递计划</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '5px' }}>
              在上面写下想投的公司和岗位，回车就记下来
            </p>
          </div>
        ) : visibleCount === 0 ? (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            padding: '86px 0', textAlign: 'center'
          }}>
            <p style={{ color: 'var(--text-secondary)', fontWeight: '600', fontSize: '15px' }}>
              {filter === 'pending' ? '没有待投递的计划' : '还没有完成的计划'}
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '5px' }}>
              {filter === 'pending' ? '所有计划都已经完成了' : '勾选左侧圆圈就算完成'}
            </p>
            <button
              onClick={() => setFilter('all')}
              style={{
                marginTop: '14px', padding: '7px 16px', borderRadius: 'var(--radius-sm)',
                fontSize: '13px', fontWeight: '600', color: '#ffffff', border: 'none',
                background: 'var(--accent-gradient)', boxShadow: 'var(--shadow-glow)', cursor: 'pointer',
                fontFamily: 'inherit'
              }}
            >
              查看全部
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {showPending && pending.length > 0 && (
              <section>
                {sectionHeader('待投递', pending.length)}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                  {pending.map(renderRow)}
                </div>
              </section>
            )}

            {showCompleted && completed.length > 0 && (
              <section>
                {sectionHeader('已完成', completed.length, (
                  <button
                    onClick={() => { void handleClearCompleted(); }}
                    style={{
                      fontSize: '12.5px', color: 'var(--text-muted)', background: 'none',
                      border: 'none', cursor: 'pointer', padding: mobile ? '8px 6px' : '0 2px', transition: 'color 0.15s',
                      fontFamily: 'inherit'
                    }}
                    onMouseEnter={event => { event.currentTarget.style.color = '#e8476b'; }}
                    onMouseLeave={event => { event.currentTarget.style.color = 'var(--text-muted)'; }}
                  >
                    清空已完成
                  </button>
                ))}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                  {completed.map(renderRow)}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {dialog}

      {convertingPlan && (
        <ApplicationModal
          prefill={{ company: convertingPlan.company, position: convertingPlan.position }}
          onSaved={() => planStore.updatePlan(convertingPlan.id, {
            done: true,
            completedAt: new Date().toISOString()
          })}
          onClose={() => setConvertingPlan(null)}
        />
      )}
    </div>
  );
};

export default PlanList;
