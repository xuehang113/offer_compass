import JSZip from 'jszip';
import { planStore } from '../store/planStore';
import { ResumeMeta, resumeStore } from '../store/resumeStore';
import { applicationStore } from '../store/useAppStore';

interface BackupResumeFile {
  id: string;
  path: string;
  fileName: string;
  size: number;
  type: string;
  metadataMatched: boolean;
}

export interface BackupManifest {
  format: 'offer-compass-backup';
  schemaVersion: 1;
  exportedAt: string;
  counts: {
    applications: number;
    todos: number;
    plans: number;
    resumeMetadata: number;
    resumeFiles: number;
  };
  resumeFiles: BackupResumeFile[];
  missingResumeFileIds: string[];
  orphanResumeFileIds: string[];
  warnings: string[];
}

export interface BackupResult {
  fileName: string;
  manifest: BackupManifest;
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

const safeFileName = (value: string): string => {
  const clean = value
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  const base = clean || 'resume.pdf';
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
};

const backupFileName = (date: Date): string => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `offer-compass-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.zip`;
};

export const createFullBackup = async (): Promise<{ blob: Blob; fileName: string; manifest: BackupManifest }> => {
  const exportedAt = new Date();
  const applications = applicationStore.getApplications();
  const plans = planStore.getPlans();
  const resumeMetadata = resumeStore.getResumes();
  const storedFiles = await resumeStore.listStoredFiles();

  const metadataById = new Map(resumeMetadata.map(item => [item.id, item] as const));
  const storedIds = new Set(storedFiles.map(item => item.id));
  const missingResumeFileIds = resumeMetadata
    .filter(item => !storedIds.has(item.id))
    .map(item => item.id);
  const orphanResumeFileIds = storedFiles
    .filter(item => !metadataById.has(item.id))
    .map(item => item.id);

  const zip = new JSZip();
  zip.file('data/applications.json', json(applications), { compression: 'DEFLATE' });
  zip.file('data/application-plans.json', json(plans), { compression: 'DEFLATE' });
  zip.file('data/resume-meta.json', json(resumeMetadata), { compression: 'DEFLATE' });

  const resumeFiles: BackupResumeFile[] = [];
  storedFiles.forEach((stored, index) => {
    const meta: ResumeMeta | undefined = metadataById.get(stored.id);
    const originalName = meta?.fileName || `${stored.id}.pdf`;
    const path = `resumes/${String(index + 1).padStart(4, '0')}-${safeFileName(originalName)}`;
    zip.file(path, stored.blob, { binary: true, compression: 'STORE' });
    resumeFiles.push({
      id: stored.id,
      path,
      fileName: originalName,
      size: stored.blob.size,
      type: stored.blob.type || 'application/pdf',
      metadataMatched: Boolean(meta)
    });
  });

  const warnings: string[] = [];
  if (missingResumeFileIds.length > 0) {
    warnings.push(`${missingResumeFileIds.length} 条简历元信息缺少对应 PDF 文件`);
  }
  if (orphanResumeFileIds.length > 0) {
    warnings.push(`${orphanResumeFileIds.length} 个 PDF 文件缺少对应简历元信息`);
  }

  const manifest: BackupManifest = {
    format: 'offer-compass-backup',
    schemaVersion: 1,
    exportedAt: exportedAt.toISOString(),
    counts: {
      applications: applications.length,
      todos: applications.reduce((total, application) => total + application.todos.length, 0),
      plans: plans.length,
      resumeMetadata: resumeMetadata.length,
      resumeFiles: storedFiles.length
    },
    resumeFiles,
    missingResumeFileIds,
    orphanResumeFileIds,
    warnings
  };
  zip.file('manifest.json', json(manifest), { compression: 'DEFLATE' });

  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, fileName: backupFileName(exportedAt), manifest };
};

export const downloadFullBackup = async (): Promise<BackupResult> => {
  const { blob, fileName, manifest } = await createFullBackup();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { fileName, manifest };
};
