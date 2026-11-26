import { ApplicationStatus, STAGE_ORDER, TodoOutcome, TodoType, TodoStatus } from '../types';
import { applicationStore } from '../store/useAppStore';

export const generateId = (): string => {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
};

/** Both endings lock the flow: one decided by the company, one by the candidate. */
export const isEndedStatus = (status: ApplicationStatus): status is 'rejected' | 'abandoned' =>
  status === 'rejected' || status === 'abandoned';

/** Rank a status along the pipeline so lists can sort by real progress, not by enum spelling. */
export const statusRank = (status: ApplicationStatus): number =>
  isEndedStatus(status) ? STAGE_ORDER.length : STAGE_ORDER.indexOf(status);

export const statusConfig: Record<ApplicationStatus, { label: string; color: string; bgColor: string; dotColor: string; hex: string; bgHex: string }> = {
  pending: {
    label: '新投递',
    color: 'text-slate-500',
    bgColor: 'bg-slate-100',
    dotColor: 'bg-slate-400',
    hex: '#68729a',
    bgHex: '#eef1f9'
  },
  assessment: {
    label: '测评中',
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
    dotColor: 'bg-amber-400',
    hex: '#ef8f4c',
    bgHex: '#fdf2e8'
  },
  written_test: {
    label: '笔试',
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
    dotColor: 'bg-blue-500',
    hex: '#3b93e0',
    bgHex: '#e9f3fc'
  },
  interview: {
    label: '面试中',
    color: 'text-violet-600',
    bgColor: 'bg-violet-50',
    dotColor: 'bg-violet-500',
    hex: '#7c5cd6',
    bgHex: '#f1ecfc'
  },
  offer: {
    label: 'Offer',
    color: 'text-emerald-600',
    bgColor: 'bg-emerald-50',
    dotColor: 'bg-emerald-500',
    hex: '#1f9d55',
    bgHex: '#e8f7ee'
  },
  rejected: {
    label: '未通过',
    color: 'text-red-500',
    bgColor: 'bg-red-50',
    dotColor: 'bg-red-400',
    hex: '#e8476b',
    bgHex: '#fdebef'
  },
  abandoned: {
    label: '已放弃',
    color: 'text-slate-400',
    bgColor: 'bg-slate-100',
    dotColor: 'bg-slate-300',
    hex: '#8b8ba7',
    bgHex: '#f1f1f7'
  }
};

export const todoTypeConfig: Record<TodoType, { label: string; color: string; bgColor: string; hex: string; bgHex: string }> = {
  assessment: {
    label: '测评',
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
    hex: '#ef8f4c',
    bgHex: '#fdf2e8'
  },
  written_test: {
    label: '笔试',
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
    hex: '#3b93e0',
    bgHex: '#e9f3fc'
  },
  interview: {
    label: '面试',
    color: 'text-violet-600',
    bgColor: 'bg-violet-50',
    hex: '#7c5cd6',
    bgHex: '#f1ecfc'
  },
  other: {
    label: '其他',
    color: 'text-slate-500',
    bgColor: 'bg-slate-100',
    hex: '#4c6ef5',
    bgHex: '#eaeffe'
  }
};

export const todoStatusConfig: Record<TodoStatus, { label: string; color: string }> = {
  upcoming: { label: '待进行', color: 'text-blue-600' },
  completed: { label: '已完成', color: 'text-emerald-600' }
};

/** Shows what an 'other' item actually is, falling back to the generic type label. */
export const todoTypeLabel = (todo: { type: TodoType; customType?: string }): string =>
  todo.type === 'other' && todo.customType ? todo.customType : todoTypeConfig[todo.type].label;

const tagPalette: Array<{ hex: string; bgHex: string; borderHex: string }> = [
  { hex: '#4c6ef5', bgHex: '#eaeffe', borderHex: '#c5d2fc' },
  { hex: '#ef8f4c', bgHex: '#fdf2e8', borderHex: '#f8d8b8' },
  { hex: '#3b93e0', bgHex: '#e9f3fc', borderHex: '#c1ddf5' },
  { hex: '#1f9d55', bgHex: '#e8f7ee', borderHex: '#bbe8cd' },
  { hex: '#e8476b', bgHex: '#fdebef', borderHex: '#f8c5d1' },
  { hex: '#7c5cd6', bgHex: '#f1ecfc', borderHex: '#d8cbf6' },
  { hex: '#0f9bb3', bgHex: '#e5f5f8', borderHex: '#b6e4ec' },
  { hex: '#c9791f', bgHex: '#fcf3e2', borderHex: '#f3ddb0' },
  { hex: '#d9497f', bgHex: '#fdebf2', borderHex: '#f8c6d9' },
  { hex: '#3f7d5a', bgHex: '#eaf4ee', borderHex: '#bfdccb' }
];

export const getTagColor = (tag: string): { hex: string; bgHex: string; borderHex: string } => {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) % 100000;
  }
  return tagPalette[hash % tagPalette.length];
};

const companyPalette = [
  '#4c6ef5', '#ef8f4c', '#1f9d55', '#e8476b', '#3b93e0', '#7c5cd6', '#c9791f',
  '#0f9bb3', '#d9497f', '#3f7d5a', '#5d6ad4', '#e2703a', '#2f8fd0', '#9a4fbf'
];

let accentCache: { key: string; map: Map<string, string> } | null = null;

/**
 * Colours follow the order a company first appears in the stored list, which only
 * ever grows, so adding a company never re-colours the ones already learned.
 */
const companyAccentMap = (): Map<string, string> => {
  const companies: string[] = [];
  applicationStore.getApplications().forEach(app => {
    if (!companies.includes(app.company)) companies.push(app.company);
  });
  const key = companies.join('|');
  if (!accentCache || accentCache.key !== key) {
    const map = new Map<string, string>();
    companies.forEach((company, index) => map.set(company, companyPalette[index % companyPalette.length]));
    accentCache = { key, map };
  }
  return accentCache.map;
};

export const getCompanyAccent = (company: string): string =>
  companyAccentMap().get(company) || companyPalette[0];

export const withAlpha = (hex: string, alpha: string): string => `${hex}${alpha}`;

/** Parses a stored timestamp, returning null when the value is unusable. */
export const parseDate = (dateString: string): Date | null => {
  const date = new Date(dateString);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const isValidDate = (dateString: string): boolean => parseDate(dateString) !== null;

const startOfDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const INVALID = '—';

export const formatDate = (dateString: string): string => {
  const date = parseDate(dateString);
  if (!date) return INVALID;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const formatMonthDay = (dateString: string): string => {
  const date = parseDate(dateString);
  if (!date) return INVALID;
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const formatTime = (dateString: string): string => {
  const date = parseDate(dateString);
  if (!date) return INVALID;
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

/** One shared way to show a flow item's clock time, since it may be deliberately unset. */
export const formatTodoTime = (todo: { scheduledAt: string; timeUnset?: boolean }): string =>
  todo.timeUnset ? '不限' : formatTime(todo.scheduledAt);

export const formatDateTime = (dateString: string): string => {
  const date = parseDate(dateString);
  if (!date) return INVALID;
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
};

/**
 * Whole calendar days from today to the target date: an appointment later today
 * is 0, anything earlier than today is negative, regardless of clock time.
 */
export const getDaysUntil = (dateString: string): number => {
  const date = parseDate(dateString);
  if (!date) return 0;
  const diffMs = startOfDay(date).getTime() - startOfDay(new Date()).getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
};

export type Urgency = 'overdue' | 'today' | 'soon' | 'later';

/** How pressing an unfinished flow item is, used to highlight it consistently. */
export const urgencyOf = (scheduledAt: string): Urgency => {
  const days = getDaysUntil(scheduledAt);
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  if (days <= 2) return 'soon';
  return 'later';
};

export const urgencyTone: Record<Urgency, { label: string; hex: string; bgHex: string; borderHex: string }> = {
  overdue: { label: '已逾期', hex: '#e8476b', bgHex: '#fdebef', borderHex: '#f8c5d1' },
  today: { label: '今天', hex: '#ef8f4c', bgHex: '#fdf2e8', borderHex: '#f8d8b8' },
  soon: { label: '即将到期', hex: '#3352d9', bgHex: '#eaeffe', borderHex: '#c5d2fc' },
  later: { label: '', hex: '#7d87a8', bgHex: 'transparent', borderHex: 'var(--border-subtle)' }
};

export const overdueLabel = (scheduledAt: string): string => {
  if (!isValidDate(scheduledAt)) return INVALID;
  const days = getDaysUntil(scheduledAt);
  if (days < 0) return `已逾期 ${Math.abs(days)} 天`;
  if (days === 0) return '今天';
  if (days === 1) return '明天';
  return `${days} 天后`;
};

/** Sortable timestamp that pushes unusable dates to the end instead of returning NaN. */
export const timeValue = (dateString: string): number =>
  parseDate(dateString)?.getTime() ?? Number.MAX_SAFE_INTEGER;

/** One shared source for how a flow item's result reads, so pages cannot drift. */
export const outcomeTone = (todo: { status: TodoStatus; outcome?: TodoOutcome }): { label: string; hex: string; bgHex: string } => {
  if (todo.status !== 'completed') return { label: '待进行', hex: '#3352d9', bgHex: '#eaeffe' };
  if (todo.outcome === 'passed') return { label: '已通过', hex: '#1f9d55', bgHex: '#e8f7ee' };
  if (todo.outcome === 'failed') return { label: '未通过', hex: '#e8476b', bgHex: '#fdebef' };
  return { label: '待出结果', hex: '#ef8f4c', bgHex: '#fdf2e8' };
};
