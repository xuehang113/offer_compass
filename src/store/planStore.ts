import { useEffect, useState } from 'react';
import { ApplicationPlan } from '../types';
import { generateId } from '../utils/helpers';

const STORAGE_KEY = 'application_plans';

const isoOr = (value: string | undefined, fallback: string): string =>
  value && !Number.isNaN(new Date(value).getTime()) ? value : fallback;

const normalize = (plan: ApplicationPlan): ApplicationPlan => {
  const done = Boolean(plan.done);
  const createdAt = isoOr(plan.createdAt, new Date().toISOString());
  return {
    ...plan,
    id: plan.id || generateId(),
    company: typeof plan.company === 'string' ? plan.company : '',
    position: typeof plan.position === 'string' ? plan.position : '',
    done,
    createdAt,
    // A done plan without a usable timestamp would otherwise sort to the very end.
    completedAt: done ? isoOr(plan.completedAt, createdAt) : undefined
  };
};

const loadFromStorage = (): ApplicationPlan[] => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    return (JSON.parse(stored) as ApplicationPlan[])
      .map(normalize)
      .filter(plan => plan.company.trim() !== '' || plan.position.trim() !== '');
  } catch {
    return [];
  }
};

let globalPlans: ApplicationPlan[] = loadFromStorage();
let listeners: Array<() => void> = [];

const notifyListeners = () => {
  listeners.forEach(listener => listener());
};

/** A failed write must not leave memory and storage disagreeing. */
const commit = (next: ApplicationPlan[]) => {
  const previous = globalPlans;
  globalPlans = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    globalPlans = previous;
  }
  notifyListeners();
};

export const planStore = {
  getPlans: () => globalPlans,

  addPlan: (plan: ApplicationPlan) => {
    commit([...globalPlans, normalize(plan)]);
  },

  updatePlan: (id: string, updates: Partial<ApplicationPlan>) => {
    commit(globalPlans.map(plan => (plan.id === id ? normalize({ ...plan, ...updates }) : plan)));
  },

  togglePlan: (id: string) => {
    commit(globalPlans.map(plan => {
      if (plan.id !== id) return plan;
      const done = !plan.done;
      return { ...plan, done, completedAt: done ? new Date().toISOString() : undefined };
    }));
  },

  deletePlan: (id: string) => {
    commit(globalPlans.filter(plan => plan.id !== id));
  },

  clearCompleted: () => {
    commit(globalPlans.filter(plan => !plan.done));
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
    globalPlans = loadFromStorage();
    notifyListeners();
  });
}

export const usePlans = (): ApplicationPlan[] => {
  const [plans, setPlans] = useState<ApplicationPlan[]>(planStore.getPlans());
  useEffect(() => planStore.subscribe(() => setPlans(planStore.getPlans())), []);
  return plans;
};
