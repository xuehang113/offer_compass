import { useEffect, useState } from 'react';
import { applicationStore } from './useAppStore';

export interface ResumeMeta {
  id: string;
  name: string;
  version: string;
  fileName: string;
  size: number;
  uploadedAt: string;
  notes?: string;
  isCurrent?: boolean;
}

export interface StoredResumeFile {
  id: string;
  blob: Blob;
}

const META_KEY = 'resume_meta';
const DB_NAME = 'resume_files';
const STORE_NAME = 'files';

export const RESUME_MISSING_MESSAGE = '简历文件已丢失，可能是浏览器清理了本机数据，请重新上传';
export const RESUME_PERSIST_MESSAGE = '本机存储空间已满，简历信息没能保存，请先删除一些旧简历';
const RESUME_BLOCKED_MESSAGE = '另一个标签页正在占用简历数据，请关闭其他标签页后重试';
const RESUME_DB_MESSAGE = '无法读写本机简历数据库，请检查浏览器隐私设置后重试';

export const describeResumeError = (error: unknown): string => {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return RESUME_DB_MESSAGE;
};

// PDFs are far too large for localStorage, so the bytes live in IndexedDB
// and only the metadata is kept alongside the rest of the app state.
const openDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error(RESUME_DB_MESSAGE));
    request.onblocked = () => reject(new Error(RESUME_BLOCKED_MESSAGE));
  });

const putFile = async (id: string, file: Blob): Promise<void> => {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(file, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error(RESUME_PERSIST_MESSAGE));
      tx.onabort = () => reject(new Error(RESUME_PERSIST_MESSAGE));
    });
  } finally {
    // A connection left open by a rejected transaction blocks every later version change.
    db.close();
  }
};

const readFile = async (id: string): Promise<Blob | null> => {
  const db = await openDb();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve((request.result as Blob) || null);
      request.onerror = () => reject(new Error(RESUME_DB_MESSAGE));
      tx.onabort = () => reject(new Error(RESUME_DB_MESSAGE));
    });
  } finally {
    db.close();
  }
};

const listFiles = async (): Promise<StoredResumeFile[]> => {
  const db = await openDb();
  try {
    return await new Promise<StoredResumeFile[]>((resolve, reject) => {
      const files: StoredResumeFile[] = [];
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve(files);
          return;
        }
        if (typeof cursor.key !== 'string' || !(cursor.value instanceof Blob)) {
          reject(new Error(RESUME_DB_MESSAGE));
          return;
        }
        files.push({ id: cursor.key, blob: cursor.value });
        cursor.continue();
      };
      request.onerror = () => reject(new Error(RESUME_DB_MESSAGE));
      tx.onabort = () => reject(new Error(RESUME_DB_MESSAGE));
    });
  } finally {
    db.close();
  }
};

const removeFile = async (id: string): Promise<void> => {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error(RESUME_DB_MESSAGE));
      tx.onabort = () => reject(new Error(RESUME_DB_MESSAGE));
    });
  } finally {
    db.close();
  }
};

const loadMeta = (): ResumeMeta[] => {
  try {
    const stored = localStorage.getItem(META_KEY);
    return stored ? (JSON.parse(stored) as ResumeMeta[]) : [];
  } catch {
    return [];
  }
};

let resumes: ResumeMeta[] = loadMeta();
let listeners: Array<() => void> = [];

const notify = () => {
  listeners.forEach(listener => listener());
};

const persist = (next: ResumeMeta[]): boolean => {
  const previous = resumes;
  resumes = next;
  try {
    localStorage.setItem(META_KEY, JSON.stringify(next));
  } catch {
    resumes = previous;
    notify();
    return false;
  }
  notify();
  return true;
};

const highestVersion = (): number =>
  resumes.reduce((max, resume) => {
    const match = /(\d+)/.exec(resume.version || '');
    const value = match ? Number(match[1]) : 0;
    return Number.isFinite(value) && value > max ? value : max;
  }, 0);

const downloadFileName = (resume: ResumeMeta): string => {
  const base = (resume.name || resume.fileName || 'resume').replace(/[\\/:*?"<>|]+/g, '_').trim();
  return /\.pdf$/i.test(base) ? base : `${base || 'resume'}.pdf`;
};

export const resumeStore = {
  getResumes: () => resumes,

  getTotalSize: (): number => resumes.reduce((total, resume) => total + (resume.size || 0), 0),

  nextVersion: (): string => `v${highestVersion() + 1}`,

  countApplicationsUsing: (id: string): number =>
    applicationStore.getApplications().filter(application => application.resumeId === id).length,

  add: async (file: File, meta: { name: string; version: string; notes?: string }): Promise<ResumeMeta> => {
    const id = `resume-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await putFile(id, file);
    const entry: ResumeMeta = {
      id,
      name: meta.name || file.name.replace(/\.pdf$/i, ''),
      version: meta.version,
      fileName: file.name,
      size: file.size,
      uploadedAt: new Date().toISOString(),
      notes: meta.notes,
      isCurrent: resumes.length === 0
    };
    if (!persist([entry, ...resumes])) {
      // The metadata row is the only pointer to the blob, so a failed metadata
      // write has to take the bytes with it or they stay unreachable forever.
      await removeFile(id).catch(() => undefined);
      throw new Error(RESUME_PERSIST_MESSAGE);
    }
    return entry;
  },

  update: (id: string, updates: Partial<ResumeMeta>): boolean =>
    persist(resumes.map(resume => (resume.id === id ? { ...resume, ...updates } : resume))),

  setCurrent: (id: string): boolean =>
    persist(resumes.map(resume => ({ ...resume, isCurrent: resume.id === id }))),

  remove: async (id: string): Promise<void> => {
    await removeFile(id);
    const wasCurrent = resumes.find(resume => resume.id === id)?.isCurrent;
    const next = resumes.filter(resume => resume.id !== id);
    if (wasCurrent && next.length > 0) next[0] = { ...next[0], isCurrent: true };
    const staleIds = applicationStore
      .getApplications()
      .filter(application => application.resumeId === id)
      .map(application => application.id);
    if (!persist(next)) throw new Error(RESUME_PERSIST_MESSAGE);
    staleIds.forEach(applicationId => applicationStore.updateApplication(applicationId, { resumeId: undefined }));
  },

  getBlob: (id: string) => readFile(id),

  listStoredFiles: () => listFiles(),

  download: async (id: string): Promise<void> => {
    const resume = resumes.find(item => item.id === id);
    const blob = await readFile(id);
    if (!blob) throw new Error(RESUME_MISSING_MESSAGE);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = resume ? downloadFileName(resume) : 'resume.pdf';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Revoking in the same tick can cancel the download before the browser reads the blob.
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  },

  subscribe: (listener: () => void) => {
    listeners.push(listener);
    return () => { listeners = listeners.filter(item => item !== listener); };
  }
};

export const useResumes = (): ResumeMeta[] => {
  const [items, setItems] = useState<ResumeMeta[]>(resumeStore.getResumes());
  useEffect(() => resumeStore.subscribe(() => setItems(resumeStore.getResumes())), []);
  return items;
};

export interface ResumePreview {
  url: string | null;
  error: string | null;
  loading: boolean;
}

/** Resolves a blob: URL for a stored resume, reporting failures instead of hanging. */
export const useResumePreview = (id: string | null): ResumePreview => {
  const [state, setState] = useState<ResumePreview>({ url: null, error: null, loading: false });

  useEffect(() => {
    if (!id) {
      setState({ url: null, error: null, loading: false });
      return;
    }
    let objectUrl: string | null = null;
    let cancelled = false;
    setState({ url: null, error: null, loading: true });
    resumeStore.getBlob(id)
      .then(blob => {
        if (cancelled) return;
        if (!blob) {
          setState({ url: null, error: RESUME_MISSING_MESSAGE, loading: false });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, error: null, loading: false });
      })
      .catch(error => {
        if (cancelled) return;
        setState({ url: null, error: describeResumeError(error), loading: false });
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  return state;
};

export const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const MAX_RESUME_BYTES = 20 * 1024 * 1024;

/**
 * MIME sniffing is unreliable (drag-and-drop and some OSes report an empty type),
 * so trust the %PDF- signature instead of file.type.
 */
export const validatePdfFile = async (file: File): Promise<string | null> => {
  if (file.size === 0) return '文件是空的（0 字节），可能拖入了文件夹，请选择一个 PDF 文件';
  if (file.size > MAX_RESUME_BYTES) {
    return `文件 ${formatFileSize(file.size)}，超过 20 MB 上限，请压缩后再上传`;
  }
  let header: ArrayBuffer;
  try {
    header = await file.slice(0, 5).arrayBuffer();
  } catch {
    return '无法读取这个文件，请重新选择';
  }
  const signature = String.fromCharCode(...Array.from(new Uint8Array(header)));
  if (signature !== '%PDF-') return '只支持 PDF 文件，请导出成 PDF 后再上传';
  return null;
};
