export type ApplicationStage =
  | 'pending'
  | 'assessment'
  | 'written_test'
  | 'interview'
  | 'offer';

export type ApplicationStatus = ApplicationStage | 'rejected' | 'abandoned';

export const STAGE_ORDER: ApplicationStage[] = [
  'pending', 'assessment', 'written_test', 'interview', 'offer'
];

export type TodoType = 'assessment' | 'written_test' | 'interview' | 'other';

export type TodoStatus = 'upcoming' | 'completed';

/** Result recorded once a flow item is done. */
export type TodoOutcome = 'passed' | 'failed';

export interface ApplicationTodo {
  id: string;
  applicationId: string;
  type: TodoType;
  /** Concrete wording when type is 'other', e.g. HR 沟通 / 部门直通面. */
  customType?: string;
  title: string;
  scheduledAt: string;
  /** True when only the date matters; the clock part of scheduledAt is a placeholder. */
  timeUnset?: boolean;
  status: TodoStatus;
  outcome?: TodoOutcome;
  notes?: string;
  round?: number;
}

export interface Application {
  id: string;
  company: string;
  department: string;
  position: string;
  location: string;
  appliedAt: string;
  applyLink?: string;
  status: ApplicationStatus;
  currentStage: ApplicationStage;
  notes?: string;
  /** Which stored resume was sent for this application. */
  resumeId?: string;
  /** Why the flow ended, kept for later review. */
  rejectReason?: string;
  todos: ApplicationTodo[];
  tags?: string[];
}

export interface FilterOptions {
  status?: ApplicationStatus[];
  location?: string[];
  company?: string;
  dateRange?: { start: string; end: string };
}

export interface TodoFilterOptions {
  type?: TodoType[];
  status?: TodoStatus[];
  dateRange?: { start: string; end: string };
}

/** An intent to apply, recorded before the application itself exists. */
export interface ApplicationPlan {
  id: string;
  company: string;
  position: string;
  notes?: string;
  done: boolean;
  createdAt: string;
  /** Only present while done is true. */
  completedAt?: string;
}
