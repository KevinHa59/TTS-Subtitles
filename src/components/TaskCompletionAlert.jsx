import { AlertTriangle, CheckCircle2, X } from "lucide-react";

export default function TaskCompletionAlert({
  actionLabel,
  actionIcon: ActionIcon,
  badge,
  message,
  onAction,
  onClose,
  title,
  variant = "success",
}) {
  const isWarning = variant === "warning";
  const hasAction = Boolean(actionLabel && onAction);
  const StatusIcon = isWarning ? AlertTriangle : CheckCircle2;

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label={title}
      className="fixed top-20 right-4 sm:right-6 z-50 max-w-sm sm:max-w-md w-full bg-slate-900/95 backdrop-blur-xl border border-amber-500/50 rounded-2xl p-4 shadow-2xl shadow-black/80 space-y-3 animate-in fade-in slide-in-from-top-3 duration-300 ring-1 ring-amber-500/20"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 shadow-md ${
              isWarning
                ? "bg-amber-500/20 text-amber-400 border-amber-500/30 shadow-amber-500/20"
                : "bg-emerald-500/20 text-emerald-400 border-emerald-500/30 shadow-emerald-500/20"
            }`}
          >
            <StatusIcon className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-white tracking-tight flex items-center gap-1.5">
              <span>{title}</span>
              {badge && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  {badge}
                </span>
              )}
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {message}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          title="Đóng thông báo"
          aria-label="Đóng thông báo"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2 pt-1 border-t border-slate-800">
        {hasAction && (
          <button
            type="button"
            onClick={() => {
              onAction();
              onClose();
            }}
            className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
          >
            {ActionIcon && <ActionIcon className="w-3.5 h-3.5 fill-current" />}
            <span>{actionLabel}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className={`${hasAction ? "" : "flex-1 "}py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer border border-slate-700`}
        >
          Đóng
        </button>
      </div>
    </aside>
  );
}
