import type { ReactNode } from "react";

/** One column of the profile: a heading over plain content, with no card. */
export function ProfileSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3">
        <h2 className="min-w-0 text-sm font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
