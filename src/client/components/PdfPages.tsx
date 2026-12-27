import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentProxy,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";
import { ErrorAlert } from "./ui/primitives";

GlobalWorkerOptions.workerSrc = workerUrl;

// Decoders for scanned pages, and fonts for files that do not embed their own.
const SUPPORT_FILES = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(
      "/node_modules/pdfjs-dist/{wasm,cmaps,standard_fonts}/*.{wasm,bcmap,pfb,ttf}",
      { eager: true, query: "?url&no-inline", import: "default" },
    ),
  ).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]),
);

/** pdf.js asks for these files by name, but the build gives them hashed names. */
class SupportFiles {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = SUPPORT_FILES[filename];
    const res = url ? await fetch(url) : null;
    if (!res?.ok) throw new Error(`Could not load ${filename}.`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

/** Sharp enough to zoom into, and small enough for a phone to hold a few. */
const MAX_PAGE_PIXELS = 6_000_000;

function PdfPage({
  doc,
  number,
  scroller,
  initialRatio,
}: {
  doc: PDFDocumentProxy;
  number: number;
  scroller: HTMLElement;
  initialRatio: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(initialRatio);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setNear(entry.isIntersecting),
      { root: scroller, rootMargin: "100% 0px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [scroller]);

  // Pages far from view give their canvas back; phones allow very little.
  useEffect(() => {
    const holder = ref.current;
    if (!near || !holder) return;
    const canvas = document.createElement("canvas");
    canvas.className = "block h-full w-full";
    let cancelled = false;
    let stop = () => {};
    (async () => {
      const page = await doc.getPage(number);
      if (cancelled) return;
      const size = page.getViewport({ scale: 1 });
      setRatio(size.width / size.height);
      const scale = Math.min(
        (holder.clientWidth * Math.max(devicePixelRatio, 2)) / size.width,
        Math.sqrt(MAX_PAGE_PIXELS / (size.width * size.height)),
      );
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const task = page.render({ canvas, viewport });
      stop = () => task.cancel();
      await task.promise;
      if (cancelled) return;
      holder.replaceChildren(canvas);
      setError(null);
    })().catch((err: Error) => {
      if (!cancelled) setError(err.message);
    });
    return () => {
      cancelled = true;
      stop();
      canvas.remove();
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [doc, number, near]);

  return (
    <div>
      <div
        ref={ref}
        role="img"
        aria-label={`Page ${number} of ${doc.numPages}`}
        className="bg-white shadow-sm"
        style={{ aspectRatio: ratio }}
      />
      <ErrorAlert message={error} />
    </div>
  );
}

/**
 * Draws every page of a PDF. Safari on iPhone shows only the first page of an
 * embedded PDF, so touch screens use this in place of the browser's viewer.
 */
export default function PdfPages({ url }: { url: string }) {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [loaded, setLoaded] = useState<{
    doc: PDFDocumentProxy;
    ratio: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Some scans are hundreds of megabytes, so fetch only the pages shown.
    const task = getDocument({
      url,
      disableAutoFetch: true,
      disableStream: true,
      rangeChunkSize: 512 * 1024,
      useWorkerFetch: false,
      BinaryDataFactory: SupportFiles,
    });
    (async () => {
      const doc = await task.promise;
      const { width, height } = (await doc.getPage(1)).getViewport({
        scale: 1,
      });
      if (!cancelled) setLoaded({ doc, ratio: width / height });
    })().catch((err: Error) => {
      if (!cancelled) setError(err.message);
    });
    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [url]);

  return (
    <div
      ref={setScroller}
      className="h-full overflow-y-auto overscroll-contain"
    >
      <div className="mx-auto max-w-4xl space-y-2 p-2">
        <ErrorAlert message={error} />
        {!loaded && !error ? (
          <p className="p-6 text-center text-sm text-ink-subtle">Loading…</p>
        ) : null}
        {loaded && scroller
          ? Array.from({ length: loaded.doc.numPages }, (_, i) => (
              <PdfPage
                // biome-ignore lint/suspicious/noArrayIndexKey: pages never move
                key={i}
                doc={loaded.doc}
                number={i + 1}
                scroller={scroller}
                initialRatio={loaded.ratio}
              />
            ))
          : null}
      </div>
    </div>
  );
}
