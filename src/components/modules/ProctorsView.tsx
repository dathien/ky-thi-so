import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import { createId, db } from '../../db/database';
import { allocateProctors, detectProctorConflicts } from '../../core/proctorAllocation';
import { exportProctorExcel, parseTeachersFromExcel } from '../../services/excelService';
import { generateProctorDocxBlob } from '../../services/docxService';
import type { Teacher } from '../../types/exam';

export const ProctorsView: React.FC = () => {
  const {
    activeExam,
    teachers,
    schedules,
    rooms,
    students,
    proctorAssignments,
    refreshAll,
    notify,
    confirm,
  } = useExamContext();

  const [tab, setTab] = useState<'assign' | 'teachers'>('assign');
  const [proctorsPerRoom, setProctorsPerRoom] = useState(2);
  const [corridorCount, setCorridorCount] = useState(1);
  const [reserveCount, setReserveCount] = useState(2);
  const [avoidTeachingClass, setAvoidTeachingClass] = useState(true);
  const [avoidTeachingSubject, setAvoidTeachingSubject] = useState(true);
  const [avoidRepeatPairs, setAvoidRepeatPairs] = useState(true);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [deficitCount, setDeficitCount] = useState(0);
  const [filterScheduleId, setFilterScheduleId] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [teacherForm, setTeacherForm] = useState({
    teacherCode: '',
    fullName: '',
    department: '',
    subjects: '',
    teachingClasses: '',
    maxSessions: 6,
    role: 'Giám thị' as Teacher['role'],
  });

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const schedMap = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules]);

  const conflicts = useMemo(
    () => detectProctorConflicts(proctorAssignments, schedules),
    [proctorAssignments, schedules]
  );

  const loadByTeacher = useMemo(() => {
    const m: Record<string, number> = {};
    proctorAssignments.forEach((a) => {
      m[a.teacherId] = (m[a.teacherId] ?? 0) + 1;
    });
    return m;
  }, [proctorAssignments]);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center text-sm text-[#526764]">
        Vui lòng chọn kỳ thi để phân công giám thị.
      </div>
    );
  }

  const handleImportTeachers = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const list = await parseTeachersFromExcel(file, activeExam.id);
      if (list.length === 0) {
        notify('Không đọc được dữ liệu giáo viên từ file.', 'warning');
        return;
      }
      await db.teachers.bulkPut(list);
      await refreshAll();
      notify(`Đã nhập ${list.length} giáo viên.`);
    } catch {
      notify('Lỗi đọc file danh sách giáo viên.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherForm.fullName.trim()) return;
    const t: Teacher = {
      id: createId('gv'),
      examId: activeExam.id,
      teacherCode: teacherForm.teacherCode.trim() || `GV${String(teachers.length + 1).padStart(3, '0')}`,
      fullName: teacherForm.fullName.trim(),
      department: teacherForm.department.trim(),
      subjects: teacherForm.subjects.split(/[,;/]+/).map((s) => s.trim()).filter(Boolean),
      teachingClasses: teacherForm.teachingClasses.split(/[,;/]+/).map((s) => s.trim()).filter(Boolean),
      unavailableSessions: [],
      maxSessions: Math.max(1, teacherForm.maxSessions),
      role: teacherForm.role,
      notes: '',
    };
    await db.teachers.put(t);
    setAddOpen(false);
    setTeacherForm({ teacherCode: '', fullName: '', department: '', subjects: '', teachingClasses: '', maxSessions: 6, role: 'Giám thị' });
    await refreshAll();
    notify('Đã thêm giáo viên.');
  };

  const handleAutoAssign = async () => {
    if (schedules.length === 0 || rooms.length === 0 || teachers.length === 0) {
      notify('Cần có đủ Lịch thi, Phòng thi và Danh sách giáo viên trước khi phân công.', 'warning');
      return;
    }
    const res = allocateProctors(
      activeExam.id,
      schedules,
      rooms,
      teachers,
      students,
      {
        proctorsPerRoom,
        corridorProctorsPerSession: corridorCount,
        reserveProctorsPerSession: reserveCount,
        avoidTeachingClass,
        avoidTeachingSubject,
        avoidRepeatPairs,
      },
      []
    );
    await db.transaction('rw', db.proctorAssignments, async () => {
      await db.proctorAssignments.where('examId').equals(activeExam.id).delete();
      if (res.assignments.length) await db.proctorAssignments.bulkPut(res.assignments);
    });
    setWarnings(res.warnings);
    setDeficitCount(res.deficitCount);
    await refreshAll();
    if (res.deficitCount > 0) {
      notify(`Đã phân công xong nhưng còn thiếu ${res.deficitCount} vị trí giám thị.`, 'warning');
    } else {
      notify(`Đã phân công tự động ${res.assignments.length} lượt coi thi.`);
    }
  };

  const handleExportWord = async () => {
    const blob = await generateProctorDocxBlob(activeExam, proctorAssignments, schedules, rooms, teachers);
    saveAs(blob, `Phan_Cong_Giam_Thi_${activeExam.academicYear}.docx`);
    notify('Đã xuất file Word phân công giám thị.');
  };

  const filteredAssignments = proctorAssignments.filter(
    (a) => !filterScheduleId || a.scheduleId === filterScheduleId
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Phân công giám thị</h1>
          <p className="text-sm text-[#526764]">
            {teachers.length} giáo viên · {proctorAssignments.length} lượt phân công · Xung đột:{' '}
            <strong className={conflicts.length > 0 ? 'text-[#dc2626]' : 'text-[#137368]'}>{conflicts.length}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#e8efed] p-1">
            <button onClick={() => setTab('assign')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'assign' ? 'bg-white shadow-sm' : 'text-[#526764]'}`}>
              Bảng phân công
            </button>
            <button onClick={() => setTab('teachers')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'teachers' ? 'bg-white shadow-sm' : 'text-[#526764]'}`}>
              Giáo viên ({teachers.length})
            </button>
          </div>
          {proctorAssignments.length > 0 && (
            <>
              <button onClick={() => exportProctorExcel(proctorAssignments, schedules, rooms, teachers)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-xs font-medium">
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
              <button onClick={() => void handleExportWord()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-xs font-medium">
                <Download className="w-3.5 h-3.5" /> Word
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'assign' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#dce4e2] bg-white p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="text-xs text-[#526764]">GT / phòng</label>
              <input type="number" min={1} max={4} value={proctorsPerRoom} onChange={(e) => setProctorsPerRoom(Math.max(1, Number(e.target.value) || 2))} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label className="text-xs text-[#526764]">Giám sát hành lang</label>
              <input type="number" min={0} max={10} value={corridorCount} onChange={(e) => setCorridorCount(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label className="text-xs text-[#526764]">Cán bộ dự phòng</label>
              <input type="number" min={0} max={10} value={reserveCount} onChange={(e) => setReserveCount(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm font-mono tabular-nums" />
            </div>
            <div className="col-span-2 flex flex-wrap gap-3 text-xs pb-1.5">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={avoidTeachingClass} onChange={(e) => setAvoidTeachingClass(e.target.checked)} className="accent-[#0f5c54]" />
                Tránh lớp đang dạy
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={avoidTeachingSubject} onChange={(e) => setAvoidTeachingSubject(e.target.checked)} className="accent-[#0f5c54]" />
                Tránh môn đang dạy
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={avoidRepeatPairs} onChange={(e) => setAvoidRepeatPairs(e.target.checked)} className="accent-[#0f5c54]" />
                Hạn chế lặp cặp
              </label>
            </div>
            <button onClick={() => void handleAutoAssign()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0f5c54] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46]">
              <ShieldCheck className="w-4 h-4" /> Phân công
            </button>
          </div>

          {(deficitCount > 0 || warnings.length > 0) && (
            <div className="rounded-xl border border-[#e8d59e] bg-[#fef6e0] p-4 text-xs text-[#7c4d03] space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                {deficitCount > 0 ? `Thiếu ${deficitCount} vị trí giám thị.` : 'Lưu ý phân công:'}
              </div>
              {warnings.slice(0, 6).map((w, i) => <div key={i}>• {w}</div>)}
            </div>
          )}

          <div className="flex items-center gap-2">
            <select
              value={filterScheduleId}
              onChange={(e) => setFilterScheduleId(e.target.value)}
              className="rounded-lg border border-[#dce4e2] bg-white px-3 py-1.5 text-sm"
            >
              <option value="">Tất cả ca thi</option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.date} · {s.period} · {s.subjectName}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-[#dce4e2] bg-white overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[700px]">
              <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
                <tr>
                  <th className="py-2.5 px-3">Ngày / Buổi</th>
                  <th className="py-2.5 px-3">Môn thi</th>
                  <th className="py-2.5 px-3">Phòng</th>
                  <th className="py-2.5 px-3">Vai trò</th>
                  <th className="py-2.5 px-3">Giám thị</th>
                  <th className="py-2.5 px-3">Tổ chuyên môn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2f1]">
                {filteredAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#526764]">
                      Chưa có phân công. Nhấn <strong>Phân công</strong> để thuật toán tự động xếp giám thị.
                    </td>
                  </tr>
                ) : (
                  filteredAssignments.slice(0, 200).map((a) => {
                    const s = schedMap.get(a.scheduleId);
                    const r = roomMap.get(a.roomId);
                    const t = teacherMap.get(a.teacherId);
                    return (
                      <tr key={a.id} className="hover:bg-[#f8fbfa]">
                        <td className="py-2 px-3 text-xs font-mono">{s?.date} · {s?.period}</td>
                        <td className="py-2 px-3 font-medium">{s?.subjectName}</td>
                        <td className="py-2 px-3 font-mono font-semibold text-[#0f5c54]">{r?.code || 'Hành lang / Chung'}</td>
                        <td className="py-2 px-3 text-xs">{a.role}</td>
                        <td className="py-2 px-3">
                          <select
                            value={a.teacherId}
                            onChange={(e) => {
                              void db.proctorAssignments.update(a.id, { teacherId: e.target.value }).then(() => refreshAll());
                            }}
                            className="rounded border border-[#dce4e2] bg-white px-2 py-1 text-xs"
                          >
                            {teachers.map((tc) => (
                              <option key={tc.id} value={tc.id}>{tc.fullName} ({tc.teacherCode})</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3 text-xs text-[#526764]">{t?.department}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setAddOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white">
              <Plus className="w-4 h-4" /> Thêm giáo viên
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium cursor-pointer hover:bg-[#f4f7f6]">
              <Upload className="w-4 h-4 text-[#526764]" />
              <span>Nhập từ Excel</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void handleImportTeachers(e)} className="hidden" />
            </label>
          </div>
          <div className="rounded-xl border border-[#dce4e2] bg-white overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[700px]">
              <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
                <tr>
                  <th className="py-2.5 px-3">Mã GV</th>
                  <th className="py-2.5 px-3">Họ tên</th>
                  <th className="py-2.5 px-3">Tổ CM</th>
                  <th className="py-2.5 px-3">Môn dạy</th>
                  <th className="py-2.5 px-3">Lớp dạy</th>
                  <th className="py-2.5 px-3">Số buổi đã xếp</th>
                  <th className="py-2.5 px-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2f1]">
                {teachers.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 px-3 font-mono text-xs font-semibold">{t.teacherCode}</td>
                    <td className="py-2 px-3 font-medium">{t.fullName}</td>
                    <td className="py-2 px-3 text-xs text-[#526764]">{t.department}</td>
                    <td className="py-2 px-3 text-xs">{t.subjects.join(', ')}</td>
                    <td className="py-2 px-3 text-xs">{t.teachingClasses.join(', ')}</td>
                    <td className="py-2 px-3 font-mono text-xs tabular-nums">{loadByTeacher[t.id] ?? 0}/{t.maxSessions}</td>
                    <td className="py-2 px-3">
                      <button
                        onClick={async () => {
                          if (await confirm({ title: `Xóa ${t.fullName}?`, message: 'Giáo viên sẽ bị xóa khỏi kỳ thi này.', danger: true })) {
                            await db.teachers.delete(t.id);
                            await refreshAll();
                          }
                        }}
                        className="text-[#b91c1c] p-1"
                        aria-label="Xóa giáo viên"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {addOpen && (
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/45 p-4">
          <form onSubmit={(e) => void handleAddTeacher(e)} className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl border border-[#dce4e2] space-y-3">
            <h2 className="text-base font-bold">Thêm giáo viên coi thi</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-[#526764]">Họ tên *</label>
                <input required value={teacherForm.fullName} onChange={(e) => setTeacherForm({ ...teacherForm, fullName: e.target.value })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Mã GV</label>
                <input value={teacherForm.teacherCode} onChange={(e) => setTeacherForm({ ...teacherForm, teacherCode: e.target.value })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Tổ chuyên môn</label>
                <input value={teacherForm.department} onChange={(e) => setTeacherForm({ ...teacherForm, department: e.target.value })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Môn dạy</label>
                <input value={teacherForm.subjects} onChange={(e) => setTeacherForm({ ...teacherForm, subjects: e.target.value })} placeholder="Toán, Tin" className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Lớp đang dạy</label>
                <input value={teacherForm.teachingClasses} onChange={(e) => setTeacherForm({ ...teacherForm, teachingClasses: e.target.value })} placeholder="10A1, 10A2" className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border border-[#dce4e2] px-4 py-2 text-sm">Hủy</button>
              <button type="submit" className="rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white">Thêm</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
