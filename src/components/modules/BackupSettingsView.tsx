import React, { useState } from 'react';
import { AlertTriangle, Download, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import {
  clearAllAppData,
  deleteExamCascade,
  exportBackupPayload,
  restoreBackupPayload,
  saveSettings,
  validateBackupPayload,
} from '../../db/database';
import { decryptBackupJson, encryptBackupJson, isEncryptedEnvelope } from '../../core/crypto';
import { PWAInstallButton } from '../layout/PWAInstallButton';

export const BackupSettingsView: React.FC<{ tab: 'backup' | 'settings' }> = ({ tab }) => {
  const { activeExam, settings, reloadSettings, refreshAll, notify, confirm } = useExamContext();
  const [backupPassword, setBackupPassword] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreMode, setRestoreMode] = useState<'replace' | 'merge'>('replace');

  const [schoolName, setSchoolName] = useState(settings.defaultSchoolName);
  const [governingBody, setGoverningBody] = useState(settings.defaultGoverningBody);
  const [defaultCapacity, setDefaultCapacity] = useState(settings.defaultCapacity);
  const [defaultPaperSize, setDefaultPaperSize] = useState(settings.defaultPaperSize);

  const handleExportBackup = async () => {
    try {
      const payload = await exportBackupPayload();
      const jsonStr = JSON.stringify(payload, null, 2);
      const stamp = new Date().toISOString().slice(0, 10);
      if (backupPassword.trim()) {
        const encrypted = await encryptBackupJson(jsonStr, backupPassword.trim());
        saveAs(
          new Blob([JSON.stringify(encrypted, null, 2)], { type: 'application/json' }),
          `ExamManagerPro_Backup_Encrypted_${stamp}.json`
        );
        notify('Đã xuất bản sao lưu có mã hóa AES-256-GCM.');
      } else {
        saveAs(
          new Blob([jsonStr], { type: 'application/json' }),
          `ExamManagerPro_Backup_${stamp}.json`
        );
        notify('Đã xuất bản sao lưu toàn bộ dữ liệu (.json).');
      }
    } catch {
      notify('Không thể xuất bản sao lưu.', 'error');
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rawText = await file.text();
      let parsed: unknown = JSON.parse(rawText);
      if (isEncryptedEnvelope(parsed)) {
        if (!restorePassword.trim()) {
          notify('Bản sao lưu này được mã hóa. Hãy nhập mật khẩu giải mã trước khi chọn tệp.', 'warning');
          return;
        }
        try {
          const decrypted = await decryptBackupJson(parsed, restorePassword.trim());
          parsed = JSON.parse(decrypted);
        } catch {
          notify('Mật khẩu giải mã không chính xác hoặc tệp bị hỏng.', 'error');
          return;
        }
      }
      const check = validateBackupPayload(parsed);
      if (!check.valid || !check.payload) {
        notify(check.error || 'Tệp sao lưu không hợp lệ.', 'error');
        return;
      }
      const countExams = check.payload.data.exams.length;
      const countStudents = check.payload.data.students.length;
      const ok = await confirm({
        title: 'Xác nhận phục hồi dữ liệu?',
        message: `Tệp hợp lệ (phiên bản ${check.payload.schemaVersion}): ${countExams} kỳ thi, ${countStudents} học sinh.\nChế độ: ${
          restoreMode === 'replace' ? 'Ghi đè toàn bộ dữ liệu hiện tại' : 'Gộp thêm vào dữ liệu hiện có'
        }.`,
        confirmLabel: 'Phục hồi ngay',
        danger: restoreMode === 'replace',
      });
      if (!ok) return;
      await restoreBackupPayload(check.payload, restoreMode);
      await refreshAll();
      notify(`Đã phục hồi ${countExams} kỳ thi và ${countStudents} học sinh.`);
    } catch {
      notify('Lỗi đọc hoặc phục hồi tệp sao lưu.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleDeleteCurrentExam = async () => {
    if (!activeExam) return;
    const ok = await confirm({
      title: `Xóa kỳ thi "${activeExam.name}"?`,
      message: 'Dữ liệu học sinh, phòng, lịch và điểm của kỳ thi này sẽ bị xóa vĩnh viễn.',
      confirmLabel: 'Xóa kỳ thi',
      danger: true,
    });
    if (!ok) return;
    await deleteExamCascade(activeExam.id);
    await refreshAll(null);
    notify('Đã xóa dữ liệu kỳ thi hiện tại.');
  };

  const handleClearAll = async () => {
    const ok = await confirm({
      title: 'Xóa toàn bộ dữ liệu cá nhân?',
      message: 'Tất cả kỳ thi, danh sách học sinh, giáo viên, biểu mẫu và cài đặt sẽ bị xóa hoàn toàn khỏi trình duyệt. Hành động này không thể hoàn tác nếu chưa sao lưu.',
      confirmLabel: 'Xóa tất cả',
      danger: true,
    });
    if (!ok) return;
    await clearAllAppData();
    await refreshAll(null);
    await reloadSettings();
    notify('Đã xóa sạch toàn bộ dữ liệu khỏi thiết bị.');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings({
      ...settings,
      defaultSchoolName: schoolName.trim(),
      defaultGoverningBody: governingBody.trim(),
      defaultCapacity: Math.max(1, defaultCapacity),
      defaultPaperSize,
    });
    await reloadSettings();
    notify('Đã lưu cài đặt mặc định.');
  };

  if (tab === 'settings') {
    return (
      <div className="space-y-5 max-w-2xl">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Cài đặt hệ thống</h1>
          <p className="text-sm text-[#526764]">Thông tin mặc định khi tạo kỳ thi mới và cài đặt ứng dụng PWA.</p>
        </div>

        <form onSubmit={(e) => void handleSaveSettings(e)} className="rounded-xl border border-[#dce4e2] bg-white p-5 space-y-4">
          <div>
            <label className="text-xs font-medium text-[#526764]">Tên trường mặc định</label>
            <input value={schoolName} onChange={(e) => setSchoolName(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium text-[#526764]">Đơn vị quản lý mặc định</label>
            <input value={governingBody} onChange={(e) => setGoverningBody(e.target.value)} placeholder="Sở GD&ĐT / Phòng GD&ĐT" className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-[#526764]">Sức chứa phòng mặc định</label>
              <input type="number" min={1} value={defaultCapacity} onChange={(e) => setDefaultCapacity(Number(e.target.value) || 24)} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label className="text-xs font-medium text-[#526764]">Khổ giấy PDF mặc định</label>
              <select value={defaultPaperSize} onChange={(e) => setDefaultPaperSize(e.target.value as 'A4' | 'A5' | 'A3')} className="mt-1 w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm">
                <option value="A4">A4</option>
                <option value="A5">A5</option>
                <option value="A3">A3</option>
              </select>
            </div>
          </div>
          <button type="submit" className="rounded-lg bg-[#0f5c54] px-5 py-2 text-sm font-semibold text-white">Lưu cài đặt</button>
        </form>

        <div className="rounded-xl border border-[#dce4e2] bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#142422]">Cài đặt ứng dụng PWA (dùng offline)</h2>
          <p className="text-xs text-[#526764]">
            Cài đặt EXAM MANAGER PRO lên màn hình chính Windows, macOS hoặc Android để mở nhanh như phần mềm độc lập và làm việc khi không có Internet.
          </p>
          <PWAInstallButton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-[#142422]">Sao lưu, phục hồi và bảo mật dữ liệu</h1>
        <p className="text-sm text-[#526764]">
          Toàn bộ dữ liệu được lưu trên trình duyệt bằng IndexedDB và không tự động gửi đi bất kỳ máy chủ bên ngoài nào.
        </p>
      </div>

      <div className="rounded-xl border border-[#e8d59e] bg-[#fef6e0] p-4 flex items-start gap-2.5 text-sm text-[#7c4d03]">
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
        <div>
          <strong>Cảnh báo quan trọng:</strong> Bộ nhớ trình duyệt (IndexedDB) có thể bị xóa nếu bạn xóa dữ liệu duyệt web, dùng chế độ ẩn danh hoặc đổi máy tính. Không nên xem đây là nơi lưu trữ duy nhất — hãy thường xuyên tải bản sao lưu <code>.json</code> về máy.
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#dce4e2] bg-white p-5 space-y-3">
          <h2 className="text-base font-bold text-[#142422]">Xuất bản sao lưu</h2>
          <p className="text-xs text-[#526764]">
            Nhập mật khẩu nếu muốn mã hóa tệp sao lưu bằng chuẩn AES-256-GCM (PBKDF2).
          </p>
          <input
            type="password"
            value={backupPassword}
            onChange={(e) => setBackupPassword(e.target.value)}
            placeholder="Mật khẩu bảo vệ (tùy chọn)"
            className="w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
          />
          <button
            onClick={() => void handleExportBackup()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0f5c54] px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Download className="w-4 h-4" />
            Tải bản sao lưu (.json)
          </button>
        </div>

        <div className="rounded-xl border border-[#dce4e2] bg-white p-5 space-y-3">
          <h2 className="text-base font-bold text-[#142422]">Phục hồi từ tệp sao lưu</h2>
          <select value={restoreMode} onChange={(e) => setRestoreMode(e.target.value as 'replace' | 'merge')} className="w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm">
            <option value="replace">Ghi đè toàn bộ dữ liệu hiện tại</option>
            <option value="merge">Gộp thêm vào dữ liệu hiện tại</option>
          </select>
          <input
            type="password"
            value={restorePassword}
            onChange={(e) => setRestorePassword(e.target.value)}
            placeholder="Mật khẩu giải mã (nếu tệp có mã hóa)"
            className="w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm"
          />
          <label className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#0f5c54] bg-[#eef8f6] px-4 py-2.5 text-sm font-semibold text-[#0f5c54] cursor-pointer hover:bg-[#d9f0ec]">
            <Upload className="w-4 h-4" />
            Chọn tệp sao lưu
            <input type="file" accept=".json" onChange={(e) => void handleRestoreFile(e)} className="hidden" />
          </label>
        </div>
      </div>

      <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2]/60 p-5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-[#991b1b] text-sm">
          <ShieldAlert className="w-4 h-4" /> Vùng xóa dữ liệu
        </div>
        <div className="flex flex-wrap gap-2.5">
          {activeExam && (
            <button
              onClick={() => void handleDeleteCurrentExam()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#fecaca] bg-white px-3.5 py-2 text-xs font-semibold text-[#b91c1c] hover:bg-[#fef2f2]"
            >
              <Trash2 className="w-3.5 h-3.5" /> Xóa kỳ thi hiện tại
            </button>
          )}
          <button
            onClick={() => void handleClearAll()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#dc2626] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#b91c1c]"
          >
            <Trash2 className="w-3.5 h-3.5" /> Xóa toàn bộ dữ liệu cá nhân
          </button>
        </div>
      </div>
    </div>
  );
};
