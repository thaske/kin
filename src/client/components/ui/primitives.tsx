import { X } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
} from "react";
import { cn, initials } from "../../lib/utils";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type ButtonSize = "sm" | "md" | "icon";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[#2D6A4F] text-white hover:bg-[#1B4332] shadow-xs border border-transparent",
  secondary:
    "bg-[#EFECE4] text-[#292524] hover:bg-[#E5E0D5] border border-transparent",
  outline:
    "bg-white text-[#292524] border border-[#DDD7CB] hover:bg-[#F7F5F0] shadow-2xs",
  ghost:
    "bg-transparent text-[#57534E] hover:bg-[#EFECE4] hover:text-[#1C1917]",
  danger: "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-9 px-3.5 text-sm gap-2 rounded-lg",
  icon: "h-8 w-8 rounded-lg justify-center",
};

export function Button({
  variant = "outline",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    />
  );
}

type BadgeTone = "green" | "blue" | "amber" | "red" | "stone" | "leaf";

const BADGE_TONES: Record<BadgeTone, string> = {
  green: "bg-emerald-50 text-emerald-800 border-emerald-200",
  leaf: "bg-[#E6F4EC] text-[#1B4332] border-[#B7DEC8]",
  blue: "bg-sky-50 text-sky-800 border-sky-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  red: "bg-red-50 text-red-800 border-red-200",
  stone: "bg-[#F2EFE9] text-[#57534E] border-[#E5E0D5]",
};

export function toneForValue(value: string): BadgeTone {
  switch (value) {
    case "verified":
    case "evidence":
    case "processed":
      return "green";
    case "likely":
    case "lead":
    case "researching":
      return "blue";
    case "proposed":
      return "leaf";
    case "hearsay":
    case "inbox":
      return "amber";
    case "disproved":
      return "red";
    default:
      return "stone";
  }
}

export function Badge({
  tone = "stone",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full rounded-lg border border-[#DDD7CB] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2D6A4F] focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/15",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded-lg border border-[#DDD7CB] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2D6A4F] focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/15",
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "select-chevron w-full rounded-lg border border-[#DDD7CB] bg-white pl-3 pr-9 py-2 text-sm text-[#1C1917] focus:border-[#2D6A4F] focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/15 cursor-pointer",
        className,
      )}
      {...props}
    />
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-[#44403C]">{label}</span>
        {hint ? (
          <span className="text-[11px] text-[#78716C]">{hint}</span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

const AVATAR_COLORS = [
  "bg-[#E3EDE7] text-[#1B4332]",
  "bg-[#F3E8D8] text-[#7C4A15]",
  "bg-[#E4E9F2] text-[#2B4366]",
  "bg-[#EFE4EC] text-[#6B2D5C]",
  "bg-[#EAE8DF] text-[#4A4638]",
];

export function Avatar({
  person,
  size = "md",
  className,
}: {
  person: {
    id: number;
    first_name: string;
    last_name?: string | null;
    photo_path?: string | null;
  };
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const sizeClass = {
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-14 w-14 text-base",
    xl: "h-24 w-24 text-2xl",
  }[size];

  const colorClass = AVATAR_COLORS[person.id % AVATAR_COLORS.length];

  if (person.photo_path) {
    return (
      <img
        src={`/uploads/${person.photo_path}`}
        alt={`${person.first_name} ${person.last_name ?? ""}`.trim()}
        className={cn(
          "rounded-full object-cover border border-[#E5E0D5] shrink-0 bg-[#EFECE4]",
          sizeClass,
          className,
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        "rounded-full flex items-center justify-center font-semibold border border-black/5 shrink-0 select-none",
        sizeClass,
        colorClass,
        className,
      )}
    >
      {initials(person)}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px] cursor-default"
      />
      <div
        className={cn(
          "relative z-10 w-full rounded-lg border border-[#E5E0D5] bg-[#FAF9F6] shadow-2xl overflow-hidden",
          maxWidth,
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#E8E3D9] bg-white px-3 py-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="text-sm font-semibold tracking-tight text-[#1C1917]">
              {title}
            </h3>
            {subtitle ? (
              <span className="text-xs text-[#78716C] truncate">
                {subtitle}
              </span>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="max-h-[85vh] overflow-y-auto p-3">{children}</div>
      </div>
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <aside className="fixed right-4 top-4 bottom-4 z-40 w-[390px] max-w-[calc(100vw-2rem)] flex flex-col rounded-2xl border border-[#DDD7CB] bg-white/95 backdrop-blur-md shadow-2xl overflow-hidden">
      {title !== undefined ? (
        <div className="flex items-center justify-between gap-3 border-b border-[#EFECE4] px-5 py-3.5 shrink-0">
          <div className="min-w-0 flex-1">{title}</div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : null}
      <div className="flex-1 overflow-y-auto">{children}</div>
    </aside>
  );
}

export function ErrorAlert({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
      {message}
    </div>
  );
}
