import type { Note } from "../../shared/types";
import { cn, sourceBeyondTitle } from "../lib/utils";
import { NOTE_STATUSES } from "./noteStatus";
import { LinkedText } from "./ui/primitives";

/** Nearly every note is processed evidence, so only the others say what they are. */
export function NoteDetails({
  note,
}: {
  note: Pick<Note, "title" | "source"> & Partial<Pick<Note, "kind" | "status">>;
}) {
  const source = sourceBeyondTitle(note);
  const kind = note.kind === "evidence" ? null : note.kind;
  const status =
    note.status === "processed"
      ? undefined
      : NOTE_STATUSES.find(({ value }) => value === note.status);
  if (!source && !kind && !status) return null;
  const StatusIcon = status?.icon;
  return (
    <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs leading-5 text-ink-subtle">
      {source || kind ? (
        <p className="min-w-0 [overflow-wrap:anywhere]">
          <span className="inline-block first-letter:uppercase">
            {kind ? (source ? `${kind} from` : kind) : "from"}
          </span>
          {source ? (
            <>
              {" "}
              <span className="font-medium text-ink-soft">
                <LinkedText text={source} />
              </span>
            </>
          ) : null}
        </p>
      ) : null}
      {status && StatusIcon ? (
        <p
          className={cn(
            "inline-flex items-center gap-1 font-medium capitalize",
            status.iconClass,
          )}
        >
          <StatusIcon className="h-3 w-3" />
          {status.value}
        </p>
      ) : null}
    </div>
  );
}
