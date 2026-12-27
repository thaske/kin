import { useSyncExternalStore } from "react";

export interface ViewableFile {
  name: string;
  /** Where the file is shown from; its extension decides how. */
  url: string;
  downloadUrl: string;
}

let current: ViewableFile | null = null;
const listeners = new Set<() => void>();

function show(file: ViewableFile | null): void {
  current = file;
  for (const listener of listeners) listener();
}

/** Shows a file over the app, from anywhere in it. */
export function openAttachment(file: ViewableFile): void {
  show(file);
}

export function closeAttachment(): void {
  show(null);
}

export function useOpenAttachment(): ViewableFile | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
