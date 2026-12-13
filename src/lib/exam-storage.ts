import type { ExamData } from "@/lib/exam-cache"; // type-only: that module is server-only

export const EXAM_BLOB_VERSION = 3;

export type ClientLog = { eventType: string; description: string; questionId?: string; timestamp: string };
export type SubmitPayload = {
  attemptId: string; studentId: string; driveId: string; submissionId: string; trigger: "manual" | "auto";
  answers: { questionId: string; optionId: string }[]; logs: ClientLog[]; submittedAt: string;
};
export type ExamBlob = {
  v: typeof EXAM_BLOB_VERSION; attemptId: string; driveId: string; domainId: string; domainName: string;
  studentId: string; studentName: string; driveName: string;
  startedAt: string; deadline: string; serverOffsetMs: number; exam: ExamData;
  answers: Record<string, string>;
  currentQuestionId: string;
  legendOpen: boolean; logs: ClientLog[];
  pendingSubmission: null | { submissionId: string; payload: SubmitPayload };
};

type Active = { attemptId: string; studentId: string };
const ACTIVE = "exam_active";
const blobKey = (id: string) => `exam_attempt_${id}`;
const doneKey = (id: string) => `exam_submitted_${id}`;

// In-memory fallback so the exam keeps working when localStorage is unavailable.
const mem = new Map<string, string>();

function read(key: string): string | null {
  try { return localStorage.getItem(key) ?? mem.get(key) ?? null; } catch { return mem.get(key) ?? null; }
}
function write(key: string, value: string): boolean {
  mem.set(key, value);
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
function remove(key: string) {
  mem.delete(key);
  try { localStorage.removeItem(key); } catch {}
}
const parse = <T,>(raw: string | null): T | null => { try { return raw ? (JSON.parse(raw) as T) : null; } catch { return null; } };

export const loadActive = () => parse<Active>(read(ACTIVE));
export const isSubmitted = (id: string) => read(doneKey(id)) !== null;
export const saveActive = (a: Active) => write(ACTIVE, JSON.stringify(a));
/** Returns false when persistent storage failed (state is still kept in memory). */
export const saveBlob = (b: ExamBlob) => write(blobKey(b.attemptId), JSON.stringify(b));

/** Ignores and discards stale blobs from older schema versions. */
export function loadBlob(id: string): ExamBlob | null {
  const b = parse<Partial<ExamBlob>>(read(blobKey(id)));
  if (!b) return null;
  if (b.v !== EXAM_BLOB_VERSION || !b.domainId || !b.exam || !Array.isArray(b.exam.questions)) {
    remove(blobKey(id));
    return null;
  }
  return b as ExamBlob;
}

/** Only call after the server confirmed the submission. */
export function markSubmitted(id: string) {
  remove(blobKey(id));
  remove(ACTIVE);
  write(doneKey(id), new Date().toISOString());
}

/** The attempt the student can resume, if any. */
export function findResumable(studentId: string): ExamBlob | null {
  const a = loadActive();
  if (!a || a.studentId !== studentId || isSubmitted(a.attemptId)) return null;
  const blob = loadBlob(a.attemptId);
  if (!blob) {
    remove(ACTIVE);
    return null;
  }
  return blob;
}
