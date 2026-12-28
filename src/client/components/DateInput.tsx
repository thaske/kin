import { formatDate, isBefore, parseDateInput } from "../../shared/dates";
import { cn } from "../lib/utils";
import { Input } from "./ui/primitives";

/**
 * A free-text date that shows how it was understood. The raw text is sent to
 * the server, which parses it with the same rules.
 */
export function DateInput({
  value,
  onChange,
  placeholder = "e.g. March 12, 1890",
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const text = value.trim();
  const understood = text ? formatDate(parseDateInput(text)) : "";
  const invalid = text !== "" && understood === "";
  const showHint = invalid || (understood !== "" && understood !== text);

  return (
    <>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-invalid={invalid}
        className={invalid ? "border-amber-500" : undefined}
      />
      {showHint ? (
        <span
          className={cn(
            "block text-[11px]",
            invalid ? "text-warning" : "text-ink-subtle",
          )}
        >
          {invalid ? 'Try "1890", "March 1890" or "about 1890"' : understood}
        </span>
      ) : null}
    </>
  );
}

/** Only a remark, as old records do contradict each other. */
export function LifespanWarning({
  born,
  died,
}: {
  born: string;
  died: string;
}) {
  return isBefore(died, born) ? (
    <p className="text-[11px] text-warning">Died is earlier than born.</p>
  ) : null;
}
