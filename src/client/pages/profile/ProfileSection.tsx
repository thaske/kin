import type { ReactNode } from "react";

/** One column of the profile: a heading over plain content, with no card. */
export function ProfileSection({
  title,
  remark,
  action,
  children,
}: {
  title: string;
  remark?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {remark ? <p className="text-xs text-leaf">{remark}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
