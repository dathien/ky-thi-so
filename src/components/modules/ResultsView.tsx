import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Lock, Unlock, Upload } from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import { db } from '../../db/database';
import { computeScoreStats } from '../../core/statistics';
import { exportChamThiProExcel, exportScoresExcel, parseScoreImportFile } from '../../services/excelService';
import { generateScoresSummaryDocxBlob } from '../../services/docxService';
import { compareVietnamese } from '../../core/vietnamese';
import type { ScoreRecord } from '../../types/exam';

export const ResultsView: React.FC<{ viewMode?: 'entry' | 'reports' }> = ({ viewMode = 'entry' }) => {
  const { activeExam, students, rooms, schedules, scores, refreshAll, notify, confirm } =
    useExamContext();

  const subjects = useMemo(() => {
    const s = new Set(schedules.map((sc) => sc.subjectCode || sc.subjectName).filter(Boolean));
    scores.forEach((sc) => s.add(sc.subjectCode));
    if (s.size === 0) s.add('TOAN');
    return Array.from(s);
  }, [schedules, scores]);

  const [subjectCode, setSubjectCode] = useState(subjects[0] ?? 'TOAN');
  const [passThreshold, setPassThreshold] = useState(activeExam?.passThreshold ?? 5);
  const [filterClass, setFilterClass] = useState('');

  const subjectScores = useMemo(
    () => scores.filter((sc) => sc.subjectCode === subjectCode),
    [scores, subjectCode]
  );

  const scoreMap = useMemo(
    () => new Map(subjectScores.map((sc) => [sc.studentId, sc])),
    [subjectScores]
  );

  const filteredStudents = useMemo(
    () =>
      students
        .filter((s) => !filterClass || s.className === filterClass)
        .sort((a, b) => compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName)),
    [students, filterClass]
  );

  const stats = useMemo(
    () =>
      computeScoreStats(
        filteredStudents.map(
          (st) =>
            scoreMap.get(st.id) ?? {
              id: '',
              examId: '',
              studentId: st.id,
              studentCode: st.studentCode,
              candidateNumber: st.candidateNumber,
              subjectCode,
              examCode: st.examCode,
              score: null,
              isAbsent: false,
              gradingStatus: 'pending',
              gradedAt: '',
              updatedAt: '',
              history: [],
            }
        ),
        passThreshold,
        activeExam?.maxScore ?? 10
      ),
    [filteredStudents, scoreMap, subjectCode, passThreshold, activeExam]
  );

  const classStats = useMemo(() => {
    const classes = Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort(compareVietnamese);
    return classes.map((cls) => {
      const list = students.filter((s) => s.className === cls);
      const recs = list.map((s) => scoreMap.get(s.id)).filter(Boolean) as ScoreRecord[];
      const st = computeScoreStats(recs, passThreshold, activeExam?.maxScore ?? 10);
      return { cls, total: list.length, ...st };
    });
  }, [students, scoreMap, passThreshold, activeExam]);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center text-sm text-[#526764]">
        Vui lòng chọn kỳ thi để quản lý kết quả và báo cáo.
      </div>
    );
  }

  const updateStudentScore = async (studentId: string, rawVal: string, isAbsent = false) => {
    if (activeExam.scoresLocked) {
      notify('Bảng điểm đang bị khóa. Mở khóa trước khi chỉnh sửa.', 'warning');
      return;
    }
    const stu = students.find((s) => s.id === studentId);
    if (!stu) return;
    const trimmed = rawVal.trim();
    const numeric = isAbsent || trimmed === '' ? null : Number(trimmed.replace(',', '.'));
    if (numeric !== null && (Number.isNaN(numeric) || numeric < 0 || numeric > activeExam.maxScore)) {
      notify(`Điểm phải nằm trong khoảng 0 đến ${activeExam.maxScore}.`, 'warning');
      return;
    }
    const id = `${activeExam.id}:${studentId}:${subjectCode}`;
    const prev = scoreMap.get(studentId);
    const now = new Date().toISOString();
    const rec: ScoreRecord = {
      id,
      examId: activeExam.id,
      studentId,
      studentCode: stu.studentCode,
      candidateNumber: stu.candidateNumber,
      subjectCode,
      examCode: prev?.examCode || stu.examCode,
      score: numeric,
      isAbsent,
      gradingStatus: isAbsent ? 'absent' : numeric !== null ? 'graded' : 'pending',
      gradedAt: numeric !== null ? now : '',
      updatedAt: now,
      history: [
        ...(prev?.history ?? []),
        { value: numeric, isAbsent, at: now, note: 'Nhập / sửa trực tiếp' },
      ],
    };
    await db.scores.put(rec);
    await refreshAll();
  };

  const handleImportScores = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseScoreImportFile(file);
      let matched = 0;
      let unmatched = 0;
      let codeMismatches = 0;
      const now = new Date().toISOString();

      const byId = new Map(students.map((s) => [s.id, s]));
      const bySBD = new Map(students.filter((s) => s.candidateNumber).map((s) => [s.candidateNumber.toLowerCase(), s]));
      const byCode = new Map(students.filter((s) => s.studentCode).map((s) => [s.studentCode.toLowerCase(), s]));

      const toSave: ScoreRecord[] = [];
      for (const r of rows) {
        // Strictly match by studentId / candidateNumber / studentCode — NEVER by name alone!
        const stu =
          (r.studentId ? byId.get(r.studentId) : undefined) ??
          (r.candidateNumber ? bySBD.get(r.candidateNumber.toLowerCase()) : undefined) ??
          (r.studentCode ? byCode.get(r.studentCode.toLowerCase()) : undefined);
        if (!stu) {
          unmatched++;
          continue;
        }
        if (r.examCode && stu.examCode && r.examCode !== stu.examCode) {
          codeMismatches++;
        }
        const sub = r.subjectId || subjectCode;
        toSave.push({
          id: `${activeExam.id}:${stu.id}:${sub}`,
          examId: activeExam.id,
          studentId: stu.id,
          studentCode: stu.studentCode,
          candidateNumber: stu.candidateNumber,
          subjectCode: sub,
          examCode: r.examCode || stu.examCode,
          correctAnswers: r.correctAnswers ?? null,
          score: r.isAbsent ? null : r.score,
          isAbsent: Boolean(r.isAbsent),
          gradingStatus: r.isAbsent ? 'absent' : r.score !== null ? 'graded' : 'pending',
          gradedAt: now,
          updatedAt: now,
          history: [{ value: r.score, isAbsent: Boolean(r.isAbsent), at: now, note: `Nhập từ ${file.name}` }],
        });
        matched++;
      }

      if (toSave.length) {
        await db.scores.bulkPut(toSave);
        await refreshAll();
      }
      notify(
        `Đã đối chiếu và nhập ${matched} điểm. Không khớp: ${unmatched}${codeMismatches ? ` · Lệch mã đề: ${codeMismatches}` : ''}.`,
        unmatched > 0 || codeMismatches > 0 ? 'warning' : 'success'
      );
    } catch {
      notify('Lỗi đọc file điểm Excel/CSV/JSON.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportChamThiProJson = () => {
    const rMap = new Map(rooms.map((r) => [r.id, r]));
    const payload = {
      schemaVersion: '1.0',
      sourceApp: 'EXAM MANAGER PRO',
      exportedAt: new Date().toISOString(),
      examId: activeExam.id,
      examName: activeExam.name,
      records: students.map((s) => ({
        examId: activeExam.id,
        studentId: s.id,
        candidateNumber: s.candidateNumber,
        fullName: s.fullName,
        className: s.className,
        grade: s.grade,
        roomId: s.roomId,
        roomCode: rMap.get(s.roomId)?.code ?? '',
        subjectId: subjectCode,
        sessionId: subjectCode,
        seatNumber: s.seatNumber,
        examCode: s.examCode,
      })),
    };
    saveAs(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `ChamThiPro_${subjectCode}_v1.json`
    );
    notify('Đã xuất dữ liệu JSON schema v1 cho CHẤM THI PRO.');
  };

  const handleToggleLock = async () => {
    const next = !activeExam.scoresLocked;
    if (!next) {
      const ok = await confirm({
        title: 'Mở khóa bảng điểm?',
        message: 'Cho phép chỉnh sửa lại kết quả thi đã xác nhận.',
        confirmLabel: 'Mở khóa',
      });
      if (!ok) return;
    }
    await db.exams.update(activeExam.id, { scoresLocked: next, updatedAt: new Date().toISOString() });
    await refreshAll();
  };

  const classes = Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort(compareVietnamese);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">
            {viewMode === 'reports' ? 'Thống kê & báo cáo kết quả' : 'Kết quả thi & trao đổi CHẤM THI PRO'}
          </h1>
          <p className="text-sm text-[#526764]">
            Phân biệt rõ học sinh vắng thi và điểm 0 · Đối chiếu theo SBD/Mã HS/Mã kỳ thi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)} className="rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-mono font-semibold">
            {subjects.map((sub) => <option key={sub} value={sub}>{sub}</option>)}
          </select>
          <button
            onClick={() => void handleToggleLock()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
              activeExam.scoresLocked ? 'border-[#c98208] bg-[#fef6e0] text-[#7c4d03]' : 'border-[#dce4e2] bg-white'
            }`}
          >
            {activeExam.scoresLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {activeExam.scoresLocked ? 'Mở khóa điểm' : 'Khóa bảng điểm'}
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Đã chấm', value: stats.count },
          { label: 'Vắng thi', value: stats.absentCount },
          { label: 'Điểm TB', value: stats.average },
          { label: 'Trung vị', value: stats.median },
          { label: 'Cao nhất', value: stats.highest },
          { label: 'Thấp nhất', value: stats.lowest },
          { label: `Đạt (>=${passThreshold})`, value: `${stats.passRate}%` },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[#dce4e2] bg-white p-3.5">
            <div className="text-[11.5px] text-[#526764]">{k.label}</div>
            <div className="mt-1 font-mono text-xl font-bold text-[#0f5c54] tabular-nums">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Histogram Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-[#dce4e2] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#142422]">Phổ điểm môn {subjectCode}</h2>
            <label className="text-xs text-[#526764] flex items-center gap-1.5">
              Ngưỡng đạt:
              <input
                type="number"
                step="0.5"
                min={0}
                max={activeExam.maxScore}
                value={passThreshold}
                onChange={(e) => setPassThreshold(Number(e.target.value) || 5)}
                className="w-16 rounded border border-[#dce4e2] px-2 py-0.5 font-mono"
              />
            </label>
          </div>
          {stats.count === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-[#647a77]">
              Chưa có dữ liệu điểm cho môn {subjectCode}.
            </div>
          ) : (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.histogram}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6eeec" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#526764' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#526764' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0f5c54" radius={[4, 4, 0, 0]} name="Số học sinh" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#dce4e2] bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#142422]">Trao đổi dữ liệu với CHẤM THI PRO</h2>
          <p className="text-xs text-[#526764] leading-relaxed">
            Trao đổi dữ liệu thông qua tệp chuẩn Excel hoặc JSON schema v1 để hai ứng dụng hoạt động độc lập và đối chiếu chính xác số báo danh, mã đề.
          </p>
          <div className="grid grid-cols-1 gap-2 pt-1">
            <button
              onClick={() => exportChamThiProExcel(activeExam, students, rooms, subjectCode, subjectCode)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#dce4e2] px-3 py-2 text-xs font-semibold hover:bg-[#f4f7f6]"
            >
              <Download className="w-4 h-4 text-[#0f5c54]" /> Xuất danh sách sang CHẤM THI PRO (.xlsx)
            </button>
            <button
              onClick={handleExportChamThiProJson}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#dce4e2] px-3 py-2 text-xs font-semibold hover:bg-[#f4f7f6]"
            >
              <Download className="w-4 h-4 text-[#0f5c54]" /> Xuất danh sách chuẩn JSON v1
            </button>
            <label className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0f5c54] px-3 py-2 text-xs font-semibold text-white cursor-pointer hover:bg-[#0c4d46]">
              <Upload className="w-4 h-4" /> Nhập kết quả chấm thi (.xlsx / .csv / .json)
              <input type="file" accept=".xlsx,.xls,.csv,.json" onChange={(e) => void handleImportScores(e)} className="hidden" />
            </label>
          </div>
          <div className="pt-2 border-t border-[#edf2f1] flex gap-2">
            <button onClick={() => exportScoresExcel(students, scores, subjectCode)} className="flex-1 text-xs font-semibold text-[#0f5c54] hover:underline">
              Xuất bảng điểm Excel
            </button>
            <button
              onClick={async () => {
                const blob = await generateScoresSummaryDocxBlob(activeExam, students, scores, subjectCode);
                saveAs(blob, `Bang_Diem_${subjectCode}.docx`);
              }}
              className="flex-1 text-xs font-semibold text-[#0f5c54] hover:underline"
            >
              Xuất bảng điểm Word
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'reports' ? (
        <div className="rounded-xl border border-[#dce4e2] bg-white overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[640px]">
            <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
              <tr>
                <th className="py-2.5 px-3">Lớp</th>
                <th className="py-2.5 px-3">Sĩ số</th>
                <th className="py-2.5 px-3">Đã chấm</th>
                <th className="py-2.5 px-3">Vắng</th>
                <th className="py-2.5 px-3">Điểm TB</th>
                <th className="py-2.5 px-3">Cao nhất</th>
                <th className="py-2.5 px-3">Thấp nhất</th>
                <th className="py-2.5 px-3">Tỷ lệ đạt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2f1]">
              {classStats.map((c) => (
                <tr key={c.cls}>
                  <td className="py-2 px-3 font-semibold">{c.cls}</td>
                  <td className="py-2 px-3 font-mono text-xs tabular-nums">{c.total}</td>
                  <td className="py-2 px-3 font-mono text-xs tabular-nums">{c.count}</td>
                  <td className="py-2 px-3 font-mono text-xs tabular-nums">{c.absentCount}</td>
                  <td className="py-2 px-3 font-mono text-xs font-bold text-[#0f5c54] tabular-nums">{c.average}</td>
                  <td className="py-2 px-3 font-mono text-xs tabular-nums">{c.highest}</td>
                  <td className="py-2 px-3 font-mono text-xs tabular-nums">{c.lowest}</td>
                  <td className="py-2 px-3 font-mono text-xs tabular-nums">{c.passRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)} className="rounded-lg border border-[#dce4e2] bg-white px-3 py-1.5 text-sm">
              <option value="">Tất cả lớp</option>
              {classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="rounded-xl border border-[#dce4e2] bg-white overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[680px]">
              <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
                <tr>
                  <th className="py-2.5 px-3">SBD</th>
                  <th className="py-2.5 px-3">Họ và tên</th>
                  <th className="py-2.5 px-3">Lớp</th>
                  <th className="py-2.5 px-3">Mã đề</th>
                  <th className="py-2.5 px-3 w-28">Điểm</th>
                  <th className="py-2.5 px-3 w-24">Vắng thi</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2f1]">
                {filteredStudents.slice(0, 150).map((s) => {
                  const sc = scoreMap.get(s.id);
                  return (
                    <tr key={s.id}>
                      <td className="py-1.5 px-3 font-mono font-bold text-[#0f5c54]">{s.candidateNumber || '—'}</td>
                      <td className="py-1.5 px-3 font-medium">{s.fullName}</td>
                      <td className="py-1.5 px-3">{s.className}</td>
                      <td className="py-1.5 px-3 font-mono text-xs">{sc?.examCode || s.examCode || '—'}</td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          step="0.25"
                          min={0}
                          max={activeExam.maxScore}
                          disabled={sc?.isAbsent || activeExam.scoresLocked}
                          defaultValue={sc?.isAbsent ? '' : sc?.score ?? ''}
                          onBlur={(e) => void updateStudentScore(s.id, e.target.value, false)}
                          className="w-20 rounded border border-[#dce4e2] px-2 py-1 text-xs font-mono tabular-nums disabled:bg-[#f1f4f3]"
                        />
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="checkbox"
                          disabled={activeExam.scoresLocked}
                          checked={Boolean(sc?.isAbsent)}
                          onChange={(e) => void updateStudentScore(s.id, '', e.target.checked)}
                          className="accent-[#c98208]"
                        />
                      </td>
                      <td className="py-1.5 px-3 text-xs text-[#526764]">
                        {sc?.isAbsent ? 'Vắng thi (khác 0)' : sc?.score !== null && sc?.score !== undefined ? 'Đã chấm' : 'Chưa chấm'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
