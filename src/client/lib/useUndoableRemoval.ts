import { useMutation } from "@tanstack/react-query";
import { toastAction } from "./toast";

interface Removal {
  message: string;
  remove: () => Promise<unknown>;
  restore: () => Promise<unknown>;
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
