import { Button } from "./ui/primitives";

/** The Cancel / submit row at the bottom of every form. */
export function FormActions({
  onCancel,
  submitLabel,
  pending,
  disabled = false,
}: {
  onCancel: () => void;
  submitLabel: string;
  pending: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="flex justify-end gap-1.5 pt-1">
      <Button variant="ghost" size="sm" onClick={onCancel}>
        Cancel
      </Button>
      <Button
        type="submit"
        variant="primary"
        size="sm"
        disabled={pending || disabled}
      >
        {pending ? "Saving..." : submitLabel}
      </Button>
    </div>
  );
}
