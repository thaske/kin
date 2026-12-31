import { Trash2 } from "lucide-react";
import { useRef } from "react";
import { flushSync } from "react-dom";
import { formatDate } from "../../shared/dates";
import type { OriginalMessage } from "../../shared/types";
import { cn, markEdited } from "../lib/utils";
import { AddButton, Button, Field, Input, Textarea } from "./ui/primitives";
import { ShowMore } from "./ui/ShowMore";

function sentDate(date: string) {
  return /^\d{4}(-\d{2}){0,2}$/.test(date) ? formatDate(date, "short") : date;
}

/** Messages are quoted plain text, even when a relative pasted links or Markdown. */
export function OriginalMessages({
  id,
  messages,
  preview = false,
}: {
  id?: string;
  messages?: OriginalMessage[];
  preview?: boolean;
}) {
  if (!messages?.length) return null;
  const list = (
    <ol className={preview ? "space-y-2" : "space-y-4"}>
      {messages.map(({ sender, sent_date, text }) => (
        <li key={JSON.stringify([sender, sent_date, text])}>
          {(sender || sent_date) && (
            <div className="mb-0.5 flex flex-wrap items-baseline gap-x-2 text-xs">
              {sender && <bdi className="font-medium text-ink">{sender}</bdi>}
              {sent_date && (
                <span className="text-ink-subtle">{sentDate(sent_date)}</span>
              )}
            </div>
          )}
          <p
            dir="auto"
            className="whitespace-pre-wrap leading-relaxed text-ink-soft"
          >
            {text}
          </p>
        </li>
      ))}
    </ol>
  );
  return (
    <section
      id={id}
      className={cn(
        "scroll-mt-16 lg:scroll-mt-0 [overflow-wrap:anywhere]",
        preview
          ? "mt-3 text-xs"
          : "mt-6 border-t border-line-soft pt-5 text-sm",
      )}
    >
      <h4
        className={cn(
          "font-semibold text-ink-muted",
          preview ? "mb-1.5" : "mb-3 text-[13px]",
        )}
      >
        {messages.length === 1 ? "Original message" : "Original messages"}
      </h4>
      {preview ? <ShowMore clamp="line-clamp-6">{list}</ShowMore> : list}
    </section>
  );
}

export function MessageFields({
  messages,
  change,
}: {
  messages: OriginalMessage[];
  change: (messages: OriginalMessage[]) => void;
}) {
  const lastText = useRef<HTMLTextAreaElement>(null);
  function edit(i: number, fields: Partial<OriginalMessage>) {
    change(messages.with(i, { ...messages[i], ...fields }));
  }

  function add() {
    flushSync(() => change([...messages, { text: "" }]));
    lastText.current?.focus({ preventScroll: true });
    lastText.current?.scrollIntoView({ block: "center" });
  }

  return (
    <fieldset aria-label="Original messages" className="min-w-0 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink-soft">
          Original messages
        </span>
        <AddButton label="Add message" onClick={add} />
      </div>
      {messages.map((message, i) => (
        <fieldset
          // biome-ignore lint/suspicious/noArrayIndexKey: controlled drafts can be removed but never reordered
          key={i}
          aria-label={`Message ${i + 1}`}
          className="min-w-0 space-y-1.5"
        >
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
            <Field label="From">
              <Input
                className="px-2 py-1.5"
                placeholder="Name or relation"
                value={message.sender ?? ""}
                onChange={(e) => edit(i, { sender: e.target.value })}
              />
            </Field>
            <Field label="Date sent">
              <Input
                className="px-2 py-1.5"
                placeholder="If known"
                value={message.sent_date ?? ""}
                onChange={(e) => edit(i, { sent_date: e.target.value })}
              />
            </Field>
            <Button
              variant="ghost"
              size="icon"
              className="text-ink-subtle hover:text-danger"
              aria-label={`Remove message ${i + 1}`}
              onClick={(event) => {
                markEdited(event.currentTarget);
                change(messages.filter((_, index) => index !== i));
              }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
          <Textarea
            ref={i === messages.length - 1 ? lastText : undefined}
            aria-label="Original text"
            className="block field-sizing-content min-h-14 max-h-52 px-2 py-1.5"
            rows={3}
            dir="auto"
            required
            placeholder="Paste the message as written"
            value={message.text}
            onChange={(e) => edit(i, { text: e.target.value })}
          />
        </fieldset>
      ))}
      {messages.length > 0 && (
        <p className="text-xs text-ink-subtle">
          Backups include these messages. GEDCOM exports omit them.
        </p>
      )}
    </fieldset>
  );
}
