import { useMutation } from "@tanstack/react-query";
import { Paperclip, Trash2 } from "lucide-react";
import type { Note } from "../../shared/types";
import { api } from "../api";
import { isImageFile } from "../lib/utils";

export function NoteAttachments({
  note,
  editable = false,
}: {
  note: Note;
  editable?: boolean;
}) {
  const remove = useMutation({
    mutationFn: (attachmentId: number) =>
      api.deleteAttachment(note.id, attachmentId),
  });
  if (!note.attachments.length) return null;
  return (
    <ul className="mt-2 space-y-2">
      {note.attachments.map((file) => {
        const url = `/uploads/${encodeURIComponent(file.file_path)}`;
        return (
          <li key={file.id}>
            {!file.issue && isImageFile(file.file_path) ? (
              <a
                href={url}
                title={file.original_name}
                download={file.issue ? file.original_name : undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="block"
              >
                <img
                  loading="lazy"
                  src={url}
                  alt={file.original_name}
                  className="mb-1 max-h-48 max-w-full rounded-lg border border-line object-contain"
                />
              </a>
            ) : null}
            <div className="flex items-center gap-2">
              <a
                href={url}
                title={file.original_name}
                download={file.issue ? file.original_name : undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-leaf hover:underline [overflow-wrap:anywhere]"
              >
                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                {/^S\d+\.md$/i.test(file.original_name)
                  ? "Original text"
                  : file.original_name}
                {file.issue ? ` · ${file.issue}` : ""}
              </a>
              {editable ? (
                <button
                  type="button"
                  className="cursor-pointer text-ink-muted hover:text-danger"
                  disabled={remove.isPending}
                  aria-label={`Remove ${file.original_name}`}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Remove ${file.original_name} from this note?`,
                      )
                    )
                      remove.mutate(file.id);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
