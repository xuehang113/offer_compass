import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Application, ApplicationStatus } from '../types';
import { applicationStore, filterApplications } from '../store/useAppStore';
import {
  statusConfig, getTagColor, getCompanyAccent, withAlpha,
  formatDate, formatMonthDay, getDaysUntil, urgencyOf, urgencyTone, overdueLabel,
  statusRank, timeValue, isEndedStatus
} from '../utils/helpers';
import PageHeader from '../components/PageHeader';
import Select from '../components/Select';
import { useConfirm } from '../components/ConfirmDialog';
import { useRememberedState, useScrollMemory } from '../hooks/useViewMemory';
import { useIsMobile, useIsTouch } from '../hooks/useMediaQuery';

interface ApplicationListProps {
  onEditApplication: (application: Application) => void;
}

/**
 * Applications without a scheduled step sink to the bottom. A terminated application
 * must sink too, because its row prints 流程已终止 instead of any date.
 */
const nextStepAt = (application: Application) => {
  if (isEndedStatus(application.status)) return Number.MAX_SAFE_INTEGER;
  const upcoming = application.todos
    .filter(todo => todo.status === 'upcoming')
    .map(todo => timeValue(todo.scheduledAt));
  return upcoming.length > 0 ? Math.min(...upcoming) : Number.MAX_SAFE_INTEGER;
};

const ROW_COLUMNS = 'minmax(0, 1.8fr) 108px minmax(0, 1.25fr) 100px minmax(0, 1.35fr) 152px';

/** Phone card: title and status on top, then tags, next step, and applied date beside the actions. */
const MOBILE_ROW_AREAS = '"pos status" "tags tags" "next next" "date actions"';

const COMPANIES_PER_PAGE = 20;

/** Compact pager: always the ends plus the current page's neighbourhood, gaps between. */
const pageWindow = (current: number, total: number): Array<number | 'gap'> => {
  const shown = new Set<number>([1, total]);
  for (let page = current - 1; page <= current + 1; page += 1) {
    if (page >= 1 && page <= total) shown.add(page);
  }
  const pages = Array.from(shown).sort((a, b) => a - b);
  const items: Array<number | 'gap'> = [];
  pages.forEach((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) items.push('gap');
    items.push(page);
  });
  return items;
};

interface CompanyGroup {
  company: string;
  accent: string;
  items: Application[];
}

const ApplicationList: React.FC<ApplicationListProps> = ({ onEditApplication }) => {
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const touch = useIsTouch();
  const [applications, setApplications] = useState<Application[]>(applicationStore.getApplications());
  const [searchText, setSearchText] = useRememberedState('applications:search', '');
  const [selectedStatuses, setSelectedStatuses] = useRememberedState<ApplicationStatus[]>('applications:statuses', []);
  const [liveOnly, setLiveOnly] = useRememberedState('applications:live', false);
  const [selectedTags, setSelectedTags] = useRememberedState<string[]>('applications:tags', []);
  const [sortBy, setSortBy] = useRememberedState<'date' | 'next' | 'company' | 'status'>('applications:sort', 'date');
  const [page, setPage] = useRememberedState('applications:page', 1);
  const scrollRef = useScrollMemory<HTMLDivElement>('applications');
  const { confirm, dialog } = useConfirm();
  const [expandedTags, setExpandedTags] = useState<Set<string>>(new Set());
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);

  const toggleTags = (id: string) => {
    setExpandedTags(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    return applicationStore.subscribe(() => setApplications(applicationStore.getApplications()));
  }, []);

  const keyword = searchText.trim().toLowerCase();
  const statusMatches = filterApplications(applications, {
    status: selectedStatuses.length > 0 ? selectedStatuses : undefined
  }).filter(app => !keyword || [app.company, app.position, app.department]
    .some(field => (field || '').toLowerCase().includes(keyword))
  ).filter(app => !liveOnly || !isEndedStatus(app.status));
  const filteredApplications = statusMatches.filter(app =>
    selectedTags.every(tag => (app.tags || []).includes(tag))
  );
  const emptiedByTags = filteredApplications.length === 0 && selectedTags.length > 0 && statusMatches.length > 0;

  const compareApplications = (a: Application, b: Application) => {
    if (sortBy === 'date') return timeValue(b.appliedAt) - timeValue(a.appliedAt);
    if (sortBy === 'next') return nextStepAt(a) - nextStepAt(b);
    if (sortBy === 'company') return a.company.localeCompare(b.company, 'zh-Hans-CN');
    if (sortBy === 'status') return statusRank(a.status) - statusRank(b.status);
    return 0;
  };

  const groups: CompanyGroup[] = [];
  const groupIndex = new Map<string, number>();
  filteredApplications.forEach(application => {
    const existing = groupIndex.get(application.company);
    if (existing === undefined) {
      groupIndex.set(application.company, groups.length);
      groups.push({ company: application.company, accent: getCompanyAccent(application.company), items: [application] });
    } else {
      groups[existing].items.push(application);
    }
  });
  groups.forEach(group => group.items.sort(compareApplications));
  // Rows are sorted first, so items[0] already carries the group's best value for the active mode.
  groups.sort((a, b) =>
    compareApplications(a.items[0], b.items[0]) || a.company.localeCompare(b.company, 'zh-Hans-CN')
  );

  const totalPages = Math.max(1, Math.ceil(groups.length / COMPANIES_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pageGroups = groups.slice((currentPage - 1) * COMPANIES_PER_PAGE, currentPage * COMPANIES_PER_PAGE);

  const filterKey = `${keyword}|${liveOnly}|${selectedStatuses.join(',')}|${selectedTags.join(',')}|${sortBy}`;
  const lastFilterKey = useRef(filterKey);
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return;
    lastFilterKey.current = filterKey;
    setPage(1);
  }, [filterKey, setPage]);

  const goToPage = (next: number) => {
    setPage(Math.min(Math.max(1, next), totalPages));
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const visibleRowKey = filteredApplications.map(app => app.id).join('|');
  useEffect(() => {
    const visible = new Set(visibleRowKey ? visibleRowKey.split('|') : []);
    setExpandedTags(current => {
      if (current.size === 0) return current;
      const next = new Set(Array.from(current).filter(id => visible.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [visibleRowKey]);

  const allStatuses: ApplicationStatus[] = [
    'pending', 'assessment', 'written_test', 'interview', 'offer', 'rejected', 'abandoned'
  ];

  const tagUsage = new Map<string, number>();
  applications.forEach(app => (app.tags || []).forEach(tag => {
    tagUsage.set(tag, (tagUsage.get(tag) || 0) + 1);
  }));
  const allTags = Array.from(tagUsage.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
    .map(([tag]) => tag);

  const toggleTag = (tag: string) => {
    setSelectedTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  const tagKey = allTags.join('|');
  useEffect(() => {
    const available = new Set(tagKey ? tagKey.split('|') : []);
    setSelectedTags(current => {
      const next = current.filter(tag => available.has(tag));
      return next.length === current.length ? current : next;
    });
  }, [tagKey]);

  const allChipStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 11px',
    borderRadius: '20px', fontSize: '12.5px', cursor: 'pointer', transition: 'all 0.15s',
    border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border-default)'}`,
    background: active ? 'var(--bg-sunken)' : 'transparent',
    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
    fontWeight: active ? '600' : '500'
  });

  const toggleStatus = (status: ApplicationStatus) => {
    setLiveOnly(false);
    setSelectedStatuses(prev =>
      prev.includes(status) ? prev.filter(s => s !== status) : [...prev, status]
    );
  };

  const toggleLiveOnly = () => {
    setSelectedStatuses([]);
    setLiveOnly(current => !current);
  };

  const handleDelete = async (event: React.MouseEvent, application: Application) => {
    event.stopPropagation();
    const ok = await confirm({
      title: `删除「${application.company}${application.position ? ` · ${application.position}` : ''}」？`,
      message: '这条投递及其下的所有流程环节都会被移除，删除后无法恢复。',
      confirmText: '删除投递',
      tone: 'danger'
    });
    if (ok) applicationStore.deleteApplication(application.id);
  };

  const handleAbandon = async (event: React.MouseEvent, application: Application) => {
    event.stopPropagation();
    const unfinished = application.todos.filter(todo => todo.status !== 'completed');
    const ok = await confirm({
      title: `放弃「${application.company}${application.position ? ` · ${application.position}` : ''}」？`,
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

  const rowActionStyle: React.CSSProperties = {
    padding: mobile ? '10px 14px' : '3px 9px', fontSize: mobile ? '13px' : '12px', borderRadius: '7px', color: 'var(--text-muted)',
    background: 'var(--bg-secondary)', border: '1px solid var(--border-default)',
    cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap', flexShrink: 0
  };

  const pagerStyle = (active: boolean, disabled = false): React.CSSProperties => ({
    minWidth: mobile ? '38px' : '30px', padding: mobile ? '10px 12px' : '5px 10px', fontSize: '12.5px', borderRadius: '8px',
    fontWeight: active ? '700' : '500', whiteSpace: 'nowrap',
    border: `1px solid ${active ? 'transparent' : 'var(--border-default)'}`,
    background: active ? 'var(--accent)' : 'var(--bg-secondary)',
    color: active ? '#ffffff' : 'var(--text-secondary)',
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.45 : 1,
    transition: 'all 0.15s'
  });

  return (
    <div className="fade-in" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {dialog}
      <PageHeader
        icon="briefcase"
        title="投递列表"
        subtitle={<>
          <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{filteredApplications.length}</span> 个岗位
          <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
          <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{groups.length}</span> 家公司
          {totalPages > 1 && (
            <>
              <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
              第 <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{currentPage}</span>
              {' / '}
              <span className="num">{totalPages}</span> 页
            </>
          )}
        </>}
        actions={<>
          <input
            type="text"
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            placeholder="搜索公司 / 岗位 / 部门"
            style={{
              width: mobile ? 'auto' : '210px', background: 'var(--bg-primary)', border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-sm)', padding: mobile ? '10px 12px' : '7px 12px', color: 'var(--text-primary)',
              fontSize: '13px', outline: 'none', transition: 'all 0.15s',
              ...(mobile ? { flex: '1 1 140px', minWidth: 0 } : null)
            }}
            onFocus={e => { e.target.style.borderColor = 'var(--accent)'; e.target.style.boxShadow = '0 0 0 3px var(--accent-light)'; }}
            onBlur={e => { e.target.style.borderColor = 'var(--border-default)'; e.target.style.boxShadow = 'none'; }}
          />
          <div style={{ width: '132px' }}>
            <Select
              value={sortBy}
              ariaLabel="排序方式"
              compact
              onChange={value => setSortBy(value as typeof sortBy)}
              options={[
                { value: 'date', label: '最近投递' },
                { value: 'next', label: '最近节点' },
                { value: 'company', label: '公司名称' },
                { value: 'status', label: '当前状态' }
              ]}
            />
          </div>
        </>}
        toolbar={
          <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
            <div className="chip-row" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span className="eyebrow" style={{ marginRight: '2px' }}>状态</span>
              <button
                onClick={() => { setSelectedStatuses([]); setLiveOnly(false); }}
                style={allChipStyle(selectedStatuses.length === 0 && !liveOnly)}
              >
                全部
              </button>
              <button
                onClick={toggleLiveOnly}
                title="只看还没结束的投递"
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 11px',
                  borderRadius: '20px', fontSize: '12.5px', fontWeight: liveOnly ? '600' : '500',
                  cursor: 'pointer',
                  border: `1px solid ${liveOnly ? withAlpha('#4c6ef5', '40') : 'var(--border-default)'}`,
                  background: liveOnly ? 'var(--accent-light)' : 'transparent',
                  color: liveOnly ? 'var(--accent-ink)' : 'var(--text-secondary)',
                  transition: 'all 0.15s'
                }}
              >
                进行中
              </button>
              {allStatuses.map(status => {
                const config = statusConfig[status];
                const isSelected = selectedStatuses.includes(status);
                return (
                  <button
                    key={status}
                    onClick={() => toggleStatus(status)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 11px',
                      borderRadius: '20px', fontSize: '12.5px', fontWeight: '500', cursor: 'pointer',
                      border: `1px solid ${isSelected ? withAlpha(config.hex, '40') : 'var(--border-default)'}`,
                      background: isSelected ? config.bgHex : 'transparent',
                      color: isSelected ? config.hex : 'var(--text-secondary)',
                      transition: 'all 0.15s'
                    }}
                  >
                    <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: config.hex, flexShrink: 0, opacity: isSelected ? 1 : 0.5 }}></span>
                    {config.label}
                  </button>
                );
              })}
            </div>

            {allTags.length > 0 && (
              <div className="chip-row" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span className="eyebrow" style={{ marginRight: '2px' }}>标签</span>
                <button onClick={() => setSelectedTags([])} style={allChipStyle(selectedTags.length === 0)}>
                  全部
                </button>
                {allTags.map(tag => {
                  const tagColor = getTagColor(tag);
                  const isSelected = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      onClick={() => toggleTag(tag)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 11px',
                        borderRadius: '20px', fontSize: '12.5px', fontWeight: '500', cursor: 'pointer',
                        border: `1px solid ${isSelected ? tagColor.borderHex : 'var(--border-default)'}`,
                        background: isSelected ? tagColor.bgHex : 'transparent',
                        color: isSelected ? tagColor.hex : 'var(--text-secondary)',
                        transition: 'all 0.15s'
                      }}
                    >
                      {tag}
                      <span className="num" style={{ fontSize: '11px', color: isSelected ? tagColor.hex : 'var(--text-muted)', opacity: 0.75 }}>
                        {tagUsage.get(tag)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {(selectedStatuses.length > 0 || selectedTags.length > 0) && (
              <button
                onClick={() => { setSelectedStatuses([]); setSelectedTags([]); }}
                style={{
                  alignSelf: 'flex-start', fontSize: '12.5px', color: 'var(--accent)',
                  background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px'
                }}
              >
                重置筛选
              </button>
            )}
          </div>
        }
      />

      <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: mobile ? '12px 12px 20px' : '16px 30px 28px' }}>
        {groups.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '96px 0', textAlign: 'center' }}>
            {applications.length === 0 ? (
              <>
                <p style={{ color: 'var(--text-secondary)', fontWeight: '600', fontSize: '15px' }}>还没有投递记录</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '5px' }}>点击{mobile ? '右上角' : '左侧'}「新建投递」记录第一个岗位</p>
              </>
            ) : (
              <>
                <p style={{ color: 'var(--text-secondary)', fontWeight: '600', fontSize: '15px' }}>没有符合条件的投递</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '5px' }}>
                  {emptiedByTags
                    ? `选中的 ${selectedTags.length} 个标签需要同时满足，取消一个标签试试`
                    : '换个状态或标签，或清空搜索关键词'}
                </p>
                {emptiedByTags && (
                  <button
                    onClick={() => setSelectedTags([])}
                    style={{
                      marginTop: '12px', fontSize: '12.5px', color: 'var(--accent)',
                      background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px'
                    }}
                  >
                    取消标签筛选
                  </button>
                )}
                <button
                  onClick={() => { setSelectedStatuses([]); setLiveOnly(false); setSelectedTags([]); setSearchText(''); }}
                  style={{
                    marginTop: '14px', padding: '7px 16px', borderRadius: 'var(--radius-sm)',
                    fontSize: '13px', fontWeight: '600', color: '#ffffff', border: 'none',
                    background: 'var(--accent-gradient)', boxShadow: 'var(--shadow-glow)', cursor: 'pointer'
                  }}
                >
                  清空筛选条件
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {!mobile && (
              <div style={{
                display: 'grid', gridTemplateColumns: ROW_COLUMNS, gap: '14px', alignItems: 'center',
                padding: '0 20px 10px'
              }}>
                <span className="eyebrow">岗位</span>
                <span className="eyebrow">投递时间</span>
                <span className="eyebrow">标签</span>
                <span className="eyebrow">状态</span>
                <span className="eyebrow">下一节点</span>
                <span></span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {pageGroups.map(group => {
                const liveCount = group.items.filter(item => !isEndedStatus(item.status)).length;

                return (
                  <article
                    key={group.company}
                    className="card-hover"
                    style={{
                      position: 'relative', background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xl)',
                      boxShadow: 'var(--shadow-sm)', overflow: 'hidden'
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'absolute', top: '-90px', left: '-40px', width: '220px', height: '180px',
                        borderRadius: '50%', filter: 'blur(30px)', pointerEvents: 'none',
                        background: `radial-gradient(circle, ${withAlpha(group.accent, '30')}, transparent 70%)`,
                        opacity: liveCount === 0 ? 0.25 : 0.7
                      }}
                    />

                    <header style={{
                      position: 'relative',
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: mobile ? '13px 14px 12px' : '13px 20px 12px',
                      borderBottom: '1px solid var(--border-subtle)'
                    }}>
                      <span style={{
                        width: '7px', height: '7px', borderRadius: '50%', flexShrink: 0,
                        background: group.accent, opacity: liveCount === 0 ? 0.35 : 1
                      }}></span>
                      <h2 style={{ fontSize: '15px', fontWeight: '650', color: 'var(--text-primary)', letterSpacing: '-0.025em' }}>
                        {group.company}
                      </h2>
                      {group.items.length > 1 && (
                        <span className="num" style={{
                          fontSize: '11.5px', fontWeight: '600', padding: '2px 8px', borderRadius: '20px',
                          color: group.accent, background: withAlpha(group.accent, '14')
                        }}>
                          {group.items.length} 个岗位
                        </span>
                      )}
                    </header>

                    {group.items.map((application, index) => {
                      const config = statusConfig[application.status];
                      const isEnded = isEndedStatus(application.status);
                      const nextTodo = [...application.todos]
                        .filter(todo => todo.status === 'upcoming')
                        .sort((a, b) => timeValue(a.scheduledAt) - timeValue(b.scheduledAt))[0];
                      const daysUntilNext = nextTodo ? getDaysUntil(nextTodo.scheduledAt) : null;
                      const nextUrgency = nextTodo ? urgencyOf(nextTodo.scheduledAt) : null;
                      const nextPressing = nextUrgency === 'overdue' || nextUrgency === 'today';
                      const isFocused = focusedRowId === application.id;

                      return (
                        <div
                          key={application.id}
                          className="group"
                          role="button"
                          tabIndex={0}
                          aria-label={`${group.company}${application.position ? ` · ${application.position}` : ''}`}
                          onClick={() => navigate(`/application/${application.id}`)}
                          onKeyDown={event => {
                            if (event.target !== event.currentTarget) return;
                            if (event.key !== 'Enter' && event.key !== ' ') return;
                            event.preventDefault();
                            navigate(`/application/${application.id}`);
                          }}
                          onFocus={event => {
                            if (!event.currentTarget.matches(':focus-visible')) return;
                            setFocusedRowId(application.id);
                          }}
                          onBlur={event => {
                            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                            setFocusedRowId(current => (current === application.id ? null : current));
                          }}
                          style={{
                            display: 'grid', alignItems: 'center',
                            ...(mobile
                              ? { gridTemplateColumns: 'minmax(0, 1fr) auto', gridTemplateAreas: MOBILE_ROW_AREAS, gap: '8px 12px', padding: '14px' }
                              : { gridTemplateColumns: ROW_COLUMNS, gap: '14px', padding: '12px 20px' }),
                            position: 'relative', cursor: 'pointer',
                            borderTop: index === 0 ? 'none' : '1px solid var(--border-subtle)',
                            opacity: isEnded ? 0.6 : 1, transition: 'background 0.15s, box-shadow 0.15s',
                            outline: 'none',
                            boxShadow: isFocused ? 'inset 3px 0 0 var(--accent)' : 'none',
                            background: isFocused ? 'var(--bg-hover)' : 'transparent'
                          }}
                          onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
                          onMouseLeave={e => { e.currentTarget.style.background = isFocused ? 'var(--bg-hover)' : 'transparent'; }}
                        >
                          <div style={{ minWidth: 0, gridArea: mobile ? 'pos' : undefined }}>
                            <div style={{
                              fontSize: '14.5px', fontWeight: '650', color: 'var(--text-primary)',
                              letterSpacing: '-0.018em',
                              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                              textDecoration: isEnded ? 'line-through' : 'none'
                            }}>
                              {application.position}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px', minWidth: 0 }}>
                              {application.department && (
                                <span style={{ fontSize: '12px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {application.department}
                                </span>
                              )}
                              {application.department && application.location && <span style={{ color: 'var(--border-strong)', fontSize: '11px' }}>·</span>}
                              {application.location && (
                                <span style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                  {application.location}
                                </span>
                              )}
                            </div>
                          </div>

                          <span className="num" style={{ fontSize: '12.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap', gridArea: mobile ? 'date' : undefined }}>
                            {mobile ? '投递于 ' : ''}{formatDate(application.appliedAt)}
                          </span>

                          <div style={{
                            display: mobile && !(application.tags || []).length ? 'none' : 'flex', gap: '4px',
                            flexWrap: expandedTags.has(application.id) ? 'wrap' : 'nowrap', overflow: 'hidden',
                            gridArea: mobile ? 'tags' : undefined
                          }}>
                            {(expandedTags.has(application.id) ? (application.tags || []) : (application.tags || []).slice(0, 2)).map(tag => {
                              const tagColor = getTagColor(tag);
                              return (
                                <span key={tag} style={{
                                  flexShrink: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap', fontSize: '11.5px', fontWeight: '500',
                                  color: tagColor.hex, background: tagColor.bgHex,
                                  padding: '1px 7px', borderRadius: '6px', border: `1px solid ${tagColor.borderHex}`
                                }}>
                                  {tag}
                                </span>
                              );
                            })}
                            {(application.tags?.length || 0) > 2 && (
                              <button
                                onClick={event => { event.stopPropagation(); toggleTags(application.id); }}
                                className="num"
                                style={{
                                  flexShrink: 0, fontSize: '11.5px', fontWeight: '600', color: 'var(--text-muted)',
                                  background: 'var(--bg-sunken)', padding: '1px 6px', borderRadius: '6px',
                                  border: 'none', cursor: 'pointer', transition: 'color 0.15s'
                                }}
                                onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent)'; }}
                                onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; }}
                              >
                                {expandedTags.has(application.id) ? '收起' : `+${application.tags!.length - 2}`}
                              </button>
                            )}
                          </div>

                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '3px 9px',
                            borderRadius: '20px', fontSize: '12px', fontWeight: '600', whiteSpace: 'nowrap',
                            background: config.bgHex, color: config.hex,
                            justifySelf: mobile ? 'end' : 'start', gridArea: mobile ? 'status' : undefined
                          }}>
                            <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: config.hex, flexShrink: 0 }}></span>
                            {config.label}
                          </span>

                          <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: '7px', gridArea: mobile ? 'next' : undefined }}>
                            {isEnded ? (
                              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                {application.status === 'abandoned' ? '已放弃' : '流程已终止'} · 止于{statusConfig[application.currentStage].label}
                              </span>
                            ) : nextTodo ? (
                              <>
                                <span className="num" style={{
                                  fontSize: '12.5px', fontWeight: '700', whiteSpace: 'nowrap',
                                  color: nextPressing ? urgencyTone[nextUrgency!].hex : 'var(--text-primary)'
                                }}>
                                  {formatMonthDay(nextTodo.scheduledAt)}
                                </span>
                                {nextPressing ? (
                                  <span style={{
                                    flexShrink: 0, fontSize: '11.5px', fontWeight: '700', whiteSpace: 'nowrap',
                                    padding: '1px 7px', borderRadius: '20px',
                                    color: urgencyTone[nextUrgency!].hex, background: urgencyTone[nextUrgency!].bgHex
                                  }}>
                                    {nextUrgency === 'overdue' ? overdueLabel(nextTodo.scheduledAt) : '今天'}
                                  </span>
                                ) : daysUntilNext === 1 ? (
                                  <span style={{ fontSize: '11.5px', fontWeight: '600', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>明天</span>
                                ) : null}
                                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {nextTodo.title}
                                </span>
                              </>
                            ) : (
                              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>等待安排</span>
                            )}
                          </div>

                          <div
                            className="opacity-0 group-hover:opacity-100 transition-opacity"
                            style={{
                              display: 'flex', gap: mobile ? '6px' : '4px', justifyContent: 'flex-end',
                              opacity: isFocused || touch ? 1 : undefined,
                              gridArea: mobile ? 'actions' : undefined
                            }}
                          >
                            <button
                              onClick={e => { e.stopPropagation(); onEditApplication(application); }}
                              style={rowActionStyle}
                              onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)'; }}
                              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}
                            >
                              编辑
                            </button>
                            {!isEnded && (
                              <button
                                onClick={e => handleAbandon(e, application)}
                                style={rowActionStyle}
                                onMouseEnter={e => { e.currentTarget.style.borderColor = '#c9c9d8'; e.currentTarget.style.color = statusConfig.abandoned.hex; }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}
                              >
                                放弃
                              </button>
                            )}
                            <button
                              onClick={e => handleDelete(e, application)}
                              style={rowActionStyle}
                              onMouseEnter={e => { e.currentTarget.style.borderColor = '#e8476b'; e.currentTarget.style.color = '#e8476b'; }}
                              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-muted)'; }}
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                marginTop: '18px'
              }}>
                <button
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  style={pagerStyle(false, currentPage === 1)}
                >
                  上一页
                </button>
                {pageWindow(currentPage, totalPages).map((item, index) => (
                  item === 'gap' ? (
                    <span key={`gap-${index}`} style={{ color: 'var(--text-faint)', fontSize: '12.5px', padding: '0 2px' }}>…</span>
                  ) : (
                    <button
                      key={item}
                      onClick={() => goToPage(item)}
                      className="num"
                      style={pagerStyle(item === currentPage)}
                    >
                      {item}
                    </button>
                  )
                ))}
                <button
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  style={pagerStyle(false, currentPage === totalPages)}
                >
                  下一页
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ApplicationList;
