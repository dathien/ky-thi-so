import React, { useState } from 'react';
import {
  Archive,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  DatabaseBackup,
  DoorOpen,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Grid3x3,
  Hash,
  Home,
  LayoutGrid,
  Menu,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  Users,
  UserCheck,
  Wifi,
  WifiOff,
  X,
  RefreshCw,
} from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { NavSectionId } from '../../types/exam';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface NavGroup {
  id: string;
  label: string;
  items: { id: NavSectionId; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'Tổng quan',
    items: [
      { id: 'dashboard', label: 'Trang chủ', icon: Home },
      { id: 'exams', label: 'Quản lý kỳ thi', icon: FolderKanban },
    ],
  },
  {
    id: 'prepare',
    label: 'Chuẩn bị kỳ thi',
    items: [
      { id: 'students', label: 'Danh sách học sinh', icon: Users },
      { id: 'numbering', label: 'Số báo danh', icon: Hash },
      { id: 'rooms', label: 'Chia phòng thi', icon: DoorOpen },
      { id: 'roomMap', label: 'Bản đồ phòng thi', icon: LayoutGrid },
      { id: 'seating', label: 'Sơ đồ chỗ ngồi', icon: Grid3x3 },
    ],
  },
  {
    id: 'organize',
    label: 'Tổ chức kỳ thi',
    items: [
      { id: 'schedule', label: 'Lịch thi', icon: CalendarDays },
      { id: 'proctors', label: 'Phân công giám thị', icon: ShieldCheck },
      { id: 'attendance', label: 'Điểm danh', icon: UserCheck },
      { id: 'papers', label: 'Thu bài thi', icon: ClipboardCheck },
    ],
  },
  {
    id: 'records',
    label: 'Hồ sơ và kết quả',
    items: [
      { id: 'printExport', label: 'In và xuất hồ sơ', icon: Printer },
      { id: 'results', label: 'Kết quả thi', icon: FileSpreadsheet },
      { id: 'reports', label: 'Thống kê báo cáo', icon: BarChart3 },
      { id: 'lookup', label: 'Tra cứu dự thi', icon: Search },
    ],
  },
  {
    id: 'system',
    label: 'Hệ thống',
    items: [
      { id: 'templates', label: 'Biểu mẫu', icon: FileText },
      { id: 'backup', label: 'Sao lưu và phục hồi', icon: DatabaseBackup },
      { id: 'settings', label: 'Cài đặt', icon: Settings },
      { id: 'guide', label: 'Hướng dẫn sử dụng', icon: BookOpen },
    ],
  },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeExam, exams, selectExam, activeSection, setActiveSection, saveState, lastSavedAt } =
    useExamContext();
  const { isOnline, offlineReady, needRefresh, applyUpdate } = useOnlineStatus();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true,
    prepare: true,
    organize: true,
    records: true,
    system: false,
  });

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelectNav = (id: NavSectionId) => {
    setActiveSection(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-[#dce4e2]">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#dce4e2] lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo size={30} />
          <span className="font-bold text-[#0f5c54] truncate">EXAM MANAGER PRO</span>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="p-1.5 rounded-lg text-[#526764] hover:bg-[#f4f7f6]"
          aria-label="Đóng menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1.5" aria-label="Menu chức năng">
        {NAV_GROUPS.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          const hasActive = group.items.some((it) => it.id === activeSection);
          return (
            <div key={group.id}>
              <button
                onClick={() => toggleGroup(group.id)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-semibold tracking-wide transition-colors ${
                  hasActive ? 'text-[#0f5c54]' : 'text-[#526764] hover:text-[#142422]'
                }`}
              >
                <span className="truncate">{group.label}</span>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
              {isOpen && (
                <div className="mt-0.5 space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleSelectNav(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[14.5px] transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#0f5c54] text-white font-medium'
                            : 'text-[#243836] hover:bg-[#eef8f6] hover:text-[#0f5c54]'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#526764]'}`} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-[#dce4e2] p-3 text-xs text-[#526764] space-y-1.5">
        <div className="flex items-center gap-1.5">
          {isOnline ? (
            <Wifi className="w-3.5 h-3.5 text-[#137368] shrink-0" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-[#c98208] shrink-0" />
          )}
          <span className="truncate">
            {isOnline
              ? offlineReady
                ? 'Trực tuyến · Sẵn sàng offline'
                : 'Đang trực tuyến'
              : 'Đang ngoại tuyến'}
          </span>
        </div>
        <div className="text-[11.5px] text-[#647a77] truncate">
          {saveState === 'saving'
            ? 'Đang lưu cục bộ...'
            : lastSavedAt
            ? `Đã lưu lúc ${lastSavedAt}`
            : 'Dữ liệu lưu trên thiết bị'}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f7f6] text-[#142422]">
      {/* Header */}
      <header className="no-print sticky top-0 z-40 h-[62px] bg-white border-b border-[#dce4e2] flex items-center justify-between gap-4 px-4 lg:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => setMobileOpen(true)}
            className="lg:hidden p-2 -ml-1 rounded-lg text-[#142422] hover:bg-[#f4f7f6] shrink-0"
            aria-label="Mở menu điều hướng"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            onClick={() => setActiveSection('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <BrandLogo size={32} />
            <span className="text-[16px] font-bold tracking-tight text-[#0f5c54] whitespace-nowrap shrink-0">
              EXAM MANAGER PRO
            </span>
          </button>

          {exams.length > 0 && (
            <div className="hidden md:flex items-center pl-3 border-l border-[#dce4e2] min-w-0">
              <label htmlFor="active-exam-select" className="sr-only">
                Kỳ thi đang làm việc
              </label>
              <select
                id="active-exam-select"
                value={activeExam?.id ?? ''}
                onChange={(e) => selectExam(e.target.value || null)}
                className="max-w-[280px] truncate rounded-lg border border-[#dce4e2] bg-[#f8fbfa] px-3 py-1.5 text-sm font-medium text-[#142422] focus:outline-none focus:ring-2 focus:ring-[#0f5c54]/30"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.status === 'archived' ? '[Lưu trữ] ' : ''}
                    {ex.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            onClick={() => setActiveSection('guide')}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap shrink-0"
            title="Hướng dẫn sử dụng"
          >
            <BookOpen className="w-4 h-4 text-[#526764]" />
            <span>Hướng dẫn</span>
          </button>
          <button
            onClick={() => setActiveSection('backup')}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap shrink-0"
            title="Sao lưu và phục hồi"
          >
            <DatabaseBackup className="w-4 h-4 text-[#526764]" />
            <span className="hidden sm:inline">Sao lưu</span>
          </button>
          <button
            onClick={() => setActiveSection('settings')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-[#243836] hover:bg-[#f4f7f6] whitespace-nowrap shrink-0"
            title="Cài đặt"
            aria-label="Cài đặt"
          >
            <Settings className="w-4 h-4 text-[#526764]" />
          </button>
        </div>
      </header>

      {/* PWA Update Banner */}
      {needRefresh && (
        <div className="no-print bg-[#fef6e0] border-b border-[#e8d59e] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-sm text-[#7c4d03]">
          <span>Đã có phiên bản mới của ứng dụng. Dữ liệu kỳ thi trên thiết bị được giữ nguyên khi cập nhật.</span>
          <button
            onClick={() => void applyUpdate()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#c98208] px-3 py-1 text-xs font-semibold text-white hover:bg-[#a96c05] whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Cập nhật ngay
          </button>
        </div>
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="no-print bg-[#fef6e0] border-b border-[#e8d59e] px-4 py-1.5 text-center text-xs font-medium text-[#7c4d03]">
          Thiết bị đang mất Internet — Các chức năng cốt lõi vẫn hoạt động bình thường với dữ liệu lưu trên máy.
        </div>
      )}

      {/* Active Demo Notice */}
      {activeExam?.isDemoData && (
        <div className="no-print bg-[#eef8f6] border-b border-[#cce6e1] px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0c4d46]">
          <span>
            Đang mở <strong>bộ dữ liệu minh họa (866 học sinh)</strong>. Dữ liệu này tách biệt hoàn toàn với dữ liệu thật của nhà trường.
          </span>
          <button
            onClick={() => setActiveSection('exams')}
            className="font-semibold underline hover:text-[#0f5c54] whitespace-nowrap"
          >
            Tạo kỳ thi thật
          </button>
        </div>
      )}

      {/* Main Body */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden lg:block w-[248px] shrink-0 sticky top-[62px] h-[calc(100vh-62px)]">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
            <div className="relative w-[276px] max-w-[85vw] h-full shadow-2xl">
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Content Viewport */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Mobile Exam Selector */}
          {exams.length > 0 && (
            <div className="no-print md:hidden px-4 pt-3">
              <select
                value={activeExam?.id ?? ''}
                onChange={(e) => selectExam(e.target.value || null)}
                className="w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-medium text-[#142422]"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.status === 'archived' ? '[Lưu trữ] ' : ''}
                    {ex.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeExam?.status === 'archived' && (
            <div className="no-print mx-4 lg:mx-7 mt-4 flex items-center gap-2 rounded-lg border border-[#e8d59e] bg-[#fef6e0] px-4 py-2.5 text-sm text-[#7c4d03]">
              <Archive className="w-4 h-4 shrink-0" />
              <span>Kỳ thi này đang ở trạng thái Lưu trữ. Bạn có thể xem, xuất hồ sơ hoặc khôi phục tại mục Quản lý kỳ thi.</span>
            </div>
          )}

          <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto">{children}</main>

          <footer className="no-print border-t border-[#dce4e2] bg-white px-4 lg:px-7 py-3.5 text-xs text-[#526764] flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>EXAM MANAGER PRO</strong> · Quản lý kỳ thi thông minh · Chia phòng chính xác – Tổ chức khoa học – Tiết kiệm thời gian.
            </span>
            <span className="font-medium text-[#243836]">
              Copyright © 2026 – Phát triển bởi Thầy Hồ Nguyễn Đa Thiện
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
};
