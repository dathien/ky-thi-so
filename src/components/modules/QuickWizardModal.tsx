import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Printer, Upload, X, Zap } from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import { addAuditLog, createId, db } from '../../db/database';
import {
  convertPreviewToStudents,
  parseExcelFiles,
  parsePastedText,
  buildStudentsExcelBlob,
  downloadStudentSampleExcel,
} from '../../services/excelService';
import { generateCandidateNumbers } from '../../core/numbering';
import { allocateRooms, type AllocationResult } from '../../core/roomAllocation';
import type { AllocationMode, AllocationScope, Exam, Student } from '../../types/exam';
import { formatNumberVN } from '../../core/vietnamese';

export const QuickWizardModal: React.FC = () => {
  const {
    quickWizardOpen,
    setQuickWizardOpen,
    activeExam,
    students,
    refreshAll,
    notify,
    confirm,
    setActiveSection,
  } = useExamContext();

  const [schoolName, setSchoolName] = useState(activeExam?.schoolName ?? '');
  const [examName, setExamName] = useState(activeExam?.name ?? 'Kỳ kiểm tra học kỳ');
  const [academicYear, setAcademicYear] = useState(activeExam?.academicYear ?? '2026-2027');
  const [capacity, setCapacity] = useState(24);
  const [scope, setScope] = useState<AllocationScope>('global');
  const [mode, setMode] = useState<AllocationMode>('balanced');
  const [roomPrefix, setRoomPrefix] = useState('P');
  const [autoSBD, setAutoSBD] = useState(true);
  const [sbdDigits, setSbdDigits] = useState(4);
  const [sbdPrefix, setSbdPrefix] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [localStudents, setLocalStudents] = useState<Student[] | null>(null);
  const [previewResult, setPreviewResult] = useState<AllocationResult | null>(null);
  const [busy, setBusy] = useState(false);

  const workingStudents = localStudents ?? students;

  const tempExamId = activeExam?.id ?? 'temp_exam';

  const summaryStats = useMemo(() => {
    const total = workingStudents.filter((s) => s.eligible !== false).length;
    const roomsCount = previewResult?.rooms.length ?? (total > 0 ? Math.ceil(total / Math.max(1, capacity)) : 0);
    const totalCap = roomsCount * Math.max(1, capacity);
    const emptySeats = Math.max(0, totalCap - total);
    return { total, roomsCount, emptySeats };
  }, [workingStudents, previewResult, capacity]);

  if (!quickWizardOpen) return null;

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setBusy(true);
    try {
      const previews = await parseExcelFiles(files);
      const imported: Student[] = [];
      for (const p of previews) {
        imported.push(...convertPreviewToStudents(p, tempExamId, p.inferredClassFromName, p.sheetName));
      }
      if (imported.length === 0) {
        notify('Không đọc được dòng học sinh hợp lệ từ file đã chọn.', 'warning');
      } else {
        setLocalStudents(imported);
        setPreviewResult(null);
        notify(`Đã nạp ${imported.length} học sinh từ ${previews.length} trang tính.`);
      }
    } catch {
      notify('Lỗi đọc file Excel/CSV. Vui lòng kiểm tra định dạng tệp.', 'error');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleParsePaste = () => {
    const p = parsePastedText(pastedText);
    if (!p) {
      notify('Vui lòng dán dữ liệu bảng từ Excel trước.', 'warning');
      return;
    }
    const list = convertPreviewToStudents(p, tempExamId, '', 'Dán nhanh');
    if (list.length === 0) {
      notify('Chưa nhận diện được cột Họ tên. Vui lòng kiểm tra dòng tiêu đề.', 'warning');
      return;
    }
    setLocalStudents(list);
    setPreviewResult(null);
    notify(`Đã nhận ${list.length} học sinh từ dữ liệu dán.`);
  };

  const runPreviewAllocation = () => {
    if (workingStudents.length === 0) {
      notify('Chưa có học sinh để chia phòng. Hãy tải Excel hoặc dán danh sách.', 'warning');
      return;
    }
    let list = [...workingStudents];
    if (autoSBD && !activeExam?.sbdLocked) {
      const numRes = generateCandidateNumbers(list, {
        mode: scope === 'byGrade' ? 'byGrade' : 'global',
        startNumber: 1,
        minDigits: sbdDigits,
        prefix: sbdPrefix,
        suffix: '',
        gradePrefixes: {},
        gradeStarts: {},
        sortMode: 'vietnameseName',
        seed: 2026,
        preserveExisting: false,
      });
      const map = new Map(numRes.assignments.map((a) => [a.studentId, a.newSBD]));
      list = list.map((s) => ({ ...s, candidateNumber: map.get(s.id) ?? s.candidateNumber }));
      setLocalStudents(list);
    }

    const res = allocateRooms(tempExamId, list, [], {
      scope,
      mode,
      capacityPerRoom: Math.max(1, capacity),
      roomCountOverride: null,
      useExistingRoomCapacities: false,
      roomPrefix: roomPrefix || 'P',
      startRoomNumber: 1,
      roomDigits: 2,
      building: 'Dãy A',
      floor: 'Tầng 1',
      separatedGroups: [],
      sortWithinRoom: 'vietnameseName',
    });
    setPreviewResult(res);
    if (!res.invariants.valid) {
      notify(res.invariants.errors[0] || 'Có lỗi ràng buộc khi chia phòng.', 'warning');
    } else {
      notify(`Chia thử thành công: ${res.rooms.length} phòng cho ${res.invariants.totalAssigned} học sinh.`);
    }
  };

  const handleConfirmSave = async () => {
    if (!previewResult || !previewResult.invariants.valid) {
      notify('Vui lòng nhấn Chia phòng và đảm bảo kết quả hợp lệ trước khi lưu.', 'warning');
      return;
    }
    if (activeExam?.roomsConfirmed) {
      const ok = await confirm({
        title: 'Ghi đè kết quả đã xác nhận?',
        message: 'Kỳ thi hiện tại đã xác nhận phòng thi trước đó. Bạn có chắc chắn muốn thay thế bằng phương án mới?',
        confirmLabel: 'Xác nhận ghi đè',
        danger: true,
      });
      if (!ok) return;
    }

    setBusy(true);
    try {
      const now = new Date().toISOString();
      const targetExamId = activeExam?.id ?? createId('exam');
      const finalExam: Exam = activeExam
        ? {
            ...activeExam,
            roomsConfirmed: true,
            updatedAt: now,
          }
        : {
            id: targetExamId,
            schoolName: schoolName.trim() || 'Trường học',
            governingBody: '',
            name: examName.trim() || 'Kỳ kiểm tra',
            academicYear: academicYear.trim() || '2026-2027',
            semester: 'Học kỳ I',
            level: 'THPT',
            grades: Array.from(new Set(workingStudents.map((s) => s.grade).filter(Boolean))),
            startDate: '',
            endDate: '',
            location: 'Cơ sở chính',
            coordinator: '',
            notes: '',
            status: 'active',
            sbdLocked: false,
            roomsConfirmed: true,
            roomsLocked: false,
            scoresLocked: false,
            isDemoData: false,
            passThreshold: 5,
            maxScore: 10,
            customAttendanceStatuses: [],
            createdAt: now,
            updatedAt: now,
          };

      const finalRooms = previewResult.rooms.map((r) => ({ ...r, examId: targetExamId }));
      const finalStudents = workingStudents.map((s) => ({
        ...s,
        examId: targetExamId,
        roomId: previewResult.studentRoomMap[s.id] ?? '',
        updatedAt: now,
      }));

      await db.transaction('rw', [db.exams, db.students, db.rooms, db.seatingConfigs], async () => {
        await db.exams.put(finalExam);
        await db.students.where('examId').equals(targetExamId).delete();
        await db.rooms.where('examId').equals(targetExamId).delete();
        await db.seatingConfigs.where('examId').equals(targetExamId).delete();
        await db.rooms.bulkPut(finalRooms);
        await db.students.bulkPut(finalStudents);
      });
      await addAuditLog(
        targetExamId,
        'QUICK_ALLOCATE',
        `Chia phòng nhanh: ${finalStudents.length} HS vào ${finalRooms.length} phòng.`
      );
      await refreshAll(targetExamId);
      setQuickWizardOpen(false);
      setActiveSection('roomMap');
      notify(`Đã xác nhận ${finalRooms.length} phòng thi cho ${finalStudents.length} học sinh.`);
    } catch {
      notify('Lỗi lưu kết quả vào bộ nhớ thiết bị.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickExportExcel = () => {
    if (!previewResult) return;
    const examMeta: Exam = activeExam ?? {
      id: tempExamId,
      schoolName: schoolName || 'Trường học',
      governingBody: '',
      name: examName || 'Kỳ thi',
      academicYear,
      semester: '',
      level: 'THPT',
      grades: [],
      startDate: '',
      endDate: '',
      location: '',
      coordinator: '',
      notes: '',
      status: 'active',
      sbdLocked: false,
      roomsConfirmed: false,
      roomsLocked: false,
      scoresLocked: false,
      isDemoData: false,
      passThreshold: 5,
      maxScore: 10,
      customAttendanceStatuses: [],
      createdAt: '',
      updatedAt: '',
    };
    const mappedStudents = workingStudents.map((s) => ({
      ...s,
      roomId: previewResult.studentRoomMap[s.id] ?? '',
    }));
    const blob = buildStudentsExcelBlob(examMeta, mappedStudents, previewResult.rooms, 'byRoom');
    saveAs(blob, 'Ket_Qua_Chia_Phong_Nhanh.xlsx');
    notify('Đã xuất file Excel theo từng phòng.');
  };

  return (
    <div className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-2 sm:p-4">
      <div className="w-full max-w-[1200px] max-h-[94vh] flex flex-col rounded-xl bg-white border border-[#dce4e2] shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#dce4e2] bg-[#f8fbfa]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Zap className="w-5 h-5 text-[#0f5c54] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[#142422] truncate">
              CHIA PHÒNG THI NHANH
            </h2>
          </div>
          <button
            onClick={() => setQuickWizardOpen(false)}
            className="p-1.5 rounded-lg text-[#526764] hover:bg-[#e6eeec]"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 divide-x divide-[#dce4e2] border-b border-[#dce4e2] bg-white">
          <div className="px-4 py-2.5 text-center">
            <div className="text-xs text-[#526764]">Học sinh</div>
            <div className="font-mono text-lg sm:text-xl font-bold text-[#142422] tabular-nums">
              {formatNumberVN(summaryStats.total)}
            </div>
          </div>
          <div className="px-4 py-2.5 text-center">
            <div className="text-xs text-[#526764]">Số phòng</div>
            <div className="font-mono text-lg sm:text-xl font-bold text-[#0f5c54] tabular-nums">
              {formatNumberVN(summaryStats.roomsCount)}
            </div>
          </div>
          <div className="px-4 py-2.5 text-center">
            <div className="text-xs text-[#526764]">Chỗ trống</div>
            <div className="font-mono text-lg sm:text-xl font-bold text-[#c98208] tabular-nums">
              {formatNumberVN(summaryStats.emptySeats)}
            </div>
          </div>
        </div>

        {/* Responsive Split Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#dce4e2]">
          {/* Left: Input & Settings */}
          <div className="lg:col-span-5 p-5 space-y-4">
            {!activeExam && (
              <div className="space-y-2.5 pb-4 border-b border-[#edf2f1]">
                <h3 className="text-sm font-semibold text-[#142422]">1. Thông tin kỳ thi</h3>
                <input
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Tên trường"
                  className="w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={examName}
                    onChange={(e) => setExamName(e.target.value)}
                    placeholder="Tên kỳ thi"
                    className="w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                  />
                  <input
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    placeholder="Năm học"
                    className="w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#142422]">
                  {activeExam ? '1. Danh sách học sinh' : '2. Danh sách học sinh'}
                </h3>
                <button
                  onClick={downloadStudentSampleExcel}
                  className="text-xs font-medium text-[#0f5c54] hover:underline"
                >
                  Tải file mẫu
                </button>
              </div>
              <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#0f5c54]/50 bg-[#eef8f6] px-4 py-3 text-sm font-medium text-[#0f5c54] cursor-pointer hover:bg-[#d9f0ec]">
                <Upload className="w-4 h-4" />
                <span>Chọn file Excel / CSV (nhiều file)</span>
                <input
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleUploadFiles(e)}
                  className="hidden"
                />
              </label>
              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                rows={3}
                placeholder="Hoặc dán trực tiếp bảng từ Excel (kèm dòng tiêu đề Họ và tên, Lớp...)"
                className="w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-xs"
              />
              {pastedText.trim() && (
                <button
                  onClick={handleParsePaste}
                  className="text-xs font-semibold text-[#0f5c54] hover:underline"
                >
                  Đọc dữ liệu đã dán
                </button>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-[#edf2f1]">
              <h3 className="text-sm font-semibold text-[#142422]">
                {activeExam ? '2. Thiết lập chia phòng' : '3. Thiết lập chia phòng'}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#526764]">Số HS tối đa / phòng</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={capacity}
                    onChange={(e) => setCapacity(Math.max(1, Number(e.target.value) || 24))}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#526764]">Tiền tố phòng</label>
                  <input
                    value={roomPrefix}
                    onChange={(e) => setRoomPrefix(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#526764]">Phạm vi chia</label>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as AllocationScope)}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm bg-white"
                  >
                    <option value="global">Gộp toàn trường</option>
                    <option value="byGrade">Riêng từng khối</option>
                    <option value="byClass">Riêng từng lớp</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-[#526764]">Chế độ phân bổ</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as AllocationMode)}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm bg-white"
                  >
                    <option value="balanced">Cân bằng sĩ số</option>
                    <option value="mixClass">Trộn lớp</option>
                    <option value="fill">Xếp đầy từng phòng</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-[#243836]">
                <input
                  type="checkbox"
                  checked={autoSBD}
                  onChange={(e) => setAutoSBD(e.target.checked)}
                  className="accent-[#0f5c54]"
                />
                Tự động đánh số báo danh (tên Việt A–Z)
              </label>
              {autoSBD && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-[#526764]">Tiền tố SBD</label>
                    <input
                      value={sbdPrefix}
                      onChange={(e) => setSbdPrefix(e.target.value)}
                      placeholder="VD: A hoặc 26"
                      className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#526764]">Số chữ số</label>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      value={sbdDigits}
                      onChange={(e) => setSbdDigits(Math.max(2, Number(e.target.value) || 4))}
                      className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Visual Room Preview */}
          <div className="lg:col-span-7 p-5 bg-[#f8fbfa] flex flex-col">
            <h3 className="text-sm font-semibold text-[#142422]">Xem trước kết quả chia phòng</h3>
            {!previewResult ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12 text-[#526764]">
                <p className="text-sm max-w-sm">
                  Nhấn <strong>Chia phòng</strong> ở thanh dưới để thuật toán tính toán phương án cân bằng ngay lập tức.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                <div className="space-y-1">
                  {previewResult.summary.map((sum) => (
                    <div
                      key={sum.groupName}
                      className="rounded-lg border border-[#cce6e1] bg-[#eef8f6] px-3.5 py-2 text-xs text-[#0c4d46] flex flex-wrap justify-between gap-2"
                    >
                      <span className="font-semibold">{sum.groupName}: {sum.studentCount} HS → {sum.roomCount} phòng</span>
                      <span className="font-mono tabular-nums">{sum.distribution}</span>
                    </div>
                  ))}
                </div>

                {previewResult.invariants.errors.length > 0 && (
                  <div className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-xs text-[#991b1b] space-y-1">
                    {previewResult.invariants.errors.map((err, i) => (
                      <div key={i}>{err}</div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {previewResult.rooms.map((room) => {
                    const count = Object.values(previewResult.studentRoomMap).filter(
                      (rid) => rid === room.id
                    ).length;
                    const free = room.capacity - count;
                    const tone =
                      count > room.capacity
                        ? 'border-[#dc2626] bg-[#fef2f2]'
                        : free > room.capacity * 0.4
                        ? 'border-[#c98208] bg-[#fef6e0]'
                        : 'border-[#0f5c54]/40 bg-white';
                    return (
                      <div key={room.id} className={`rounded-lg border p-2.5 ${tone}`}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-sm text-[#142422]">{room.code}</span>
                          <span className="font-mono text-xs text-[#0f5c54] tabular-nums">
                            {count}/{room.capacity}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-[#526764] truncate">
                          {room.gradeGroup} · Trống {free}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-[#dce4e2] bg-white">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={runPreviewAllocation}
              disabled={busy}
              className="rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46] whitespace-nowrap"
            >
              {previewResult ? 'Chia lại' : 'Chia phòng'}
            </button>
            {previewResult && (
              <>
                <button
                  onClick={handleQuickExportExcel}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] px-3.5 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  Xuất Excel
                </button>
                <button
                  onClick={() => {
                    void handleConfirmSave();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#137368] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0f5c54] whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Xác nhận & lưu
                </button>
              </>
            )}
          </div>
          {previewResult && (
            <button
              onClick={() => {
                setQuickWizardOpen(false);
                setActiveSection('printExport');
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0f5c54] hover:underline whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              In hồ sơ nâng cao
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
