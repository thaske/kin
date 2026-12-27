import { formatDate, parseDateInput } from "../../shared/dates";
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
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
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
        aria-invalid={invalid}
        className={invalid ? "border-amber-500" : undefined}
      />
      {showHint ? (
        <span
          className={cn(
            "block text-[11px]",
            invalid ? "text-amber-800" : "text-ink-subtle",
          )}
        >
          {invalid ? 'Try "1890", "March 1890" or "about 1890"' : understood}
        </span>
      ) : null}
    </>
  );
}
