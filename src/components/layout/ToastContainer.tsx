import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';

export const ToastAndConfirmHost: React.FC = () => {
  const { toasts, dismissToast, pendingConfirm } = useExamContext();

  return (
    <>
      {toasts.length > 0 && (
        <div
          className="no-print fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
          role="status"
          aria-live="polite"
        >
          {toasts.map((t) => {
            const tone =
              t.type === 'success'
                ? 'bg-[#0f5c54] text-white'
                : t.type === 'warning'
                ? 'bg-[#b45309] text-white'
                : t.type === 'error'
                ? 'bg-[#b91c1c] text-white'
                : 'bg-[#1f2f2d] text-white';
            const Icon =
              t.type === 'success'
                ? CheckCircle2
                : t.type === 'warning'
                ? AlertTriangle
                : t.type === 'error'
                ? XCircle
                : Info;
            return (
              <div
                key={t.id}
                className={`${tone} flex items-start gap-2.5 rounded-lg px-4 py-3 text-sm shadow-lg transition-all`}
              >
                <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1 leading-snug">{t.message}</span>
                <button
                  onClick={() => dismissToast(t.id)}
                  className="opacity-75 hover:opacity-100 shrink-0"
                  aria-label="Đóng thông báo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {pendingConfirm && (
        <ConfirmDialog
          open
          title={pendingConfirm.opts.title}
          message={pendingConfirm.opts.message}
          confirmLabel={pendingConfirm.opts.confirmLabel}
          cancelLabel={pendingConfirm.opts.cancelLabel}
          danger={pendingConfirm.opts.danger}
          onConfirm={() => pendingConfirm.resolve(true)}
          onCancel={() => pendingConfirm.resolve(false)}
        />
      )}
    </>
  );
};

// Exported standalone modal rendered inside ExamProvider
export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, confirmLabel = 'Xác nhận', cancelLabel = 'Hủy bỏ', danger, onConfirm, onCancel }) => {
  if (!open) return null;
  return (
    <div className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl border border-[#dce4e2]">
        <h3 className="text-lg font-semibold text-[#142422]">{title}</h3>
        <p className="mt-2 text-sm text-[#526764] leading-relaxed whitespace-pre-line">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            onClick={onCancel}
            className="rounded-lg border border-[#dce4e2] bg-white px-4 py-2 text-sm font-medium text-[#142422] hover:bg-[#f4f7f6] whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white whitespace-nowrap ${
              danger ? 'bg-[#dc2626] hover:bg-[#b91c1c]' : 'bg-[#0f5c54] hover:bg-[#0c4d46]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
