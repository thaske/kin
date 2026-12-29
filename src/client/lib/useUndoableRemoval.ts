import { useMutation } from "@tanstack/react-query";
import { toastAction } from "./toast";

interface Removal {
  message: string;
  remove: () => Promise<unknown>;
  restore: () => Promise<unknown>;
}

/** Restores every link it can before reporting one whose note is gone. */
export async function relinkNotes<T>(
  notes: T[],
  link: (note: T) => Promise<unknown>,
): Promise<void> {
  const results = await Promise.allSettled(notes.map(link));
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}

/** Removes something at once and offers "Undo" instead of asking first. */
export function useUndoableRemoval() {
  const undo = useMutation({
    mutationFn: (restore: Removal["restore"]) => restore(),
  });
  return useMutation({
    mutationFn: ({ remove }: Removal) => remove(),
    onSuccess: (_result, { message, restore }) =>
      toastAction(message, "Undo", () => undo.mutate(restore)),
  });
}
