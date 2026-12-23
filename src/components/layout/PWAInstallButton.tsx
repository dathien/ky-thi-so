import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={() => void install()}
        className={`flex items-center gap-2 rounded-lg bg-[#0f5c54] text-white font-medium hover:bg-[#0c4d46] transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Cài đặt ứng dụng</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-2 rounded-lg border border-[#0f5c54]/30 bg-white text-[#0f5c54] font-medium hover:bg-[#eef8f6] transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Cài đặt ứng dụng</span>
        </button>
        {showIOSGuide && (
          <div className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl border border-[#dce4e2]">
              <h3 className="text-base font-semibold text-[#142422]">
                Cài đặt trên iPhone / iPad
              </h3>
              <ol className="mt-3 space-y-2 text-sm text-[#526764] list-decimal pl-5">
                <li>Chạm vào nút <strong>Chia sẻ</strong> trên thanh công cụ Safari.</li>
                <li>Cuộn xuống và chọn <strong>Thêm vào MH chính</strong>.</li>
                <li>Nhấn <strong>Thêm</strong> để mở như ứng dụng độc lập.</li>
              </ol>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#0f5c54] py-2 text-sm font-medium text-white hover:bg-[#0c4d46]"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
