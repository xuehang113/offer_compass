import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Application, ApplicationTodo, TodoType, TodoStatus, TodoOutcome, TodoFilterOptions } from '../types';
import { applicationStore, filterTodos } from '../store/useAppStore';
import {
  todoTypeConfig, todoStatusConfig, todoTypeLabel, withAlpha,
  formatTodoTime, getDaysUntil, timeValue, parseDate, urgencyOf, urgencyTone, overdueLabel, outcomeTone
} from '../utils/helpers';
import TodoModal from '../components/TodoModal';
import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import { useConfirm } from '../components/ConfirmDialog';
import { useDayTick } from '../hooks/useDayTick';
import { useRememberedState, useScrollMemory } from '../hooks/useViewMemory';
import { useIsMobile, useIsTouch } from '../hooks/useMediaQuery';

const TODO_TYPES: TodoType[] = ['assessment', 'written_test', 'interview', 'other'];
const TODO_STATUSES: TodoStatus[] = ['upcoming', 'completed'];

const statusTone: Record<TodoStatus, { hex: string; bgHex: string }> = {
  upcoming: { hex: '#3352d9', bgHex: '#e9f3fc' },
  completed: { hex: '#1f9d55', bgHex: '#e8f7ee' }
};

/** Items whose stored time cannot be read still have to appear somewhere. */
const UNDATED = 'undated';

const TodoList: React.FC = () => {
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const touch = useIsTouch();
  const [applications, setApplications] = useState<Application[]>(applicationStore.getApplications());
  const [showTodoModal, setShowTodoModal] = useState(false);
  const [editingTodo, setEditingTodo] = useState<(ApplicationTodo & { applicationId: string }) | null>(null);
  const [selectedType, setSelectedType] = useRememberedState<TodoType | null>('todos:type', null);
  const [selectedStatus, setSelectedStatus] = useRememberedState<TodoStatus | null>('todos:status', 'upcoming');
  const scrollRef = useScrollMemory<HTMLDivElement>('todos');
  const { confirm, dialog } = useConfirm();
  useDayTick();

  useEffect(() => {
    return applicationStore.subscribe(() => setApplications(applicationStore.getApplications()));
  }, []);

  const filters: TodoFilterOptions = {
    type: selectedType ? [selectedType] : undefined,
    status: selectedStatus ? [selectedStatus] : undefined
  };

  const todos = filterTodos(applications, filters)
    .sort((a, b) => timeValue(a.scheduledAt) - timeValue(b.scheduledAt));

  const allUpcoming = filterTodos(applications, { status: ['upcoming'] });
  const overdueTodos = allUpcoming.filter(todo => urgencyOf(todo.scheduledAt) === 'overdue');
  const todayTodos = allUpcoming.filter(todo => urgencyOf(todo.scheduledAt) === 'today');
  const upcomingCount = allUpcoming.length;
  const completedCount = filterTodos(applications, { status: ['completed'] }).length;

  const bannerTodos = overdueTodos.length > 0 ? overdueTodos : todayTodos;
  const isOverdueBanner = overdueTodos.length > 0;

  const noApplications = applications.length === 0;

  const pickType = (type: TodoType) =>
    setSelectedType(current => (current === type ? null : type));
  const pickStatus = (status: TodoStatus) =>
    setSelectedStatus(current => (current === status ? null : status));

  const handleComplete = (applicationId: string, todoId: string) => {
    applicationStore.updateTodo(applicationId, todoId, { status: 'completed' });
  };

  const handleReopen = (applicationId: string, todoId: string) => {
    applicationStore.updateTodo(applicationId, todoId, { status: 'upcoming', outcome: undefined });
  };

  const judge = async (todo: { applicationId: string; id: string; title: string }, outcome: TodoOutcome) => {
    const label = outcome === 'passed' ? '已通过' : '未通过';
    const ok = await confirm({
      title: `将「${todo.title}」记为${label}？`,
      message: outcome === 'failed'
        ? '结果记录后不能再修改，这条投递也会一并标记为未通过。'
        : '结果记录后不能再修改。',
      confirmText: `记为${label}`,
      tone: outcome === 'failed' ? 'danger' : 'default'
    });
    if (ok) applicationStore.updateTodo(todo.applicationId, todo.id, { status: 'completed', outcome });
  };

  const handleDelete = async (applicationId: string, todo: { id: string; title: string }) => {
    const ok = await confirm({
      title: `删除「${todo.title}」？`,
      message: '这个环节及其备注会被移除，删除后无法恢复。',
      confirmText: '删除环节',
      tone: 'danger'
    });
    if (ok) applicationStore.deleteTodo(applicationId, todo.id);
  };

  const byDate: Record<string, typeof todos> = {};
  todos.forEach(todo => {
    const at = parseDate(todo.scheduledAt);
    const key = at
      ? `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
      : UNDATED;
    if (!byDate[key]) byDate[key] = [];
    byDate[key].push(todo);
  });
  const dateKeys = Object.keys(byDate).sort((a, b) => {
    if (a === UNDATED) return 1;
    if (b === UNDATED) return -1;
    return a < b ? -1 : a > b ? 1 : 0;
  });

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
    padding: mobile ? '9px 13px' : '4px 10px', borderRadius: '7px', fontSize: mobile ? '13px' : '12px', cursor: 'pointer',
    background: 'var(--bg-secondary)', border: '1px solid var(--border-default)',
    color: 'var(--text-muted)', transition: 'all 0.15s'
  };

  return (
    <div className="fade-in" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg-primary)' }}>
      <PageHeader
        icon="clock"
        title="流程安排"
        subtitle={<>
          <span className="eyebrow" style={{ marginRight: '5px' }}>全部</span>
          <span className="num" style={{ color: 'var(--accent-ink)', fontWeight: '700' }}>{upcomingCount}</span> 个待进行
          <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
          <span className="num" style={{ color: '#1f9d55', fontWeight: '700' }}>{completedCount}</span> 个已完成
          <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
          当前筛选 <span className="num" style={{ fontWeight: '700' }}>{todos.length}</span> 个
        </>}
        actions={
          <>
            {noApplications && (
              <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>先添加一条投递</span>
            )}
            <button
              onClick={() => setShowTodoModal(true)}
              disabled={noApplications}
              title={noApplications ? '还没有投递记录，先添加一条投递再安排环节' : undefined}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '8px 16px', borderRadius: 'var(--radius-sm)', background: 'var(--accent-gradient)',
                color: '#ffffff', fontSize: '13px', fontWeight: '600', border: 'none',
                cursor: noApplications ? 'not-allowed' : 'pointer',
                boxShadow: 'var(--shadow-glow)', transition: 'all 0.18s',
                opacity: noApplications ? 0.45 : 1
              }}
              onMouseEnter={e => { if (!noApplications) { e.currentTarget.style.boxShadow = 'var(--shadow-glow-hover)'; e.currentTarget.style.transform = 'translateY(-1px)'; } }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--shadow-glow)'; e.currentTarget.style.transform = 'none'; }}
            >
              <Icon name="upload" size={14} strokeWidth={2.2} style={{ transform: 'rotate(0deg)' }} />
              添加环节
            </button>
          </>
        }
        toolbar={
          <div style={{
            display: 'flex', alignItems: 'center', gap: mobile ? '8px' : '16px', flexWrap: 'wrap',
            ...(mobile ? { flexDirection: 'column', alignItems: 'stretch' } : null)
          }}>
            <div className="chip-row" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span className="eyebrow">类型</span>
              <button onClick={() => setSelectedType(null)} style={allChipStyle(selectedType === null)}>
                全部
              </button>
              {TODO_TYPES.map(type => {
                const config = todoTypeConfig[type];
                return (
                  <button key={type} onClick={() => pickType(type)}
                    style={chipStyle(selectedType === type, config.hex, config.bgHex)}>
                    {config.label}
                  </button>
                );
              })}
            </div>

            {!mobile && <span style={{ width: '1px', height: '18px', background: 'var(--border-default)' }}></span>}

            <div className="chip-row" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span className="eyebrow">状态</span>
              <button onClick={() => setSelectedStatus(null)} style={allChipStyle(selectedStatus === null)}>
                全部
              </button>
              {TODO_STATUSES.map(status => {
                const tone = statusTone[status];
                return (
                  <button key={status} onClick={() => pickStatus(status)}
                    style={chipStyle(selectedStatus === status, tone.hex, tone.bgHex)}>
                    {todoStatusConfig[status].label}
                  </button>
                );
              })}
            </div>
          </div>
        }
      />

      <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: mobile ? '14px 12px 20px' : '18px 30px 28px' }}>
        {bannerTodos.length > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
            padding: mobile ? '12px 14px' : '14px 18px', marginBottom: mobile ? '14px' : '18px',
            background: isOverdueBanner ? '#fdebef' : '#fdf2e8',
            border: `1px solid ${isOverdueBanner ? '#f8c5d1' : '#f8d8b8'}`,
            borderRadius: 'var(--radius-lg)'
          }}>
            <span style={{
              fontSize: '13px', fontWeight: '700',
              color: isOverdueBanner ? '#e8476b' : '#ef8f4c'
            }}>
              {isOverdueBanner
                ? `全部投递中有 ${overdueTodos.length} 个环节已逾期未完成`
                : `今天全部投递中有 ${todayTodos.length} 个环节要进行`}
            </span>
            <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              {bannerTodos.slice(0, 3).map(todo => `${todo.company} ${todo.title}`).join('、')}
              {bannerTodos.length > 3 ? ' 等' : ''}
            </span>
          </div>
        )}

        {todos.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '96px 0', textAlign: 'center' }}>
            <p style={{ color: 'var(--text-secondary)', fontWeight: '600', fontSize: '15px' }}>
              {noApplications ? '还没有投递记录' : '没有符合筛选条件的环节'}
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '5px' }}>
              {noApplications ? '先记录一个投递岗位，再安排测评、笔试和面试' : '换个筛选条件，或添加新的环节'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {dateKeys.map(dateKey => {
              const undated = dateKey === UNDATED;
              const date = undated ? null : new Date(`${dateKey}T00:00:00`);
              const daysUntil = undated ? 0 : getDaysUntil(`${dateKey}T00:00:00`);
              const isToday = !undated && daysUntil === 0;
              // Only unfinished items are actually late; past dates of finished ones are just history.
              const hasUnfinished = byDate[dateKey].some(todo => todo.status !== 'completed');
              const isPast = !undated && daysUntil < 0;
              const isLate = isPast && hasUnfinished;

              return (
                <section key={dateKey} style={{ display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : '64px 1fr', gap: mobile ? '8px' : '16px' }}>
                  <div style={mobile ? { display: 'flex', alignItems: 'baseline', gap: '8px', padding: '2px 2px 0' } : { paddingTop: '6px', textAlign: 'right' }}>
                    <div className="num" style={{
                      fontSize: mobile ? '20px' : '24px', fontWeight: '700', letterSpacing: '-0.04em', lineHeight: 1.1,
                      color: isLate ? '#e8476b' : isToday ? 'var(--accent)' : isPast || undated ? 'var(--text-muted)' : 'var(--text-primary)'
                    }}>
                      {date ? `${date.getMonth() + 1}/${date.getDate()}` : '—'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: mobile ? 0 : '2px' }}>
                      {date ? date.toLocaleDateString('zh-CN', { weekday: 'short' }) : ''}
                    </div>
                    <div style={{
                      fontSize: '12px', marginTop: mobile ? 0 : '4px',
                      fontWeight: isLate || isToday ? '700' : '600',
                      color: isLate ? '#e8476b' : isToday ? 'var(--accent)' : isPast || undated ? 'var(--text-muted)' : 'var(--text-secondary)'
                    }}>
                      {undated ? '时间待定'
                        : isToday ? '今天'
                        : daysUntil === 1 ? '明天'
                        : isLate ? `逾期 ${Math.abs(daysUntil)} 天`
                        : isPast ? `${Math.abs(daysUntil)} 天前`
                        : `${daysUntil} 天后`}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                    {byDate[dateKey].map(todo => {
                      const typeConfig = todoTypeConfig[todo.type];
                      const isCompleted = todo.status === 'completed';
                      const urgency = isCompleted ? 'later' : urgencyOf(todo.scheduledAt);
                      const jar = urgencyTone[urgency];
                      const pressing = urgency === 'overdue' || urgency === 'today';
                      const tone = outcomeTone(todo);
                      const hasRound = typeof todo.round === 'number' && Number.isFinite(todo.round) && todo.round > 0;

                      return (
                        <div
                          key={todo.id}
                          className="group card-hover"
                          style={{
                            position: 'relative', display: 'grid',
                            ...(mobile
                              ? { gridTemplateColumns: 'minmax(0, 1fr) auto', gridTemplateAreas: '"time status" "main main" "actions actions"', gap: '10px 12px', alignItems: 'center', padding: '14px 14px 14px 17px' }
                              : { gridTemplateColumns: '52px minmax(0, 1fr) auto', gap: '14px', alignItems: 'center', padding: '15px 18px 15px 20px' }),
                            overflow: 'hidden',
                            background: urgency === 'overdue' ? jar.bgHex : 'var(--bg-secondary)',
                            borderRadius: 'var(--radius-lg)',
                            border: `1px solid ${urgency === 'overdue' ? jar.borderHex : 'var(--border-subtle)'}`,
                            boxShadow: 'var(--shadow-sm)', opacity: isCompleted ? 0.68 : 1
                          }}
                        >
                          <span style={{
                            position: 'absolute', left: 0, top: 0, bottom: 0, width: '3px',
                            background: pressing ? jar.hex : isCompleted ? 'var(--border-subtle)' : 'var(--border-default)'
                          }}></span>

                          <div style={mobile ? { gridArea: 'time', display: 'flex', alignItems: 'baseline', gap: '8px' } : undefined}>
                            <span className={todo.timeUnset ? undefined : 'num'} style={{
                              display: 'block', fontSize: '14px', fontWeight: '700', letterSpacing: '-0.02em',
                              color: isCompleted ? 'var(--text-muted)' : pressing ? jar.hex : 'var(--text-primary)'
                            }}>
                              {formatTodoTime(todo)}
                            </span>
                            {!isCompleted && (
                              <span style={{
                                display: 'inline-block', marginTop: mobile ? 0 : '3px', borderRadius: '20px',
                                fontSize: '11px', fontWeight: '700',
                                padding: pressing ? '1px 7px' : '0',
                                background: pressing ? '#ffffff' : 'transparent',
                                color: pressing || urgency === 'soon' ? jar.hex : 'var(--text-muted)'
                              }}>
                                {overdueLabel(todo.scheduledAt)}
                              </span>
                            )}
                          </div>

                          <div style={{ minWidth: 0, gridArea: mobile ? 'main' : undefined }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: mobile ? 'wrap' : 'nowrap' }}>
                              <span style={{
                                flexShrink: 0, display: 'inline-flex', alignItems: 'center',
                                fontSize: '12px', fontWeight: '700', padding: '2px 9px',
                                borderRadius: '7px', background: typeConfig.bgHex,
                                border: `1px solid ${withAlpha(typeConfig.hex, '33')}`, color: typeConfig.hex
                              }}>
                                {todoTypeLabel(todo)}
                              </span>
                              <span style={{
                                fontSize: '14px', fontWeight: '600', color: 'var(--text-primary)',
                                textDecoration: isCompleted ? 'line-through' : 'none',
                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: mobile ? 'normal' : 'nowrap'
                              }}>
                                {todo.title}
                              </span>
                              {hasRound && (
                                <span className="num" style={{ flexShrink: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                                  第 {todo.round} 轮
                                </span>
                              )}
                            </div>

                            <button
                              onClick={() => navigate(`/application/${todo.applicationId}`)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px',
                                background: 'none', border: 'none', padding: mobile ? '10px 0' : 0, cursor: 'pointer', maxWidth: '100%'
                              }}
                            >
                              <span style={{ fontSize: '12.5px', fontWeight: '600', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                                {todo.company}
                              </span>
                              {todo.position && (
                                <span style={{ fontSize: '12px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {todo.position}
                                </span>
                              )}
                            </button>

                            {todo.notes && (
                              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: mobile ? 'normal' : 'nowrap' }}>
                                {todo.notes}
                              </p>
                            )}
                          </div>

                          <div style={mobile ? { display: 'contents' } : { display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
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
                                <button onClick={() => handleComplete(todo.applicationId, todo.id)}
                                  style={{ ...actionStyle, color: 'var(--accent-ink)', borderColor: 'var(--border-default)', background: 'var(--accent-light)', fontWeight: '600' }}>
                                  标记完成
                                </button>
                              ) : !todo.outcome ? (
                                <>
                                  <button onClick={() => judge(todo, 'passed')}
                                    style={{ ...actionStyle, color: '#1f9d55', borderColor: '#bbe8cd', background: '#e8f7ee', fontWeight: '600' }}>
                                    已通过
                                  </button>
                                  <button onClick={() => judge(todo, 'failed')}
                                    style={{ ...actionStyle, color: '#e8476b', borderColor: '#f8c5d1', background: '#fdebef', fontWeight: '600' }}>
                                    未通过
                                  </button>
                                  <button onClick={() => handleReopen(todo.applicationId, todo.id)}
                                    style={actionStyle}
                                    onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
                                    onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
                                    撤销完成
                                  </button>
                                </>
                              ) : null}
                              <button onClick={() => setEditingTodo({ ...todo })}
                                style={actionStyle}
                                onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}>
                                编辑
                              </button>
                              <button onClick={() => handleDelete(todo.applicationId, todo)}
                                style={actionStyle}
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
                </section>
              );
            })}
          </div>
        )}
      </div>

      {dialog}

      {(showTodoModal || editingTodo) && (
        <TodoModal
          applications={applications}
          editTodo={editingTodo || undefined}
          onClose={() => { setShowTodoModal(false); setEditingTodo(null); }}
        />
      )}
    </div>
  );
};

export default TodoList;
