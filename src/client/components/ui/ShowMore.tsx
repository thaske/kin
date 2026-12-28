import { type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "../../lib/utils";

/** Text cut to a few lines, with a button for the rest only when there is more. */
export function ShowMore({
  clamp,
  className,
  children,
}: {
  /** The line-clamp class to apply while closed. */
  clamp: string;
  className?: string;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = textRef.current;
    if (!el || expanded) return;
    const check = () => setTruncated(el.scrollHeight > el.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);

  const toggle = () => {
    flushSync(() => setExpanded(!expanded));
    // Closing a long text from its end would leave the reader far below it.
    if (expanded) textRef.current?.scrollIntoView({ block: "nearest" });
  };

  return (
    <>
      <div
        ref={textRef}
        className={cn("scroll-mt-32", className, !expanded && clamp)}
      >
        {children}
      </div>
      {truncated || expanded ? (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          className="mt-1 cursor-pointer text-xs font-medium text-leaf hover:underline"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </>
  );
}
