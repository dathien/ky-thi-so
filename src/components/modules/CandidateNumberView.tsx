import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Unlock, AlertTriangle } from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';
import { addAuditLog, db } from '../../db/database';
import { generateCandidateNumbers, type NumberingPreviewResult } from '../../core/numbering';
import { compareVietnamese } from '../../core/vietnamese';
import type { NumberingMode, SortMode } from '../../types/exam';

export const CandidateNumberView: React.FC = () => {
  const { activeExam, students, refreshAll, notify, confirm, setActiveSection } = useExamContext();

  const grades = useMemo(
    () => Array.from(new Set(students.map((s) => s.grade).filter(Boolean))).sort(compareVietnamese),
    [students]
  );

  const [mode, setMode] = useState<NumberingMode>('global');
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [startNumber, setStartNumber] = useState(1);
  const [minDigits, setMinDigits] = useState(4);
  const [sortMode, setSortMode] = useState<SortMode>('vietnameseName');
  const [seed, setSeed] = useState(2026);
  const [preserveExisting, setPreserveExisting] = useState(false);
  const [gradePrefixes, setGradePrefixes] = useState<Record<string, string>>({});
  const [gradeStarts, setGradeStarts] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<NumberingPreviewResult | null>(null);

  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center">
        <p className="text-sm text-[#526764]">Vui lòng chọn kỳ thi để đánh số báo danh.</p>
        <button onClick={() => setActiveSection('exams')} className="mt-3 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white">
          Đến Quản lý kỳ thi
        </button>
      </div>
    );
  }

  const handlePreview = () => {
    if (students.length === 0) {
      notify('Chưa có học sinh trong danh sách.', 'warning');
      return;
    }
    const res = generateCandidateNumbers(students, {
      mode,
      startNumber,
      minDigits,
      prefix,
      suffix,
      gradePrefixes,
      gradeStarts,
      sortMode,
      seed,
      preserveExisting,
    });
    setPreview(res);
    if (res.duplicates.length > 0) {
      notify(`Phát hiện ${res.duplicates.length} số báo danh trùng. Vui lòng kiểm tra lại!`, 'error');
    } else {
      notify(`Đã tạo bản xem trước SBD cho ${res.totalAssigned} học sinh.`);
    }
  };

  const applyPreset = (preset: '0001' | 'A001' | '10001' | '260001') => {
    if (preset === '0001') {
      setMode('global'); setPrefix(''); setSuffix(''); setMinDigits(4); setStartNumber(1);
    } else if (preset === 'A001') {
      setMode('byGrade'); setPrefix(''); setSuffix(''); setMinDigits(3); setStartNumber(1);
      const gp: Record<string, string> = {};
      const gs: Record<string, number> = {};
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').slice(0, grades.length).forEach((ch, idx) => {
        gp[grades[idx]] = ch;
        gs[grades[idx]] = 1;
      });
      setGradePrefixes(gp); setGradeStarts(gs);
    } else if (preset === '10001') {
      setMode('byGrade'); setPrefix(''); setSuffix(''); setMinDigits(5); setStartNumber(10001);
      const gp: Record<string, string> = {};
      const gs: Record<string, number> = {};
      grades.forEach((g) => {
        gp[g] = '';
        const n = Number(g);
        gs[g] = Number.isFinite(n) ? n * 1000 + 1 : 10001;
      });
      setGradePrefixes(gp); setGradeStarts(gs);
    } else {
      setMode('global'); setPrefix('26'); setSuffix(''); setMinDigits(4); setStartNumber(1);
    }
  };

  const handleApplyOfficial = async () => {
    if (activeExam.sbdLocked) {
      notify('Số báo danh đang bị khóa. Hãy mở khóa trước khi thay đổi.', 'warning');
      return;
    }
    if (!preview || preview.duplicates.length > 0) {
      notify('Vui lòng xem trước và đảm bảo không trùng số báo danh.', 'warning');
      return;
    }
    const ok = await confirm({
      title: 'Áp dụng số báo danh chính thức?',
      message: `Ghi số báo danh mới cho ${preview.totalAssigned} học sinh. Số 0 ở đầu sẽ được giữ nguyên khi xuất Excel.`,
      confirmLabel: 'Áp dụng ngay',
    });
    if (!ok) return;

    const now = new Date().toISOString();
    await db.transaction('rw', db.students, async () => {
      for (const a of preview.assignments) {
        await db.students.update(a.studentId, { candidateNumber: a.newSBD, updatedAt: now });
      }
    });
    await addAuditLog(activeExam.id, 'ASSIGN_SBD', `Đánh số báo danh cho ${preview.totalAssigned} học sinh (${mode}).`);
    setPreview(null);
    await refreshAll();
    notify('Đã lưu số báo danh chính thức.');
  };

  const toggleLock = async () => {
    const nextLocked = !activeExam.sbdLocked;
    if (!nextLocked) {
      const ok = await confirm({
        title: 'Mở khóa số báo danh?',
        message: 'Sau khi mở khóa, số báo danh có thể được đánh lại. Hãy chắc chắn chưa in thẻ dự thi.',
        confirmLabel: 'Mở khóa',
        danger: true,
      });
      if (!ok) return;
    }
    await db.exams.update(activeExam.id, { sbdLocked: nextLocked, updatedAt: new Date().toISOString() });
    await refreshAll();
    notify(nextLocked ? 'Đã khóa số báo danh.' : 'Đã mở khóa số báo danh.');
  };

  const withSBDCount = students.filter((s) => Boolean(s.candidateNumber.trim())).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Đánh số báo danh tự động</h1>
          <p className="text-sm text-[#526764]">
            Đã có SBD: <strong className="font-mono tabular-nums text-[#0f5c54]">{withSBDCount}/{students.length}</strong> học sinh · Trạng thái:{' '}
            <strong className={activeExam.sbdLocked ? 'text-[#c98208]' : 'text-[#137368]'}>
              {activeExam.sbdLocked ? 'Đã khóa' : 'Đang mở'}
            </strong>
          </p>
        </div>
        <button
          onClick={() => void toggleLock()}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-medium whitespace-nowrap ${
            activeExam.sbdLocked
              ? 'border-[#c98208] bg-[#fef6e0] text-[#7c4d03]'
              : 'border-[#dce4e2] bg-white text-[#243836] hover:bg-[#f4f7f6]'
          }`}
        >
          {activeExam.sbdLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          {activeExam.sbdLocked ? 'Mở khóa SBD' : 'Khóa SBD'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 rounded-xl border border-[#dce4e2] bg-white p-5 space-y-4">
          <div>
            <div className="text-xs font-semibold text-[#526764] mb-2">Mẫu định dạng nhanh</div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { key: '0001' as const, label: '0001, 0002...' },
                { key: 'A001' as const, label: 'A001 / B001 / C001' },
                { key: '10001' as const, label: '10001 / 11001 / 12001' },
                { key: '260001' as const, label: '260001, 260002...' },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  className="rounded-lg border border-[#dce4e2] px-3 py-1.5 text-xs font-mono text-[#243836] hover:border-[#0f5c54] hover:bg-[#eef8f6]"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-medium text-[#526764]">Phạm vi đánh số</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as NumberingMode)}
                className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
              >
                <option value="global">Liên tục toàn trường</option>
                <option value="byGrade">Đánh riêng theo khối</option>
                <option value="byGroup">Đánh riêng theo nhóm nhập / lớp</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-[#526764]">Tiền tố</label>
              <input
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="VD: A, TS, 26"
                className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[#526764]">Hậu tố</label>
              <input
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[#526764]">Số bắt đầu</label>
              <input
                type="number"
                min={1}
                value={startNumber}
                onChange={(e) => setStartNumber(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[#526764]">Số chữ số tối thiểu</label>
              <input
                type="number"
                min={1}
                max={10}
                value={minDigits}
                onChange={(e) => setMinDigits(Math.max(1, Number(e.target.value) || 4))}
                className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {mode === 'byGrade' && grades.length > 0 && (
            <div className="rounded-lg border border-[#dce4e2] bg-[#f8fbfa] p-3 space-y-2">
              <div className="text-xs font-semibold text-[#142422]">Tiền tố và số bắt đầu từng khối</div>
              {grades.map((g, idx) => (
                <div key={g} className="grid grid-cols-3 gap-2 items-center text-xs">
                  <span className="font-medium">Khối {g}</span>
                  <input
                    value={gradePrefixes[g] ?? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[idx % 26]}
                    onChange={(e) => setGradePrefixes({ ...gradePrefixes, [g]: e.target.value })}
                    placeholder="Tiền tố"
                    className="rounded border border-[#dce4e2] bg-white px-2 py-1 font-mono"
                  />
                  <input
                    type="number"
                    min={1}
                    value={gradeStarts[g] ?? startNumber}
                    onChange={(e) =>
                      setGradeStarts({ ...gradeStarts, [g]: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="rounded border border-[#dce4e2] bg-white px-2 py-1 font-mono tabular-nums"
                  />
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-[#526764]">Thứ tự sắp xếp trước khi đánh số</label>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
            >
              <option value="vietnameseName">Theo tên tiếng Việt A–Z (ưu tiên tên gọi)</option>
              <option value="fullName">Theo họ và tên đệm</option>
              <option value="className">Theo lớp rồi đến tên A–Z</option>
              <option value="grade">Theo khối rồi đến lớp, tên A–Z</option>
              <option value="studentCode">Theo mã học sinh</option>
              <option value="original">Giữ thứ tự gốc</option>
              <option value="seededRandom">Ngẫu nhiên có seed (tái tạo được)</option>
            </select>
          </div>

          {sortMode === 'seededRandom' && (
            <div>
              <label className="text-xs font-medium text-[#526764]">Seed ngẫu nhiên</label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 2026)}
                className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-sm text-[#243836]">
            <input
              type="checkbox"
              checked={preserveExisting}
              onChange={(e) => setPreserveExisting(e.target.checked)}
              className="accent-[#0f5c54]"
            />
            Giữ nguyên số báo danh đã có
          </label>

          <div className="flex gap-2 pt-2">
            <button
              onClick={handlePreview}
              className="flex-1 rounded-lg border border-[#0f5c54] bg-[#eef8f6] py-2 text-sm font-semibold text-[#0f5c54] hover:bg-[#d9f0ec]"
            >
              Xem trước
            </button>
            <button
              disabled={!preview || preview.duplicates.length > 0 || activeExam.sbdLocked}
              onClick={() => void handleApplyOfficial()}
              className="flex-1 rounded-lg bg-[#0f5c54] py-2 text-sm font-semibold text-white hover:bg-[#0c4d46] disabled:opacity-45"
            >
              Áp dụng SBD
            </button>
          </div>
        </div>

        {/* Preview Table */}
        <div className="lg:col-span-7 rounded-xl border border-[#dce4e2] bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-[#dce4e2] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#142422]">
              {preview ? `Xem trước (${preview.totalAssigned} học sinh)` : 'Danh sách hiện tại'}
            </h2>
            {preview && (
              preview.duplicates.length === 0 ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#137368]">
                  <CheckCircle2 className="w-4 h-4" /> Không trùng lặp
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#b91c1c]">
                  <AlertTriangle className="w-4 h-4" /> Trùng: {preview.duplicates.slice(0, 3).join(', ')}
                </span>
              )
            )}
          </div>
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
                <tr>
                  <th className="py-2 px-3 w-12">STT</th>
                  <th className="py-2 px-3">Họ và tên</th>
                  <th className="py-2 px-3">Lớp</th>
                  <th className="py-2 px-3">SBD cũ</th>
                  <th className="py-2 px-3">SBD mới</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2f1]">
                {preview
                  ? preview.assignments.slice(0, 150).map((a, idx) => {
                      const st = studentById.get(a.studentId);
                      return (
                        <tr key={a.studentId}>
                          <td className="py-1.5 px-3 font-mono text-xs text-[#647a77] tabular-nums">{idx + 1}</td>
                          <td className="py-1.5 px-3 font-medium">{st?.fullName}</td>
                          <td className="py-1.5 px-3">{st?.className}</td>
                          <td className="py-1.5 px-3 font-mono text-xs text-[#647a77]">{a.oldSBD || '—'}</td>
                          <td className="py-1.5 px-3 font-mono font-bold text-[#0f5c54]">{a.newSBD}</td>
                        </tr>
                      );
                    })
                  : students.slice(0, 100).map((st, idx) => (
                      <tr key={st.id}>
                        <td className="py-1.5 px-3 font-mono text-xs text-[#647a77] tabular-nums">{idx + 1}</td>
                        <td className="py-1.5 px-3 font-medium">{st.fullName}</td>
                        <td className="py-1.5 px-3">{st.className}</td>
                        <td className="py-1.5 px-3 font-mono text-xs text-[#647a77]">{st.candidateNumber || '—'}</td>
                        <td className="py-1.5 px-3 text-xs text-[#9fb2ae]">Chờ xem trước</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          {preview && preview.assignments.length > 150 && (
            <div className="px-4 py-2 text-xs text-[#526764] border-t border-[#dce4e2]">
              Đang hiển thị 150 dòng đầu tiên. Tất cả {preview.assignments.length} học sinh sẽ được đánh số khi bấm Áp dụng.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
