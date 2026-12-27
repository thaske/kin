import { memo } from "react";
import { notePreview } from "../lib/notePreview";

/** Memoized because the notes list shows hundreds of these at once. */
export const NotePreview = memo(function NotePreview({
  text,
}: {
  text: string;
}) {
  return notePreview(text);
});
