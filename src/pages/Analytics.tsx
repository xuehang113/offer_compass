import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LineChart, Line, AreaChart, Area
} from 'recharts';
import { Application, ApplicationStage, STAGE_ORDER } from '../types';
import { applicationStore } from '../store/useAppStore';
import { statusConfig, todoTypeConfig, getCompanyAccent, parseDate } from '../utils/helpers';
import { useDayTick } from '../hooks/useDayTick';
import { useIsMobile } from '../hooks/useMediaQuery';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const shortDay = (key: string) => key.slice(5);

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Steps the date component, so a window never lands on the wrong day across a DST switch. */
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const daySpan = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86400000) + 1;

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

const MAX_CHART_DAYS = 180;

const MIN_JUDGED_FOR_RATE = 5;

const RANGES = [14, 30, 90, 'all'] as const;
type Range = typeof RANGES[number];

const rangeLabel = (range: Range) => (range === 'all' ? '全部' : `近 ${range} 天`);

const REACHED_LABEL: Record<ApplicationStage, string> = {
  pending: '已投递',
  assessment: '到达测评',
  written_test: '到达笔试',
  interview: '到达面试',
  offer: '到达 Offer'
};

const STATUS_ORDER = ['pending', 'assessment', 'written_test', 'interview', 'offer', 'rejected', 'abandoned'] as const;

const TODO_TYPE_ORDER = ['assessment', 'written_test', 'interview', 'other'] as const;

const tooltipStyle: React.CSSProperties = {
  background: 'var(--bg-secondary)',
  border: '1px solid var(--border-default)',
  borderRadius: '10px',
  boxShadow: 'var(--shadow-md)',
  fontSize: '12px',
  padding: '8px 10px'
};

const axisProps = {
  stroke: 'var(--border-default)',
  tick: { fill: '#7d87a8', fontSize: 11 },
  tickLine: false
};

interface TileProps {
  title?: string;
  caption?: string;
  children: React.ReactNode;
  /** Grid span in columns / rows of the bento layout. */
  col?: number;
  row?: number;
  /** Soft colored orb bled into a corner, the way keynote slides decorate a tile. */
  orb?: string;
  padding?: string;
}

const Tile: React.FC<TileProps> = ({ title, caption, children, col = 1, row = 1, orb, padding = '20px 22px 16px' }) => {
  const mobile = useIsMobile();
  // Phones get two columns: the hero and every chart span both, the small stat tiles sit side by side.
  const phoneSpan = title || row > 1 ? 2 : 1;
  return (
  <section
    className="card-hover"
    style={{
      position: 'relative', overflow: 'hidden',
      gridColumn: `span ${mobile ? phoneSpan : col}`, gridRow: mobile ? 'auto' : `span ${row}`,
      background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
      borderRadius: 'var(--radius-xl)', padding: mobile ? (row > 1 ? '20px 18px' : '16px') : padding, boxShadow: 'var(--shadow-sm)'
    }}
  >
    {orb && (
      <span
        aria-hidden="true"
        style={{
          position: 'absolute', top: '-70px', right: '-60px', width: '200px', height: '200px',
          borderRadius: '50%', background: orb, filter: 'blur(28px)', opacity: 0.5, pointerEvents: 'none'
        }}
      />
    )}
    <div style={{ position: 'relative' }}>
      {(title || caption) && (
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px', marginBottom: '16px' }}>
          {title && (
            <h2 style={{ fontSize: '14px', fontWeight: '650', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              {title}
            </h2>
          )}
          {caption && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{caption}</span>}
        </div>
      )}
      {children}
    </div>
  </section>
  );
};

const EmptyPanel: React.FC<{ title: string; body: React.ReactNode; action?: React.ReactNode }> = ({ title, body, action }) => (
  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
    <div style={{
      width: '100%', maxWidth: '460px', textAlign: 'center', padding: '48px 40px',
      border: '1.5px dashed var(--border-default)', borderRadius: 'var(--radius-lg)',
      background: 'var(--bg-secondary)', boxShadow: 'var(--shadow-sm)'
    }}>
      <span style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: '58px', height: '58px', borderRadius: '18px', marginBottom: '18px',
        background: 'var(--accent-light)', color: 'var(--accent)'
      }}>
        <Icon name="bar" size={26} strokeWidth={2} />
      </span>
      <h2 style={{ fontSize: '17px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
        {title}
      </h2>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '7px', lineHeight: 1.6 }}>
        {body}
      </p>
      {action && <div style={{ marginTop: '20px' }}>{action}</div>}
    </div>
  </div>
);

const Analytics: React.FC = () => {
  const mobile = useIsMobile();
  const [applications, setApplications] = useState<Application[]>(applicationStore.getApplications());
  const [range, setRange] = useState<Range>('all');

  useDayTick();

  useEffect(() => {
    return applicationStore.subscribe(() => setApplications(applicationStore.getApplications()));
  }, []);

  const today = startOfDay(new Date());
  const todayKey = dayKey(today);
  const rangeDays = range === 'all' ? null : range;
  const windowStart = rangeDays === null ? null : addDays(today, -(rangeDays - 1));
  const windowStartKey = windowStart ? dayKey(windowStart) : 'all';

  const scoped = useMemo(() => {
    if (range === 'all') return applications;
    return applications.filter(app => {
      const at = parseDate(app.appliedAt);
      if (!at) return false;
      const day = dayKey(at);
      return day <= todayKey && day >= windowStartKey;
    });
  }, [applications, range, windowStartKey, todayKey]);

  const plottable = useMemo(() => scoped.filter(app => {
    const at = parseDate(app.appliedAt);
    return Boolean(at && dayKey(at) <= todayKey);
  }), [scoped, todayKey]);

  const dateIssues = useMemo(() => applications.filter(app => {
    const at = parseDate(app.appliedAt);
    return !at || dayKey(at) > todayKey;
  }).length, [applications, todayKey]);

  const unplottable = scoped.length - plottable.length;

  const scopedTodos = useMemo(() => scoped.flatMap(app => app.todos), [scoped]);

  const upcoming = useMemo(
    () => applications.reduce((count, app) => count + app.todos.filter(todo => todo.status === 'upcoming').length, 0),
    [applications]
  );

  const chartStart = useMemo(() => {
    if (windowStart) return windowStart;
    const capped = addDays(today, -(MAX_CHART_DAYS - 1));
    const earliest = plottable.reduce<Date | null>((min, app) => {
      const at = parseDate(app.appliedAt);
      if (!at) return min;
      const day = startOfDay(at);
      return !min || day.getTime() < min.getTime() ? day : min;
    }, null);
    if (!earliest) return today;
    return earliest.getTime() < capped.getTime() ? capped : earliest;
  }, [plottable, windowStartKey, todayKey]);

  const chartDays = Math.max(1, daySpan(chartStart, today));
  const chartStartKey = dayKey(chartStart);
  // About five date labels fit a phone-width chart; the wider ones take more.
  const axisInterval = mobile
    ? Math.max(1, Math.ceil(chartDays / 5) - 1)
    : chartDays > 60 ? Math.ceil(chartDays / 12) : chartDays > 30 ? 6 : 3;

  const dailyCounts = useMemo(() => {
    const applied = new Map<string, number>();
    let before = 0;
    plottable.forEach(app => {
      const at = parseDate(app.appliedAt);
      if (!at) return;
      const key = dayKey(at);
      if (key < chartStartKey) {
        before += 1;
        return;
      }
      applied.set(key, (applied.get(key) || 0) + 1);
    });

    const interviews = new Map<string, number>();
    scopedTodos.forEach(todo => {
      if (todo.type !== 'interview') return;
      const at = parseDate(todo.scheduledAt);
      if (!at) return;
      const key = dayKey(at);
      interviews.set(key, (interviews.get(key) || 0) + 1);
    });

    let running = before;
    const rows: Array<{ day: string; label: string; count: number; cumulative: number; interviews: number }> = [];
    for (let offset = 0; offset < chartDays; offset++) {
      const key = dayKey(addDays(chartStart, offset));
      const count = applied.get(key) || 0;
      running += count;
      rows.push({ day: key, label: shortDay(key), count, cumulative: running, interviews: interviews.get(key) || 0 });
    }
    return { rows, before };
  }, [plottable, scopedTodos, chartStartKey, chartDays]);

  const activeDays = dailyCounts.rows.filter(item => item.count > 0).length;
  const busiest = activeDays === 0
    ? null
    : dailyCounts.rows.reduce((max, item) => (item.count > max.count ? item : max), dailyCounts.rows[0]);

  const summary = useMemo(() => {
    const base = scoped.length;
    const reachedFrom = (stage: ApplicationStage) => {
      const index = STAGE_ORDER.indexOf(stage);
      return scoped.filter(app => STAGE_ORDER.indexOf(app.currentStage) >= index).length;
    };
    const funnel = [
      { key: 'base', label: range === 'all' ? '全部投递' : '所选区间投递', reached: base, hex: '#5b6ff5' },
      ...STAGE_ORDER.slice(1).map(stage => ({
        key: stage,
        label: REACHED_LABEL[stage],
        reached: reachedFrom(stage),
        hex: statusConfig[stage].hex
      }))
    ].map(row => ({ ...row, share: base === 0 ? 0 : (row.reached / base) * 100 }));

    return {
      funnel,
      total: base,
      companies: new Set(scoped.map(app => app.company)).size,
      reachedInterview: funnel.find(row => row.key === 'interview')?.reached ?? 0,
      offers: scoped.filter(app => app.status === 'offer').length,
      rejected: scoped.filter(app => app.status === 'rejected').length,
      abandoned: scoped.filter(app => app.status === 'abandoned').length
    };
  }, [scoped, range]);

  const total = summary.total;
  const inProgress = total - summary.offers - summary.rejected - summary.abandoned;

  const statusBreakdown = useMemo(() => {
    const counts = STATUS_ORDER.map(status => scoped.filter(app => app.status === status).length);
    const shares = percentShares(counts);
    return STATUS_ORDER.map((status, index) => ({
      name: statusConfig[status].label,
      hex: statusConfig[status].hex,
      value: counts[index],
      share: shares[index]
    }));
  }, [scoped]);

  const todoTypeBreakdown = useMemo(() => TODO_TYPE_ORDER.map(type => ({
    name: todoTypeConfig[type].label,
    hex: todoTypeConfig[type].hex,
    total: scopedTodos.filter(todo => todo.type === type).length,
    passed: scopedTodos.filter(todo => todo.type === type && todo.outcome === 'passed').length,
    failed: scopedTodos.filter(todo => todo.type === type && todo.outcome === 'failed').length
  })).filter(item => item.total > 0), [scopedTodos]);

  const judged = useMemo(() => scopedTodos.filter(todo => todo.outcome).length, [scopedTodos]);
  const passedCount = useMemo(() => scopedTodos.filter(todo => todo.outcome === 'passed').length, [scopedTodos]);
  const passRateReliable = judged >= MIN_JUDGED_FOR_RATE;

  const reviews = useMemo(() => scoped
    .filter(app => app.status === 'rejected' && app.rejectReason)
    .map(app => ({ id: app.id, company: app.company, position: app.position, reason: app.rejectReason as string })),
    [scoped]
  );

  const byCompany = useMemo(() => Array.from(
    scoped.reduce((map, app) => {
      const entry = map.get(app.company) || { company: app.company, positions: 0, interviews: 0 };
      entry.positions += 1;
      entry.interviews += app.todos.filter(todo => todo.type === 'interview').length;
      map.set(app.company, entry);
      return map;
    }, new Map<string, { company: string; positions: number; interviews: number }>()).values()
  ).sort((a, b) => b.positions - a.positions || b.interviews - a.interviews).slice(0, 8), [scoped]);

  const companyMax = byCompany.length === 0 ? 1 : byCompany[0].positions || 1;

  const rate = (value: number) => (total === 0 ? '—' : `${Math.round((value / total) * 100)}%`);

  const rangeButtons = (
    <div style={{ display: 'flex', gap: '6px' }}>
      {RANGES.map(option => (
        <button
          key={option}
          onClick={() => setRange(option)}
          style={{
            padding: mobile ? '9px 13px' : '6px 13px', borderRadius: '20px', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer',
            border: '1px solid', borderColor: range === option ? 'transparent' : 'var(--border-default)',
            background: range === option ? 'var(--accent-gradient)' : 'transparent',
            color: range === option ? '#ffffff' : 'var(--text-secondary)',
            boxShadow: range === option ? 'var(--shadow-glow)' : 'none',
            transition: 'all 0.15s'
          }}
        >
          {rangeLabel(option)}
        </button>
      ))}
    </div>
  );

  const header = (
    <PageHeader
      icon="bar"
      title="投递分析"
      subtitle={<>
        统计区间 <span style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{rangeLabel(range)}</span>
        <span className="num"> {shortDay(chartStartKey)} ~ {shortDay(todayKey)}</span>
        <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
        {range === 'all' ? '共' : '所选区间'} <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{total}</span> 条投递
        <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
        <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>{scopedTodos.length}</span> 个流程环节
        {range === 'all' && unplottable > 0 && <>
          <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
          <span className="num">{unplottable}</span> 条已计入汇总，但无法绘制到时间趋势
        </>}
        {range !== 'all' && dateIssues > 0 && <>
          <span style={{ color: 'var(--border-strong)', margin: '0 6px' }}>·</span>
          <span className="num">{dateIssues}</span> 条日期缺失或晚于今天，未计入所选区间
        </>}
      </>}
      actions={rangeButtons}
    />
  );

  if (applications.length === 0) {
    return (
      <div className="fade-in" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg-primary)' }}>
        {header}
        <EmptyPanel
          title="还没有可分析的投递"
          body={<>点击左侧「新建投递」记录第一个岗位。<br />之后这里会出现投递节奏、流程漏斗和环节通过率。</>}
        />
      </div>
    );
  }

  if (total === 0) {
    return (
      <div className="fade-in" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg-primary)' }}>
        {header}
        <EmptyPanel
          title={range === 'all' ? '还没有可统计的投递' : `${rangeLabel(range)}内没有投递`}
          body={range === 'all'
            ? <>已有 {applications.length} 条投递，但投递日期缺失或晚于今天。<br />把投递日期改成真实日期后即可看到分析。</>
            : <>已有 {applications.length} 条投递，但投递日期都不在这个区间内。<br />换成更长的区间即可看到全部数据。</>}
          action={range === 'all' ? undefined : (
            <button
              onClick={() => setRange('all')}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '7px',
                padding: '9px 20px', borderRadius: 'var(--radius-sm)', background: 'var(--accent)',
                color: '#ffffff', fontSize: '13px', fontWeight: '600', border: 'none', cursor: 'pointer',
                boxShadow: 'var(--shadow-glow)'
              }}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--accent-ink)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'var(--accent)'; }}
            >
              <Icon name="bar" size={15} strokeWidth={2.2} />
              查看全部区间
            </button>
          )}
        />
      </div>
    );
  }

  return (
    <div className="fade-in" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg-primary)' }}>
      {header}

      <div style={{ flex: 1, overflowY: 'auto', padding: mobile ? '14px 12px 24px' : '22px 30px 32px' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: mobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(6, minmax(0, 1fr))',
          gridAutoRows: 'minmax(96px, auto)',
          gap: mobile ? '12px' : '14px'
        }}>
          {/* Hero: the number that matters most, at keynote scale. */}
          <Tile col={2} row={2} orb="radial-gradient(circle, rgba(91,111,245,0.55), transparent 70%)" padding="24px 26px">
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-secondary)' }}>
                {range === 'all' ? '总投递' : '所选区间投递'}
              </span>
              <div className="num" style={{
                fontSize: '68px', fontWeight: '700', letterSpacing: '-0.055em', lineHeight: 1,
                color: 'var(--text-primary)', marginTop: '10px'
              }}>
                {total}
              </div>
              <span style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '8px' }}>
                {rangeLabel(range)} · 覆盖 <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>
                  {summary.companies}
                </span> 家公司
              </span>
              <div style={{ marginTop: 'auto', paddingTop: '18px' }}>
                <div className="eyebrow" style={{ marginBottom: '8px' }}>当前状态</div>
                <div style={{ display: 'flex', gap: '18px' }}>
                  {[
                    { label: '进行中', value: inProgress, hex: 'var(--accent)' },
                    { label: 'Offer', value: summary.offers, hex: '#1b9550' },
                    { label: '未通过', value: summary.rejected, hex: '#dc4667' },
                    { label: '已放弃', value: summary.abandoned, hex: statusConfig.abandoned.hex }
                  ].map(item => (
                    <div key={item.label}>
                      <div className="num" style={{ fontSize: '19px', fontWeight: '700', color: item.hex, letterSpacing: '-0.03em' }}>
                        {item.value}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>{item.label}</div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-faint)', marginTop: '8px' }}>
                  四类互斥，合计 = {range === 'all' ? '总投递' : '所选区间投递'}
                </div>
              </div>
            </div>
          </Tile>

          {/* Conversion pair, sized to read as a matched set. */}
          {[
            {
              label: '曾进入面试',
              value: summary.reachedInterview,
              note: `面试率 ${rate(summary.reachedInterview)}`,
              hint: '曾到达面试环节 ÷ 全部投递，含之后未通过的',
              hex: '#7659cf',
              icon: 'chat' as const,
              orb: 'radial-gradient(circle, rgba(118,89,207,0.4), transparent 70%)'
            },
            {
              label: 'Offer 收获',
              value: summary.offers,
              note: `Offer 率 ${rate(summary.offers)}`,
              hint: '当前状态为 Offer ÷ 全部投递',
              hex: '#1b9550',
              icon: 'award' as const,
              orb: 'radial-gradient(circle, rgba(27,149,80,0.34), transparent 70%)'
            }
          ].map(item => (
            <Tile key={item.label} col={2} orb={item.orb} padding="20px 22px">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '12.5px', fontWeight: '600', color: 'var(--text-secondary)' }}>{item.label}</div>
                  <div className="num" style={{
                    fontSize: '38px', fontWeight: '700', color: item.hex,
                    letterSpacing: '-0.05em', lineHeight: 1.05, marginTop: '6px'
                  }}>
                    {item.value}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>{item.note}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-faint)', marginTop: '2px', lineHeight: 1.45 }}>{item.hint}</div>
                </div>
                <span style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  width: '34px', height: '34px', borderRadius: '11px',
                  background: `${item.hex}18`, color: item.hex
                }}>
                  <Icon name={item.icon} size={17} strokeWidth={2.1} />
                </span>
              </div>
            </Tile>
          ))}

          {/* Two compact stat tiles fill the row beside the hero. */}
          <Tile col={2} padding="20px 22px">
            <div style={{ fontSize: '12.5px', fontWeight: '600', color: 'var(--text-secondary)' }}>环节通过率</div>
            <div className="num" style={{
              fontSize: '38px', fontWeight: '700', color: passRateReliable ? '#2f8cd8' : 'var(--text-faint)',
              letterSpacing: '-0.05em', lineHeight: 1.05, marginTop: '6px'
            }}>
              {passRateReliable ? `${Math.round((passedCount / judged) * 100)}%` : '—'}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: '600', marginTop: '4px' }}>
              已出结果 <span className="num">{judged}</span> 个环节
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-faint)', marginTop: '2px', lineHeight: 1.45 }}>
              {passRateReliable
                ? '已通过 ÷ 已出结果，还没出结果的环节不计入'
                : `已出结果不足 ${MIN_JUDGED_FOR_RATE} 个，样本太小暂不换算比率`}
            </div>
          </Tile>

          <Tile col={2} padding="20px 22px">
            <div style={{ fontSize: '12.5px', fontWeight: '600', color: 'var(--text-secondary)' }}>待进行环节</div>
            <div className="num" style={{
              fontSize: '38px', fontWeight: '700', color: 'var(--accent)',
              letterSpacing: '-0.05em', lineHeight: 1.05, marginTop: '6px'
            }}>
              {upcoming}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>全部待进行</div>
            <div style={{ fontSize: '11px', color: 'var(--text-faint)', marginTop: '2px', lineHeight: 1.45 }}>
              按当前时间统计，不受统计区间影响
            </div>
          </Tile>

          <Tile
            col={4}
            title="每天投递量"
            caption={busiest
              ? `活跃 ${activeDays} 天 · 最忙 ${shortDay(busiest.day)} · ${busiest.count} 个`
              : '区间内还没有投递'}
          >
            <div style={{ height: '190px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyCounts.rows} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                  <defs>
                    <linearGradient id="dailyBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8394ff" />
                      <stop offset="100%" stopColor="#5b6ff5" stopOpacity={0.45} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
                  <XAxis dataKey="label" {...axisProps} interval={axisInterval} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#14172b', fontWeight: 600 }}
                    formatter={(value: number) => [`${value} 个岗位`, '投递']} />
                  <Bar dataKey="count" fill="url(#dailyBar)" radius={[5, 5, 0, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Tile>

          <Tile col={2} title="流程漏斗" caption="曾到达的环节">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
              {summary.funnel.map(item => (
                <div key={item.key}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{item.label}</span>
                    <span className="num" style={{ fontSize: '12.5px', fontWeight: '700', color: item.hex }}>
                      {item.reached}
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '500' }}>
                        {' '}{Math.round(item.share)}%
                      </span>
                    </span>
                  </div>
                  <div style={{ height: '6px', borderRadius: '3px', background: 'var(--bg-sunken)', marginTop: '5px', overflow: 'hidden' }}>
                    <div style={{
                      width: `${item.share}%`, height: '100%', borderRadius: '3px',
                      background: `linear-gradient(90deg, ${item.hex} 0%, ${item.hex}88 100%)`,
                      transition: 'width 0.5s cubic-bezier(0.32, 0.72, 0, 1)'
                    }}></div>
                  </div>
                </div>
              ))}
              <p style={{ fontSize: '11px', color: 'var(--text-faint)', marginTop: '2px', lineHeight: 1.5 }}>
                以「曾到达的最远环节」占当前统计范围内投递计算。标记未通过后到达记录仍保留，所以这里的数字可能多于「当前状态分布」。
              </p>
            </div>
          </Tile>

          <Tile
            col={3}
            title="累计投递趋势"
            caption={unplottable > 0
              ? `绘制 ${plottable.length} 条日期有效的投递`
              : dailyCounts.before > 0 ? `含区间前存量 ${dailyCounts.before} 条` : '区间内累计'}
          >
            <div style={{ height: '176px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyCounts.rows} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                  <defs>
                    <linearGradient id="cumulativeFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#5b6ff5" stopOpacity={0.32} />
                      <stop offset="100%" stopColor="#5b6ff5" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
                  <XAxis dataKey="label" {...axisProps} interval={axisInterval} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#14172b', fontWeight: 600 }}
                    formatter={(value: number) => [`${value} 个岗位`, '累计']} />
                  <Area type="monotone" dataKey="cumulative" stroke="#5b6ff5" strokeWidth={2.4}
                    fill="url(#cumulativeFill)" dot={false} activeDot={{ r: 4 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <p style={{ fontSize: '11px', color: 'var(--text-faint)', marginTop: '6px', lineHeight: 1.5 }}>
              {unplottable > 0
                ? `${unplottable} 条日期缺失或晚于今天的投递已计入汇总，但不进入趋势图`
                : range === 'all' ? '趋势末尾等于总投递' : '趋势末尾等于所选区间投递'}
              {range !== 'all' && dateIssues > 0 && `；另有 ${dateIssues} 条日期缺失或晚于今天，未计入所选区间`}
            </p>
          </Tile>

          <Tile col={3} title="面试节奏" caption="每天进行的面试环节数">
            <div style={{ height: '176px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyCounts.rows} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                  <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
                  <XAxis dataKey="label" {...axisProps} interval={axisInterval} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#14172b', fontWeight: 600 }}
                    formatter={(value: number) => [`${value} 个面试环节`, '安排']} />
                  <Line type="monotone" dataKey="interviews" stroke="#7659cf" strokeWidth={2.4}
                    dot={false} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Tile>

          <Tile col={3} title="当前状态分布" caption="每个岗位现在停留的状态">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {statusBreakdown.map(item => (
                <div key={item.name}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px' }}>
                    <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>{item.name}</span>
                    <span className="num" style={{ fontSize: '13px', fontWeight: '700', color: item.hex }}>
                      {item.value} <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '500' }}>{item.share}%</span>
                    </span>
                  </div>
                  <div style={{ height: '5px', borderRadius: '3px', background: 'var(--bg-sunken)', marginTop: '5px', overflow: 'hidden' }}>
                    <div style={{
                      width: `${item.share}%`, height: '100%', borderRadius: '3px',
                      background: `linear-gradient(90deg, ${item.hex} 0%, ${item.hex}88 100%)`,
                      transition: 'width 0.5s cubic-bezier(0.32, 0.72, 0, 1)'
                    }}></div>
                  </div>
                </div>
              ))}
              <p style={{ fontSize: '11px', color: 'var(--text-faint)', marginTop: '2px', lineHeight: 1.5 }}>
                每个岗位只落在一行，合计 100%。与「流程漏斗」口径不同：这里看现在，漏斗看曾到达。
              </p>
            </div>
          </Tile>

          <Tile col={3} title="环节完成情况" caption="通过 / 未通过 / 全部">
            <div style={{ height: '176px' }}>
              {todoTypeBreakdown.length === 0 ? (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12.5px' }}>
                  还没有安排任何环节
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={todoTypeBreakdown} margin={{ top: 4, right: 8, bottom: 0, left: -24 }} barGap={3}>
                    <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
                    <XAxis dataKey="name" {...axisProps} />
                    <YAxis allowDecimals={false} {...axisProps} />
                    <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#14172b', fontWeight: 600 }} />
                    <Bar dataKey="total" name="全部" fill="#e4e7f2" radius={[5, 5, 0, 0]} maxBarSize={16} />
                    <Bar dataKey="passed" name="通过" fill="#1b9550cc" radius={[5, 5, 0, 0]} maxBarSize={16} />
                    <Bar dataKey="failed" name="未通过" fill="#dc4667cc" radius={[5, 5, 0, 0]} maxBarSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Tile>

          <Tile col={3} title="公司维度" caption="投递最多的前 8 家">
            {byCompany.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '12.5px', padding: '18px 0' }}>还没有数据</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', paddingBottom: '4px' }}>
                {byCompany.map(item => {
                  const accent = getCompanyAccent(item.company);
                  return (
                    <div key={item.company} style={{ display: 'grid', gridTemplateColumns: '86px minmax(0, 1fr) 42px', gap: '10px', alignItems: 'center' }}>
                      <span style={{ fontSize: '12.5px', fontWeight: '600', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.company}
                      </span>
                      <div style={{ height: '7px', borderRadius: '4px', background: 'var(--bg-sunken)', overflow: 'hidden' }}>
                        <div style={{
                          width: `${(item.positions / companyMax) * 100}%`, height: '100%', borderRadius: '4px',
                          background: `linear-gradient(90deg, ${accent} 0%, ${accent}88 100%)`
                        }}></div>
                      </div>
                      <span className="num" style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'right' }}>
                        {item.positions}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Tile>

          <Tile col={3} title="失败复盘" caption="未通过投递记录的原因">
            {reviews.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '12.5px', padding: '18px 0' }}>
                还没有记录原因。标记未通过后可以写下卡点，在这里集中复盘。
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '4px' }}>
                {reviews.map(item => (
                  <div key={item.id} style={{
                    display: 'flex', gap: '11px', padding: '11px 13px',
                    background: 'var(--bg-sunken)', borderRadius: 'var(--radius-md)'
                  }}>
                    <span style={{ width: '3px', borderRadius: '2px', background: '#dc4667', flexShrink: 0 }}></span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '12.5px', fontWeight: '600', color: 'var(--text-primary)' }}>
                        {item.company}
                        {item.position && (
                          <span style={{ color: 'var(--text-muted)', fontWeight: '500' }}> · {item.position}</span>
                        )}
                      </div>
                      <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.55 }}>
                        {item.reason}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Tile>
        </div>
      </div>
    </div>
  );
};

export default Analytics;
