import { useMutation } from "@tanstack/react-query";
import { FileText, Trash2 } from "lucide-react";
import type { Note } from "../../shared/types";
import { api } from "../api";
import { uploadUrl } from "../lib/trees";
import { cn, isImageFile } from "../lib/utils";

function attachmentLabel(name: string): string {
  return /^S\d+\.md$/i.test(name) ? "Original text" : name;
}

function fileExtension(name: string): string {
  const match = name.match(/\.([a-z0-9]{1,6})$/i);
  return match ? match[1].toUpperCase() : "FILE";
}

export function NoteAttachments({
  note,
  editable = false,
  className,
}: {
  note: Note;
  editable?: boolean;
  className?: string;
}) {
  const remove = useMutation({
    mutationFn: (attachmentId: number) =>
      api.deleteAttachment(note.id, attachmentId),
  });
  if (!note.attachments.length) return null;

  return (
    <ul
      className={cn(
        "mt-2 grid grid-cols-[repeat(auto-fill,minmax(6.75rem,7.75rem))] gap-3",
        className,
      )}
    >
      {note.attachments.map((file) => {
        const url = uploadUrl(file.file_path);
        const label = attachmentLabel(file.original_name);
        const image = isImageFile(file.file_path);
        return (
          <li key={file.id} className="group relative min-w-0">
            <a
              href={url}
              title={label}
              target="_blank"
              rel="noopener noreferrer"
              className="block focus-visible:outline-none"
            >
              <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-line bg-panel transition-colors group-hover:border-line-bold group-focus-visible:ring-2 group-focus-visible:ring-leaf/40">
                {image ? (
                  <img
                    loading="lazy"
                    src={url}
                    alt={label}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-ink-subtle transition-colors group-hover:text-ink">
                    <FileText className="h-6 w-6 stroke-[1.5]" />
                    <span className="text-[10px] font-semibold tracking-wider text-ink-faint">
                      {fileExtension(file.original_name)}
                    </span>
                  </div>
                )}
              </div>
              <span className="mt-1.5 block truncate text-[11px] text-ink-muted transition-colors group-hover:text-leaf">
                {label}
              </span>
            </a>
            {editable ? (
              <button
                type="button"
                className="reveal-on-hover absolute right-1.5 top-1.5 cursor-pointer rounded-md border border-line/80 bg-surface/90 p-1 text-ink-muted shadow-xs backdrop-blur-xs transition-colors hover:border-danger-line hover:bg-danger-wash hover:text-danger disabled:opacity-50"
                disabled={remove.isPending}
                aria-label={`Remove ${file.original_name}`}
                title={`Remove ${file.original_name}`}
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
          </li>
        );
      })}
    </ul>
  );
}
