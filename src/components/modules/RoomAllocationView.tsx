import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';
import { addAuditLog, createId, db } from '../../db/database';
import { allocateRooms, type AllocationResult } from '../../core/roomAllocation';
import { exportRoomsListExcel, parseRoomsFromExcel } from '../../services/excelService';
import type { AllocationMode, AllocationScope, ExamRoom, SortMode } from '../../types/exam';

export const RoomAllocationView: React.FC = () => {
  const { activeExam, students, rooms, refreshAll, notify, confirm, setActiveSection } = useExamContext();

  const [scope, setScope] = useState<AllocationScope>('global');
  const [mode, setMode] = useState<AllocationMode>('balanced');
  const [capacityPerRoom, setCapacityPerRoom] = useState(24);
  const [roomCountOverride, setRoomCountOverride] = useState('');
  const [useExistingRoomCapacities, setUseExistingRoomCapacities] = useState(false);
  const [roomPrefix, setRoomPrefix] = useState('P');
  const [startRoomNumber, setStartRoomNumber] = useState(1);
  const [roomDigits, setRoomDigits] = useState(2);
  const [building, setBuilding] = useState('Dãy A');
  const [floor, setFloor] = useState('Tầng 1');
  const [sortWithinRoom, setSortWithinRoom] = useState<SortMode>('vietnameseName');
  const [sepA, setSepA] = useState('');
  const [sepB, setSepB] = useState('');
  const [separatedGroups, setSeparatedGroups] = useState<[string, string][]>([]);

  const [preview, setPreview] = useState<AllocationResult | null>(null);
  const [compareHistory, setCompareHistory] = useState<{ label: string; result: AllocationResult }[]>([]);
  const [tab, setTab] = useState<'allocate' | 'manageRooms'>('allocate');

  const classes = useMemo(
    () => Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort(),
    [students]
  );

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center">
        <p className="text-sm text-[#526764]">Vui lòng chọn kỳ thi để chia phòng.</p>
        <button onClick={() => setActiveSection('exams')} className="mt-3 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white">
          Đến Quản lý kỳ thi
        </button>
      </div>
    );
  }

  const runTrialAllocation = () => {
    const res = allocateRooms(activeExam.id, students, rooms, {
      scope,
      mode,
      capacityPerRoom: Math.max(1, capacityPerRoom),
      roomCountOverride: roomCountOverride ? Math.max(1, Number(roomCountOverride)) : null,
      useExistingRoomCapacities,
      roomPrefix: roomPrefix || 'P',
      startRoomNumber: Math.max(1, startRoomNumber),
      roomDigits: Math.max(1, roomDigits),
      building,
      floor,
      separatedGroups,
      sortWithinRoom,
    });
    setPreview(res);
    setCompareHistory((prev) => [
      {
        label: `${scope === 'global' ? 'Chung' : scope === 'byGrade' ? 'Theo khối' : scope === 'byClass' ? 'Theo lớp' : scope} · ${mode} · ${res.rooms.length} phòng`,
        result: res,
      },
      ...prev.slice(0, 2),
    ]);
    if (!res.invariants.valid) {
      notify(res.invariants.errors[0] || 'Không thỏa mãn ràng buộc chia phòng.', 'error');
    } else {
      notify(`Chia thử thành công: ${res.invariants.totalAssigned} HS vào ${res.rooms.length} phòng.`);
    }
  };

  const handleConfirmAllocation = async () => {
    if (!preview || !preview.invariants.valid) {
      notify('Vui lòng chia thử hợp lệ trước khi xác nhận.', 'warning');
      return;
    }
    if (activeExam.roomsLocked) {
      notify('Kết quả phòng thi đang bị khóa. Mở khóa trước khi chia lại.', 'warning');
      return;
    }
    if (activeExam.roomsConfirmed) {
      const ok = await confirm({
        title: 'Ghi đè kết quả phòng thi đã xác nhận?',
        message: 'Hệ thống sẽ cập nhật phòng thi mới và giữ nguyên Số báo danh đã có của học sinh.',
        confirmLabel: 'Xác nhận ghi đè',
        danger: true,
      });
      if (!ok) return;
    }

    const now = new Date().toISOString();
    await db.transaction('rw', [db.rooms, db.students, db.exams, db.seatingConfigs], async () => {
      if (!useExistingRoomCapacities) {
        await db.rooms.where('examId').equals(activeExam.id).delete();
        await db.rooms.bulkPut(preview.rooms);
      }
      for (const s of students) {
        const nextRoom = preview.studentRoomMap[s.id] ?? '';
        if (s.roomId !== nextRoom) {
          await db.students.update(s.id, { roomId: nextRoom, seatNumber: null, updatedAt: now });
        }
      }
      await db.seatingConfigs.where('examId').equals(activeExam.id).delete();
      await db.exams.update(activeExam.id, { roomsConfirmed: true, updatedAt: now });
    });
    await addAuditLog(
      activeExam.id,
      'CONFIRM_ALLOCATION',
      `Xác nhận ${preview.rooms.length} phòng cho ${preview.invariants.totalAssigned} HS (chế độ ${mode}).`
    );
    await refreshAll();
    notify('Đã xác nhận và lưu kết quả chia phòng.');
  };

  const toggleRoomsLock = async () => {
    const next = !activeExam.roomsLocked;
    if (!next) {
      const ok = await confirm({
        title: 'Mở khóa phòng thi?',
        message: 'Sau khi mở khóa, bạn có thể chia lại hoặc chuyển học sinh giữa các phòng.',
        confirmLabel: 'Mở khóa',
      });
      if (!ok) return;
    }
    await db.exams.update(activeExam.id, { roomsLocked: next, updatedAt: new Date().toISOString() });
    await refreshAll();
    notify(next ? 'Đã khóa danh sách phòng thi.' : 'Đã mở khóa phòng thi.');
  };

  const handleAddRoom = async () => {
    const idx = rooms.length + 1;
    const code = `${roomPrefix || 'P'}${String(idx).padStart(2, '0')}`;
    const room: ExamRoom = {
      id: createId('room'),
      examId: activeExam.id,
      code,
      physicalCode: code,
      name: `Phòng ${String(idx).padStart(2, '0')}`,
      building: 'Dãy A',
      floor: 'Tầng 1',
      capacity: 24,
      gradeGroup: '',
      subjectGroup: '',
      isReserve: false,
      disabled: false,
      locked: false,
      dedicatedGroup: '',
      priorityForSupport: false,
      notes: '',
      orderIndex: rooms.length,
    };
    await db.rooms.put(room);
    await refreshAll();
    notify(`Đã thêm phòng ${code}.`);
  };

  const handleUpdateRoom = async (room: ExamRoom, patch: Partial<ExamRoom>) => {
    await db.rooms.update(room.id, patch);
    await refreshAll();
  };

  const handleDeleteRoom = async (room: ExamRoom) => {
    const count = students.filter((s) => s.roomId === room.id).length;
    const ok = await confirm({
      title: `Xóa phòng ${room.code}?`,
      message: count > 0 ? `Phòng đang có ${count} học sinh. Các em sẽ trở về trạng thái chưa xếp phòng.` : 'Xác nhận xóa phòng này.',
      confirmLabel: 'Xóa',
      danger: true,
    });
    if (!ok) return;
    await db.transaction('rw', [db.rooms, db.students], async () => {
      await db.rooms.delete(room.id);
      if (count > 0) {
        const affected = students.filter((s) => s.roomId === room.id);
        for (const s of affected) await db.students.update(s.id, { roomId: '', seatNumber: null });
      }
    });
    await refreshAll();
  };

  const handleImportRooms = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const list = await parseRoomsFromExcel(file, activeExam.id);
      if (list.length === 0) {
        notify('Không đọc được phòng hợp lệ từ file Excel.', 'warning');
        return;
      }
      await db.rooms.bulkPut(list);
      await refreshAll();
      notify(`Đã nhập ${list.length} phòng thi từ Excel.`);
    } catch {
      notify('Lỗi đọc file danh sách phòng.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Chia phòng thi thông minh</h1>
          <p className="text-sm text-[#526764]">
            Tổng <strong className="font-mono tabular-nums">{students.length}</strong> HS · Phòng hiện có:{' '}
            <strong className="font-mono tabular-nums">{rooms.length}</strong> ·{' '}
            {activeExam.roomsConfirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#e8efed] p-1">
            <button
              onClick={() => setTab('allocate')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'allocate' ? 'bg-white text-[#142422] shadow-sm' : 'text-[#526764]'}`}
            >
              Thuật toán chia phòng
            </button>
            <button
              onClick={() => setTab('manageRooms')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'manageRooms' ? 'bg-white text-[#142422] shadow-sm' : 'text-[#526764]'}`}
            >
              Quản lý phòng ({rooms.length})
            </button>
          </div>
          <button
            onClick={() => void toggleRoomsLock()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
              activeExam.roomsLocked ? 'border-[#c98208] bg-[#fef6e0] text-[#7c4d03]' : 'border-[#dce4e2] bg-white text-[#243836]'
            }`}
          >
            {activeExam.roomsLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {activeExam.roomsLocked ? 'Mở khóa phòng' : 'Khóa kết quả'}
          </button>
        </div>
      </div>

      {tab === 'allocate' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Config panel */}
          <div className="lg:col-span-5 rounded-xl border border-[#dce4e2] bg-white p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs font-medium text-[#526764]">Phương thức gom nhóm</label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as AllocationScope)}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
                >
                  <option value="global">Gộp chung toàn trường</option>
                  <option value="byGrade">Chia riêng từng khối</option>
                  <option value="byClass">Chia riêng từng lớp</option>
                  <option value="byGroup">Chia theo file / nhóm nhập</option>
                  <option value="bySubject">Chia theo môn thi</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="text-xs font-medium text-[#526764]">Chế độ phân bổ</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as AllocationMode)}
                  className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
                >
                  <option value="balanced">Chế độ B – Cân bằng sĩ số (lệch tối đa 1 HS)</option>
                  <option value="fill">Chế độ A – Xếp đầy từng phòng</option>
                  <option value="mixClass">Chế độ C – Trộn học sinh các lớp</option>
                  <option value="constrained">Chế độ D – Theo ràng buộc đặc biệt</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-[#243836]">
              <input
                type="checkbox"
                checked={useExistingRoomCapacities}
                onChange={(e) => setUseExistingRoomCapacities(e.target.checked)}
                className="accent-[#0f5c54]"
              />
              Sử dụng sức chứa riêng của danh sách phòng hiện có
            </label>

            {!useExistingRoomCapacities && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs text-[#526764]">Sức chứa tối đa / phòng</label>
                  <input
                    type="number"
                    min={1}
                    value={capacityPerRoom}
                    onChange={(e) => setCapacityPerRoom(Math.max(1, Number(e.target.value) || 24))}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#526764]">Số phòng (trống = tự tính)</label>
                  <input
                    type="number"
                    min={1}
                    value={roomCountOverride}
                    onChange={(e) => setRoomCountOverride(e.target.value)}
                    placeholder="Tự tính tối thiểu"
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#526764]">Tiền tố phòng</label>
                  <input
                    value={roomPrefix}
                    onChange={(e) => setRoomPrefix(e.target.value)}
                    placeholder="P, A10..."
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#526764]">Số bắt đầu / Chữ số</label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      value={startRoomNumber}
                      onChange={(e) => setStartRoomNumber(Math.max(1, Number(e.target.value) || 1))}
                      className="w-1/2 rounded-lg border border-[#dce4e2] px-2 py-1.5 text-sm font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      min={1}
                      max={4}
                      value={roomDigits}
                      onChange={(e) => setRoomDigits(Math.max(1, Number(e.target.value) || 2))}
                      className="w-1/2 rounded-lg border border-[#dce4e2] px-2 py-1.5 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-[#526764]">Tòa nhà</label>
                  <input
                    value={building}
                    onChange={(e) => setBuilding(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#526764]">Tầng</label>
                  <input
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs text-[#526764]">Thứ tự sắp xếp trước khi chia</label>
              <select
                value={sortWithinRoom}
                onChange={(e) => setSortWithinRoom(e.target.value as SortMode)}
                className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white"
              >
                <option value="vietnameseName">Tên tiếng Việt A–Z</option>
                <option value="className">Theo lớp rồi đến tên</option>
                <option value="studentCode">Theo mã học sinh</option>
                <option value="seededRandom">Ngẫu nhiên có seed</option>
              </select>
            </div>

            {mode === 'constrained' && (
              <div className="rounded-lg border border-[#dce4e2] bg-[#f8fbfa] p-3 space-y-2">
                <div className="text-xs font-semibold text-[#142422]">Ràng buộc không xếp chung phòng</div>
                <div className="flex gap-1.5">
                  <select value={sepA} onChange={(e) => setSepA(e.target.value)} className="flex-1 rounded border border-[#dce4e2] bg-white px-2 py-1 text-xs">
                    <option value="">Chọn lớp 1</option>
                    {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={sepB} onChange={(e) => setSepB(e.target.value)} className="flex-1 rounded border border-[#dce4e2] bg-white px-2 py-1 text-xs">
                    <option value="">Chọn lớp 2</option>
                    {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (sepA && sepB && sepA !== sepB) {
                        setSeparatedGroups([...separatedGroups, [sepA, sepB]]);
                        setSepA(''); setSepB('');
                      }
                    }}
                    className="rounded bg-[#0f5c54] px-2.5 py-1 text-xs text-white"
                  >
                    Thêm
                  </button>
                </div>
                {separatedGroups.map(([a, b], i) => (
                  <div key={i} className="flex items-center justify-between text-xs text-[#243836]">
                    <span>Tách {a} và {b}</span>
                    <button
                      onClick={() => setSeparatedGroups(separatedGroups.filter((_, idx) => idx !== i))}
                      className="text-[#b91c1c]"
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={runTrialAllocation}
                className="flex-1 rounded-lg border border-[#0f5c54] bg-[#eef8f6] py-2 text-sm font-semibold text-[#0f5c54] hover:bg-[#d9f0ec]"
              >
                Chia thử & xem trước
              </button>
              <button
                disabled={!preview || !preview.invariants.valid || activeExam.roomsLocked}
                onClick={() => void handleConfirmAllocation()}
                className="flex-1 rounded-lg bg-[#0f5c54] py-2 text-sm font-semibold text-white hover:bg-[#0c4d46] disabled:opacity-45"
              >
                Xác nhận chính thức
              </button>
            </div>
          </div>

          {/* Preview Panel */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-[#dce4e2] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#142422]">Kết quả kiểm tra ràng buộc & xem trước</h2>
              {!preview ? (
                <p className="mt-4 text-sm text-[#526764]">
                  Chọn cấu hình bên trái và nhấn <strong>Chia thử & xem trước</strong>. Kết quả đã xác nhận hiện tại sẽ không bị ghi đè cho tới khi bạn bấm Xác nhận.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {preview.invariants.valid ? (
                    <div className="flex items-center gap-2 rounded-lg border border-[#b7dfd8] bg-[#eef8f6] px-3.5 py-2.5 text-sm text-[#0c4d46]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Đạt kiểm tra: <strong>{preview.invariants.totalAssigned}/{preview.invariants.totalEligible}</strong> HS · <strong>{preview.rooms.length}</strong> phòng · Không bỏ sót, không vượt sức chứa.
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-sm text-[#991b1b] space-y-1">
                      {preview.invariants.errors.map((err, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{err}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {preview.invariants.warnings.length > 0 && (
                    <div className="rounded-lg border border-[#e8d59e] bg-[#fef6e0] px-3.5 py-2 text-xs text-[#7c4d03] space-y-1">
                      {preview.invariants.warnings.slice(0, 4).map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  )}

                  <div className="divide-y divide-[#edf2f1]">
                    {preview.summary.map((s) => (
                      <div key={s.groupName} className="py-2 flex flex-wrap justify-between gap-2 text-sm">
                        <span className="font-semibold text-[#142422]">
                          {s.groupName} ({s.studentCount} HS → {s.roomCount} phòng)
                        </span>
                        <span className="font-mono text-xs text-[#0f5c54] tabular-nums">{s.distribution}</span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[300px] overflow-y-auto pr-1 pt-1">
                    {preview.rooms.map((r) => {
                      const count = Object.values(preview.studentRoomMap).filter((id) => id === r.id).length;
                      return (
                        <div key={r.id} className="rounded-lg border border-[#dce4e2] bg-[#f8fbfa] px-3 py-2 text-xs">
                          <div className="flex justify-between font-mono font-semibold">
                            <span>{r.code}</span>
                            <span className={count > r.capacity ? 'text-[#dc2626]' : 'text-[#0f5c54]'}>
                              {count}/{r.capacity}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#647a77] truncate">{r.gradeGroup || r.building}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {compareHistory.length > 1 && (
              <div className="rounded-xl border border-[#dce4e2] bg-white p-4">
                <h3 className="text-xs font-semibold text-[#526764] mb-2">So sánh các phương án vừa chạy thử</h3>
                <div className="space-y-1.5">
                  {compareHistory.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => setPreview(item.result)}
                      className="w-full flex items-center justify-between rounded-lg border border-[#e6eeec] px-3 py-2 text-xs hover:bg-[#eef8f6] text-left"
                    >
                      <span className="font-medium text-[#142422]">{item.label}</span>
                      <span className="font-mono text-[#0f5c54]">
                        {item.result.invariants.valid ? 'Hợp lệ' : 'Có lỗi'} · Xem lại
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void handleAddRoom()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus className="w-4 h-4" /> Thêm phòng
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium cursor-pointer hover:bg-[#f4f7f6]">
              <Upload className="w-4 h-4 text-[#526764]" />
              <span>Nhập phòng từ Excel</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void handleImportRooms(e)} className="hidden" />
            </label>
            {rooms.length > 0 && (
              <button
                onClick={() => exportRoomsListExcel(rooms)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium hover:bg-[#f4f7f6]"
              >
                <Download className="w-4 h-4 text-[#526764]" /> Xuất Excel phòng
              </button>
            )}
          </div>

          <div className="rounded-xl border border-[#dce4e2] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[780px]">
                <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
                  <tr>
                    <th className="py-2.5 px-3">Mã phòng</th>
                    <th className="py-2.5 px-3">Tên phòng</th>
                    <th className="py-2.5 px-3">Tòa / Tầng</th>
                    <th className="py-2.5 px-3 w-24">Sức chứa</th>
                    <th className="py-2.5 px-3 w-20">Sĩ số</th>
                    <th className="py-2.5 px-3">Dự phòng</th>
                    <th className="py-2.5 px-3">Ngừng dùng</th>
                    <th className="py-2.5 px-3">Ưu tiên hỗ trợ</th>
                    <th className="py-2.5 px-3 w-12"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2f1]">
                  {rooms.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-sm text-[#526764]">
                        Chưa có phòng thi nào. Hãy chạy chia phòng tự động hoặc thêm phòng thủ công.
                      </td>
                    </tr>
                  ) : (
                    rooms.map((r) => {
                      const count = students.filter((s) => s.roomId === r.id).length;
                      return (
                        <tr key={r.id}>
                          <td className="py-2 px-3">
                            <input
                              value={r.code}
                              onChange={(e) => void handleUpdateRoom(r, { code: e.target.value })}
                              className="w-24 rounded border border-[#dce4e2] px-2 py-1 text-xs font-mono font-semibold"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              value={r.name}
                              onChange={(e) => void handleUpdateRoom(r, { name: e.target.value })}
                              className="w-32 rounded border border-[#dce4e2] px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="py-2 px-3 text-xs text-[#526764]">
                            {r.building} · {r.floor}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min={1}
                              value={r.capacity}
                              onChange={(e) =>
                                void handleUpdateRoom(r, { capacity: Math.max(1, Number(e.target.value) || 1) })
                              }
                              className="w-20 rounded border border-[#dce4e2] px-2 py-1 text-xs font-mono tabular-nums"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono text-xs tabular-nums font-semibold">{count}</td>
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              checked={r.isReserve}
                              onChange={(e) => void handleUpdateRoom(r, { isReserve: e.target.checked })}
                              className="accent-[#0f5c54]"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              checked={r.disabled}
                              onChange={(e) => void handleUpdateRoom(r, { disabled: e.target.checked })}
                              className="accent-[#dc2626]"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              checked={r.priorityForSupport}
                              onChange={(e) => void handleUpdateRoom(r, { priorityForSupport: e.target.checked })}
                              className="accent-[#0f5c54]"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <button
                              onClick={() => void handleDeleteRoom(r)}
                              className="text-[#b91c1c] hover:bg-[#fef2f2] p-1 rounded"
                              aria-label="Xóa phòng"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
