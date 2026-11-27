import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Application, ApplicationStage } from '../types';
import { generateId, statusConfig, parseDate } from '../utils/helpers';
import { applicationStore } from '../store/useAppStore';
import { useResumes } from '../store/resumeStore';
import { useConfirm } from './ConfirmDialog';
import { DateField } from './DateTimeField';
import Select from './Select';

interface ApplicationModalProps {
  onClose: () => void;
  editApplication?: Application;
  /** Seed values for a new application, e.g. carried over from a plan. */
  prefill?: { company?: string; position?: string };
  /** Fires only when the form was actually saved, never on cancel. */
  onSaved?: () => void;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const toDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * `new Date('YYYY-MM-DD')` is parsed as UTC midnight, which in UTC+8 falls on the previous
 * calendar day, so the parts are fed to the local-time constructor instead.
 */
const isoFromDateKey = (dateKey: string, timeOfDay: Date): string => {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(
    year, month - 1, day,
    timeOfDay.getHours(), timeOfDay.getMinutes(), timeOfDay.getSeconds(), timeOfDay.getMilliseconds()
  ).toISOString();
};

/** Returns '' for a blank field, the absolute URL when usable, and null when it is not a link at all. */
const normalizeLink = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const host = new URL(candidate).hostname;
    if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) return null;
    return candidate;
  } catch {
    return null;
  }
};

const ApplicationModal: React.FC<ApplicationModalProps> = ({ onClose, editApplication, prefill, onSaved }) => {
  const isEditing = !!editApplication;
  const resumes = useResumes();
  const { confirm, dialog } = useConfirm();

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const maxDateKey = toDateKey(tomorrow);

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const appliedShortcuts = [
    { label: '今天', value: toDateKey(new Date()) },
    { label: '昨天', value: toDateKey(yesterday) }
  ];

  const [formData, setFormData] = useState(() => ({
    company: editApplication?.company || prefill?.company || '',
    department: editApplication?.department || '',
    position: editApplication?.position || prefill?.position || '',
    location: editApplication?.location || '',
    applyLink: editApplication?.applyLink || '',
    appliedAt: toDateKey((editApplication && parseDate(editApplication.appliedAt)) || new Date()),
    currentStage: (editApplication?.currentStage || 'pending') as ApplicationStage,
    notes: editApplication?.notes || '',
    tags: editApplication?.tags?.join(', ') || '',
    resumeId: editApplication?.resumeId || ''
  }));
  const pristine = useRef(formData);

  const [errors, setErrors] = useState<Record<string, string>>({});

  const dirtyRef = useRef(false);
  dirtyRef.current = JSON.stringify(formData) !== JSON.stringify(pristine.current);

  const [discardPending, setDiscardPending] = useState(false);
  const discardPendingRef = useRef(false);
  discardPendingRef.current = discardPending;

  const requestClose = useCallback(async () => {
    if (discardPendingRef.current) return;
    if (!dirtyRef.current) { onClose(); return; }
    setDiscardPending(true);
    const discard = await confirm({
      title: '放弃这次填写？',
      message: '已填写的内容不会被保存。',
      confirmText: '放弃填写',
      cancelText: '继续填写',
      tone: 'danger'
    });
    setDiscardPending(false);
    if (discard) onClose();
  }, [confirm, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') requestClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose]);

  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const restoreFocusTo = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    firstFieldRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      restoreFocusTo?.focus?.();
    };
  }, []);

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.company.trim()) newErrors.company = '请输入公司名称';
    if (!DATE_KEY.test(formData.appliedAt)) newErrors.appliedAt = '请选择投递时间';
    else if (formData.appliedAt > maxDateKey) newErrors.appliedAt = '投递时间不能晚于明天';
    if (normalizeLink(formData.applyLink) === null) newErrors.applyLink = '请填写可访问的链接，如 https://example.com';
    return newErrors;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) { setErrors(validationErrors); return; }

    const tags = Array.from(new Set(formData.tags.split(',').map(tag => tag.trim()).filter(Boolean)));
    const applyLink = normalizeLink(formData.applyLink) || '';
    const timeOfDay = (isEditing && parseDate(editApplication!.appliedAt)) || new Date();

    const values = {
      company: formData.company.trim(),
      department: formData.department.trim(),
      position: formData.position.trim(),
      location: formData.location.trim(),
      notes: formData.notes.trim(),
      applyLink: applyLink || undefined,
      appliedAt: isoFromDateKey(formData.appliedAt, timeOfDay),
      tags,
      resumeId: formData.resumeId || undefined
    };

    if (isEditing && editApplication) {
      applicationStore.updateApplication(editApplication.id, values);
    } else {
      applicationStore.addApplication({
        id: generateId(),
        ...values,
        status: formData.currentStage,
        currentStage: formData.currentStage,
        todos: []
      });
    }
    onSaved?.();
    onClose();
  };

  const typedCompany = formData.company.trim();
  const typedPosition = formData.position.trim();
  const hasDuplicate = !!typedCompany && !!typedPosition && applicationStore.getApplications().some(app =>
    app.id !== editApplication?.id
    && app.company.trim() === typedCompany
    && app.position.trim() === typedPosition
  );

  const statusOptions: Array<{ value: ApplicationStage; label: string }> = [
    { value: 'pending', label: '新投递' }, { value: 'assessment', label: '测评中' },
    { value: 'written_test', label: '笔试' }, { value: 'interview', label: '面试中' },
    { value: 'offer', label: 'Offer' }
  ];

  const inputStyle = (hasError?: boolean) => ({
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

  return (
    <div className="modal-root" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(4px)' }} onClick={requestClose} />
      <div className="slide-in modal-card" role="dialog" aria-modal="true" aria-labelledby="application-modal-title"
        style={{ position: 'relative', width: '100%', maxWidth: '480px', background: 'var(--bg-secondary)', border: '1px solid var(--border-default)', borderRadius: '16px', boxShadow: '0 24px 64px rgba(0,0,0,0.15)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 22px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div>
            <h2 id="application-modal-title" style={{ color: 'var(--text-primary)', fontWeight: '700', fontSize: '15px', letterSpacing: '-0.01em' }}>
              {isEditing ? '编辑投递' : '新建投递'}
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}>
              {isEditing ? '修改投递信息' : '记录一条新的求职投递'}
            </p>
          </div>
          <button type="button" onClick={requestClose} aria-label="关闭" className="modal-close"
            style={{ width: '30px', height: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', transition: 'all 0.15s' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-primary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
            <span style={{ fontSize: '16px', lineHeight: 1 }}>&times;</span>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '13px', maxHeight: '65vh', overflowY: 'auto' }}>
            <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>公司名称 <span style={{ color: '#e8476b' }}>*</span></label>
                <input ref={firstFieldRef} type="text" value={formData.company} onChange={e => setFormData({ ...formData, company: e.target.value })}
                  placeholder="如：字节跳动" style={inputStyle(!!errors.company)}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                  onBlur={e => { e.target.style.borderColor = errors.company ? '#fca5a5' : 'var(--border-default)'; e.target.style.boxShadow = 'none'; }} />
                {errors.company && <p style={errorStyle}>{errors.company}</p>}
              </div>
              <div>
                <label style={labelStyle}>部门</label>
                <input type="text" value={formData.department} onChange={e => setFormData({ ...formData, department: e.target.value })}
                  placeholder="如：抖音技术部" style={inputStyle()}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                  onBlur={e => { e.target.style.borderColor = 'var(--border-default)'; e.target.style.boxShadow = 'none'; }} />
              </div>
            </div>

            <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>岗位名称</label>
                <input type="text" value={formData.position} onChange={e => setFormData({ ...formData, position: e.target.value })}
                  placeholder="如：前端开发工程师（可不填）" style={inputStyle(!!errors.position)}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                  onBlur={e => { e.target.style.borderColor = errors.position ? '#fca5a5' : 'var(--border-default)'; e.target.style.boxShadow = 'none'; }} />
                {errors.position && <p style={errorStyle}>{errors.position}</p>}
              </div>
              <div>
                <label style={labelStyle}>工作地点</label>
                <input type="text" value={formData.location} onChange={e => setFormData({ ...formData, location: e.target.value })}
                  placeholder="如：北京（可不填）" style={inputStyle(!!errors.location)}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                  onBlur={e => { e.target.style.borderColor = errors.location ? '#fca5a5' : 'var(--border-default)'; e.target.style.boxShadow = 'none'; }} />
                {errors.location && <p style={errorStyle}>{errors.location}</p>}
              </div>
            </div>

            <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>投递时间 <span style={{ color: '#e8476b' }}>*</span></label>
                <DateField
                  value={formData.appliedAt}
                  max={maxDateKey}
                  invalid={!!errors.appliedAt}
                  shortcuts={appliedShortcuts}
                  onChange={value => setFormData({ ...formData, appliedAt: value })}
                />
                {errors.appliedAt && <p style={errorStyle}>{errors.appliedAt}</p>}
              </div>
              <div>
                <label style={labelStyle}>{isEditing ? '当前状态' : '当前进度'}</label>
                {isEditing ? (
                  <>
                    <div style={{ ...inputStyle(), display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      <span style={{ color: statusConfig[editApplication!.status].hex, fontWeight: '600' }}>
                        {statusConfig[editApplication!.status].label}
                      </span>
                      <span style={{ fontSize: '11.5px' }}>
                        所处节点 · {statusConfig[editApplication!.currentStage].label}
                      </span>
                    </div>
                    <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>在详情页推进</p>
                  </>
                ) : (
                  <Select
                    value={formData.currentStage}
                    ariaLabel="当前进度"
                    onChange={value => setFormData({ ...formData, currentStage: value as ApplicationStage })}
                    options={statusOptions.map(opt => ({
                      value: opt.value,
                      label: opt.label,
                      dot: statusConfig[opt.value].hex
                    }))}
                  />
                )}
              </div>
            </div>

            <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>投递链接</label>
                <input type="url" value={formData.applyLink}
                  onChange={e => setFormData({ ...formData, applyLink: e.target.value })}
                  placeholder="https://..." style={inputStyle(!!errors.applyLink)}
                  onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                  onBlur={e => {
                    // Prefixed on blur as well, so the native url check cannot reject a bare 域名 before saving.
                    const normalized = normalizeLink(formData.applyLink);
                    if (normalized && normalized !== formData.applyLink) setFormData({ ...formData, applyLink: normalized });
                    e.target.style.borderColor = errors.applyLink ? '#fca5a5' : 'var(--border-default)';
                    e.target.style.boxShadow = 'none';
                  }} />
                {errors.applyLink && <p style={errorStyle}>{errors.applyLink}</p>}
              </div>
              <div>
                <label style={labelStyle}>使用的简历</label>
                <Select
                  value={formData.resumeId}
                  ariaLabel="使用的简历"
                  placeholder="未指定"
                  onChange={value => setFormData({ ...formData, resumeId: value })}
                  options={[
                    { value: '', label: '未指定' },
                    ...resumes.map(resume => ({ value: resume.id, label: resume.version, hint: resume.name }))
                  ]}
                />
              </div>
            </div>

            <div>
              <label style={labelStyle}>标签</label>
              <input type="text" value={formData.tags} onChange={e => setFormData({ ...formData, tags: e.target.value })}
                placeholder="用逗号分隔，如：互联网, 大厂, 优先" style={inputStyle()}
                onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                onBlur={e => { e.target.style.borderColor = 'var(--border-default)'; e.target.style.boxShadow = 'none'; }} />
            </div>

            <div>
              <label style={labelStyle}>备注</label>
              <textarea value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })}
                placeholder="记录一些额外信息..." rows={3}
                style={{ ...inputStyle(), resize: 'none' as any, lineHeight: '1.5' }}
                onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-glow)'; }}
                onBlur={e => { e.target.style.borderColor = 'var(--border-default)'; e.target.style.boxShadow = 'none'; }} />
            </div>
          </div>

          <div className="modal-footer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', padding: '14px 22px', borderTop: '1px solid var(--border-subtle)' }}>
            {hasDuplicate && (
              <span style={{ marginRight: 'auto', fontSize: '11.5px', color: 'var(--apricot)' }}>
                已有同公司同岗位的投递记录
              </span>
            )}
            <button type="button" onClick={requestClose}
              style={{ padding: '7px 16px', borderRadius: '8px', color: 'var(--text-secondary)', background: 'none', border: '1px solid var(--border-default)', cursor: 'pointer', fontSize: '14px', fontWeight: '500', transition: 'all 0.15s', fontFamily: 'inherit' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-primary)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}>
              取消
            </button>
            <button type="submit"
              style={{ padding: '7px 18px', borderRadius: '8px', background: 'var(--accent)', color: 'white', fontSize: '14px', fontWeight: '600', border: 'none', cursor: 'pointer', boxShadow: '0 2px 8px rgba(47,107,255,0.28)', transition: 'all 0.15s', fontFamily: 'inherit' }}
              onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 4px 16px rgba(47,107,255,0.36)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 2px 8px rgba(47,107,255,0.28)'; e.currentTarget.style.transform = 'none'; }}>
              {isEditing ? '保存修改' : '创建投递'}
            </button>
          </div>
        </form>
      </div>
      {dialog}
    </div>
  );
};

export default ApplicationModal;
