import { useQuery } from "@tanstack/react-query";
import { Download, X } from "lucide-react";
import { lazy, type MouseEvent, Suspense, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  closeAttachment,
  useOpenAttachment,
  type ViewableFile,
} from "../lib/attachmentViewer";
import { cn, isImageFile } from "../lib/utils";
import { NoteBody } from "./NoteBody";
import { Button, buttonClass, LoadError, ModalShell } from "./ui/primitives";

const PdfPages = lazy(() => import("./PdfPages"));

const MAX_TEXT_BYTES = 1_000_000;

// The page came from elsewhere: it may not run scripts or contact any site.
const HTML_POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`;

function Message({ children }: { children: string }) {
  return <p className="p-6 text-center text-sm text-ink-subtle">{children}</p>;
}

function ImageView({ file }: { file: ViewableFile }) {
  const [actualSize, setActualSize] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const toggleSize = (e: MouseEvent) => {
    const scroller = scrollerRef.current;
    const image = imageRef.current;
    if (!scroller || !image) return;
    const box = image.getBoundingClientRect();
    // A key press has no position, so it zooms on the middle.
    const x = e.detail ? (e.clientX - box.left) / box.width : 0.5;
    const y = e.detail ? (e.clientY - box.top) / box.height : 0.5;
    flushSync(() => setActualSize(!actualSize));
    scroller.scrollTo(
      x * image.offsetWidth - scroller.clientWidth / 2,
      y * image.offsetHeight - scroller.clientHeight / 2,
    );
  };

  return (
    <div
      ref={scrollerRef}
      className="flex h-full overflow-auto overscroll-contain"
    >
      <button
        type="button"
        onClick={toggleSize}
        aria-label={actualSize ? "Fit to window" : "Show at full size"}
        className={cn(
          "m-auto",
          actualSize
            ? "shrink-0 cursor-zoom-out"
            : "flex h-full w-full cursor-zoom-in items-center justify-center",
        )}
      >
        <img
          ref={imageRef}
          src={file.url}
          alt={file.name}
          className={
            actualSize ? "max-w-none" : "max-h-full max-w-full object-contain"
          }
        />
      </button>
    </div>
  );
}

function TextView({
  file,
  extension,
}: {
  file: ViewableFile;
  extension: string;
}) {
  const { data, error, refetch } = useQuery({
    queryKey: ["attachment-text", file.url],
    queryFn: async () => {
      const res = await fetch(file.url, {
        headers: { Range: `bytes=0-${MAX_TEXT_BYTES - 1}` },
      });
      if (!res.ok) throw new Error("The file could not be read.");
      const total = Number(res.headers.get("Content-Range")?.split("/")[1]);
      return { text: await res.text(), cut: total > MAX_TEXT_BYTES };
    },
    staleTime: Number.POSITIVE_INFINITY,
  });
  if (error) return <LoadError error={error} onRetry={() => refetch()} />;
  if (!data) return <Message>Loading…</Message>;
  if (/^html?$/.test(extension))
    return (
      <iframe
        title={file.name}
        sandbox=""
        srcDoc={HTML_POLICY + data.text}
        className="h-full w-full bg-white"
      />
    );
  return (
    <div className="h-full overflow-auto overscroll-contain p-4 sm:p-6">
      {extension === "md" ? (
        <div className="mx-auto max-w-3xl text-[15px] leading-relaxed">
          <NoteBody text={data.text} />
        </div>
      ) : (
        <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed [overflow-wrap:anywhere]">
          {data.text}
        </pre>
      )}
      {data.cut ? (
        <Message>
          Only the start is shown. Download the file for the rest.
        </Message>
      ) : null}
    </div>
  );
}

function FileView({ file }: { file: ViewableFile }) {
  const extension = /\.([a-z0-9]+)$/i.exec(file.url)?.[1].toLowerCase() ?? "";
  if (isImageFile(file.url)) return <ImageView file={file} />;
  if (extension === "pdf")
    // The browser's own viewer adds search and text selection.
    return matchMedia("(pointer: fine)").matches ? (
      <iframe title={file.name} src={file.url} className="h-full w-full" />
    ) : (
      <Suspense fallback={<Message>Loading…</Message>}>
        <PdfPages url={file.url} />
      </Suspense>
    );
  if (/^(txt|md|csv|tsv|json|xml|log|ged|html?)$/.test(extension))
    return <TextView file={file} extension={extension} />;
  if (/^(mp4|m4v|mov|webm)$/.test(extension))
    return (
      // biome-ignore lint/a11y/useMediaCaption: attachments have no captions
      <video src={file.url} controls playsInline className="h-full w-full" />
    );
  if (/^(mp3|m4a|wav|ogg|aac|flac)$/.test(extension))
    return (
      <div className="flex h-full items-center justify-center p-4">
        {/* biome-ignore lint/a11y/useMediaCaption: attachments have no captions */}
        <audio src={file.url} controls className="w-full max-w-lg" />
      </div>
    );
  return (
    <Message>
      This type of file cannot be shown here. Download it instead.
    </Message>
  );
}

/** The one viewer for the whole app; openAttachment() puts a file in it. */
export function AttachmentViewer() {
  const file = useOpenAttachment();
  if (!file) return null;
  return (
    <ModalShell
      onClose={closeAttachment}
      label={file.name}
      className="h-dvh max-h-none w-screen max-w-none border-line sm:h-[calc(100dvh-3rem)] sm:w-[calc(100vw-3rem)] sm:rounded-lg max-sm:border-0"
    >
      <div className="flex h-full flex-col bg-panel">
        <div className="flex shrink-0 items-center gap-1 border-b border-line bg-surface px-3 py-2">
          <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
            {file.name}
          </h3>
          <a
            href={file.downloadUrl}
            download={file.name}
            aria-label="Download"
            title="Download"
            className={buttonClass("ghost", "icon")}
          >
            <Download className="h-4 w-4" />
          </a>
          <Button
            variant="ghost"
            size="icon"
            onClick={closeAttachment}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="min-h-0 flex-1">
          <FileView key={file.url} file={file} />
        </div>
      </div>
    </ModalShell>
  );
}
