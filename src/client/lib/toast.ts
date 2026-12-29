import { useSyncExternalStore } from "react";

export interface Toast {
  id: number;
  message: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void };
}

const DURATION_MS = 7000;
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

export function dismissToast(id: number) {
  set(toasts.filter((t) => t.id !== id));
}

function show(toast: Omit<Toast, "id">) {
  const id = nextId++;
  // Repeating a message (e.g. several failed requests) replaces the old toast,
  // but each Undo stays, as nothing else can bring its item back.
  const plain = toasts.filter((t) => !t.action && t.message !== toast.message);
  const kept = plain.slice(-2);
  set([
    ...toasts.filter((t) => t.action || kept.includes(t)),
    { ...toast, id },
  ]);
  setTimeout(() => dismissToast(id), DURATION_MS);
}

export function toastError(message: string) {
  show({ message, tone: "error" });
}

export function toastInfo(message: string) {
  show({ message, tone: "info" });
}

export function toastAction(message: string, label: string, run: () => void) {
  show({ message, tone: "info", action: { label, run } });
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => toasts,
  );
}
