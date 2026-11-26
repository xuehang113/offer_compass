import { Application, ApplicationStage, ApplicationTodo, FilterOptions, STAGE_ORDER, TodoFilterOptions } from '../types';

const STORAGE_KEY = 'job_applications';

const stageFromTodos = (todos: ApplicationTodo[] = []): ApplicationStage => {
  if (todos.some(todo => todo.type === 'interview')) return 'interview';
  if (todos.some(todo => todo.type === 'written_test')) return 'written_test';
  if (todos.some(todo => todo.type === 'assessment')) return 'assessment';
  return 'pending';
};

const STAGE_OF_TODO: Partial<Record<ApplicationTodo['type'], ApplicationStage>> = {
  assessment: 'assessment',
  written_test: 'written_test',
  interview: 'interview'
};

/**
 * Scheduling a flow item means the application actually reached that stage, so the
 * progress follows along. It only ever moves forward, leaving manual rollbacks alone.
 */
const stageFollowingTodo = (application: Application, todo: ApplicationTodo): Application => {
  if (application.status === 'rejected' || application.status === 'abandoned') return application;
  const stage = STAGE_OF_TODO[todo.type];
  if (!stage || STAGE_ORDER.indexOf(stage) <= STAGE_ORDER.indexOf(application.currentStage)) {
    return application;
  }
  return { ...application, currentStage: stage, status: stage };
};

/**
 * A round's result decides the application's fate, so the two never drift apart.
 * Correcting a mistake goes through 恢复流程 on the detail page, as with any ending.
 */
const statusFollowingOutcome = (application: Application, todo: ApplicationTodo): Application => {
  if (todo.outcome !== 'failed') return application;
  if (application.status === 'rejected' || application.status === 'abandoned') return application;
  return { ...application, status: 'rejected' };
};

const VALID_STATUSES: string[] = [...STAGE_ORDER, 'rejected', 'abandoned'];

const normalize = (application: Application): Application => {
  const todos = (application.todos || []).map(todo => ({
    ...todo,
    applicationId: application.id,
    status: ((todo.status as string) === 'missed' ? 'upcoming' : todo.status) as ApplicationTodo['status'],
    scheduledAt: Number.isNaN(new Date(todo.scheduledAt).getTime())
      ? new Date().toISOString()
      : todo.scheduledAt
  }));
  const status = (application.status as string) === 'withdrawn' ? 'abandoned' : application.status;
  return {
    ...application,
    todos,
    status: VALID_STATUSES.includes(status) ? status : stageFromTodos(todos),
    currentStage: STAGE_ORDER.includes(application.currentStage)
      ? application.currentStage
      : stageFromTodos(todos)
  };
};

const loadFromStorage = (): Application[] => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as Application[]).map(normalize) : [];
  } catch {
    return [];
  }
};

let globalApplications: Application[] = loadFromStorage();
let listeners: Array<() => void> = [];

const notifyListeners = () => {
  listeners.forEach(listener => listener());
};

/** A failed write must not leave memory and storage disagreeing. */
const commit = (next: Application[]) => {
  const previous = globalApplications;
  globalApplications = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    globalApplications = previous;
  }
  notifyListeners();
};

export const applicationStore = {
  getApplications: () => globalApplications,

  addApplication: (application: Application) => {
    commit([...globalApplications, normalize(application)]);
  },

  updateApplication: (id: string, updates: Partial<Application>) => {
    commit(globalApplications.map(app => (app.id === id ? normalize({ ...app, ...updates }) : app)));
  },

  deleteApplication: (id: string) => {
    commit(globalApplications.filter(app => app.id !== id));
  },

  addTodo: (applicationId: string, todo: ApplicationTodo) => {
    commit(globalApplications.map(app =>
      app.id === applicationId
        ? stageFollowingTodo({ ...app, todos: [...app.todos, { ...todo, applicationId }] }, todo)
        : app
    ));
  },

  updateTodo: (applicationId: string, todoId: string, updates: Partial<ApplicationTodo>) => {
    commit(globalApplications.map(app => {
      if (app.id !== applicationId) return app;
      const todos = app.todos.map(todo =>
        todo.id === todoId ? { ...todo, ...updates, applicationId } : todo
      );
      const updated = todos.find(todo => todo.id === todoId);
      return updated ? statusFollowingOutcome({ ...app, todos }, updated) : { ...app, todos };
    }));
  },

  /** Reassigns a flow item to another application, keeping it in exactly one list. */
  moveTodo: (fromApplicationId: string, toApplicationId: string, todo: ApplicationTodo) => {
    commit(globalApplications.map(app => {
      if (app.id === fromApplicationId) {
        return { ...app, todos: app.todos.filter(item => item.id !== todo.id) };
      }
      if (app.id === toApplicationId) {
        return stageFollowingTodo(
          { ...app, todos: [...app.todos, { ...todo, applicationId: toApplicationId }] },
          todo
        );
      }
      return app;
    }));
  },

  deleteTodo: (applicationId: string, todoId: string) => {
    commit(globalApplications.map(app =>
      app.id === applicationId
        ? { ...app, todos: app.todos.filter(todo => todo.id !== todoId) }
        : app
    ));
  },

  subscribe: (listener: () => void) => {
    listeners.push(listener);
    return () => {
      listeners = listeners.filter(l => l !== listener);
    };
  }
};

// Another tab writing the same key would otherwise be silently overwritten by this one.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key !== STORAGE_KEY) return;
    globalApplications = loadFromStorage();
    notifyListeners();
  });
}

/** Inclusive local-day range check; 'YYYY-MM-DD' bounds cover their whole calendar day. */
const withinRange = (value: string, range: { start: string; end: string }): boolean => {
  const at = new Date(value).getTime();
  if (Number.isNaN(at)) return false;
  const [sy, sm, sd] = range.start.split('-').map(Number);
  const [ey, em, ed] = range.end.split('-').map(Number);
  const start = new Date(sy, (sm || 1) - 1, sd || 1).getTime();
  const end = new Date(ey, (em || 1) - 1, ed || 1, 23, 59, 59, 999).getTime();
  return at >= start && at <= end;
};

export const filterApplications = (
  applications: Application[],
  filters: FilterOptions
): Application[] => {
  return applications.filter(app => {
    if (filters.status && filters.status.length > 0) {
      if (!filters.status.includes(app.status)) return false;
    }
    if (filters.location && filters.location.length > 0) {
      if (!filters.location.includes(app.location)) return false;
    }
    if (filters.company) {
      if (!app.company.toLowerCase().includes(filters.company.toLowerCase())) return false;
    }
    if (filters.dateRange && !withinRange(app.appliedAt, filters.dateRange)) return false;
    return true;
  });
};

export const filterTodos = (
  applications: Application[],
  filters: TodoFilterOptions
): Array<ApplicationTodo & { company: string; position: string }> => {
  const allTodos: Array<ApplicationTodo & { company: string; position: string }> = [];

  applications.forEach(app => {
    app.todos.forEach(todo => {
      allTodos.push({ ...todo, company: app.company, position: app.position });
    });
  });

  return allTodos.filter(todo => {
    if (filters.type && filters.type.length > 0) {
      if (!filters.type.includes(todo.type)) return false;
    }
    if (filters.status && filters.status.length > 0) {
      if (!filters.status.includes(todo.status)) return false;
    }
    if (filters.dateRange && !withinRange(todo.scheduledAt, filters.dateRange)) return false;
    return true;
  });
};
