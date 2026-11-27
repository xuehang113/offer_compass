import React, { useState, useRef } from 'react';
import {
  resumeStore,
  useResumes,
  useResumePreview,
  formatFileSize,
  validatePdfFile,
  describeResumeError,
  RESUME_PERSIST_MESSAGE,
  ResumeMeta
} from '../store/resumeStore';
import { formatDate, formatTime } from '../utils/helpers';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { useConfirm } from '../components/ConfirmDialog';
import Select from '../components/Select';
import { useScrollMemory } from '../hooks/useViewMemory';
import { useIsMobile, useIsTouch } from '../hooks/useMediaQuery';

type Mode = 'manage' | 'compare';
type Side = 'left' | 'right';

const STORAGE_WARN_BYTES = 80 * 1024 * 1024;

const frameMessageStyle: React.CSSProperties = {
  flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  gap: '7px', padding: '24px', textAlign: 'center',
  background: 'var(--bg-sunken)', color: 'var(--text-muted)', fontSize: '13px'
};

const dropHintStyle: React.CSSProperties = {
  border: '1.5px dashed var(--accent)', borderRadius: 'var(--radius-md)',
  padding: '14px', textAlign: 'center', fontSize: '12.5px', fontWeight: '500',
  color: 'var(--accent)', background: 'var(--accent-light)'
};

const PdfFrame: React.FC<{ resumeId: string | null; empty: string }> = ({ resumeId, empty }) => {
  const { url, error, loading } = useResumePreview(resumeId);
  const mobile = useIsMobile();

  if (!resumeId) {
    return <div style={frameMessageStyle}>{empty}</div>;
  }

  if (error) {
    return (
      <div style={frameMessageStyle}>
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: '38px', height: '38px', borderRadius: '12px',
          background: 'var(--rose-bg)', color: 'var(--rose)'
        }}>
          <Icon name="x-circle" size={19} strokeWidth={2} />
        </span>
        <span style={{ fontSize: '13.5px', fontWeight: '600', color: 'var(--text-primary)' }}>无法预览这份简历</span>
        <span style={{ maxWidth: '280px', lineHeight: 1.6 }}>{error}</span>
      </div>
    );
  }

  if (loading || !url) {
    return <div style={frameMessageStyle}>正在载入…</div>;
  }

  const frame = (
    <iframe
      title="简历预览"
      src={`${url}#navpanes=0&view=FitH`}
      style={{ flex: 1, width: '100%', border: 'none', background: 'var(--bg-sunken)' }}
    />
  );
  if (!mobile) return frame;

  // Phone browsers often show only the first page inside an iframe; their own viewer shows all of it.
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      {frame}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          flexShrink: 0, padding: '12px', textAlign: 'center', fontSize: '13.5px', fontWeight: '600',
          color: 'var(--accent)', textDecoration: 'none', background: 'var(--bg-secondary)',
          borderTop: '1px solid var(--border-subtle)'
        }}
      >
        在新标签页打开 PDF ↗
      </a>
    </div>
  );
};

interface ResumeFormDialogProps {
  title: string;
  subtitle: React.ReactNode;
  name: string;
  notes: string;
  onName: (value: string) => void;
  onNotes: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
  submitText: string;
  busy?: boolean;
  error?: string | null;
}

const ResumeFormDialog: React.FC<ResumeFormDialogProps> = ({
  title, subtitle, name, notes, onName, onNotes, onCancel, onSubmit, submitText, busy = false, error
}) => (
  <div style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
    <div
      style={{ position: 'absolute', inset: 0, background: 'rgba(27,35,64,0.32)', backdropFilter: 'blur(4px)' }}
      onClick={() => { if (!busy) onCancel(); }}
    />
    <div className="slide-in" role="dialog" aria-modal="true" style={{
      position: 'relative', width: '100%', maxWidth: '420px', background: 'var(--bg-card)',
      border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)',
      boxShadow: 'var(--shadow-lg)', overflow: 'hidden'
    }}>
      <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid var(--border-subtle)' }}>
        <h2 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
          {title}
        </h2>
        <p className="num" style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
          {subtitle}
        </p>
      </div>

      <div style={{ padding: '16px 22px 18px', display: 'flex', flexDirection: 'column', gap: '13px' }}>
        {([
          { label: '简历名称', value: name, set: onName, placeholder: '如：前端开发-秋招-v2', autoFocus: true },
          { label: '备注（可留空）', value: notes, set: onNotes, placeholder: '如：投前端岗，突出项目经历', autoFocus: false }
        ]).map(field => (
          <div key={field.label}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)', marginBottom: '6px' }}>
              {field.label}
            </label>
            <input
              autoFocus={field.autoFocus}
              disabled={busy}
              value={field.value}
              onChange={event => field.set(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') onSubmit();
                if (event.key === 'Escape' && !busy) onCancel();
              }}
              placeholder={field.placeholder}
              style={{
                width: '100%', background: 'var(--bg-primary)', border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-sm)', padding: '8px 12px', color: 'var(--text-primary)',
                fontSize: '13.5px', outline: 'none', transition: 'all 0.15s',
                opacity: busy ? 0.6 : 1
              }}
              onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-light)'; }}
              onBlur={e => { e.target.style.borderColor = 'var(--border-default)'; e.target.style.boxShadow = 'none'; }}
            />
          </div>
        ))}

        {error && (
          <p style={{ fontSize: '12.5px', color: '#e8476b', lineHeight: 1.6 }}>{error}</p>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', padding: '0 22px 18px' }}>
        {busy && (
          <span style={{ marginRight: 'auto', fontSize: '12px', color: 'var(--text-muted)' }}>正在保存到本机…</span>
        )}
        <button
          onClick={onCancel}
          disabled={busy}
          style={{
            padding: '7px 16px', borderRadius: 'var(--radius-sm)', fontSize: '13px', fontWeight: '500',
            color: 'var(--text-secondary)', background: 'transparent',
            border: '1px solid var(--border-default)', cursor: busy ? 'not-allowed' : 'pointer',
            opacity: busy ? 0.6 : 1
          }}
        >
          取消
        </button>
        <button
          onClick={onSubmit}
          disabled={busy}
          style={{
            padding: '7px 18px', borderRadius: 'var(--radius-sm)', fontSize: '13px', fontWeight: '600',
            color: '#ffffff', background: 'var(--accent-gradient)', border: 'none',
            cursor: busy ? 'not-allowed' : 'pointer', boxShadow: 'var(--shadow-glow)',
            opacity: busy ? 0.7 : 1
          }}
        >
          {busy ? '保存中…' : submitText}
        </button>
      </div>
    </div>
  </div>
);

const ResumeManager: React.FC = () => {
  const resumes = useResumes();
  const mobile = useIsMobile();
  const touch = useIsTouch();
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const savingRef = useRef(false);
  const listScrollRef = useScrollMemory<HTMLDivElement>('resumes');
  const [mode, setMode] = useState<Mode>('manage');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [leftId, setLeftId] = useState<string | null | undefined>(undefined);
  const [rightId, setRightId] = useState<string | null | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [editing, setEditing] = useState<ResumeMeta | null>(null);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const exists = (id: string | null | undefined): boolean => !!id && resumes.some(resume => resume.id === id);

  const activePreview = (exists(previewId) ? previewId : null)
    ?? resumes.find(resume => resume.isCurrent)?.id ?? resumes[0]?.id ?? null;

  // `undefined` means the side was never touched, `null` means the user cleared it on purpose,
  // so only the untouched case may fall back to a default resume.
  const resolveSide = (chosen: string | null | undefined, fallback: () => string | null): string | null => {
    if (chosen === undefined) return fallback();
    return exists(chosen) ? (chosen as string) : null;
  };

  const compareLeft = resolveSide(leftId, () => resumes[0]?.id ?? null);
  const compareRight = resolveSide(rightId, () => resumes.find(resume => resume.id !== compareLeft)?.id ?? null);

  const totalSize = resumeStore.getTotalSize();

  const chooseSide = (side: Side, value: string | null) => {
    if (side === 'left') {
      if (value && value === compareRight) setRightId(compareLeft);
      setLeftId(value);
      return;
    }
    if (value && value === compareLeft) setLeftId(compareRight);
    setRightId(value);
  };

  const acceptFiles = async (files: FileList | null) => {
    if (savingRef.current || pendingFile) return;
    if (!files || files.length === 0) return;
    const file = files[0];
    const problem = await validatePdfFile(file);
    if (problem) {
      setUploadError(problem);
      return;
    }
    setUploadError(null);
    setDraftName(file.name.replace(/\.pdf$/i, ''));
    setDraftNotes('');
    setPendingFile(file);
  };

  const confirmUpload = async () => {
    if (!pendingFile || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setUploadError(null);
    try {
      const entry = await resumeStore.add(pendingFile, {
        name: draftName.trim() || pendingFile.name.replace(/\.pdf$/i, ''),
        version: resumeStore.nextVersion(),
        notes: draftNotes.trim() || undefined
      });
      setPendingFile(null);
      setPreviewId(entry.id);
      setMode('manage');
    } catch (error) {
      setUploadError(describeResumeError(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (resume: ResumeMeta) => {
    const linked = resumeStore.countApplicationsUsing(resume.id);
    const ok = await confirm({
      title: `删除「${resume.name}」？`,
      message: linked > 0
        ? `简历文件会从本机浏览器中移除，删除后无法恢复。有 ${linked} 条投递记录使用了这份简历，删除后会自动解除关联。`
        : '简历文件会从本机浏览器中移除，删除后无法恢复。',
      confirmText: '删除简历',
      tone: 'danger'
    });
    if (!ok) return;
    setBusyId(resume.id);
    try {
      await resumeStore.remove(resume.id);
      setUploadError(null);
      if (previewId === resume.id) setPreviewId(null);
      if (leftId === resume.id) setLeftId(undefined);
      if (rightId === resume.id) setRightId(undefined);
    } catch (error) {
      setUploadError(describeResumeError(error));
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (resume: ResumeMeta) => {
    setBusyId(resume.id);
    try {
      await resumeStore.download(resume.id);
      setUploadError(null);
    } catch (error) {
      setUploadError(describeResumeError(error));
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (resume: ResumeMeta) => {
    setUploadError(null);
    setEditName(resume.name);
    setEditNotes(resume.notes || '');
    setEditing(resume);
  };

  const submitEdit = () => {
    if (!editing) return;
    const saved = resumeStore.update(editing.id, {
      name: editName.trim() || editing.name,
      notes: editNotes.trim() || undefined
    });
    if (!saved) {
      setUploadError(RESUME_PERSIST_MESSAGE);
      return;
    }
    setEditing(null);
  };

  const handleSetCurrent = (id: string) => {
    if (!resumeStore.setCurrent(id)) {
      setUploadError(RESUME_PERSIST_MESSAGE);
    }
  };

  const hasFiles = (event: React.DragEvent) =>
    Array.from(event.dataTransfer?.types || []).includes('Files');

  const onDragEnter = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    dragDepth.current += 1;
    setDragging(true);
  };

  const onDragOver = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
  };

  const onDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const onDrop = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    void acceptFiles(event.dataTransfer.files);
  };

  const tabStyle = (active: boolean): React.CSSProperties => ({
    padding: mobile ? '9px 14px' : '5px 14px', borderRadius: '20px', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer',
    border: '1px solid', borderColor: active ? 'transparent' : 'var(--border-default)',
    background: active ? 'var(--accent)' : 'transparent',
    color: active ? '#ffffff' : 'var(--text-secondary)', transition: 'all 0.15s'
  });

  const actionStyle: React.CSSProperties = {
    padding: mobile ? '9px 13px' : '3px 9px', borderRadius: '7px', fontSize: mobile ? '13px' : '12px', cursor: 'pointer',
    background: 'var(--bg-secondary)', border: '1px solid var(--border-default)',
    color: 'var(--text-muted)', transition: 'all 0.15s'
  };

  const showHeaderError = uploadError && !pendingFile && !editing;

  return (
    <div
      className="fade-in"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg-primary)' }}
    >
      {dialog}
      <PageHeader
        icon="file"
        title="简历管理"
        subtitle={<>
          <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{resumes.length}</span> 份简历
          {resumes.length > 0 && (
            <>
              <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
              共占用 <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{formatFileSize(totalSize)}</span>
              {totalSize >= STORAGE_WARN_BYTES && (
                <span style={{ color: 'var(--rose)', fontWeight: '600', marginLeft: '6px' }}>已接近浏览器存储上限，建议删除旧版本</span>
              )}
            </>
          )}
        </>}
        actions={<>
          <button style={tabStyle(mode === 'manage')} onClick={() => setMode('manage')}>简历列表</button>
          <button style={tabStyle(mode === 'compare')} onClick={() => setMode('compare')}>简历对比</button>
          <button
            onClick={() => fileInput.current?.click()}
            disabled={saving}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: mobile ? '10px 14px' : '8px 16px', borderRadius: 'var(--radius-sm)', background: 'var(--accent-gradient)',
              color: '#ffffff', fontSize: '13px', fontWeight: '600', border: 'none',
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1,
              boxShadow: 'var(--shadow-glow)', transition: 'all 0.18s'
            }}
            onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--shadow-glow-hover)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
            onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--shadow-glow)'; e.currentTarget.style.transform = 'none'; }}
          >
            <Icon name="upload" size={14} strokeWidth={2.2} />
            {saving ? '保存中…' : '上传简历'}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf,.pdf"
            style={{ display: 'none' }}
            onChange={event => { void acceptFiles(event.target.files); event.target.value = ''; }}
          />
        </>}
        toolbar={showHeaderError ? (
          <p style={{ fontSize: '12.5px', color: '#e8476b' }}>{uploadError}</p>
        ) : undefined}
      />

      {mode === 'manage' ? (
        resumes.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: mobile ? '16px' : '40px' }}>
            <div style={{
              width: '100%', maxWidth: '460px', textAlign: 'center', padding: mobile ? '36px 20px' : '48px 40px',
              border: `1.5px dashed ${dragging ? 'var(--accent)' : 'var(--border-default)'}`,
              borderRadius: 'var(--radius-lg)',
              background: dragging ? 'var(--accent-light)' : 'var(--bg-secondary)',
              boxShadow: dragging ? 'var(--shadow-md)' : 'var(--shadow-sm)', transition: 'all 0.18s'
            }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: '58px', height: '58px', borderRadius: '18px', marginBottom: '18px',
                background: 'var(--accent-light)', color: 'var(--accent)'
              }}>
                <Icon name="upload" size={26} strokeWidth={2} />
              </span>
              <h2 style={{ fontSize: '17px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                上传你的第一份简历
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '7px', lineHeight: 1.6 }}>
                把 PDF 拖到这里，或点击下方按钮选择文件。
              </p>
              <button
                onClick={() => fileInput.current?.click()}
                disabled={saving}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '7px', marginTop: '20px',
                  padding: '9px 20px', borderRadius: 'var(--radius-sm)', background: 'var(--accent)',
                  color: '#ffffff', fontSize: '13px', fontWeight: '600', border: 'none',
                  cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1,
                  boxShadow: 'var(--shadow-glow)'
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'var(--accent-ink)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'var(--accent)'; }}
              >
                <Icon name="upload" size={15} strokeWidth={2.2} />
                {saving ? '保存中…' : '选择 PDF 文件'}
              </button>
            </div>
          </div>
        ) : (
        <div
          ref={mobile ? listScrollRef : undefined}
          style={mobile
            ? { flex: 1, minHeight: 0, overflowY: 'auto' }
            : { flex: 1, display: 'grid', gridTemplateColumns: 'minmax(0, 380px) minmax(0, 1fr)', minHeight: 0 }}
        >
          <div
            ref={mobile ? undefined : listScrollRef}
            style={mobile
              ? { padding: '12px 12px 8px' }
              : { overflowY: 'auto', padding: '16px 20px 24px', borderRight: '1px solid var(--border-subtle)' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
              {(dragging || saving) && (
                <div style={dropHintStyle}>
                  {saving ? '正在保存简历…' : '松手即可上传'}
                </div>
              )}
              {resumes.map(resume => {
                const isActive = resume.id === activePreview;
                const isBusy = busyId === resume.id;

                return (
                  <article
                    key={resume.id}
                    onClick={() => setPreviewId(resume.id)}
                    className="group card-hover"
                    style={{
                      position: 'relative', cursor: 'pointer', overflow: 'hidden',
                      padding: '13px 14px', background: 'var(--bg-secondary)',
                      border: `1px solid ${isActive ? 'var(--accent-glow)' : 'var(--border-subtle)'}`,
                      borderRadius: 'var(--radius-md)',
                      boxShadow: isActive ? 'var(--shadow-md)' : 'var(--shadow-sm)',
                      opacity: isBusy ? 0.6 : 1
                    }}
                  >
                    <span style={{
                      position: 'absolute', left: 0, top: 0, bottom: 0, width: '3px',
                      background: isActive ? 'var(--accent)' : 'transparent'
                    }}></span>

                    <div style={{ display: 'flex', gap: '11px' }}>
                      <span style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                        width: '38px', height: '46px', borderRadius: '8px',
                        background: 'var(--accent-light)', color: 'var(--accent)'
                      }}>
                        <Icon name="file" size={19} strokeWidth={1.8} />
                      </span>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                          <span className="num" style={{
                            flexShrink: 0, fontSize: '11px', fontWeight: '700', padding: '1px 7px', borderRadius: '6px',
                            color: '#ffffff', background: 'var(--accent-gradient)'
                          }}>
                            {resume.version}
                          </span>
                          <span style={{
                            fontSize: '13.5px', fontWeight: '600', color: 'var(--text-primary)',
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
                          }}>
                            {resume.name}
                          </span>
                          {resume.isCurrent && (
                            <span style={{
                              flexShrink: 0, fontSize: '11px', fontWeight: '600', padding: '1px 8px',
                              borderRadius: '20px', color: '#1f9d55', background: '#e8f7ee'
                            }}>
                              在用
                            </span>
                          )}
                        </div>

                        <div className="num" style={{ display: 'flex', gap: '10px', marginTop: '5px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                          <span>{formatDate(resume.uploadedAt)} {formatTime(resume.uploadedAt)}</span>
                          <span>{formatFileSize(resume.size)}</span>
                        </div>

                        {resume.notes && (
                          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '6px', lineHeight: 1.5 }}>
                            {resume.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ display: 'flex', flexWrap: 'wrap', gap: mobile ? '8px' : '5px', marginTop: '11px', opacity: touch ? 1 : undefined }}>
                      {!resume.isCurrent && (
                        <button onClick={event => { event.stopPropagation(); handleSetCurrent(resume.id); }}
                          disabled={isBusy}
                          style={{ ...actionStyle, color: '#1f9d55', borderColor: '#bbe8cd', background: '#e8f7ee', fontWeight: '600' }}>
                          设为在用
                        </button>
                      )}
                      <button onClick={event => { event.stopPropagation(); void handleDownload(resume); }}
                        disabled={isBusy} style={actionStyle}>
                        下载
                      </button>
                      <button onClick={event => { event.stopPropagation(); openEdit(resume); }}
                        disabled={isBusy} style={actionStyle}>
                        编辑信息
                      </button>
                      <button onClick={event => { event.stopPropagation(); void handleDelete(resume); }}
                        disabled={isBusy}
                        style={actionStyle}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = '#e8476b'; e.currentTarget.style.color = '#e8476b'; }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
                        删除
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, padding: mobile ? '8px 12px 20px' : '16px 20px', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>
                {resumes.find(resume => resume.id === activePreview)?.name || '预览'}
              </span>
              <span className="eyebrow">PDF 预览</span>
            </div>
            <div style={{
              flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden',
              borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', boxShadow: 'var(--shadow-sm)',
              ...(mobile ? { flex: 'none', height: '68vh', minHeight: '420px' } : null)
            }}>
              <PdfFrame resumeId={activePreview} empty="上传简历后在这里预览" />
            </div>
          </div>
        </div>
        )
      ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, ...(mobile ? { overflowY: 'auto' } : null) }}>
          {(dragging || saving) && (
            <div style={{ padding: '10px 20px 0' }}>
              <div style={dropHintStyle}>
                {saving ? '正在保存简历…' : '松手即可上传，保存后会回到简历列表'}
              </div>
            </div>
          )}
          <div style={{
            display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1fr 1fr', gap: '1px', flexShrink: 0,
            background: 'var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)'
          }}>
            {([['left', compareLeft, compareRight], ['right', compareRight, compareLeft]] as Array<[Side, string | null, string | null]>).map(([side, value, otherValue]) => (
              <div key={side} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: mobile ? '10px 14px' : '10px 20px', background: 'var(--bg-secondary)' }}>
                <span className="eyebrow" style={{ flexShrink: 0 }}>{side === 'left' ? '左侧' : '右侧'}</span>
                <div style={{ flex: 1, minWidth: 0, maxWidth: mobile ? 'none' : '260px' }}>
                  <Select
                    value={value ?? ''}
                    compact
                    ariaLabel={side === 'left' ? '左侧简历' : '右侧简历'}
                    placeholder="选择简历"
                    onChange={next => chooseSide(side, next || null)}
                    options={[
                      { value: '', label: '选择简历' },
                      ...resumes.map(resume => ({
                        value: resume.id,
                        label: resume.version,
                        hint: resume.name,
                        disabled: resume.id === otherValue,
                        disabledNote: resume.id === otherValue ? '另一侧已选' : undefined
                      }))
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>

          <div style={{
            display: 'grid', gap: '1px', background: 'var(--border-subtle)', minHeight: 0,
            ...(mobile ? { flex: 'none', gridTemplateColumns: '1fr', gridAutoRows: '64vh' } : { flex: 1, gridTemplateColumns: '1fr 1fr' })
          }}>
            <div style={{ display: 'flex', minHeight: 0, background: 'var(--bg-sunken)' }}>
              <PdfFrame resumeId={compareLeft} empty="选择左侧简历" />
            </div>
            <div style={{ display: 'flex', minHeight: 0, background: 'var(--bg-sunken)' }}>
              <PdfFrame resumeId={compareRight} empty="选择右侧简历" />
            </div>
          </div>
        </div>
      )}

      {pendingFile && (
        <ResumeFormDialog
          title="为这份简历命名"
          subtitle={`${pendingFile.name} · ${formatFileSize(pendingFile.size)} · 版本 ${resumeStore.nextVersion()}`}
          name={draftName}
          notes={draftNotes}
          onName={setDraftName}
          onNotes={setDraftNotes}
          onCancel={() => setPendingFile(null)}
          onSubmit={confirmUpload}
          submitText="保存简历"
          busy={saving}
          error={uploadError}
        />
      )}

      {editing && (
        <ResumeFormDialog
          title={`编辑「${editing.version}」的信息`}
          subtitle={`${editing.fileName} · ${formatFileSize(editing.size)}`}
          name={editName}
          notes={editNotes}
          onName={setEditName}
          onNotes={setEditNotes}
          onCancel={() => setEditing(null)}
          onSubmit={submitEdit}
          submitText="保存修改"
          error={uploadError}
        />
      )}
    </div>
  );
};

export default ResumeManager;
