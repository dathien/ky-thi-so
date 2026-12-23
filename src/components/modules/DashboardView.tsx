import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Database,
  DoorOpen,
  FilePlus2,
  Printer,
  Upload,
  Zap,
} from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';
import { computeDashboardStats } from '../../core/statistics';
import { createDemoExamWithData } from '../../core/sampleData';
import { formatNumberVN } from '../../core/vietnamese';
import { EDUCATION_LEVEL_LABELS } from '../../types/exam';

export const DashboardView: React.FC = () => {
  const {
    activeExam,
    students,
    rooms,
    seatingConfigs,
    schedules,
    teachers,
    proctorAssignments,
    attendance,
    papers,
    scores,
    setActiveSection,
    openQuickWizard,
    refreshAll,
    notify,
  } = useExamContext();
  const [creatingDemo, setCreatingDemo] = useState(false);

  const stats = useMemo(
    () =>
      computeDashboardStats({
        exam: activeExam,
        students,
        rooms,
        seatingConfigs,
        schedules,
        teachers,
        proctorAssignments,
        attendance,
        papers,
        scores,
      }),
    [activeExam, students, rooms, seatingConfigs, schedules, teachers, proctorAssignments, attendance, papers, scores]
  );

  const handleLoadDemo = async () => {
    setCreatingDemo(true);
    try {
      const id = await createDemoExamWithData();
      await refreshAll(id);
      notify('Đã tạo kỳ thi minh họa với 866 học sinh (Khối 10, 11, 12).');
    } catch {
      notify('Không thể tạo dữ liệu minh họa.', 'error');
    } finally {
      setCreatingDemo(false);
    }
  };

  if (!activeExam) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-[#dce4e2] bg-white p-7 lg:p-10">
          <p className="text-sm font-medium text-[#0f5c54]">
            Quản lý kỳ thi thông minh · Xử lý an toàn trên thiết bị
          </p>
          <h1 className="mt-2 text-2xl lg:text-3xl font-bold text-[#142422] tracking-tight">
            Chia phòng chính xác – Tổ chức khoa học – Tiết kiệm thời gian
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] text-[#526764] leading-relaxed">
            Bắt đầu tổ chức kỳ thi trọn gói ngay trên trình duyệt mà không cần tạo tài khoản, không cần nhập khóa API và hoạt động ổn định ngay cả khi mất Internet. Toàn bộ danh sách học sinh được lưu cục bộ trên máy của bạn.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              onClick={() => setActiveSection('exams')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0f5c54] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0c4d46] transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4" />
              Tạo kỳ thi mới
            </button>
            <button
              onClick={openQuickWizard}
              className="inline-flex items-center gap-2 rounded-lg border border-[#0f5c54] bg-[#eef8f6] px-5 py-2.5 text-sm font-semibold text-[#0f5c54] hover:bg-[#d9f0ec] transition-colors whitespace-nowrap"
            >
              <Zap className="w-4 h-4" />
              Chia phòng thi nhanh
            </button>
            <button
              onClick={() => void handleLoadDemo()}
              disabled={creatingDemo}
              className="inline-flex items-center gap-2 rounded-lg border border-[#dce4e2] bg-white px-5 py-2.5 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Database className="w-4 h-4 text-[#526764]" />
              {creatingDemo ? 'Đang khởi tạo...' : 'Trải nghiệm dữ liệu minh họa (866 HS)'}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[#dce4e2] bg-white p-6">
          <h2 className="text-base font-semibold text-[#142422]">Quy trình sử dụng nhanh 5 bước</h2>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { step: '01', title: 'Tạo kỳ thi', desc: 'Nhập tên trường, tên kỳ thi và năm học áp dụng.' },
              { step: '02', title: 'Nhập danh sách', desc: 'Tải nhiều file Excel, CSV hoặc dán trực tiếp.' },
              { step: '03', title: 'Thiết lập', desc: 'Chọn định dạng SBD, sức chứa và chế độ chia.' },
              { step: '04', title: 'Chia phòng', desc: 'Cân bằng tự động, kiểm tra, chỉnh sửa và khóa.' },
              { step: '05', title: 'Xuất hồ sơ', desc: 'Tải Excel, Word, PDF hoặc in trực tiếp A4.' },
            ].map((item) => (
              <div key={item.step} className="border-t border-[#dce4e2] pt-3">
                <div className="font-mono text-xs font-semibold text-[#0f5c54] tabular-nums">Bước {item.step}</div>
                <div className="mt-1 font-semibold text-[#142422]">{item.title}</div>
                <p className="mt-1 text-sm text-[#526764] leading-snug">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const kpiCards = [
    { label: 'Tổng học sinh', value: stats.totalStudents, sub: `${stats.totalClasses} lớp · ${stats.totalGrades} khối` },
    { label: 'Số báo danh', value: stats.withSBD, sub: `Còn ${stats.totalStudents - stats.withSBD} chưa đánh` },
    { label: 'Phòng thi', value: stats.totalRooms, sub: `Chưa xếp: ${stats.unassignedRoom} HS` },
    { label: 'Môn / Ca thi', value: stats.totalSubjects, sub: `${schedules.length} ca đã lập lịch` },
    { label: 'Giám thị', value: stats.totalProctors, sub: `${proctorAssignments.length} lượt phân công` },
    { label: 'Vắng thi', value: stats.absentCount, sub: 'Theo dữ liệu điểm danh' },
    { label: 'Bài đã thu', value: stats.collectedPapers, sub: 'Đối chiếu phiếu thu' },
    { label: 'Bài đã chấm', value: stats.gradedCount, sub: 'Theo bảng kết quả' },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-[#526764]">
            {activeExam.schoolName} · {EDUCATION_LEVEL_LABELS[activeExam.level]} · {activeExam.academicYear}
          </div>
          <h1 className="mt-1 text-2xl font-bold text-[#142422] tracking-tight">
            {activeExam.name}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openQuickWizard}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46] transition-colors whitespace-nowrap"
          >
            <Zap className="w-4 h-4" />
            Chia phòng thi nhanh
          </button>
          <button
            onClick={() => setActiveSection('students')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#526764]" />
            Nhập danh sách
          </button>
          <button
            onClick={() => setActiveSection('printExport')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-[#526764]" />
            In hồ sơ
          </button>
        </div>
      </div>

      {/* Real-time KPI Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3.5" aria-label="Chỉ số thực tế kỳ thi">
        {kpiCards.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-[#dce4e2] bg-white p-4">
            <div className="text-xs font-medium text-[#526764]">{kpi.label}</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-[#142422] tabular-nums">
              {formatNumberVN(kpi.value)}
            </div>
            <div className="mt-1 text-xs text-[#647a77]">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* Progress & Quick Actions Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* 8-Step Preparation Progress */}
        <section className="lg:col-span-2 rounded-xl border border-[#dce4e2] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#142422]">Tiến độ chuẩn bị kỳ thi</h2>
              <p className="text-xs text-[#526764] mt-0.5">
                Tự động cập nhật từ dữ liệu thực của kỳ thi hiện tại.
              </p>
            </div>
            <div className="font-mono text-lg font-bold text-[#0f5c54] tabular-nums">
              {stats.completionPercent}%
            </div>
          </div>

          <div className="mt-3 h-2 w-full rounded-full bg-[#e6eeec] overflow-hidden">
            <div
              className="h-full bg-[#0f5c54] transition-all duration-300"
              style={{ width: `${stats.completionPercent}%` }}
            />
          </div>

          <div className="mt-5 divide-y divide-[#edf2f1]">
            {stats.progressSteps.map((step, i) => (
              <div key={step.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                      step.done
                        ? 'bg-[#0f5c54] text-white'
                        : 'bg-[#eef2f1] text-[#526764]'
                    }`}
                  >
                    {step.done ? <Check className="w-3.5 h-3.5" /> : i + 1}
                  </span>
                  <span className={`text-sm font-medium truncate ${step.done ? 'text-[#142422]' : 'text-[#526764]'}`}>
                    {step.label}
                  </span>
                </div>
                <span className="text-xs text-[#526764] font-mono tabular-nums whitespace-nowrap">
                  {step.detail}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Quick Actions Panel */}
        <section className="rounded-xl border border-[#dce4e2] bg-white p-5 flex flex-col">
          <h2 className="text-base font-semibold text-[#142422]">Thao tác nhanh</h2>
          <div className="mt-3 space-y-2 flex-1">
            {[
              { label: 'Tạo kỳ thi mới', icon: FilePlus2, target: 'exams' as const, desc: 'Thiết lập kỳ thi độc lập' },
              { label: 'Nhập danh sách học sinh', icon: Upload, target: 'students' as const, desc: 'Excel, CSV hoặc dán bảng' },
              { label: 'Đánh số báo danh', icon: DoorOpen, target: 'numbering' as const, desc: 'Tự động theo tên Việt A-Z' },
              { label: 'Chia phòng thi ngay', icon: DoorOpen, target: 'rooms' as const, desc: 'Cân bằng, trộn lớp, ràng buộc' },
              { label: 'In và xuất hồ sơ', icon: Printer, target: 'printExport' as const, desc: 'Excel, Word, PDF, ZIP' },
              { label: 'Xem hướng dẫn', icon: BookOpen, target: 'guide' as const, desc: 'Hướng dẫn từng bước chi tiết' },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  onClick={() => setActiveSection(action.target)}
                  className="w-full flex items-center justify-between gap-3 rounded-lg border border-[#e6eeec] px-3.5 py-2.5 text-left hover:border-[#0f5c54]/40 hover:bg-[#eef8f6] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-[#0f5c54] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#142422] truncate">{action.label}</div>
                      <div className="text-xs text-[#647a77] truncate">{action.desc}</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#8ea39f] shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
