import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Application, ApplicationTodo, TodoType } from '../types';
import { generateId, parseDate, todoTypeConfig, withAlpha } from '../utils/helpers';
import { applicationStore } from '../store/useAppStore';
import { useConfirm } from './ConfirmDialog';
import { ANY_TIME, DateField, TimeField } from './DateTimeField';
import Select from './Select';

interface TodoModalProps {
  applications: Application[];
  onClose: () => void;
  defaultApplicationId?: string;
  defaultDate?: string;
  editTodo?: ApplicationTodo & { applicationId: string };
}

const TYPE_OPTIONS: TodoType[] = ['assessment', 'written_test', 'interview', 'other'];

const DAY_SHORTCUTS = [
  { label: '今天', days: 0 },
  { label: '明天', days: 1 },
  { label: '后天', days: 2 },
  { label: '下周', days: 7 }
];
const TIME_SHORTCUTS = ['10:00', '14:00', '19:00'];
const DEFAULT_TIME = '10:00';
/** Arrangements have no stored length, so overlap is judged against a one-hour window. */
const ASSUMED_MINUTES = 60;
const ROUND_MIN = 1;
const ROUND_MAX = 20;

const toDateInput = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const toTimeInput = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

const shiftDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
};

interface FormState {
  applicationId: string;
  type: TodoType;
  customType: string;
  title: string;
  date: string;
  time: string;
  round: string;
  notes: string;
}

const TodoModal: React.FC<TodoModalProps> = ({ applications, onClose, defaultApplicationId, defaultDate, editTodo }) => {
  const isEditing = !!editTodo;
  const { confirm, dialog } = useConfirm();

  const buildInitial = (): FormState => {
    const editedAt = editTodo ? parseDate(editTodo.scheduledAt) : null;
    return {
      applicationId: editTodo?.applicationId || defaultApplicationId || (applications[0]?.id ?? ''),
      type: (editTodo?.type || 'interview') as TodoType,
      customType: editTodo?.customType || '',
      title: editTodo?.title || '',
      date: editedAt ? toDateInput(editedAt) : (defaultDate || ''),
      time: editTodo?.timeUnset ? ANY_TIME : (editedAt ? toTimeInput(editedAt) : (defaultDate ? DEFAULT_TIME : '')),
      round: editTodo?.round?.toString() || '',
      notes: editTodo?.notes || ''
    };
  };

  const [initialForm] = useState<FormState>(buildInitial);
  const [formData, setFormData] = useState<FormState>(initialForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const titleRef = useRef<HTMLInputElement>(null);
  const discardingRef = useRef(false);

  const isDirty = JSON.stringify(formData) !== JSON.stringify(initialForm);

  const requestClose = async () => {
    if (!isDirty) { onClose(); return; }
    if (discardingRef.current) return;
    discardingRef.current = true;
    const ok = await confirm({
      title: '放弃这次填写？',
      message: '还没保存的内容会丢失。',
      confirmText: '放弃',
      cancelText: '继续编辑',
      tone: 'danger'
    });
    discardingRef.current = false;
    if (ok) onClose();
  };

  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  useEffect(() => { titleRef.current?.focus(); }, []);

  const clearError = (key: string) =>
    setErrors(current => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });

  const patch = (updates: Partial<FormState>, errorKey?: string) => {
    setFormData(current => ({ ...current, ...updates }));
    if (errorKey) clearError(errorKey);
  };

  const setDate = (date: string) => {
    setFormData(current => ({ ...current, date, time: date ? (current.time || DEFAULT_TIME) : current.time }));
    clearError('scheduledAt');
  };

  const setTime = (time: string) => patch({ time }, 'scheduledAt');

  const pickType = (type: TodoType) => {
    patch({ type });
    clearError('customType');
  };

  const timeUnset = formData.time === ANY_TIME;
  const scheduledInput = formData.date
    ? `${formData.date}T${timeUnset ? '00:00' : (formData.time || DEFAULT_TIME)}`
    : '';
  const scheduledDate = parseDate(scheduledInput);

  const overlap = useMemo(() => {
    if (!scheduledDate || timeUnset) return null;
    const start = scheduledDate.getTime();
    const end = start + ASSUMED_MINUTES * 60000;
    for (const app of applications) {
      for (const item of app.todos) {
        if (item.id === editTodo?.id || item.status === 'completed') continue;
        const otherStart = parseDate(item.scheduledAt)?.getTime();
        if (otherStart === undefined) continue;
        if (item.timeUnset) continue;
        const otherEnd = otherStart + ASSUMED_MINUTES * 60000;
        if (start < otherEnd && otherStart < end) return { company: app.company, title: item.title };
      }
    }
    return null;
  }, [applications, scheduledInput, timeUnset, editTodo?.id]);

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.applicationId) newErrors.applicationId = '请选择投递';
    if (!formData.title.trim()) newErrors.title = '请输入标题';
    if (formData.type === 'other' && !formData.customType.trim()) newErrors.customType = '请写明具体类型';
    if (!formData.date) newErrors.scheduledAt = '请选择时间';
    else if (!scheduledDate) newErrors.scheduledAt = '时间格式不正确，请重新选择';

    const roundRaw = formData.round.trim();
    if (roundRaw) {
      const round = Number(roundRaw);
      if (!Number.isInteger(round) || round < ROUND_MIN || round > ROUND_MAX) {
        newErrors.round = `轮次请填 ${ROUND_MIN}-${ROUND_MAX} 的整数`;
      }
    }
    return newErrors;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0 || !scheduledDate) {
      setErrors(validationErrors);
      return;
    }

    const roundRaw = formData.round.trim();
    const todoData: ApplicationTodo = {
      id: editTodo?.id || generateId(),
      applicationId: formData.applicationId,
      type: formData.type,
      customType: formData.type === 'other' ? formData.customType.trim() : undefined,
      title: formData.title.trim(),
      scheduledAt: scheduledDate.toISOString(),
      timeUnset: timeUnset || undefined,
      status: editTodo?.status || 'upcoming',
      outcome: editTodo?.outcome,
      round: roundRaw ? Number(roundRaw) : undefined,
      notes: formData.notes.trim() || undefined
    };

    if (isEditing && editTodo) {
      if (editTodo.applicationId !== formData.applicationId) {
        applicationStore.moveTodo(editTodo.applicationId, formData.applicationId, todoData);
      } else {
        applicationStore.updateTodo(editTodo.applicationId, editTodo.id, todoData);
      }
    } else {
      applicationStore.addTodo(formData.applicationId, todoData);
    }
    onClose();
  };

  const quickStyle = (active: boolean): React.CSSProperties => ({
    padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: '500', cursor: 'pointer',
    border: `1px solid ${active ? 'transparent' : 'var(--border-default)'}`,
    background: active ? 'var(--accent-light)' : 'transparent',
    color: active ? 'var(--accent-ink)' : 'var(--text-secondary)',
    transition: 'all 0.15s'
  });

  const inputStyle = (hasError?: boolean): React.CSSProperties => ({
    width: '100%',
    background: hasError ? '#fdebef' : 'var(--bg-primary)',
    border: `1px solid ${hasError ? '#fca5a5' : 'var(--border-default)'}`,
    borderRadius: '8px',
    padding: '8px 12px',
    color: 'var(--text-primary)',
    fontSize: '14px',
    outline: 'none',
    transition: 'border-color 0.15s',
    fontFamily: 'inherit'
  });

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '12px',
    color: 'var(--text-secondary)',
    fontWeight: '600',
    marginBottom: '5px'
  };

  const errorStyle: React.CSSProperties = { color: '#e8476b', fontSize: '11.5px', marginTop: '4px' };
  const hintStyle: React.CSSProperties = { color: 'var(--text-muted)', fontSize: '11.5px', marginTop: '5px' };

  return (
    <div className="modal-root" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(4px)' }} onClick={() => { void requestClose(); }} />
      <div
        className="slide-in modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="todo-modal-title"
        style={{ position: 'relative', width: '100%', maxWidth: '420px', background: 'var(--bg-secondary)', border: '1px solid var(--border-default)', borderRadius: '16px', boxShadow: '0 24px 64px rgba(0,0,0,0.15)', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 22px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div>
            <h2 id="todo-modal-title" style={{ color: 'var(--text-primary)', fontWeight: '700', fontSize: '15px', letterSpacing: '-0.01em' }}>
              {isEditing ? '编辑环节' : '添加环节'}
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}>记录测评、笔试、面试等安排</p>
          </div>
          <button
            type="button"
            aria-label="关闭"
            className="modal-close"
            onClick={() => { void requestClose(); }}
            style={{ width: '30px', height: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', transition: 'all 0.15s' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-primary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-muted)'; }}
          >
            <span style={{ fontSize: '16px', lineHeight: 1 }}>&times;</span>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '14px', maxHeight: '60vh', overflowY: 'auto' }}>
            <div>
              <label style={labelStyle}>关联投递 <span style={{ color: '#e8476b' }}>*</span></label>
              <Select
                value={formData.applicationId}
                ariaLabel="关联投递"
                placeholder="请选择投递"
                invalid={!!errors.applicationId}
                onChange={value => patch({ applicationId: value }, 'applicationId')}
                options={applications.map(app => ({
                  value: app.id,
                  label: app.company,
                  hint: app.position || undefined
                }))}
              />
              {errors.applicationId && <p style={errorStyle}>{errors.applicationId}</p>}
            </div>

            <div>
              <label style={labelStyle}>类型</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {TYPE_OPTIONS.map(option => {
                  const config = todoTypeConfig[option];
                  const active = formData.type === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => pickType(option)}
                      style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px',
                        padding: '10px 8px', borderRadius: '10px', cursor: 'pointer', border: '1px solid',
                        borderColor: active ? withAlpha(config.hex, '50') : 'var(--border-default)',
                        background: active ? config.bgHex : 'var(--bg-primary)',
                        color: active ? config.hex : 'var(--text-muted)',
                        fontSize: '12px', fontWeight: '500', transition: 'all 0.15s'
                      }}
                    >
                      {config.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {formData.type === 'other' && (
              <div>
                <label style={labelStyle}>具体类型 <span style={{ color: '#e8476b' }}>*</span></label>
                <input
                  type="text"
                  value={formData.customType}
                  onChange={e => patch({ customType: e.target.value }, 'customType')}
                  placeholder="如：HR 沟通、部门直通面、宣讲会"
                  style={inputStyle(!!errors.customType)}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; }}
                  onBlur={e => { e.target.style.borderColor = errors.customType ? '#fca5a5' : 'var(--border-default)'; }}
                />
                {errors.customType && <p style={errorStyle}>{errors.customType}</p>}
              </div>
            )}

            <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>标题 <span style={{ color: '#e8476b' }}>*</span></label>
                <input
                  ref={titleRef}
                  type="text"
                  value={formData.title}
                  onChange={e => patch({ title: e.target.value }, 'title')}
                  placeholder="如：一面"
                  style={inputStyle(!!errors.title)}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                  onBlur={e => { e.target.style.borderColor = errors.title ? '#fca5a5' : 'var(--border-default)'; e.target.style.boxShadow = 'none'; }}
                />
                {errors.title && <p style={errorStyle}>{errors.title}</p>}
              </div>
              <div>
                <label style={labelStyle}>轮次</label>
                <input
                  type="number"
                  value={formData.round}
                  onChange={e => patch({ round: e.target.value }, 'round')}
                  placeholder="第几轮"
                  min={ROUND_MIN}
                  max={ROUND_MAX}
                  step={1}
                  style={inputStyle(!!errors.round)}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                  onBlur={e => { e.target.style.borderColor = errors.round ? '#fca5a5' : 'var(--border-default)'; e.target.style.boxShadow = 'none'; }}
                />
                {errors.round && <p style={errorStyle}>{errors.round}</p>}
              </div>
            </div>

            <div>
              <label style={labelStyle}>时间 <span style={{ color: '#e8476b' }}>*</span></label>
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '8px' }}>
                <DateField
                  value={formData.date}
                  invalid={!!errors.scheduledAt}
                  shortcuts={DAY_SHORTCUTS.map(shortcut => ({
                    label: shortcut.label,
                    value: toDateInput(shiftDays(shortcut.days))
                  }))}
                  onChange={setDate}
                />
                <TimeField
                  value={formData.time}
                  invalid={!!errors.scheduledAt}
                  allowAny
                  onChange={setTime}
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '8px' }}>
                {TIME_SHORTCUTS.map(time => (
                  <button key={time} type="button"
                    onClick={() => setTime(time)}
                    className="num"
                    style={quickStyle(formData.time === time)}>
                    {time}
                  </button>
                ))}
                <button type="button"
                  onClick={() => setTime(ANY_TIME)}
                  style={quickStyle(timeUnset)}>
                  不限
                </button>
              </div>

              {errors.scheduledAt && <p style={{ ...errorStyle, marginTop: '5px' }}>{errors.scheduledAt}</p>}
              {overlap && (
                <p style={hintStyle}>与「{overlap.company} {overlap.title}」时间重叠</p>
              )}
            </div>

            <div>
              <label style={labelStyle}>备注</label>
              <textarea
                value={formData.notes}
                onChange={e => patch({ notes: e.target.value })}
                placeholder="面试地点、注意事项等..."
                rows={2}
                style={{ ...inputStyle(), resize: 'none' as any, lineHeight: '1.5' }}
                onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                onBlur={e => { e.target.style.borderColor = 'var(--border-default)'; e.target.style.boxShadow = 'none'; }}
              />
            </div>
          </div>

          <div className="modal-footer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', padding: '14px 22px', borderTop: '1px solid var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => { void requestClose(); }}
              style={{ padding: '7px 16px', borderRadius: '8px', color: 'var(--text-secondary)', background: 'none', border: '1px solid var(--border-default)', cursor: 'pointer', fontSize: '14px', fontWeight: '500', transition: 'all 0.15s', fontFamily: 'inherit' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-primary)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}
            >
              取消
            </button>
            <button
              type="submit"
              style={{ padding: '7px 18px', borderRadius: '8px', background: 'var(--accent)', color: 'white', fontSize: '14px', fontWeight: '600', border: 'none', cursor: 'pointer', boxShadow: '0 2px 8px rgba(47,107,255,0.28)', transition: 'all 0.15s', fontFamily: 'inherit' }}
              onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 4px 16px rgba(47,107,255,0.36)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 2px 8px rgba(47,107,255,0.28)'; e.currentTarget.style.transform = 'none'; }}
            >
              {isEditing ? '保存修改' : '添加环节'}
            </button>
          </div>
        </form>
      </div>

      {dialog}
    </div>
  );
};

export default TodoModal;
