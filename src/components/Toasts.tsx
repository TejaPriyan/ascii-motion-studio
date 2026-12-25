import { LuCircleAlert, LuCircleCheck, LuInfo, LuX } from 'react-icons/lu';
import { dismissToast, useApp } from '../store/store';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  if (!toasts.length) return null;
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.kind === 'error' ? LuCircleAlert : t.kind === 'success' ? LuCircleCheck : LuInfo;
        return (
          <div key={t.id} className="toast" data-kind={t.kind} role={t.kind === 'error' ? 'alert' : 'status'}>
            <Icon size={17} aria-hidden="true" />
            <p>{t.text}</p>
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
              <LuX size={15} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
