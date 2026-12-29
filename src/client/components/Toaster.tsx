import { X } from "lucide-react";
import { dismissToast, useToasts } from "../lib/toast";
import { cn } from "../lib/utils";

/**
 * An open dialog makes the rest of the page unclickable, so each dialog shows
 * the toasts itself while the page hides its own.
 */
export function Toaster({ inDialog = false }: { inDialog?: boolean }) {
  const toasts = useToasts();
  return (
    <div
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-4",
        inDialog ? "bottom-4" : "bottom-24 in-[body:has(dialog[open])]:hidden",
      )}
    >
      {toasts.map(({ id, message, tone, action }) => (
        <div
          key={id}
          className={cn(
            "pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-white shadow-xl",
            tone === "error" ? "bg-toast-error" : "bg-toast",
          )}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{message}</span>
          {action ? (
            <button
              type="button"
              onClick={() => {
                dismissToast(id);
                action.run();
              }}
              className="shrink-0 cursor-pointer font-semibold text-leaf-pale hover:text-white"
            >
              {action.label}
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => dismissToast(id)}
            className="shrink-0 cursor-pointer text-white/60 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
