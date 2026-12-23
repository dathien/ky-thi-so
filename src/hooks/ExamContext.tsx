import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { db, DEFAULT_SETTINGS, getSettings } from '../db/database';
import type {
  AppSettings,
  AttendanceRecord,
  Exam,
  ExamRoom,
  ExamScheduleItem,
  NavSectionId,
  PaperCollectionRecord,
  ProctorAssignment,
  ScoreRecord,
  SeatingConfig,
  Student,
  Teacher,
} from '../types/exam';

export interface ToastMessage {
  id: string;
  type: 'success' | 'warning' | 'error' | 'info';
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ExamContextValue {
  exams: Exam[];
  activeExamId: string | null;
  activeExam: Exam | null;
  students: Student[];
  rooms: ExamRoom[];
  seatingConfigs: SeatingConfig[];
  schedules: ExamScheduleItem[];
  teachers: Teacher[];
  proctorAssignments: ProctorAssignment[];
  attendance: AttendanceRecord[];
  papers: PaperCollectionRecord[];
  scores: ScoreRecord[];
  settings: AppSettings;
  loading: boolean;
  saveState: 'saved' | 'saving';
  lastSavedAt: string | null;
  activeSection: NavSectionId;
  selectedRoomIdForDetail: string | null;
  setActiveSection: (s: NavSectionId) => void;
  setSelectedRoomIdForDetail: (roomId: string | null) => void;
  selectExam: (examId: string | null) => void;
  refreshAll: (examIdOverride?: string | null) => Promise<void>;
  markSaved: () => void;
  notify: (message: string, type?: ToastMessage['type']) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  pendingConfirm: { opts: ConfirmOptions; resolve: (v: boolean) => void } | null;
  openQuickWizard: () => void;
  quickWizardOpen: boolean;
  setQuickWizardOpen: (v: boolean) => void;
  reloadSettings: () => Promise<void>;
}

const ExamContext = createContext<ExamContextValue | null>(null);
const ACTIVE_EXAM_KEY = 'exam_manager_pro_active_exam_id';

export const ExamProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [exams, setExams] = useState<Exam[]>([]);
  const [activeExamId, setActiveExamId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_EXAM_KEY);
    } catch {
      return null;
    }
  });
  const [students, setStudents] = useState<Student[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [seatingConfigs, setSeatingConfigs] = useState<SeatingConfig[]>([]);
  const [schedules, setSchedules] = useState<ExamScheduleItem[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [proctorAssignments, setProctorAssignments] = useState<ProctorAssignment[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [papers, setPapers] = useState<PaperCollectionRecord[]>([]);
  const [scores, setScores] = useState<ScoreRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [selectedRoomIdForDetail, setSelectedRoomIdForDetail] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<{
    opts: ConfirmOptions;
    resolve: (v: boolean) => void;
  } | null>(null);
  const [quickWizardOpen, setQuickWizardOpen] = useState(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({
        opts,
        resolve: (val: boolean) => {
          setPendingConfirm(null);
          resolve(val);
        },
      });
    });
  }, []);

  const markSaved = useCallback(() => {
    setSaveState('saved');
    setLastSavedAt(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  }, []);

  const reloadSettings = useCallback(async () => {
    const s = await getSettings();
    setSettings(s);
  }, []);

  const loadExamData = useCallback(async (targetId: string | null) => {
    if (!targetId) {
      setStudents([]);
      setRooms([]);
      setSeatingConfigs([]);
      setSchedules([]);
      setTeachers([]);
      setProctorAssignments([]);
      setAttendance([]);
      setPapers([]);
      setScores([]);
      return;
    }
    const [st, rm, sc, sch, tc, pa, att, pp, scr] = await Promise.all([
      db.students.where('examId').equals(targetId).toArray(),
      db.rooms.where('examId').equals(targetId).sortBy('orderIndex'),
      db.seatingConfigs.where('examId').equals(targetId).toArray(),
      db.schedules.where('examId').equals(targetId).toArray(),
      db.teachers.where('examId').equals(targetId).toArray(),
      db.proctorAssignments.where('examId').equals(targetId).toArray(),
      db.attendance.where('examId').equals(targetId).toArray(),
      db.papers.where('examId').equals(targetId).toArray(),
      db.scores.where('examId').equals(targetId).toArray(),
    ]);
    setStudents(st);
    setRooms(rm);
    setSeatingConfigs(sc);
    setSchedules(sch.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)));
    setTeachers(tc);
    setProctorAssignments(pa);
    setAttendance(att);
    setPapers(pp);
    setScores(scr);
  }, []);

  const refreshAll = useCallback(
    async (examIdOverride?: string | null) => {
      setSaveState('saving');
      const allExams = await db.exams.orderBy('updatedAt').reverse().toArray();
      setExams(allExams);

      const candidateId = examIdOverride !== undefined ? examIdOverride : activeExamId;
      let resolvedId = candidateId;
      if (!resolvedId || !allExams.some((e) => e.id === resolvedId)) {
        const firstActive = allExams.find((e) => e.status !== 'archived') ?? allExams[0];
        resolvedId = firstActive?.id ?? null;
      }
      setActiveExamId(resolvedId);
      try {
        if (resolvedId) localStorage.setItem(ACTIVE_EXAM_KEY, resolvedId);
        else localStorage.removeItem(ACTIVE_EXAM_KEY);
      } catch {
        // ignore storage errors
      }
      await loadExamData(resolvedId);
      markSaved();
      setLoading(false);
    },
    [activeExamId, loadExamData, markSaved]
  );

  const selectExam = useCallback(
    (examId: string | null) => {
      setActiveExamId(examId);
      try {
        if (examId) localStorage.setItem(ACTIVE_EXAM_KEY, examId);
        else localStorage.removeItem(ACTIVE_EXAM_KEY);
      } catch {
        // ignore
      }
      setSelectedRoomIdForDetail(null);
      void loadExamData(examId);
    },
    [loadExamData]
  );

  useEffect(() => {
    void (async () => {
      await reloadSettings();
      await refreshAll();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeExam = exams.find((e) => e.id === activeExamId) ?? null;

  return (
    <ExamContext.Provider
      value={{
        exams,
        activeExamId,
        activeExam,
        students,
        rooms,
        seatingConfigs,
        schedules,
        teachers,
        proctorAssignments,
        attendance,
        papers,
        scores,
        settings,
        loading,
        saveState,
        lastSavedAt,
        activeSection,
        selectedRoomIdForDetail,
        setActiveSection,
        setSelectedRoomIdForDetail,
        selectExam,
        refreshAll,
        markSaved,
        notify,
        toasts,
        dismissToast,
        confirm,
        pendingConfirm,
        openQuickWizard: () => setQuickWizardOpen(true),
        quickWizardOpen,
        setQuickWizardOpen,
        reloadSettings,
      }}
    >
      {children}
    </ExamContext.Provider>
  );
};

export function useExamContext(): ExamContextValue {
  const ctx = useContext(ExamContext);
  if (!ctx) throw new Error('useExamContext must be used inside ExamProvider');
  return ctx;
}
