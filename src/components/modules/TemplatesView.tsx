import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, Trash2, Upload } from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import { createId, db } from '../../db/database';
import { fillDocxTemplate, inspectDocxTemplate } from '../../services/docxService';
import type { CustomTemplate } from '../../types/exam';

const SUPPORTED_PLACEHOLDERS = [
  'ten_truong',
  'ten_ky_thi',
  'nam_hoc',
  'mon_thi',
  'ngay_thi',
  'phong_thi',
  'tong_hoc_sinh',
  'tong_bai_thi',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      resolve(res.split(',')[1] ?? '');
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const TemplatesView: React.FC = () => {
  const { activeExam, students, rooms, papers, schedules, notify, confirm } = useExamContext();
  const [templates, setTemplates] = useState<CustomTemplate[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState(rooms[0]?.id ?? '');

  const loadTemplates = async () => {
    const list = await db.templates.orderBy('updatedAt').reverse().toArray();
    setTemplates(list);
  };

  useEffect(() => {
    void loadTemplates();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isDocx = file.name.toLowerCase().endsWith('.docx');
    const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
    if (!isDocx && !isXlsx) {
      notify('Vui lòng chọn tệp Word (.docx) hoặc Excel (.xlsx).', 'warning');
      return;
    }

    try {
      const base64 = await fileToBase64(file);
      let placeholders: string[] = [];
      let warnings: string[] = [];
      if (isDocx) {
        const info = await inspectDocxTemplate(file);
        placeholders = info.placeholders;
        warnings = info.warnings;
      } else {
        warnings = ['Mẫu Excel được lưu để tham khảo và tái sử dụng. Điền tự động bằng placeholder hiện ưu tiên cho tệp Word (.docx).'];
      }
      const tpl: CustomTemplate = {
        id: createId('tpl'),
        name: file.name.replace(/\.(docx|xlsx)$/i, ''),
        type: isDocx ? 'docx' : 'xlsx',
        category: 'Biểu mẫu trường',
        fileName: file.name,
        fileDataBase64: base64,
        placeholders,
        warnings,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await db.templates.put(tpl);
      await loadTemplates();
      notify(`Đã lưu biểu mẫu "${tpl.name}".`);
    } catch {
      notify('Không thể đọc tệp biểu mẫu.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerateFromTemplate = async (tpl: CustomTemplate) => {
    if (!activeExam) {
      notify('Vui lòng chọn kỳ thi trước.', 'warning');
      return;
    }
    if (tpl.type === 'xlsx') {
      const binary = atob(tpl.fileDataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      saveAs(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), tpl.fileName);
      notify('Đã tải lại tệp mẫu Excel.');
      return;
    }
    const room = rooms.find((r) => r.id === selectedRoomId) ?? rooms[0];
    const roomStuCount = room ? students.filter((s) => s.roomId === room.id).length : students.length;
    const replacements: Record<string, string> = {
      ten_truong: activeExam.schoolName,
      ten_ky_thi: activeExam.name,
      nam_hoc: activeExam.academicYear,
      mon_thi: schedules[0]?.subjectName ?? '',
      ngay_thi: schedules[0]?.date ?? activeExam.startDate,
      phong_thi: room?.code ?? '',
      tong_hoc_sinh: String(roomStuCount),
      tong_bai_thi: String(papers.filter((p) => p.submitted).length),
    };
    const blob = await fillDocxTemplate(tpl.fileDataBase64, replacements);
    saveAs(blob, `${tpl.name}_${activeExam.academicYear}.docx`);
    notify('Đã điền thông tin kỳ thi vào mẫu Word.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Biểu mẫu riêng của trường</h1>
          <p className="text-sm text-[#526764]">
            Tải mẫu Word (.docx) hoặc Excel (.xlsx) để lưu dùng lại. Hệ thống tự nhận diện các trường đặt trong dấu <code>{'{{...}}'}</code>.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-[#0c4d46]">
          <Upload className="w-4 h-4" />
          <span>Tải biểu mẫu lên</span>
          <input type="file" accept=".docx,.xlsx" onChange={(e) => void handleUpload(e)} className="hidden" />
        </label>
      </div>

      <div className="rounded-xl border border-[#dce4e2] bg-white p-4 space-y-2">
        <div className="text-xs font-semibold text-[#142422]">Các trường dữ liệu hỗ trợ trong file Word (.docx):</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-[#0f5c54]">
          {SUPPORTED_PLACEHOLDERS.map((p) => (
            <span key={p}>{`{{${p}}}`}</span>
          ))}
        </div>
      </div>

      {rooms.length > 0 && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[#526764]">Phòng áp dụng khi xuất:</span>
          <select value={selectedRoomId} onChange={(e) => setSelectedRoomId(e.target.value)} className="rounded-lg border border-[#dce4e2] bg-white px-3 py-1.5 font-mono text-sm">
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.code}</option>)}
          </select>
        </div>
      )}

      {templates.length === 0 ? (
        <div className="rounded-xl border border-[#dce4e2] bg-white p-10 text-center text-sm text-[#526764]">
          Chưa có biểu mẫu riêng nào được tải lên.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.map((tpl) => (
            <div key={tpl.id} className="rounded-xl border border-[#dce4e2] bg-white p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-[#526764]">{tpl.type.toUpperCase()} · {tpl.fileName}</div>
                  <h3 className="font-bold text-[#142422]">{tpl.name}</h3>
                </div>
                <button
                  onClick={async () => {
                    if (await confirm({ title: 'Xóa biểu mẫu?', message: `Xóa "${tpl.name}" khỏi bộ nhớ thiết bị.`, danger: true })) {
                      await db.templates.delete(tpl.id);
                      await loadTemplates();
                    }
                  }}
                  className="text-[#b91c1c] p-1"
                  aria-label="Xóa biểu mẫu"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {tpl.placeholders.length > 0 && (
                <div className="text-xs text-[#0f5c54] font-mono">
                  Tìm thấy: {tpl.placeholders.join(', ')}
                </div>
              )}
              {tpl.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5 text-xs text-[#7c4d03] bg-[#fef6e0] rounded p-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
              <button
                onClick={() => void handleGenerateFromTemplate(tpl)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Download className="w-3.5 h-3.5" />
                {tpl.type === 'docx' ? 'Điền dữ liệu & tải Word' : 'Tải mẫu Excel'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
