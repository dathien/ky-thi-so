import React from 'react';
import { useExamContext } from '../../hooks/ExamContext';

export const GuideView: React.FC = () => {
  const { setActiveSection, openQuickWizard } = useExamContext();

  const steps = [
    {
      num: 'Bước 1',
      title: 'Tạo kỳ thi mới',
      text: 'Vào mục Quản lý kỳ thi → nhấn Tạo kỳ thi mới. Nhập tên trường, tên kỳ thi, năm học và các khối lớp. Nếu chỉ muốn thử nghiệm, có thể chọn nút tạo dữ liệu minh họa 866 học sinh.',
      action: { label: 'Mở Quản lý kỳ thi', onClick: () => setActiveSection('exams') },
    },
    {
      num: 'Bước 2',
      title: 'Nhập danh sách học sinh',
      text: 'Hỗ trợ tải nhiều file Excel (.xlsx, .xls), CSV hoặc dán trực tiếp từ Excel. Ứng dụng tự gợi ý cột Họ tên, Ngày sinh, Lớp và cho phép sửa ánh xạ trước khi lưu chính thức.',
      action: { label: 'Nhập danh sách', onClick: () => setActiveSection('students') },
    },
    {
      num: 'Bước 3',
      title: 'Đánh số báo danh và thiết lập',
      text: 'Chọn mẫu SBD (0001, A001, 10001, 260001...) và sắp xếp theo đúng tên tiếng Việt A–Z. Sau khi kiểm tra không trùng lặp, bấm Áp dụng và Khóa SBD nếu cần.',
      action: { label: 'Đánh số báo danh', onClick: () => setActiveSection('numbering') },
    },
    {
      num: 'Bước 4',
      title: 'Chia phòng và xếp chỗ ngồi',
      text: 'Chọn chia chung toàn trường hoặc riêng từng khối/lớp, chế độ cân bằng sĩ số (chênh lệch tối đa 1 HS) hoặc trộn lớp. Vào Bản đồ phòng để chuyển học sinh và Sơ đồ chỗ ngồi để kéo thả đổi chỗ, phân mã đề xen kẽ.',
      action: { label: 'Chia phòng thi', onClick: () => setActiveSection('rooms') },
    },
    {
      num: 'Bước 5',
      title: 'Xuất hồ sơ và sao lưu an toàn',
      text: 'Xuất thật các file Excel (.xlsx), Word (.docx), PDF tiếng Việt hoặc đóng gói ZIP toàn bộ phòng. Cuối buổi, vào mục Sao lưu để tải tệp .json dự phòng về máy tính.',
      action: { label: 'In và xuất hồ sơ', onClick: () => setActiveSection('printExport') },
    },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Hướng dẫn sử dụng nhanh</h1>
          <p className="text-sm text-[#526764]">
            Tóm tắt 5 bước tổ chức kỳ thi ngắn gọn, dễ hiểu dành cho giáo viên và cán bộ khảo thí.
          </p>
        </div>
        <button
          onClick={openQuickWizard}
          className="rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46]"
        >
          Mở Chia phòng thi nhanh
        </button>
      </div>

      <div className="space-y-3">
        {steps.map((s) => (
          <div key={s.num} className="rounded-xl border border-[#dce4e2] bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono text-xs font-semibold text-[#0f5c54]">{s.num}</div>
              <h2 className="text-base font-bold text-[#142422]">{s.title}</h2>
              <p className="text-sm text-[#526764] leading-relaxed">{s.text}</p>
            </div>
            <button
              onClick={s.action.onClick}
              className="rounded-lg border border-[#0f5c54]/30 bg-[#eef8f6] px-4 py-2 text-xs font-semibold text-[#0f5c54] hover:bg-[#d9f0ec] whitespace-nowrap shrink-0"
            >
              {s.action.label}
            </button>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[#dce4e2] bg-white p-5 space-y-2.5 text-sm text-[#243836]">
        <h2 className="text-base font-bold text-[#142422]">Lưu ý quan trọng về dữ liệu & quy chế</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[#526764]">
          <li>Dữ liệu học sinh mặc định được lưu hoàn toàn trên trình duyệt của bạn (IndexedDB), không gửi lên máy chủ bên ngoài.</li>
          <li>Không nên chỉ dựa vào trình duyệt để lưu trữ lâu dài — hãy sao lưu file <code>.json</code> (có thể đặt mật khẩu mã hóa) sau mỗi đợt thao tác quan trọng.</li>
          <li>Ứng dụng không tự động xóa học sinh trùng tên để tránh mất dữ liệu thật; chỉ cảnh báo để người quản lý kiểm tra.</li>
          <li>Các biên bản tự thiết kế trong mục In và xuất hồ sơ là biểu mẫu tham khảo tiện ích, giáo viên có thể tải mẫu Word riêng của trường ở mục Biểu mẫu.</li>
        </ul>
      </div>
    </div>
  );
};
