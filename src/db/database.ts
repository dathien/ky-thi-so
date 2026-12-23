import Dexie, { type Table } from 'dexie';
import {
  type AppSettings,
  type AttendanceRecord,
  type AuditLog,
  type BackupPayload,
  BackupPayloadSchema,
  type CustomTemplate,
  type Exam,
  type ExamRoom,
  type ExamScheduleItem,
  type PaperCollectionRecord,
  type ProctorAssignment,
  type ScoreRecord,
  type SeatingConfig,
  type Student,
  type Teacher,
} from '../types/exam';

export class ExamManagerDB extends Dexie {
  exams!: Table<Exam, string>;
  students!: Table<Student, string>;
  rooms!: Table<ExamRoom, string>;
  seatingConfigs!: Table<SeatingConfig, string>;
  schedules!: Table<ExamScheduleItem, string>;
  teachers!: Table<Teacher, string>;
  proctorAssignments!: Table<ProctorAssignment, string>;
  attendance!: Table<AttendanceRecord, string>;
  papers!: Table<PaperCollectionRecord, string>;
  scores!: Table<ScoreRecord, string>;
  templates!: Table<CustomTemplate, string>;
  auditLogs!: Table<AuditLog, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('ExamManagerProDB_v1');
    this.version(1).stores({
      exams: 'id, status, updatedAt, name',
      students: 'id, examId, studentCode, candidateNumber, className, grade, roomId, [examId+studentCode], [examId+roomId]',
      rooms: 'id, examId, code, orderIndex, disabled',
      seatingConfigs: 'id, examId, roomId',
      schedules: 'id, examId, date, period, subjectCode',
      teachers: 'id, examId, teacherCode, department',
      proctorAssignments: 'id, examId, scheduleId, roomId, teacherId',
      attendance: 'id, examId, scheduleId, roomId, studentId',
      papers: 'id, examId, scheduleId, roomId, studentId',
      scores: 'id, examId, studentId, candidateNumber, subjectCode',
      templates: 'id, type, category, updatedAt',
      auditLogs: 'id, examId, createdAt',
      settings: 'id',
    });
  }
}

export const db = new ExamManagerDB();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'global',
  defaultSchoolName: '',
  defaultGoverningBody: '',
  defaultCapacity: 24,
  defaultPaperSize: 'A4',
  defaultOrientation: 'portrait',
  autoSaveEnabled: true,
  compactTables: false,
};

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function addAuditLog(examId: string, action: string, summary: string): Promise<void> {
  // Privacy rule: never store student PII in technical logs
  await db.auditLogs.add({
    id: createId('log'),
    examId,
    action,
    summary,
    createdAt: new Date().toISOString(),
  });
}

export async function getSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('global');
  return existing ?? DEFAULT_SETTINGS;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.settings.put({ ...settings, id: 'global' });
}

export async function deleteExamCascade(examId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.exams,
      db.students,
      db.rooms,
      db.seatingConfigs,
      db.schedules,
      db.teachers,
      db.proctorAssignments,
      db.attendance,
      db.papers,
      db.scores,
      db.auditLogs,
    ],
    async () => {
      await db.exams.delete(examId);
      await db.students.where('examId').equals(examId).delete();
      await db.rooms.where('examId').equals(examId).delete();
      await db.seatingConfigs.where('examId').equals(examId).delete();
      await db.schedules.where('examId').equals(examId).delete();
      await db.teachers.where('examId').equals(examId).delete();
      await db.proctorAssignments.where('examId').equals(examId).delete();
      await db.attendance.where('examId').equals(examId).delete();
      await db.papers.where('examId').equals(examId).delete();
      await db.scores.where('examId').equals(examId).delete();
      await db.auditLogs.where('examId').equals(examId).delete();
    }
  );
}

export async function exportBackupPayload(): Promise<BackupPayload> {
  const [
    exams,
    students,
    rooms,
    seatingConfigs,
    schedules,
    teachers,
    proctorAssignments,
    attendance,
    papers,
    scores,
    templates,
    auditLogs,
    settings,
  ] = await Promise.all([
    db.exams.toArray(),
    db.students.toArray(),
    db.rooms.toArray(),
    db.seatingConfigs.toArray(),
    db.schedules.toArray(),
    db.teachers.toArray(),
    db.proctorAssignments.toArray(),
    db.attendance.toArray(),
    db.papers.toArray(),
    db.scores.toArray(),
    db.templates.toArray(),
    db.auditLogs.toArray(),
    db.settings.toArray(),
  ]);

  return {
    schemaVersion: '1.0',
    app: 'EXAM MANAGER PRO',
    exportedAt: new Date().toISOString(),
    data: {
      exams,
      students,
      rooms,
      seatingConfigs,
      schedules,
      teachers,
      proctorAssignments,
      attendance,
      papers,
      scores,
      templates,
      auditLogs,
      settings,
    },
  };
}

export function validateBackupPayload(raw: unknown): {
  valid: boolean;
  payload?: BackupPayload;
  error?: string;
} {
  const parsed = BackupPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      valid: false,
      error: 'Tệp sao lưu không đúng định dạng EXAM MANAGER PRO hoặc đã bị hỏng.',
    };
  }
  return { valid: true, payload: parsed.data as BackupPayload };
}

export async function restoreBackupPayload(payload: BackupPayload, mode: 'replace' | 'merge' = 'replace'): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.exams,
      db.students,
      db.rooms,
      db.seatingConfigs,
      db.schedules,
      db.teachers,
      db.proctorAssignments,
      db.attendance,
      db.papers,
      db.scores,
      db.templates,
      db.auditLogs,
      db.settings,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.exams.clear(),
          db.students.clear(),
          db.rooms.clear(),
          db.seatingConfigs.clear(),
          db.schedules.clear(),
          db.teachers.clear(),
          db.proctorAssignments.clear(),
          db.attendance.clear(),
          db.papers.clear(),
          db.scores.clear(),
          db.templates.clear(),
          db.auditLogs.clear(),
          db.settings.clear(),
        ]);
      }
      const d = payload.data;
      if (d.exams.length) await db.exams.bulkPut(d.exams);
      if (d.students.length) await db.students.bulkPut(d.students);
      if (d.rooms.length) await db.rooms.bulkPut(d.rooms);
      if (d.seatingConfigs.length) await db.seatingConfigs.bulkPut(d.seatingConfigs);
      if (d.schedules.length) await db.schedules.bulkPut(d.schedules);
      if (d.teachers.length) await db.teachers.bulkPut(d.teachers);
      if (d.proctorAssignments.length) await db.proctorAssignments.bulkPut(d.proctorAssignments);
      if (d.attendance.length) await db.attendance.bulkPut(d.attendance);
      if (d.papers.length) await db.papers.bulkPut(d.papers);
      if (d.scores.length) await db.scores.bulkPut(d.scores);
      if (d.templates?.length) await db.templates.bulkPut(d.templates);
      if (d.auditLogs?.length) await db.auditLogs.bulkPut(d.auditLogs);
      if (d.settings?.length) await db.settings.bulkPut(d.settings);
    }
  );
}

export async function clearAllAppData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.exams,
      db.students,
      db.rooms,
      db.seatingConfigs,
      db.schedules,
      db.teachers,
      db.proctorAssignments,
      db.attendance,
      db.papers,
      db.scores,
      db.templates,
      db.auditLogs,
      db.settings,
    ],
    async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    }
  );
}
