import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Application, ApplicationTodo, ApplicationStage, TodoOutcome, STAGE_ORDER } from '../types';
import { applicationStore } from '../store/useAppStore';
import {
  statusConfig, todoTypeConfig, todoTypeLabel, getTagColor, getCompanyAccent, isEndedStatus,
  formatDate, formatMonthDay, formatTodoTime, urgencyOf, urgencyTone, overdueLabel, outcomeTone
} from '../utils/helpers';
import TodoModal from '../components/TodoModal';
import ApplicationModal from '../components/ApplicationModal';
import { useConfirm } from '../components/ConfirmDialog';
import { useResumes } from '../store/resumeStore';
import { useIsMobile, useIsTouch } from '../hooks/useMediaQuery';

const ApplicationDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const touch = useIsTouch();
  const [applications, setApplications] = useState<Application[]>(() => applicationStore.getApplications());
  const [showTodoModal, setShowTodoModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTodo, setEditingTodo] = useState<(ApplicationTodo & { applicationId: string }) | null>(null);
  const [reasonDraft, setReasonDraft] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const resumes = useResumes();

  // Return to the entry page (calendar, flow, list...) rather than always the list.
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/');
  };

  useEffect(() => {
    const sync = () => setApplications(applicationStore.getApplications());
    sync();
    return applicationStore.subscribe(sync);
  }, []);

  const application = applications.find(app => app.id === id) || null;

  if (!application) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: 'var(--text-secondary)', fontWeight: '500' }}>找不到这条投递记录</p>
          <button onClick={() => navigate('/')} style={{ marginTop: '10px', color: 'var(--accent)', fontSize: '14px', background: 'none', border: 'none', cursor: 'pointer' }}>
            返回列表
          </button>
        </div>
      </div>
    );
  }

  const config = statusConfig[application.status];
  const accent = getCompanyAccent(application.company);
  const stageIndex = STAGE_ORDER.indexOf(application.currentStage);
  const isEnded = isEndedStatus(application.status);
  const isAbandoned = application.status === 'abandoned';
  const sortedTodos = [...application.todos].sort(
    (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
  );
  const siblings = applications
    .filter(item => item.company === application.company && item.id !== application.id);

  const handleAdvanceStage = (stage: ApplicationStage) => {
    applicationStore.updateApplication(application.id, { status: stage, currentStage: stage });
  };

  const handleRollbackStage = async (stage: ApplicationStage) => {
    const ok = await confirm({
      title: `把进度退回「${statusConfig[stage].label}」？`,
      message: '之前记录的环节都会保留，只是当前进度回到这个节点。',
      confirmText: '回退',
      tone: 'default'
    });
    if (!ok) return;
    applicationStore.updateApplication(application.id, { status: stage, currentStage: stage });
  };

  const handleReject = async () => {
    const unfinished = application.todos.filter(todo => todo.status !== 'completed');
    const ok = await confirm({
      title: '标记这条投递未通过？',
      message: unfinished.length > 0
        ? `进度会停在当前节点并锁定，之后无法再推进；还未进行的 ${unfinished.length} 个环节会被清除，已完成的环节保留为记录。`
        : '进度会停在当前节点并锁定，之后无法再推进。',
      confirmText: '标记未通过',
      tone: 'danger'
    });
    if (!ok) return;
    applicationStore.updateApplication(application.id, {
      status: 'rejected',
      todos: application.todos.filter(todo => todo.status === 'completed')
    });
  };

  const handleAbandon = async () => {
    const unfinished = application.todos.filter(todo => todo.status !== 'completed');
    const ok = await confirm({
      title: '放弃这条投递？',
      message: unfinished.length > 0
        ? `会记为在「${statusConfig[application.currentStage].label}」主动放弃并锁定进度；还未进行的 ${unfinished.length} 个环节会被清除，已完成的环节保留为记录。`
        : `会记为在「${statusConfig[application.currentStage].label}」主动放弃并锁定进度。`,
      confirmText: '放弃投递',
      tone: 'default'
    });
    if (!ok) return;
    applicationStore.updateApplication(application.id, {
      status: 'abandoned',
      todos: application.todos.filter(todo => todo.status === 'completed')
    });
  };

  const handleRestore = async () => {
    const ok = await confirm({
      title: '重新开始这条投递的流程？',
      message: `流程会恢复到「${statusConfig[application.currentStage].label}」，已记下的终止原因会被清空。`,
      confirmText: '恢复流程',
      tone: 'default'
    });
    if (!ok) return;
    setReasonDraft(null);
    applicationStore.updateApplication(application.id, { status: application.currentStage, rejectReason: undefined });
  };

  const handleEditApplication = () => setShowEditModal(true);

  const handleDeleteApplication = async () => {
    const ok = await confirm({
      title: `删除「${application.company}${application.position ? ` · ${application.position}` : ''}」？`,
      message: '这条投递及其下的所有流程环节都会被移除，删除后无法恢复。',
      confirmText: '删除投递',
      tone: 'danger'
    });
    if (!ok) return;
    applicationStore.deleteApplication(application.id);
    navigate('/');
  };

  const handleComplete = (todoId: string) => {
    applicationStore.updateTodo(application.id, todoId, { status: 'completed' });
  };

  const handleUndoComplete = async (todo: ApplicationTodo) => {
    const ok = await confirm({
      title: `把「${todo.title}」改回待进行？`,
      message: '时间安排和备注都会保留，只是重新算作还没进行。',
      confirmText: '撤销完成',
      tone: 'default'
    });
    if (ok) applicationStore.updateTodo(application.id, todo.id, { status: 'upcoming' });
  };

  const judge = async (todo: ApplicationTodo, outcome: TodoOutcome) => {
    const label = outcome === 'passed' ? '已通过' : '未通过';
    const ok = await confirm({
      title: `将「${todo.title}」记为${label}？`,
      message: outcome === 'failed'
        ? '结果记录后不能再修改，这条投递也会一并标记为未通过。'
        : '结果记录后不能再修改。',
      confirmText: `记为${label}`,
      tone: outcome === 'failed' ? 'danger' : 'default'
    });
    if (ok) applicationStore.updateTodo(application.id, todo.id, { status: 'completed', outcome });
  };

  const handleDeleteTodo = async (todo: ApplicationTodo) => {
    const ok = await confirm({
      title: `删除「${todo.title}」？`,
      message: '这个环节及其备注会被移除，删除后无法恢复。',
      confirmText: '删除环节',
      tone: 'danger'
    });
    if (ok) applicationStore.deleteTodo(application.id, todo.id);
  };

  const actionStyle: React.CSSProperties = {
    padding: mobile ? '10px 14px' : '4px 10px', borderRadius: '7px', fontSize: mobile ? '13px' : '12px', cursor: 'pointer',
    background: 'var(--bg-secondary)', border: '1px solid var(--border-default)',
    color: 'var(--text-muted)', transition: 'all 0.15s'
  };

  const panelStyle: React.CSSProperties = {
    background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
    borderRadius: 'var(--radius-lg)', padding: '17px 18px', boxShadow: 'var(--shadow-sm)'
  };

  return (
    <div className="fade-in" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflowY: 'auto', background: 'var(--bg-primary)' }}>
      <div style={{
        position: 'relative', overflow: 'hidden', flexShrink: 0,
        padding: mobile ? '10px 14px 18px' : '20px 30px 26px', background: 'var(--bg-secondary)',
        borderBottom: '1px solid var(--border-subtle)'
      }}>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute', top: '-140px', left: '-60px', width: '380px', height: '300px',
            borderRadius: '50%', filter: 'blur(46px)', pointerEvents: 'none', opacity: 0.55,
            background: `radial-gradient(circle, ${accent}33, transparent 70%)`
          }}
        />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
          <button
            onClick={goBack}
            style={{ fontSize: mobile ? '14px' : '13px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', padding: mobile ? '10px 10px 10px 0' : 0 }}
            onMouseEnter={e => (e.currentTarget.style.color = 'var(--accent)')}
            onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-muted)')}
          >
            ← 返回
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button onClick={handleEditApplication} style={{ ...actionStyle, background: 'var(--bg-card)' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
              编辑
            </button>
            <button onClick={handleDeleteApplication} style={{ ...actionStyle, background: 'var(--bg-card)' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = '#e8476b'; e.currentTarget.style.color = '#e8476b'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
              删除
            </button>
          </div>
        </div>

        <div style={{ position: 'relative', display: 'flex', alignItems: 'baseline', gap: '11px', flexWrap: 'wrap' }}>
          {application.position ? (
            <>
              <span style={{ fontSize: '15px', fontWeight: '650', color: accent, letterSpacing: '-0.02em' }}>{application.company}</span>
              <span style={{ color: 'var(--border-strong)' }}>/</span>
              <h1 style={{ fontSize: mobile ? '22px' : '28px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.035em', lineHeight: 1.15 }}>
                {application.position}
              </h1>
            </>
          ) : (
            <h1 style={{ fontSize: mobile ? '22px' : '28px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.035em', lineHeight: 1.15 }}>
              {application.company}
            </h1>
          )}
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '3px 10px',
            borderRadius: '20px', fontSize: '12px', fontWeight: '600',
            background: config.bgHex, color: config.hex
          }}>
            <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: config.hex }}></span>
            {config.label}
          </span>
        </div>

        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '10px', marginTop: '9px', flexWrap: 'wrap', fontSize: '13px', color: 'var(--text-secondary)' }}>
          {application.department && <span>{application.department}</span>}
          {application.department && application.location && <span style={{ color: 'var(--border-strong)' }}>·</span>}
          {application.location && <span>{application.location}</span>}
          {(application.department || application.location) && <span style={{ color: 'var(--border-strong)' }}>·</span>}
          <span className="num" style={{ color: 'var(--text-muted)' }}>投递于 {formatDate(application.appliedAt)}</span>
          {application.applyLink && (
            <a href={application.applyLink} target="_blank" rel="noopener noreferrer"
              style={{ color: 'var(--accent)', fontSize: '12.5px', fontWeight: '600', textDecoration: 'none', display: 'inline-block', padding: mobile ? '10px 0' : 0 }}>
              打开投递链接 ↗
            </a>
          )}
        </div>

        {siblings.length > 0 && (
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '7px', marginTop: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>同公司其他岗位</span>
            {siblings.map(sibling => (
              <button
                key={sibling.id}
                onClick={() => navigate(`/application/${sibling.id}`)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px', padding: '3px 10px', borderRadius: '20px',
                  fontSize: '12px', cursor: 'pointer', background: 'var(--bg-primary)',
                  border: '1px solid var(--border-default)', color: 'var(--text-secondary)', transition: 'all 0.15s'
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = accent; e.currentTarget.style.color = accent; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
              >
                {sibling.position || formatMonthDay(sibling.appliedAt)}
                <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: statusConfig[sibling.status].hex }}></span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ padding: mobile ? '14px' : '16px 30px', flexShrink: 0, background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="eyebrow">进度追踪</span>
          </div>
          {isEnded ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
              <span style={{
                display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 12px', borderRadius: '20px',
                fontSize: '12px', fontWeight: '600', background: 'var(--bg-sunken)', color: 'var(--text-secondary)'
              }}>
                <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: config.hex }}></span>
                {isAbandoned ? '已放弃' : '已终止'} · 止于{statusConfig[application.currentStage].label}
              </span>
              <button
                onClick={handleRestore}
                style={{ fontSize: '12px', color: 'var(--text-muted)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: 'var(--border-strong)', textUnderlineOffset: '3px' }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--accent)')}
                onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-muted)')}
              >
                误标记？恢复流程
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                onClick={handleReject}
                style={{
                  padding: mobile ? '10px 14px' : '5px 14px', borderRadius: 'var(--radius-sm)', fontSize: '12.5px', fontWeight: '500',
                  cursor: 'pointer', border: '1px solid var(--border-default)', background: 'transparent',
                  color: 'var(--text-muted)', transition: 'all 0.15s'
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = '#f8c5d1'; e.currentTarget.style.background = '#fdebef'; e.currentTarget.style.color = '#e8476b'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-muted)'; }}
              >
                标记未通过
              </button>
              <button
                onClick={handleAbandon}
                style={{
                  padding: mobile ? '10px 14px' : '5px 14px', borderRadius: 'var(--radius-sm)', fontSize: '12.5px', fontWeight: '500',
                  cursor: 'pointer', border: '1px solid var(--border-default)', background: 'transparent',
                  color: 'var(--text-muted)', transition: 'all 0.15s'
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = '#c9c9d8'; e.currentTarget.style.background = statusConfig.abandoned.bgHex; e.currentTarget.style.color = statusConfig.abandoned.hex; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-muted)'; }}
              >
                放弃
              </button>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-start' }}>
          {STAGE_ORDER.map((stage, index) => {
            const isReached = index <= stageIndex;
            const isCurrent = index === stageIndex;
            const canAdvance = !isEnded && index > stageIndex;
            const canRollback = !isEnded && index < stageIndex;
            const clickable = canAdvance || canRollback;
            const reachedColor = isEnded ? '#a7aec6' : stage === 'offer' ? '#1f9d55' : '#4c6ef5';

            return (
              <React.Fragment key={stage}>
                <button
                  onClick={() => {
                    if (canAdvance) handleAdvanceStage(stage);
                    else if (canRollback) void handleRollbackStage(stage);
                  }}
                  disabled={!clickable}
                  title={canAdvance
                    ? `推进到「${statusConfig[stage].label}」`
                    : canRollback ? `退回到「${statusConfig[stage].label}」` : undefined}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px',
                    padding: '4px 10px', borderRadius: 'var(--radius-sm)', border: 'none',
                    background: 'transparent', cursor: clickable ? 'pointer' : 'default',
                    transition: 'background 0.15s'
                  }}
                  onMouseEnter={e => { if (clickable) e.currentTarget.style.background = 'var(--bg-hover)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span className="num" style={{
                    width: '32px', height: '32px', borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '12.5px', fontWeight: '700',
                    background: isReached ? reachedColor : 'transparent',
                    color: isReached ? '#ffffff' : 'var(--text-muted)',
                    border: `1.5px solid ${isReached ? reachedColor : 'var(--border-default)'}`,
                    boxShadow: isCurrent && !isEnded ? `0 0 0 5px ${reachedColor}1f, 0 4px 12px ${reachedColor}33` : 'none',
                    transition: 'all 0.2s'
                  }}>
                    {index + 1}
                  </span>
                  <span style={{
                    fontSize: '12px', whiteSpace: 'nowrap', fontWeight: isCurrent ? '700' : '500',
                    color: isReached ? (isEnded ? 'var(--text-secondary)' : reachedColor) : 'var(--text-muted)'
                  }}>
                    {statusConfig[stage].label}
                  </span>
                </button>
                {index < STAGE_ORDER.length - 1 && (
                  <div style={{
                    flex: 1, height: '3px', borderRadius: '2px', marginTop: '19px',
                    background: index < stageIndex ? (isEnded ? '#d8def1' : '#4c6ef5') : 'var(--border-subtle)'
                  }}></div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {isEnded && (
          <div style={{ marginTop: '14px', paddingTop: '13px', borderTop: '1px solid var(--border-subtle)' }}>
            <label className="eyebrow" style={{ display: 'block', marginBottom: '7px' }}>
              {isAbandoned ? '放弃原因 · 复盘' : '未通过原因 · 复盘'}
            </label>
            <input
              value={reasonDraft ?? application.rejectReason ?? ''}
              onChange={event => setReasonDraft(event.target.value)}
              onBlur={() => {
                if (reasonDraft === null) return;
                applicationStore.updateApplication(application.id, { rejectReason: reasonDraft.trim() || undefined });
                setReasonDraft(null);
              }}
              placeholder={isAbandoned
                ? '记下为什么不去了，例如：薪资不合预期、已接其他 offer'
                : '记下卡在哪里，例如：手写代码不熟、项目深挖答得浅'}
              style={{
                width: '100%', background: 'var(--bg-primary)', border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-sm)', padding: '8px 12px', color: 'var(--text-primary)',
                fontSize: '13px', outline: 'none', transition: 'all 0.15s'
              }}
              onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-light)'; }}
            />
          </div>
        )}
      </div>

      <div style={{ flex: 1, padding: mobile ? '16px 12px 24px' : '20px 30px 28px', display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 250px', gap: '20px', alignItems: 'start' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
              <span style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>流程安排</span>
              <span className="num" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{sortedTodos.length} 个环节</span>
            </div>
            <button
              onClick={() => setShowTodoModal(true)}
              style={{
                padding: mobile ? '10px 14px' : '5px 12px', borderRadius: 'var(--radius-sm)', fontSize: '12.5px', fontWeight: '600',
                color: 'var(--accent)', background: 'var(--accent-light)', border: 'none', cursor: 'pointer'
              }}
            >
              添加环节
            </button>
          </div>

          {sortedTodos.length === 0 ? (
            <div style={{ ...panelStyle, padding: '36px', textAlign: 'center' }}>
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px', fontWeight: '500' }}>还没有安排环节</p>
              <button onClick={() => setShowTodoModal(true)}
                style={{ marginTop: '8px', color: 'var(--accent)', fontSize: '13px', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '600' }}>
                添加测评 / 笔试 / 面试
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              {sortedTodos.map(todo => {
                const typeConfig = todoTypeConfig[todo.type];
                const tone = outcomeTone(todo);
                const isCompleted = todo.status === 'completed';
                const urgency = isCompleted ? 'later' : urgencyOf(todo.scheduledAt);
                const jar = urgencyTone[urgency];
                const pressing = urgency === 'overdue' || urgency === 'today';
                const awaitingJudgement = isCompleted && !todo.outcome;
                const hasRound = typeof todo.round === 'number' && Number.isFinite(todo.round) && todo.round > 0;

                return (
                  <div
                    key={todo.id}
                    className="group"
                    style={{
                      position: 'relative', display: 'grid',
                      ...(mobile
                        ? { gridTemplateColumns: 'minmax(0, 1fr) auto', gridTemplateAreas: '"time status" "main main" "actions actions"', gap: '8px 12px', alignItems: 'center', padding: '13px 14px 13px 17px' }
                        : { gridTemplateColumns: '86px minmax(0, 1fr) auto', gap: '14px', alignItems: 'center', padding: '11px 14px 11px 17px' }),
                      overflow: 'hidden',
                      background: pressing ? jar.bgHex : 'var(--bg-secondary)',
                      border: `1px solid ${pressing ? jar.borderHex : 'var(--border-subtle)'}`,
                      borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-sm)',
                      opacity: isCompleted ? 0.68 : 1
                    }}
                  >
                    <span style={{
                      position: 'absolute', left: 0, top: 0, bottom: 0, width: '3px',
                      background: isCompleted ? 'var(--border-strong)' : typeConfig.hex
                    }}></span>

                    <div style={mobile ? { gridArea: 'time', display: 'flex', alignItems: 'baseline', gap: '8px' } : undefined}>
                      <div className="num" style={{ fontSize: '13.5px', fontWeight: '700', color: isCompleted ? 'var(--text-muted)' : 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                        {formatMonthDay(todo.scheduledAt)}
                      </div>
                      <div className={todo.timeUnset ? undefined : 'num'} style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {formatTodoTime(todo)}
                      </div>
                    </div>

                    <div style={{ minWidth: 0, gridArea: mobile ? 'main' : undefined }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: mobile ? 'wrap' : 'nowrap' }}>
                        <span style={{
                          fontSize: '14px', fontWeight: '600', color: 'var(--text-primary)',
                          textDecoration: isCompleted ? 'line-through' : 'none',
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: mobile ? 'normal' : 'nowrap'
                        }}>
                          {todo.title}
                        </span>
                        <span style={{
                          flexShrink: 0, fontSize: '11.5px', fontWeight: '600', padding: '1px 7px',
                          borderRadius: '6px', background: typeConfig.bgHex, color: typeConfig.hex
                        }}>
                          {todoTypeLabel(todo)}
                        </span>
                        {hasRound && (
                          <span className="num" style={{ flexShrink: 0, fontSize: '12px', color: 'var(--text-muted)' }}>第 {todo.round} 轮</span>
                        )}
                        {todo.status === 'upcoming' && (
                          <span style={{
                            flexShrink: 0, fontSize: '12px', fontWeight: '600',
                            padding: pressing ? '1px 7px' : '0', borderRadius: '20px',
                            background: pressing ? '#ffffff' : 'transparent',
                            color: pressing || urgency === 'soon' ? jar.hex : 'var(--text-muted)'
                          }}>
                            {overdueLabel(todo.scheduledAt)}
                          </span>
                        )}
                      </div>
                      {awaitingJudgement && (
                        <p style={{ fontSize: '12px', color: '#ef8f4c', marginTop: '3px' }}>
                          待出结果：环节已完成，结果出来后记为「已通过」或「未通过」，记录后不能再改
                        </p>
                      )}
                      {todo.notes && (
                        <p title={todo.notes} style={{
                          fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px', lineHeight: 1.55,
                          whiteSpace: 'pre-wrap', wordBreak: 'break-word', display: '-webkit-box',
                          WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden'
                        }}>
                          {todo.notes}
                        </p>
                      )}
                    </div>

                    <div style={mobile ? { display: 'contents' } : { display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{
                        fontSize: '12px', fontWeight: '600', padding: '3px 9px', borderRadius: '20px',
                        background: tone.bgHex, color: tone.hex, gridArea: mobile ? 'status' : undefined
                      }}>
                        {tone.label}
                      </span>
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity" style={{
                        display: 'flex', gap: mobile ? '8px' : '5px', flexWrap: 'wrap',
                        opacity: touch ? 1 : undefined, gridArea: mobile ? 'actions' : undefined
                      }}>
                        {!isCompleted ? (
                          <button onClick={() => handleComplete(todo.id)}
                            style={{ ...actionStyle, color: 'var(--accent-ink)', borderColor: 'var(--border-default)', background: 'var(--accent-light)', fontWeight: '600' }}>
                            标记完成
                          </button>
                        ) : awaitingJudgement ? (
                          <>
                            <button onClick={() => judge(todo, 'passed')}
                              style={{ ...actionStyle, color: '#1f9d55', borderColor: '#bbe8cd', background: '#e8f7ee', fontWeight: '600' }}>
                              已通过
                            </button>
                            <button onClick={() => judge(todo, 'failed')}
                              style={{ ...actionStyle, color: '#e8476b', borderColor: '#f8c5d1', background: '#fdebef', fontWeight: '600' }}>
                              未通过
                            </button>
                            <button onClick={() => handleUndoComplete(todo)} style={actionStyle}
                              onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
                              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
                              撤销完成
                            </button>
                          </>
                        ) : null}
                        <button onClick={() => setEditingTodo({ ...todo, applicationId: application.id })} style={actionStyle}
                          onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
                          onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
                          编辑
                        </button>
                        <button onClick={() => handleDeleteTodo(todo)} style={actionStyle}
                          onMouseEnter={e => { e.currentTarget.style.borderColor = '#e8476b'; e.currentTarget.style.color = '#e8476b'; }}
                          onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
                          删除
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={panelStyle}>
            <div className="eyebrow" style={{ marginBottom: '11px' }}>环节统计</div>
            <div style={{ display: 'flex', gap: '10px' }}>
              {[
                { label: '总环节', value: application.todos.length, hex: 'var(--text-primary)' },
                { label: '已完成', value: application.todos.filter(t => t.status === 'completed').length, hex: '#1f9d55' },
                { label: '待进行', value: application.todos.filter(t => t.status === 'upcoming').length, hex: '#3352d9' }
              ].map(stat => (
                <div key={stat.label} style={{ flex: 1 }}>
                  <div className="num" style={{ fontSize: '19px', fontWeight: '700', color: stat.hex, lineHeight: 1.1, letterSpacing: '-0.03em' }}>
                    {stat.value}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>{stat.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={panelStyle}>
            <div className="eyebrow" style={{ marginBottom: '11px' }}>基本信息</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
              {[
                { label: '公司', value: application.company },
                application.department ? { label: '部门', value: application.department } : null,
                application.position ? { label: '岗位', value: application.position } : null,
                application.location ? { label: '地点', value: application.location } : null,
                { label: '投递时间', value: formatDate(application.appliedAt), mono: true },
                application.resumeId
                  ? { label: '使用简历', value: resumes.find(item => item.id === application.resumeId)?.name || '已删除' }
                  : null
              ].filter(Boolean).map((item: any) => (
                <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', flexShrink: 0 }}>{item.label}</span>
                  <span className={item.mono ? 'num' : undefined} style={{
                    fontSize: '12.5px', textAlign: 'right',
                    color: item.hex || 'var(--text-secondary)', fontWeight: item.hex ? '600' : '500'
                  }}>
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {application.tags && application.tags.length > 0 && (
            <div style={panelStyle}>
              <div className="eyebrow" style={{ marginBottom: '11px' }}>标签</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                {application.tags.map(tag => {
                  const tagColor = getTagColor(tag);
                  return (
                    <span key={tag} style={{
                      fontSize: '12px', fontWeight: '500', color: tagColor.hex, background: tagColor.bgHex,
                      padding: '3px 10px', borderRadius: '20px', border: `1px solid ${tagColor.borderHex}`
                    }}>
                      {tag}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {application.notes && (
            <div style={panelStyle}>
              <div className="eyebrow" style={{ marginBottom: '9px' }}>备注</div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: '1.65' }}>{application.notes}</p>
            </div>
          )}
        </div>
      </div>

      {dialog}

      {showEditModal && (
        <ApplicationModal
          onClose={() => setShowEditModal(false)}
          editApplication={application}
        />
      )}

      {(showTodoModal || editingTodo) && (
        <TodoModal
          applications={[application]}
          defaultApplicationId={application.id}
          editTodo={editingTodo || undefined}
          onClose={() => { setShowTodoModal(false); setEditingTodo(null); }}
        />
      )}
    </div>
  );
};

export default ApplicationDetail;
