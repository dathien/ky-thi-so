import React, { useState } from 'react';
import {
  Archive,
  Copy,
  Database,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';
import { addAuditLog, createId, db, deleteExamCascade } from '../../db/database';
import { createDemoExamWithData } from '../../core/sampleData';
import {
  EDUCATION_LEVEL_LABELS,
  type EducationLevel,
  type Exam,
} from '../../types/exam';

const emptyForm = {
  schoolName: '',
  governingBody: '',
  name: '',
  academicYear: '2026-2027',
  semester: 'Học kỳ I',
  level: 'THPT' as EducationLevel,
  gradesText: '10, 11, 12',
  startDate: '',
  endDate: '',
  location: 'Cơ sở chính',
  coordinator: '',
  notes: '',
};

export const ExamsManagerView: React.FC = () => {
  const { exams, activeExamId, selectExam, refreshAll, confirm, notify, settings } = useExamContext();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    ...emptyForm,
    schoolName: settings.defaultSchoolName,
    governingBody: settings.defaultGoverningBody,
  });
  const [reuseFromExamId, setReuseFromExamId] = useState('');
  const [reuseStudents, setReuseStudents] = useState(false);
  const [reuseRooms, setReuseRooms] = useState(false);
  const [reuseTeachers, setReuseTeachers] = useState(false);
  const [filterArchived, setFilterArchived] = useState<'active' | 'archived'>('active');

  const visibleExams = exams.filter((e) =>
    filterArchived === 'archived' ? e.status === 'archived' : e.status !== 'archived'
  );

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      schoolName: settings.defaultSchoolName,
      governingBody: settings.defaultGoverningBody,
    });
    setReuseFromExamId('');
    setReuseStudents(false);
    setReuseRooms(false);
    setReuseTeachers(false);
    setShowForm(true);
  };

  const openEdit = (ex: Exam) => {
    setEditingId(ex.id);
    setForm({
      schoolName: ex.schoolName,
      governingBody: ex.governingBody,
      name: ex.name,
      academicYear: ex.academicYear,
      semester: ex.semester,
      level: ex.level,
      gradesText: ex.grades.join(', '),
      startDate: ex.startDate,
      endDate: ex.endDate,
      location: ex.location,
      coordinator: ex.coordinator,
      notes: ex.notes,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify('Vui lòng nhập tên kỳ thi.', 'warning');
      return;
    }
    const now = new Date().toISOString();
    const grades = form.gradesText
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingId) {
      const existing = exams.find((x) => x.id === editingId);
      if (!existing) return;
      await db.exams.put({
        ...existing,
        schoolName: form.schoolName.trim(),
        governingBody: form.governingBody.trim(),
        name: form.name.trim(),
        academicYear: form.academicYear.trim(),
        semester: form.semester.trim(),
        level: form.level,
        grades,
        startDate: form.startDate,
        endDate: form.endDate,
        location: form.location.trim(),
        coordinator: form.coordinator.trim(),
        notes: form.notes.trim(),
        updatedAt: now,
      });
      await addAuditLog(editingId, 'UPDATE_EXAM', 'Cập nhật thông tin kỳ thi.');
      notify('Đã cập nhật thông tin kỳ thi.');
      setShowForm(false);
      await refreshAll(editingId);
      return;
    }

    const newId = createId('exam');
    const exam: Exam = {
      id: newId,
      schoolName: form.schoolName.trim(),
      governingBody: form.governingBody.trim(),
      name: form.name.trim(),
      academicYear: form.academicYear.trim(),
      semester: form.semester.trim(),
      level: form.level,
      grades,
      startDate: form.startDate,
      endDate: form.endDate,
      location: form.location.trim(),
      coordinator: form.coordinator.trim(),
      notes: form.notes.trim(),
      status: 'active',
      sbdLocked: false,
      roomsConfirmed: false,
      roomsLocked: false,
      scoresLocked: false,
      isDemoData: false,
      passThreshold: 5,
      maxScore: 10,
      customAttendanceStatuses: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.exams.put(exam);

    if (reuseFromExamId) {
      if (reuseStudents) {
        const prev = await db.students.where('examId').equals(reuseFromExamId).toArray();
        await db.students.bulkPut(
          prev.map((s) => ({
            ...s,
            id: createId('stu'),
            examId: newId,
            candidateNumber: '',
            roomId: '',
            seatNumber: null,
            examCode: '',
            isDemo: false,
            createdAt: now,
            updatedAt: now,
          }))
        );
      }
      if (reuseRooms) {
        const prev = await db.rooms.where('examId').equals(reuseFromExamId).toArray();
        await db.rooms.bulkPut(prev.map((r) => ({ ...r, id: createId('room'), examId: newId, locked: false })));
      }
      if (reuseTeachers) {
        const prev = await db.teachers.where('examId').equals(reuseFromExamId).toArray();
        await db.teachers.bulkPut(prev.map((t) => ({ ...t, id: createId('gv'), examId: newId })));
      }
    }

    await addAuditLog(newId, 'CREATE_EXAM', 'Tạo kỳ thi mới.');
    notify('Đã tạo kỳ thi mới.');
    setShowForm(false);
    await refreshAll(newId);
  };

  const handleDuplicate = async (ex: Exam) => {
    const newId = createId('exam');
    const now = new Date().toISOString();
    await db.exams.put({
      ...ex,
      id: newId,
      name: `${ex.name} (Bản sao)`,
      status: 'active',
      sbdLocked: false,
      roomsConfirmed: false,
      roomsLocked: false,
      scoresLocked: false,
      createdAt: now,
      updatedAt: now,
    });
    const [prevRooms, prevStudents, prevTeachers] = await Promise.all([
      db.rooms.where('examId').equals(ex.id).toArray(),
      db.students.where('examId').equals(ex.id).toArray(),
      db.teachers.where('examId').equals(ex.id).toArray(),
    ]);
    const roomIdMap = new Map<string, string>();
    const newRooms = prevRooms.map((r) => {
      const rid = createId('room');
      roomIdMap.set(r.id, rid);
      return { ...r, id: rid, examId: newId, locked: false };
    });
    const newStudents = prevStudents.map((s) => ({
      ...s,
      id: createId('stu'),
      examId: newId,
      roomId: roomIdMap.get(s.roomId) ?? '',
      createdAt: now,
      updatedAt: now,
    }));
    const newTeachers = prevTeachers.map((t) => ({ ...t, id: createId('gv'), examId: newId }));
    await db.transaction('rw', [db.rooms, db.students, db.teachers], async () => {
      if (newRooms.length) await db.rooms.bulkPut(newRooms);
      if (newStudents.length) await db.students.bulkPut(newStudents);
      if (newTeachers.length) await db.teachers.bulkPut(newTeachers);
    });
    notify('Đã nhân bản kỳ thi.');
    await refreshAll(newId);
  };

  const handleArchiveToggle = async (ex: Exam) => {
    const nextStatus = ex.status === 'archived' ? 'active' : 'archived';
    await db.exams.update(ex.id, { status: nextStatus, updatedAt: new Date().toISOString() });
    notify(nextStatus === 'archived' ? 'Đã lưu trữ kỳ thi.' : 'Đã khôi phục kỳ thi.');
    await refreshAll();
  };

  const handleDelete = async (ex: Exam) => {
    const ok = await confirm({
      title: 'Xóa kỳ thi vĩnh viễn?',
      message: `Toàn bộ học sinh, phòng thi, lịch thi, giám thị và điểm thi của "${ex.name}" sẽ bị xóa khỏi thiết bị.`,
      confirmLabel: 'Xóa vĩnh viễn',
      danger: true,
    });
    if (!ok) return;
    await deleteExamCascade(ex.id);
    notify('Đã xóa kỳ thi.');
    await refreshAll(activeExamId === ex.id ? null : activeExamId);
  };

  const handleCreateDemo = async () => {
    const id = await createDemoExamWithData();
    await refreshAll(id);
    notify('Đã tạo kỳ thi minh họa 866 học sinh.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Quản lý kỳ thi</h1>
          <p className="text-sm text-[#526764]">
            Tạo và chuyển đổi giữa nhiều kỳ thi độc lập. Dữ liệu từng kỳ thi được cô lập hoàn toàn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void handleCreateDemo()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap"
          >
            <Database className="w-4 h-4 text-[#526764]" />
            Tạo dữ liệu mẫu (866 HS)
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tạo kỳ thi mới
          </button>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="inline-flex items-center gap-1 rounded-lg bg-[#e8efed] p-1">
        <button
          onClick={() => setFilterArchived('active')}
          className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
            filterArchived === 'active' ? 'bg-white text-[#142422] shadow-sm' : 'text-[#526764]'
          }`}
        >
          Đang quản lý ({exams.filter((e) => e.status !== 'archived').length})
        </button>
        <button
          onClick={() => setFilterArchived('archived')}
          className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
            filterArchived === 'archived' ? 'bg-white text-[#142422] shadow-sm' : 'text-[#526764]'
          }`}
        >
          Đã lưu trữ ({exams.filter((e) => e.status === 'archived').length})
        </button>
      </div>

      {/* Exams list */}
      {visibleExams.length === 0 ? (
        <div className="rounded-xl border border-[#dce4e2] bg-white p-10 text-center text-sm text-[#526764]">
          {filterArchived === 'archived'
            ? 'Chưa có kỳ thi nào được lưu trữ.'
            : 'Chưa có kỳ thi nào. Nhấn "Tạo kỳ thi mới" để bắt đầu.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleExams.map((ex) => {
            const isCurrent = ex.id === activeExamId;
            return (
              <div
                key={ex.id}
                className={`rounded-xl border bg-white p-5 transition-colors ${
                  isCurrent ? 'border-[#0f5c54] ring-1 ring-[#0f5c54]/20' : 'border-[#dce4e2]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-[#526764]">
                      {EDUCATION_LEVEL_LABELS[ex.level]} · {ex.academicYear}
                      {ex.semester ? ` · ${ex.semester}` : ''}
                      {ex.isDemoData ? ' · Dữ liệu minh họa' : ''}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-[#142422] truncate">{ex.name}</h3>
                    <div className="text-sm text-[#526764] truncate">{ex.schoolName || 'Chưa đặt tên trường'}</div>
                  </div>
                  {isCurrent && (
                    <span className="text-xs font-semibold text-[#0f5c54] whitespace-nowrap">
                      Đang chọn
                    </span>
                  )}
                </div>

                <div className="mt-3 text-xs text-[#647a77] space-y-0.5">
                  <div>Khối: {ex.grades.length ? ex.grades.join(', ') : 'Chưa thiết lập'} · Địa điểm: {ex.location || '—'}</div>
                  <div>
                    Thời gian: {ex.startDate || '—'} {ex.endDate ? `đến ${ex.endDate}` : ''}
                    {ex.coordinator ? ` · Phụ trách: ${ex.coordinator}` : ''}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#edf2f1] flex flex-wrap items-center gap-2">
                  {!isCurrent && (
                    <button
                      onClick={() => selectExam(ex.id)}
                      className="rounded-lg bg-[#0f5c54] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c4d46]"
                    >
                      Làm việc
                    </button>
                  )}
                  <button
                    onClick={() => openEdit(ex)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-xs font-medium text-[#243836] hover:bg-[#f4f7f6]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Sửa
                  </button>
                  <button
                    onClick={() => void handleDuplicate(ex)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-xs font-medium text-[#243836] hover:bg-[#f4f7f6]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Nhân bản
                  </button>
                  <button
                    onClick={() => void handleArchiveToggle(ex)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-xs font-medium text-[#243836] hover:bg-[#f4f7f6]"
                  >
                    {ex.status === 'archived' ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                    {ex.status === 'archived' ? 'Khôi phục' : 'Lưu trữ'}
                  </button>
                  <button
                    onClick={() => void handleDelete(ex)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#fecaca] px-2.5 py-1.5 text-xs font-medium text-[#b91c1c] hover:bg-[#fef2f2] ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-2xl border border-[#dce4e2] space-y-4"
          >
            <h2 className="text-lg font-bold text-[#142422]">
              {editingId ? 'Chỉnh sửa thông tin kỳ thi' : 'Tạo kỳ thi mới'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-[#526764]">Tên kỳ thi *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="VD: Kiểm tra cuối học kỳ I"
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Tên trường</label>
                <input
                  value={form.schoolName}
                  onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Đơn vị quản lý</label>
                <input
                  value={form.governingBody}
                  onChange={(e) => setForm({ ...form, governingBody: e.target.value })}
                  placeholder="Sở GD&ĐT / Phòng GD&ĐT"
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Năm học</label>
                <input
                  value={form.academicYear}
                  onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Học kỳ</label>
                <input
                  value={form.semester}
                  onChange={(e) => setForm({ ...form, semester: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Cấp học</label>
                <select
                  value={form.level}
                  onChange={(e) => setForm({ ...form, level: e.target.value as EducationLevel })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
                >
                  {Object.entries(EDUCATION_LEVEL_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Khối lớp (ngăn cách dấu phẩy)</label>
                <input
                  value={form.gradesText}
                  onChange={(e) => setForm({ ...form, gradesText: e.target.value })}
                  placeholder="10, 11, 12"
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Ngày bắt đầu</label>
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Ngày kết thúc</label>
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Địa điểm thi</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#526764]">Người phụ trách</label>
                <input
                  value={form.coordinator}
                  onChange={(e) => setForm({ ...form, coordinator: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-[#526764]">Ghi chú</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
            </div>

            {!editingId && exams.length > 0 && (
              <div className="rounded-lg border border-[#dce4e2] bg-[#f8fbfa] p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#142422]">
                  Tái sử dụng dữ liệu từ kỳ thi trước (tùy chọn)
                </div>
                <select
                  value={reuseFromExamId}
                  onChange={(e) => setReuseFromExamId(e.target.value)}
                  className="w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-1.5 text-sm"
                >
                  <option value="">Không tái sử dụng</option>
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.academicYear})
                    </option>
                  ))}
                </select>
                {reuseFromExamId && (
                  <div className="flex flex-wrap gap-4 pt-1 text-sm">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={reuseStudents}
                        onChange={(e) => setReuseStudents(e.target.checked)}
                        className="accent-[#0f5c54]"
                      />
                      Danh sách học sinh
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={reuseRooms}
                        onChange={(e) => setReuseRooms(e.target.checked)}
                        className="accent-[#0f5c54]"
                      />
                      Danh sách phòng
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={reuseTeachers}
                        onChange={(e) => setReuseTeachers(e.target.checked)}
                        className="accent-[#0f5c54]"
                      />
                      Danh sách giáo viên
                    </label>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-[#dce4e2] px-4 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6]"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0f5c54] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46]"
              >
                {editingId ? 'Lưu thay đổi' : 'Tạo kỳ thi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
