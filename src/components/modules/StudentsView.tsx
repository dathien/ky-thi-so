import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import { addAuditLog, createId, db } from '../../db/database';
import {
  buildStudentsExcelBlob,
  convertPreviewToStudents,
  downloadStudentSampleExcel,
  parseExcelFiles,
  parsePastedText,
  STUDENT_FIELD_LABELS,
  type ParsedSheetPreview,
  type StudentFieldKey,
} from '../../services/excelService';
import { validateStudents } from '../../core/validation';
import {
  compareByVietnameseFirstName,
  compareVietnamese,
  inferGradeFromClassName,
  normalizeDateString,
  normalizeVietnameseText,
  splitVietnameseName,
  stripVietnameseDiacritics,
} from '../../core/vietnamese';
import type { Student } from '../../types/exam';

export const StudentsView: React.FC = () => {
  const { activeExam, students, rooms, refreshAll, notify, confirm, setActiveSection } = useExamContext();

  const [search, setSearch] = useState('');
  const [filterGrade, setFilterGrade] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterGender, setFilterGender] = useState('');
  const [filterIssue, setFilterIssue] = useState<'all' | 'error' | 'warning'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkClass, setBulkClass] = useState('');
  const [undoSnapshot, setUndoSnapshot] = useState<Student[] | null>(null);

  // Import modal state
  const [importPreviews, setImportPreviews] = useState<ParsedSheetPreview[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [sheetClassOverrides, setSheetClassOverrides] = useState<Record<number, string>>({});
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // Manual add modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    studentCode: '',
    fullName: '',
    dob: '',
    gender: 'Nam' as 'Nam' | 'Nữ' | 'Khác',
    className: '',
    grade: '',
    subjects: '',
    notes: '',
  });

  // Inline edit state
  const [editingCell, setEditingCell] = useState<{ id: string; field: keyof Student; value: string } | null>(null);

  const validation = useMemo(() => validateStudents(students), [students]);

  const grades = useMemo(
    () => Array.from(new Set(students.map((s) => s.grade).filter(Boolean))).sort(compareVietnamese),
    [students]
  );
  const classes = useMemo(
    () =>
      Array.from(
        new Set(
          students
            .filter((s) => !filterGrade || s.grade === filterGrade)
            .map((s) => s.className)
            .filter(Boolean)
        )
      ).sort(compareVietnamese),
    [students, filterGrade]
  );

  const roomCodeMap = useMemo(() => new Map(rooms.map((r) => [r.id, r.code])), [rooms]);

  const filtered = useMemo(() => {
    const q = stripVietnameseDiacritics(search);
    return students
      .filter((s) => {
        if (filterGrade && s.grade !== filterGrade) return false;
        if (filterClass && s.className !== filterClass) return false;
        if (filterGender && s.gender !== filterGender) return false;
        if (filterIssue !== 'all') {
          const issues = validation.issuesByRow[s.id] ?? [];
          if (filterIssue === 'error' && !issues.some((i) => i.severity === 'error')) return false;
          if (filterIssue === 'warning' && !issues.some((i) => i.severity === 'warning')) return false;
        }
        if (q) {
          const hay = stripVietnameseDiacritics(
            `${s.fullName} ${s.studentCode} ${s.className} ${s.candidateNumber}`
          );
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => compareVietnamese(a.className, b.className) || compareByVietnameseFirstName(a, b));
  }, [students, filterGrade, filterClass, filterGender, filterIssue, search, validation]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center">
        <p className="text-sm text-[#526764]">Vui lòng tạo hoặc chọn một kỳ thi trước khi nhập danh sách học sinh.</p>
        <button
          onClick={() => setActiveSection('exams')}
          className="mt-4 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white"
        >
          Đến Quản lý kỳ thi
        </button>
      </div>
    );
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    try {
      const previews = await parseExcelFiles(files);
      if (previews.length === 0) {
        notify('Không tìm thấy dữ liệu trong các tệp đã chọn.', 'warning');
        return;
      }
      const overrides: Record<number, string> = {};
      previews.forEach((p, idx) => {
        overrides[idx] = p.inferredClassFromName;
      });
      setSheetClassOverrides(overrides);
      setImportPreviews(previews);
      setActiveSheetIdx(0);
    } catch {
      notify('Không thể đọc file Excel/CSV. Vui lòng kiểm tra định dạng.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmPaste = () => {
    const p = parsePastedText(pasteText);
    if (!p) {
      notify('Dữ liệu dán trống hoặc không hợp lệ.', 'warning');
      return;
    }
    setSheetClassOverrides({ 0: '' });
    setImportPreviews([p]);
    setActiveSheetIdx(0);
    setPasteModalOpen(false);
    setPasteText('');
  };

  const handleConfirmImport = async () => {
    const imported: Student[] = [];
    for (let i = 0; i < importPreviews.length; i++) {
      const p = importPreviews[i];
      const hasNameCol =
        p.columnMappings.includes('fullName') ||
        p.columnMappings.includes('firstName') ||
        p.columnMappings.includes('lastNameMiddle');
      if (!hasNameCol) {
        notify(`Trang "${p.sheetName}" chưa được ánh xạ cột Họ và tên.`, 'warning');
        return;
      }
      const overrideClass = sheetClassOverrides[i] ?? '';
      imported.push(...convertPreviewToStudents(p, activeExam.id, overrideClass, p.sheetName || p.fileName));
    }

    if (imported.length === 0) {
      notify('Không có dòng học sinh hợp lệ nào để nhập.', 'warning');
      return;
    }

    setUndoSnapshot(students);
    await db.students.bulkPut(imported);
    await addAuditLog(activeExam.id, 'IMPORT_STUDENTS', `Nhập thêm ${imported.length} học sinh từ ${importPreviews.length} bảng.`);
    setImportPreviews([]);
    await refreshAll();
    notify(`Đã nhập thành công ${imported.length} học sinh.`);
  };

  const handleUndo = async () => {
    if (!undoSnapshot) return;
    await db.transaction('rw', db.students, async () => {
      await db.students.where('examId').equals(activeExam.id).delete();
      if (undoSnapshot.length) await db.students.bulkPut(undoSnapshot);
    });
    setUndoSnapshot(null);
    await refreshAll();
    notify('Đã hoàn tác thao tác gần nhất.');
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm.fullName.trim()) {
      notify('Vui lòng nhập họ và tên học sinh.', 'warning');
      return;
    }
    const split = splitVietnameseName(manualForm.fullName);
    const now = new Date().toISOString();
    const stu: Student = {
      id: createId('stu'),
      examId: activeExam.id,
      studentCode: manualForm.studentCode.trim(),
      fullName: split.fullName,
      lastNameMiddle: split.lastNameMiddle,
      firstName: split.firstName,
      dob: normalizeDateString(manualForm.dob),
      gender: manualForm.gender,
      className: normalizeVietnameseText(manualForm.className),
      grade: normalizeVietnameseText(manualForm.grade) || inferGradeFromClassName(manualForm.className),
      subjects: manualForm.subjects
        .split(/[,;/]+/)
        .map((x) => normalizeVietnameseText(x))
        .filter(Boolean),
      candidateNumber: '',
      roomId: '',
      seatNumber: null,
      examCode: '',
      notes: normalizeVietnameseText(manualForm.notes),
      sourceGroup: 'Nhập tay',
      eligible: true,
      specialSupport: false,
      keepRoom: false,
      createdAt: now,
      updatedAt: now,
    };
    setUndoSnapshot(students);
    await db.students.put(stu);
    setAddModalOpen(false);
    setManualForm({ studentCode: '', fullName: '', dob: '', gender: 'Nam', className: '', grade: '', subjects: '', notes: '' });
    await refreshAll();
    notify('Đã thêm học sinh mới.');
  };

  const commitInlineEdit = async () => {
    if (!editingCell) return;
    const stu = students.find((s) => s.id === editingCell.id);
    setEditingCell(null);
    if (!stu) return;
    const val = normalizeVietnameseText(editingCell.value);
    const patch: Partial<Student> = { updatedAt: new Date().toISOString() };
    if (editingCell.field === 'fullName') {
      const split = splitVietnameseName(val);
      patch.fullName = split.fullName;
      patch.lastNameMiddle = split.lastNameMiddle;
      patch.firstName = split.firstName;
    } else if (editingCell.field === 'dob') {
      patch.dob = normalizeDateString(val);
    } else if (editingCell.field === 'className') {
      patch.className = val;
      if (!stu.grade) patch.grade = inferGradeFromClassName(val);
    } else {
      (patch as Record<string, unknown>)[editingCell.field] = val;
    }
    setUndoSnapshot(students);
    await db.students.update(stu.id, patch);
    await refreshAll();
  };

  const handleBulkMoveClass = async () => {
    if (selectedIds.size === 0 || !bulkClass.trim()) {
      notify('Chọn học sinh và nhập tên lớp mới.', 'warning');
      return;
    }
    setUndoSnapshot(students);
    const cls = normalizeVietnameseText(bulkClass);
    const grade = inferGradeFromClassName(cls);
    const ids = Array.from(selectedIds);
    await db.transaction('rw', db.students, async () => {
      for (const id of ids) {
        const update: Partial<Student> = { className: cls, updatedAt: new Date().toISOString() };
        if (grade) update.grade = grade;
        await db.students.update(id, update);
      }
    });
    setSelectedIds(new Set());
    setBulkClass('');
    await refreshAll();
    notify(`Đã chuyển ${ids.length} học sinh sang lớp ${cls}.`);
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    const ok = await confirm({
      title: 'Xóa học sinh đã chọn?',
      message: `Bạn có chắc muốn xóa ${selectedIds.size} học sinh khỏi kỳ thi này? Có thể hoàn tác ngay sau đó.`,
      confirmLabel: 'Xóa',
      danger: true,
    });
    if (!ok) return;
    setUndoSnapshot(students);
    await db.students.bulkDelete(Array.from(selectedIds));
    setSelectedIds(new Set());
    await refreshAll();
    notify(`Đã xóa ${selectedIds.size} học sinh.`);
  };

  const handleExportFiltered = () => {
    const blob = buildStudentsExcelBlob(activeExam, filtered, rooms, 'single');
    saveAs(blob, `Danh_Sach_Hoc_Sinh_${activeExam.academicYear}.xlsx`);
    notify(`Đã xuất ${filtered.length} học sinh ra Excel.`);
  };

  const activePreview = importPreviews[activeSheetIdx];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Danh sách học sinh</h1>
          <p className="text-sm text-[#526764]">
            Tổng <strong className="font-mono tabular-nums">{students.length}</strong> HS · Hợp lệ:{' '}
            <span className="font-mono tabular-nums text-[#137368] font-semibold">{validation.validCount}</span> · Cảnh báo:{' '}
            <span className="font-mono tabular-nums text-[#c98208] font-semibold">{validation.warningCount}</span> · Lỗi:{' '}
            <span className="font-mono tabular-nums text-[#dc2626] font-semibold">{validation.errorCount}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {undoSnapshot && (
            <button
              onClick={() => void handleUndo()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#c98208]/40 bg-[#fef6e0] px-3 py-2 text-sm font-medium text-[#7c4d03] whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Hoàn tác
            </button>
          )}
          <button
            onClick={downloadStudentSampleExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#526764]" />
            File Excel mẫu
          </button>
          <button
            onClick={() => setPasteModalOpen(true)}
            className="rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap"
          >
            Dán từ Excel
          </button>
          <button
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#526764]" />
            Thêm tay
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46] cursor-pointer whitespace-nowrap">
            <Upload className="w-4 h-4" />
            <span>Nhập Excel / CSV</span>
            <input
              type="file"
              multiple
              accept=".xlsx,.xls,.csv"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-[#dce4e2] bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#647a77] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm họ tên, mã HS, lớp, SBD..."
              className="w-full rounded-lg border border-[#dce4e2] pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={filterGrade}
            onChange={(e) => {
              setFilterGrade(e.target.value);
              setFilterClass('');
              setPage(1);
            }}
            className="rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
          >
            <option value="">Tất cả khối</option>
            {grades.map((g) => (
              <option key={g} value={g}>Khối {g}</option>
            ))}
          </select>
          <select
            value={filterClass}
            onChange={(e) => {
              setFilterClass(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
          >
            <option value="">Tất cả lớp</option>
            {classes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={filterGender}
            onChange={(e) => {
              setFilterGender(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
          >
            <option value="">Giới tính</option>
            <option value="Nam">Nam</option>
            <option value="Nữ">Nữ</option>
          </select>
          <select
            value={filterIssue}
            onChange={(e) => {
              setFilterIssue(e.target.value as 'all' | 'error' | 'warning');
              setPage(1);
            }}
            className="rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
          >
            <option value="all">Mọi trạng thái</option>
            <option value="error">Chỉ dòng lỗi ({validation.errorCount})</option>
            <option value="warning">Chỉ cảnh báo ({validation.warningCount})</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && (
              <>
                <span className="font-semibold text-[#0f5c54]">Đã chọn {selectedIds.size} HS</span>
                <input
                  value={bulkClass}
                  onChange={(e) => setBulkClass(e.target.value)}
                  placeholder="Lớp mới..."
                  className="rounded-md border border-[#dce4e2] px-2.5 py-1 text-xs w-28"
                />
                <button
                  onClick={() => void handleBulkMoveClass()}
                  className="rounded-md bg-[#0f5c54] px-2.5 py-1 text-xs font-medium text-white"
                >
                  Chuyển lớp
                </button>
                <button
                  onClick={() => void handleBulkDelete()}
                  className="inline-flex items-center gap-1 rounded-md border border-[#fecaca] px-2.5 py-1 text-xs font-medium text-[#b91c1c]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa chọn
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[#526764]">Nhấn vào ô để sửa trực tiếp · Hiển thị {filtered.length} dòng</span>
            <button
              onClick={handleExportFiltered}
              className="text-[#0f5c54] font-semibold hover:underline whitespace-nowrap"
            >
              Xuất danh sách lọc (.xlsx)
            </button>
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-xl border border-[#dce4e2] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
                <th className="py-2.5 px-3 w-10">
                  <input
                    type="checkbox"
                    checked={pageRows.length > 0 && pageRows.every((r) => selectedIds.has(r.id))}
                    onChange={(e) => {
                      const next = new Set(selectedIds);
                      pageRows.forEach((r) => (e.target.checked ? next.add(r.id) : next.delete(r.id)));
                      setSelectedIds(next);
                    }}
                    className="accent-[#0f5c54]"
                    aria-label="Chọn tất cả trang hiện tại"
                  />
                </th>
                <th className="py-2.5 px-2 w-12">STT</th>
                <th className="py-2.5 px-2">SBD</th>
                <th className="py-2.5 px-2">Mã HS</th>
                <th className="py-2.5 px-2">Họ và tên</th>
                <th className="py-2.5 px-2">Ngày sinh</th>
                <th className="py-2.5 px-2">Giới tính</th>
                <th className="py-2.5 px-2">Lớp</th>
                <th className="py-2.5 px-2">Khối</th>
                <th className="py-2.5 px-2">Phòng</th>
                <th className="py-2.5 px-2">Kiểm tra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2f1]">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-sm text-[#526764]">
                    Chưa có học sinh nào khớp bộ lọc. Nhấn <strong>Nhập Excel / CSV</strong> hoặc <strong>Thêm tay</strong>.
                  </td>
                </tr>
              ) : (
                pageRows.map((s, idx) => {
                  const rowIssues = validation.issuesByRow[s.id] ?? [];
                  const hasErr = rowIssues.some((i) => i.severity === 'error');
                  const hasWarn = rowIssues.some((i) => i.severity === 'warning');
                  const renderEditable = (field: keyof Student, mono = false) => {
                    const isEditing = editingCell?.id === s.id && editingCell.field === field;
                    if (isEditing) {
                      return (
                        <input
                          autoFocus
                          value={editingCell.value}
                          onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                          onBlur={() => void commitInlineEdit()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitInlineEdit();
                            if (e.key === 'Escape') setEditingCell(null);
                          }}
                          className="w-full rounded border border-[#0f5c54] px-1.5 py-0.5 text-sm bg-white"
                        />
                      );
                    }
                    return (
                      <div
                        onClick={() =>
                          setEditingCell({ id: s.id, field, value: String(s[field] ?? '') })
                        }
                        className={`cursor-text rounded px-1 py-0.5 hover:bg-[#eef8f6] min-h-[24px] ${
                          mono ? 'font-mono tabular-nums' : ''
                        }`}
                        title="Nhấn để chỉnh sửa"
                      >
                        {String(s[field] ?? '') || <span className="text-[#9fb2ae]">—</span>}
                      </div>
                    );
                  };

                  return (
                    <tr
                      key={s.id}
                      className={
                        hasErr
                          ? 'bg-[#fef2f2]/60'
                          : hasWarn
                          ? 'bg-[#fef6e0]/40'
                          : 'hover:bg-[#f8fbfa]'
                      }
                    >
                      <td className="py-1.5 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(s.id)}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(s.id);
                            else next.delete(s.id);
                            setSelectedIds(next);
                          }}
                          className="accent-[#0f5c54]"
                        />
                      </td>
                      <td className="py-1.5 px-2 font-mono text-xs text-[#647a77] tabular-nums">
                        {(safePage - 1) * pageSize + idx + 1}
                      </td>
                      <td className="py-1.5 px-2 font-semibold text-[#0f5c54]">{renderEditable('candidateNumber', true)}</td>
                      <td className="py-1.5 px-2">{renderEditable('studentCode', true)}</td>
                      <td className="py-1.5 px-2 font-medium">{renderEditable('fullName')}</td>
                      <td className="py-1.5 px-2">{renderEditable('dob', true)}</td>
                      <td className="py-1.5 px-2">{s.gender || '—'}</td>
                      <td className="py-1.5 px-2">{renderEditable('className')}</td>
                      <td className="py-1.5 px-2">{renderEditable('grade')}</td>
                      <td className="py-1.5 px-2 font-mono text-xs">{roomCodeMap.get(s.roomId) ?? '—'}</td>
                      <td className="py-1.5 px-2 text-xs">
                        {hasErr ? (
                          <span className="inline-flex items-center gap-1 text-[#b91c1c]" title={rowIssues.map((i) => `${i.message} (${i.suggestion})`).join('\n')}>
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            {rowIssues.find((i) => i.severity === 'error')?.message}
                          </span>
                        ) : hasWarn ? (
                          <span className="inline-flex items-center gap-1 text-[#b45309]" title={rowIssues.map((i) => `${i.message} (${i.suggestion})`).join('\n')}>
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            {rowIssues[0]?.message}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#137368]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Hợp lệ
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#dce4e2] text-xs text-[#526764]">
            <span>
              Trang {safePage} / {totalPages}
            </span>
            <div className="flex gap-1.5">
              <button
                disabled={safePage <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded border border-[#dce4e2] px-2.5 py-1 disabled:opacity-40"
              >
                Trước
              </button>
              <button
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-[#dce4e2] px-2.5 py-1 disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Column Mapping Import Modal */}
      {importPreviews.length > 0 && activePreview && (
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/50 p-3">
          <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl bg-white shadow-2xl border border-[#dce4e2] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#dce4e2] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#142422]">Xác nhận ánh xạ cột trước khi nhập</h2>
                <p className="text-xs text-[#526764]">
                  Đã nhận {importPreviews.length} bảng dữ liệu · Kiểm tra dòng tiêu đề và lớp mặc định cho từng bảng.
                </p>
              </div>
              <button
                onClick={() => setImportPreviews([])}
                className="text-sm text-[#526764] hover:text-[#142422]"
              >
                Đóng
              </button>
            </div>

            {importPreviews.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto px-5 py-2 border-b border-[#edf2f1] bg-[#f8fbfa]">
                {importPreviews.map((p, idx) => (
                  <button
                    key={`${p.fileName}-${p.sheetName}-${idx}`}
                    onClick={() => setActiveSheetIdx(idx)}
                    className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                      idx === activeSheetIdx ? 'bg-[#0f5c54] text-white' : 'bg-white border border-[#dce4e2] text-[#243836]'
                    }`}
                  >
                    {p.fileName} · {p.sheetName}
                  </button>
                ))}
              </div>
            )}

            <div className="p-5 flex-1 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#526764]">Dòng tiêu đề cột</label>
                  <select
                    value={activePreview.detectedHeaderRow}
                    onChange={(e) => {
                      const next = [...importPreviews];
                      next[activeSheetIdx] = { ...activePreview, detectedHeaderRow: Number(e.target.value) };
                      setImportPreviews(next);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm bg-white"
                  >
                    {activePreview.rows.slice(0, 15).map((r, ri) => (
                      <option key={ri} value={ri}>
                        Dòng {ri + 1}: {r.filter(Boolean).slice(0, 4).join(' | ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#526764]">
                    Lớp mặc định (chỉ dùng nếu file không có cột Lớp)
                  </label>
                  <input
                    value={sheetClassOverrides[activeSheetIdx] ?? ''}
                    onChange={(e) =>
                      setSheetClassOverrides({ ...sheetClassOverrides, [activeSheetIdx]: e.target.value })
                    }
                    placeholder="VD: 10A1 (để trống nếu file đã có cột Lớp)"
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="overflow-x-auto border border-[#dce4e2] rounded-lg">
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-[#f4f7f6] border-b border-[#dce4e2]">
                      {activePreview.columnMappings.map((mapped, ci) => (
                        <th key={ci} className="p-2 text-left min-w-[130px] border-r border-[#edf2f1] last:border-r-0">
                          <div className="text-[11px] text-[#526764] mb-1 truncate">
                            {activePreview.rows[activePreview.detectedHeaderRow]?.[ci] || `Cột ${ci + 1}`}
                          </div>
                          <select
                            value={mapped}
                            onChange={(e) => {
                              const next = [...importPreviews];
                              const cols = [...activePreview.columnMappings];
                              cols[ci] = e.target.value as StudentFieldKey;
                              next[activeSheetIdx] = { ...activePreview, columnMappings: cols };
                              setImportPreviews(next);
                            }}
                            className="w-full rounded border border-[#dce4e2] bg-white px-1.5 py-1 text-xs font-medium"
                          >
                            {Object.entries(STUDENT_FIELD_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf2f1]">
                    {activePreview.rows
                      .slice(activePreview.detectedHeaderRow + 1, activePreview.detectedHeaderRow + 8)
                      .map((row, ri) => (
                        <tr key={ri}>
                          {activePreview.columnMappings.map((_, ci) => (
                            <td key={ci} className="px-2 py-1.5 border-r border-[#edf2f1] last:border-r-0 truncate max-w-[180px]">
                              {row[ci] ?? ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-[#526764]">
                Hiển thị 7 dòng xem trước trên tổng số {Math.max(0, activePreview.rows.length - activePreview.detectedHeaderRow - 1)} dòng dữ liệu của trang hiện tại.
              </p>
            </div>

            <div className="px-5 py-3 border-t border-[#dce4e2] flex justify-end gap-2">
              <button
                onClick={() => setImportPreviews([])}
                className="rounded-lg border border-[#dce4e2] px-4 py-2 text-sm font-medium text-[#243836]"
              >
                Hủy
              </button>
              <button
                onClick={() => void handleConfirmImport()}
                className="rounded-lg bg-[#0f5c54] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46]"
              >
                Xác nhận nhập chính thức
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paste Modal */}
      {pasteModalOpen && (
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-2xl border border-[#dce4e2] space-y-3">
            <h2 className="text-base font-bold text-[#142422]">Dán danh sách trực tiếp từ Excel</h2>
            <p className="text-xs text-[#526764]">
              Sao chép vùng bảng (kèm dòng tiêu đề như: Họ và tên, Ngày sinh, Lớp) từ Excel rồi dán vào ô bên dưới.
            </p>
            <textarea
              rows={9}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'STT\tMã HS\tHọ và tên\tNgày sinh\tGiới tính\tLớp\n1\tHS01\tNguyễn Văn An\t12/05/2010\tNam\t10A1'}
              className="w-full rounded-lg border border-[#dce4e2] p-3 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPasteModalOpen(false)}
                className="rounded-lg border border-[#dce4e2] px-4 py-2 text-sm font-medium"
              >
                Hủy
              </button>
              <button
                onClick={handleConfirmPaste}
                className="rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white"
              >
                Phân tích & ánh xạ cột
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Add Modal */}
      {addModalOpen && (
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={(e) => void handleManualAdd(e)}
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl border border-[#dce4e2] space-y-3"
          >
            <h2 className="text-base font-bold text-[#142422]">Thêm học sinh thủ công</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-[#526764]">Họ và tên *</label>
                <input
                  required
                  value={manualForm.fullName}
                  onChange={(e) => setManualForm({ ...manualForm, fullName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Mã học sinh</label>
                <input
                  value={manualForm.studentCode}
                  onChange={(e) => setManualForm({ ...manualForm, studentCode: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Ngày sinh (DD/MM/YYYY)</label>
                <input
                  value={manualForm.dob}
                  onChange={(e) => setManualForm({ ...manualForm, dob: e.target.value })}
                  placeholder="15/08/2010"
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Giới tính</label>
                <select
                  value={manualForm.gender}
                  onChange={(e) => setManualForm({ ...manualForm, gender: e.target.value as 'Nam' | 'Nữ' | 'Khác' })}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[#526764]">Lớp</label>
                <input
                  value={manualForm.className}
                  onChange={(e) => setManualForm({ ...manualForm, className: e.target.value })}
                  placeholder="10A1"
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Khối</label>
                <input
                  value={manualForm.grade}
                  onChange={(e) => setManualForm({ ...manualForm, grade: e.target.value })}
                  placeholder="Tự suy ra từ lớp"
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Môn đăng ký</label>
                <input
                  value={manualForm.subjects}
                  onChange={(e) => setManualForm({ ...manualForm, subjects: e.target.value })}
                  placeholder="Toán, Văn, Anh"
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg border border-[#dce4e2] px-4 py-2 text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white"
              >
                Thêm học sinh
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
