import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { NoteBody } from "./NoteBody";

export function Evidence({ kind, id }: { kind: "note" | "brief"; id: number }) {
  const { data, error } = useQuery({
    queryKey: ["evidence", kind, id],
    queryFn: () => api.evidence(kind, id),
  });
  if (error) return <p role="alert">Could not load record history.</p>;
  if (!data) return null;
  const { citation: c, history, files } = data;
  const summary = "cursor-pointer font-medium text-ink-muted hover:text-leaf";
  return (
    <div className="space-y-4 text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere] empty:hidden">
      {files.length > 0 && (
        <details className="mt-5">
          <summary className={summary}>Research files ({files.length})</summary>
          <ul className="mt-2 space-y-1">
            {files.map((file) => (
              <li key={file.id}>
                <a
                  className="text-leaf hover:underline"
                  href={`/uploads/${encodeURIComponent(file.file_path)}`}
                  download={file.original_name}
                >
                  {file.original_name}
                </a>
                {file.issue && <span> · {file.issue}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {c && (
        <details>
          <summary className={summary}>Source citation</summary>
          <p className="mt-2">
            {[
              c.author,
              c.title,
              c.publication,
              c.locator,
              c.identifier && !c.locator?.includes(c.identifier)
                ? c.identifier
                : null,
              c.accessed && `Accessed ${c.accessed}`,
            ]
              .filter(Boolean)
              .join(". ")}
          </p>
          {c.url && /^https?:\/\//i.test(c.url) && (
            <a
              className="text-leaf underline"
              href={c.url}
              target="_blank"
              rel="noreferrer"
            >
              View original
            </a>
          )}
        </details>
      )}
      {history.length > 0 && (
        <details className="mt-5">
          <summary className={summary}>
            {kind === "brief" ? "Research history" : "Original records"} (
            {history.length})
          </summary>
          {history.map((entry) => (
            <details key={entry.id} className="mt-3 pl-3">
              <summary className={summary}>
                {entry.title || "Earlier text"} {entry.recorded?.slice(0, 10)}
              </summary>
              <div className="mt-2">
                <NoteBody text={entry.body} />
                {entry.source && <p className="mt-2">{entry.source}</p>}
              </div>
            </details>
          ))}
        </details>
      )}
    </div>
  );
}
