import React, { useState, useEffect, useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import { applicationStore } from '../store/useAppStore';
import { statusConfig, urgencyOf } from '../utils/helpers';
import { useDayTick } from '../hooks/useDayTick';
import { useResumes } from '../store/resumeStore';
import { usePlans } from '../store/planStore';
import { Application, ApplicationStatus } from '../types';
import Icon from './Icon';
import { downloadFullBackup } from '../utils/backup';

interface SidebarProps {
  onNewApplication: () => void;
}

const STATUS_ORDER: ApplicationStatus[] = ['pending', 'assessment', 'written_test', 'interview', 'offer', 'rejected', 'abandoned'];

/** Largest-remainder rounding, so the printed percentages add up to exactly 100. */
const percentShares = (values: number[]): number[] => {
  const sum = values.reduce((acc, value) => acc + value, 0);
  if (sum === 0) return values.map(() => 0);
  const exact = values.map(value => (value / sum) * 100);
  const shares = exact.map(value => Math.floor(value));
  let remainder = 100 - shares.reduce((acc, value) => acc + value, 0);
  const byFraction = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const item of byFraction) {
    if (remainder <= 0) break;
    shares[item.index] += 1;
    remainder -= 1;
  }
  return shares;
};

const Sidebar: React.FC<SidebarProps> = ({ onNewApplication }) => {
  const [applications, setApplications] = useState<Application[]>(applicationStore.getApplications());
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ text: string; error: boolean } | null>(null);

  const handleBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const result = await downloadFullBackup();
      const warnings = result.manifest.warnings;
      setBackupNotice({
        text: warnings.length > 0 ? `备份已下载；${warnings.join('；')}` : '备份已下载',
        error: false
      });
    } catch (error) {
      setBackupNotice({
        text: error instanceof Error && error.message ? error.message : '备份失败，请重试',
        error: true
      });
    } finally {
      setBackupBusy(false);
    }
  };

  useDayTick();

  useEffect(() => {
    return applicationStore.subscribe(() => setApplications(applicationStore.getApplications()));
  }, []);

  const resumeCount = useResumes().length;
  const pendingPlanCount = usePlans().filter(plan => !plan.done).length;

  const upcomingTodos = useMemo(
    () => applications.flatMap(app => app.todos.filter(todo => todo.status === 'upcoming')),
    [applications]
  );
  const upcomingCount = upcomingTodos.length;
  const pressingCount = upcomingTodos.filter(todo => {
    const urgency = urgencyOf(todo.scheduledAt);
    return urgency === 'overdue' || urgency === 'today';
  }).length;

  const total = applications.length;
  const companyCount = useMemo(() => new Set(applications.map(app => app.company)).size, [applications]);

  const metrics = useMemo(() => {
    const counts = STATUS_ORDER.map(status => applications.filter(app => app.status === status).length);
    const shares = percentShares(counts);
    return STATUS_ORDER.map((status, index) => ({
      label: statusConfig[status].label,
      hex: statusConfig[status].hex,
      value: counts[index],
      share: shares[index]
    }));
  }, [applications]);

  const navItems = [
    { path: '/', label: '投递列表', badge: total, icon: 'briefcase' as const, alert: false },
    { path: '/calendar', label: '时间日历', badge: null as number | null, icon: 'calendar' as const, alert: false },
    { path: '/plans', label: '投递计划', badge: pendingPlanCount, icon: 'checklist' as const, alert: false },
    { path: '/todos', label: '流程安排', badge: upcomingCount, icon: 'clock' as const, alert: pressingCount > 0 },
    { path: '/resumes', label: '简历管理', badge: resumeCount, icon: 'file' as const, alert: false },
    { path: '/analytics', label: '投递分析', badge: null as number | null, icon: 'bar' as const, alert: false }
  ];

  return (
    <aside style={{
      width: '228px', flexShrink: 0, height: '100vh', overflowY: 'auto', display: 'flex', flexDirection: 'column',
      background: 'var(--bg-secondary)', borderRight: '1px solid var(--border-subtle)'
    }}>
      <div style={{ padding: '22px 18px 18px' }}>
        <div style={{ fontWeight: '700', color: 'var(--text-primary)', fontSize: '16.5px', letterSpacing: '-0.035em', whiteSpace: 'nowrap' }}>
          秋招投递罗盘
        </div>
        <div className="num" style={{ fontSize: '11px', color: 'var(--text-muted)', letterSpacing: '0.10em', fontWeight: '500', marginTop: '2px' }}>
          OFFER COMPASS
        </div>
      </div>

      <div style={{ padding: '0 14px 14px' }}>
        <button
          onClick={onNewApplication}
          style={{
            width: '100%', padding: '9px 16px', borderRadius: 'var(--radius-sm)', border: 'none',
            cursor: 'pointer', background: 'var(--accent-gradient)', color: '#ffffff',
            fontSize: '14px', fontWeight: '600', letterSpacing: '-0.01em',
            boxShadow: 'var(--shadow-glow)', transition: 'all 0.18s'
          }}
          onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--shadow-glow-hover)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
          onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--shadow-glow)'; e.currentTarget.style.transform = 'none'; }}
        >
          新建投递
        </button>
      </div>

      <nav style={{ padding: '0 10px', flex: 1 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {navItems.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              style={({ isActive }) => ({
                position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '8px 11px', borderRadius: 'var(--radius-sm)', textDecoration: 'none',
                fontSize: '14px', fontWeight: isActive ? '600' : '500',
                color: isActive ? 'var(--accent-ink)' : 'var(--text-secondary)',
                background: isActive ? 'var(--accent-light)' : 'transparent',
                transition: 'background 0.15s, color 0.15s'
              })}
            >
              {({ isActive }) => (
                <>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Icon name={item.icon} size={16} strokeWidth={2} color={isActive ? 'var(--accent)' : 'var(--text-muted)'} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== null && (
                    <span className="num" style={{
                      fontSize: '12px', padding: '1px 7px', borderRadius: '20px', minWidth: '22px',
                      textAlign: 'center', fontWeight: '600',
                      background: item.alert ? 'var(--rose-bg)' : isActive ? 'rgba(76,110,245,0.18)' : 'var(--bg-sunken)',
                      color: item.alert ? 'var(--rose)' : isActive ? 'var(--accent-ink)' : 'var(--text-muted)'
                    }}>
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <div style={{ padding: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '10px' }}>
          <span style={{ width: '3px', height: '12px', borderRadius: '2px', background: 'var(--accent)' }}></span>
          <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>投递概览</span>
          <span className="num" style={{ fontSize: '8.5px', color: 'var(--text-muted)', letterSpacing: '0.1em' }}>OVERVIEW</span>
        </div>

        <div style={{
          background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-lg)', padding: '14px 15px', boxShadow: 'var(--shadow-sm)',
          marginBottom: '10px'
        }}>
          <div style={{ display: 'flex', gap: '14px' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>岗位</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '3px', marginTop: '1px' }}>
                <span className="num" style={{ fontSize: '28px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.05em', lineHeight: 1.05 }}>
                  {total}
                </span>
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>个</span>
              </div>
            </div>
            <div style={{ width: '1px', background: 'var(--border-subtle)' }}></div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '500' }}>公司</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '3px', marginTop: '1px' }}>
                <span className="num" style={{ fontSize: '28px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.05em', lineHeight: 1.05 }}>
                  {companyCount}
                </span>
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>家</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{
          background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-lg)', padding: '14px 15px 15px', boxShadow: 'var(--shadow-sm)',
          display: 'flex', flexDirection: 'column', gap: '9px'
        }}>
          {metrics.map(metric => (
            <div key={metric.label}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '500' }}>{metric.label}</span>
                <span className="num" style={{ fontSize: '15px', fontWeight: '700', color: metric.hex, letterSpacing: '-0.02em' }}>
                  {metric.value}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginTop: '5px' }}>
                <div style={{ flex: 1, height: '3px', borderRadius: '2px', background: 'var(--bg-sunken)', overflow: 'hidden' }}>
                  <div style={{
                    width: `${metric.share}%`, height: '100%', borderRadius: '2px',
                    background: `linear-gradient(90deg, ${metric.hex} 0%, ${metric.hex}99 100%)`,
                    transition: 'width 0.4s cubic-bezier(0.32, 0.72, 0, 1)'
                  }}></div>
                </div>
                <span className="num" style={{ fontSize: '11px', color: 'var(--text-muted)', minWidth: '26px', textAlign: 'right' }}>
                  {metric.share}%
                </span>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => { void handleBackup(); }}
          disabled={backupBusy}
          style={{
            width: '100%', marginTop: '10px', padding: '7px 12px', borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-default)', background: 'var(--bg-card)',
            color: backupBusy ? 'var(--text-faint)' : 'var(--text-secondary)',
            fontSize: '12.5px', fontWeight: '600', cursor: backupBusy ? 'default' : 'pointer',
            transition: 'all 0.15s'
          }}
          onMouseEnter={event => {
            if (backupBusy) return;
            event.currentTarget.style.borderColor = 'var(--accent)';
            event.currentTarget.style.color = 'var(--accent)';
          }}
          onMouseLeave={event => {
            event.currentTarget.style.borderColor = 'var(--border-default)';
            event.currentTarget.style.color = backupBusy ? 'var(--text-faint)' : 'var(--text-secondary)';
          }}
        >
          {backupBusy ? '备份中…' : '备份全部数据'}
        </button>
        <div
          aria-live="polite"
          style={{
            minHeight: backupNotice ? '16px' : 0,
            marginTop: backupNotice ? '6px' : 0,
            color: backupNotice?.error ? 'var(--rose)' : 'var(--text-muted)',
            fontSize: '10.5px', lineHeight: 1.45
          }}
        >
          {backupNotice?.text}
        </div>

      </div>
    </aside>
  );
};

export default Sidebar;
