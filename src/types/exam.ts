import { z } from 'zod';

export type EducationLevel =
  | 'TieuHoc'
  | 'THCS'
  | 'THPT'
  | 'GDTX'
  | 'TrungCap'
  | 'CaoDang'
  | 'DaiHoc'
  | 'TrungTamDaoTao';

export type ExamStatus = 'draft' | 'active' | 'archived';

export interface Exam {
  id: string;
  schoolName: string;
  governingBody: string;
  name: string;
  academicYear: string;
  semester: string;
  level: EducationLevel;
  grades: string[];
  startDate: string;
  endDate: string;
  location: string;
  coordinator: string;
  notes: string;
  status: ExamStatus;
  sbdLocked: boolean;
  roomsConfirmed: boolean;
  roomsLocked: boolean;
  scoresLocked: boolean;
  isDemoData: boolean;
  passThreshold: number;
  maxScore: number;
  customAttendanceStatuses: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  examId: string;
  studentCode: string;
  fullName: string;
  lastNameMiddle: string;
  firstName: string;
  dob: string;
  gender: 'Nam' | 'Nữ' | 'Khác' | '';
  className: string;
  grade: string;
  subjects: string[];
  candidateNumber: string;
  roomId: string;
  seatNumber: number | null;
  examCode: string;
  notes: string;
  sourceGroup: string;
  eligible: boolean;
  specialSupport: boolean;
  keepRoom: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExamRoom {
  id: string;
  examId: string;
  code: string;
  physicalCode: string;
  name: string;
  building: string;
  floor: string;
  capacity: number;
  gradeGroup: string;
  subjectGroup: string;
  isReserve: boolean;
  disabled: boolean;
  locked: boolean;
  dedicatedGroup: string;
  priorityForSupport: boolean;
  notes: string;
  orderIndex: number;
}

export type NumberingMode = 'global' | 'byGrade' | 'byGroup';
export type SortMode =
  | 'vietnameseName'
  | 'fullName'
  | 'className'
  | 'grade'
  | 'studentCode'
  | 'original'
  | 'seededRandom';

export interface NumberingRule {
  mode: NumberingMode;
  startNumber: number;
  minDigits: number;
  prefix: string;
  suffix: string;
  gradePrefixes: Record<string, string>;
  gradeStarts: Record<string, number>;
  sortMode: SortMode;
  seed: number;
  preserveExisting: boolean;
}

export type AllocationScope = 'global' | 'byGrade' | 'byClass' | 'byGroup' | 'bySubject';
export type AllocationMode = 'fill' | 'balanced' | 'mixClass' | 'constrained' | 'manual';

export interface AllocationConfig {
  scope: AllocationScope;
  mode: AllocationMode;
  capacityPerRoom: number;
  roomCountOverride: number | null;
  useExistingRoomCapacities: boolean;
  roomPrefix: string;
  startRoomNumber: number;
  roomDigits: number;
  building: string;
  floor: string;
  separatedGroups: [string, string][];
  sortWithinRoom: SortMode;
  subjectFilter?: string;
}

export type SeatingPattern =
  | 'rowHorizontal'
  | 'colVertical'
  | 'zigzagHorizontal'
  | 'zigzagVertical'
  | 'random'
  | 'bySBD';

export interface SeatSlot {
  row: number;
  col: number;
  seatIndex: number;
  displayOrder: number;
  studentId: string | null;
  locked: boolean;
  disabled: boolean;
  examCode: string;
}

export interface SeatingConfig {
  id: string; // `${examId}:${roomId}`
  examId: string;
  roomId: string;
  rows: number;
  cols: number;
  seatsPerDesk: number;
  boardPosition: 'top' | 'bottom';
  proctorDeskPosition: 'left' | 'center' | 'right';
  doorPosition: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
  aisleAfterCols: number[];
  pattern: SeatingPattern;
  avoidSameClassAdjacent: boolean;
  examCodeCount: number;
  showSBD: boolean;
  showName: boolean;
  showClass: boolean;
  showExamCode: boolean;
  seats: SeatSlot[];
  adjacentConflicts: number;
  updatedAt: string;
}

export type ExamSessionPeriod = 'Sáng' | 'Chiều' | 'Tối';

export interface ExamScheduleItem {
  id: string;
  examId: string;
  subjectCode: string;
  subjectName: string;
  date: string;
  period: ExamSessionPeriod;
  sessionCode: string;
  gatherTime: string;
  distributeTime: string;
  startTime: string;
  durationMinutes: number;
  endTime: string;
  examType: 'Bắt buộc' | 'Tự chọn' | 'Tổ hợp';
  format: 'Tự luận' | 'Trắc nghiệm' | 'Kết hợp' | 'Thực hành' | 'Vấn đáp';
  grades: string[];
  classNames: string[];
  roomIds: string[];
  notes: string;
}

export interface Teacher {
  id: string;
  examId: string;
  teacherCode: string;
  fullName: string;
  department: string;
  subjects: string[];
  teachingClasses: string[];
  unavailableSessions: string[]; // `${date}_${period}`
  maxSessions: number;
  role: 'Giám thị' | 'Giám sát hành lang' | 'Dự phòng' | 'Phụ trách điểm thi';
  notes: string;
}

export type ProctorRole =
  | 'Giám thị 1'
  | 'Giám thị 2'
  | 'Giám sát hành lang'
  | 'Cán bộ dự phòng'
  | 'Phụ trách điểm thi';

export interface ProctorAssignment {
  id: string;
  examId: string;
  scheduleId: string;
  roomId: string; // empty string for corridor / reserve / site coordinator
  teacherId: string;
  role: ProctorRole;
  locked?: boolean;
}

export interface AttendanceRecord {
  id: string; // `${examId}:${scheduleId}:${studentId}`
  examId: string;
  scheduleId: string;
  roomId: string;
  studentId: string;
  status: string; // Chưa điểm danh | Có mặt | Vắng có phép | Vắng không phép | Đến muộn | custom
  note: string;
  updatedAt: string;
}

export interface PaperCollectionRecord {
  id: string; // `${examId}:${scheduleId}:${studentId}`
  examId: string;
  scheduleId: string;
  roomId: string;
  studentId: string;
  examCode: string;
  sheetCount: number;
  paperCount: number;
  submitted: boolean;
  note: string;
  updatedAt: string;
}

export interface ScoreRecord {
  id: string; // `${examId}:${studentId}:${subjectCode}`
  examId: string;
  studentId: string;
  studentCode: string;
  candidateNumber: string;
  subjectCode: string;
  examCode: string;
  correctAnswers?: number | null;
  score: number | null;
  isAbsent: boolean;
  gradingStatus: 'pending' | 'graded' | 'absent' | 'verified';
  gradedAt: string;
  updatedAt: string;
  history: { value: number | null; isAbsent: boolean; at: string; note: string }[];
}

export interface CustomTemplate {
  id: string;
  name: string;
  type: 'docx' | 'xlsx';
  category: string;
  fileName: string;
  fileDataBase64: string;
  placeholders: string[];
  warnings: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  examId: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface AppSettings {
  id: string; // 'global'
  defaultSchoolName: string;
  defaultGoverningBody: string;
  defaultCapacity: number;
  defaultPaperSize: 'A4' | 'A5' | 'A3';
  defaultOrientation: 'portrait' | 'landscape';
  autoSaveEnabled: boolean;
  compactTables: boolean;
}

// Schema for CHAM THI PRO interoperability v1
export const ChamThiProExportSchema = z.object({
  schemaVersion: z.literal('1.0'),
  sourceApp: z.literal('EXAM MANAGER PRO'),
  exportedAt: z.string(),
  examId: z.string(),
  examName: z.string(),
  records: z.array(
    z.object({
      examId: z.string(),
      studentId: z.string(),
      candidateNumber: z.string(),
      fullName: z.string(),
      className: z.string(),
      grade: z.string(),
      roomId: z.string(),
      roomCode: z.string(),
      subjectId: z.string(),
      sessionId: z.string(),
      seatNumber: z.number().nullable(),
      examCode: z.string(),
    })
  ),
});

export const ChamThiProImportSchema = z.object({
  schemaVersion: z.string().optional(),
  examId: z.string().optional(),
  results: z.array(
    z.object({
      examId: z.string().optional(),
      studentId: z.string().optional(),
      candidateNumber: z.string().optional(),
      subjectId: z.string(),
      examCode: z.string().optional(),
      correctAnswers: z.number().nullable().optional(),
      score: z.number().nullable(),
      gradingStatus: z.string().optional(),
      gradedAt: z.string().optional(),
    })
  ),
});

export interface BackupPayload {
  schemaVersion: string;
  app: 'EXAM MANAGER PRO';
  exportedAt: string;
  data: {
    exams: Exam[];
    students: Student[];
    rooms: ExamRoom[];
    seatingConfigs: SeatingConfig[];
    schedules: ExamScheduleItem[];
    teachers: Teacher[];
    proctorAssignments: ProctorAssignment[];
    attendance: AttendanceRecord[];
    papers: PaperCollectionRecord[];
    scores: ScoreRecord[];
    templates: CustomTemplate[];
    auditLogs: AuditLog[];
    settings: AppSettings[];
  };
}

export const BackupPayloadSchema = z.object({
  schemaVersion: z.string(),
  app: z.literal('EXAM MANAGER PRO'),
  exportedAt: z.string(),
  data: z.object({
    exams: z.array(z.any()),
    students: z.array(z.any()),
    rooms: z.array(z.any()),
    seatingConfigs: z.array(z.any()),
    schedules: z.array(z.any()),
    teachers: z.array(z.any()),
    proctorAssignments: z.array(z.any()),
    attendance: z.array(z.any()),
    papers: z.array(z.any()),
    scores: z.array(z.any()),
    templates: z.array(z.any()).optional().default([]),
    auditLogs: z.array(z.any()).optional().default([]),
    settings: z.array(z.any()).optional().default([]),
  }),
});

export type NavSectionId =
  | 'dashboard'
  | 'exams'
  | 'students'
  | 'numbering'
  | 'rooms'
  | 'roomMap'
  | 'seating'
  | 'schedule'
  | 'proctors'
  | 'attendance'
  | 'papers'
  | 'printExport'
  | 'results'
  | 'reports'
  | 'templates'
  | 'lookup'
  | 'backup'
  | 'settings'
  | 'guide';

export const DEFAULT_ATTENDANCE_STATUSES = [
  'Chưa điểm danh',
  'Có mặt',
  'Vắng có phép',
  'Vắng không phép',
  'Đến muộn',
];

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  TieuHoc: 'Tiểu học',
  THCS: 'THCS',
  THPT: 'THPT',
  GDTX: 'Trung tâm GDTX',
  TrungCap: 'Trung cấp',
  CaoDang: 'Cao đẳng',
  DaiHoc: 'Đại học',
  TrungTamDaoTao: 'Trung tâm đào tạo',
};
