import { raw } from "hono/html";
import type { FC, PropsWithChildren } from "hono/jsx";

const APP_STYLES = `
  :root { --pico-font-size: 95%; }
  body > header {
    padding-block: 0.75rem;
    border-bottom: 1px solid var(--pico-muted-border-color);
    margin-bottom: 1.25rem;
  }
  nav.top-nav { align-items: center; flex-wrap: wrap; gap: 0.5rem; }
  nav.top-nav a.active { font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }
  .badge {
    display: inline-block;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.3;
    vertical-align: middle;
  }
  .badge-green { background: #dcfce7; color: #166534; }
  .badge-blue  { background: #dbeafe; color: #1e40af; }
  .badge-amber { background: #fef3c7; color: #92400e; }
  .badge-red   { background: #fee2e2; color: #991b1b; }
  .badge-gray  { background: #f3f4f6; color: #374151; }
  .card {
    border: 1px solid var(--pico-muted-border-color);
    border-radius: var(--pico-border-radius);
    padding: 1rem;
    margin-bottom: 1rem;
    background: var(--pico-card-background-color);
  }
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-bottom: 0.5rem;
  }
  .meta { font-size: 0.85rem; color: var(--pico-muted-color); }
  .status-bar { display: flex; gap: 0.35rem; flex-wrap: wrap; margin-top: 0.75rem; }
  .status-bar button { padding: 0.25rem 0.6rem; font-size: 0.78rem; margin: 0; width: auto; }
  .pill-grid { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
  .pill-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.65rem;
    border: 1px solid var(--pico-muted-border-color);
    border-radius: 999px;
    font-size: 0.85rem;
    cursor: pointer;
    margin: 0;
  }
  .pill-check input { margin: 0; width: auto; }
  .inline-form { display: inline; }
  .btn-sm { padding: 0.25rem 0.6rem; font-size: 0.8rem; width: auto; margin: 0; }
  .note-snippet {
    background: var(--pico-code-background-color);
    border-left: 3px solid var(--pico-primary);
    padding: 0.65rem 0.85rem;
    border-radius: 4px;
    font-size: 0.9rem;
    margin: 0.5rem 0;
    white-space: pre-wrap;
  }
  .review-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.75rem; }
  .review-actions button { width: auto; margin: 0; padding: 0.4rem 0.85rem; font-size: 0.85rem; }
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; }
  .error-banner {
    background: #fee2e2;
    color: #991b1b;
    padding: 0.75rem 1rem;
    border-radius: var(--pico-border-radius);
    margin-bottom: 1rem;
  }
  .tree-container {
    width: 100%;
    height: 70vh;
    min-height: 460px;
    border: 1px solid var(--pico-muted-border-color);
    border-radius: var(--pico-border-radius);
    background: #fafafa;
    overflow: hidden;
    position: relative;
  }
  .tree-controls { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; margin-bottom: 0.75rem; }
  .tree-controls button { width: auto; margin: 0; padding: 0.35rem 0.75rem; font-size: 0.85rem; }
`;

export function badgeClass(value: string): string {
  switch (value) {
    case "evidence":
    case "verified":
    case "processed":
      return "badge badge-green";
    case "lead":
    case "likely":
    case "researching":
      return "badge badge-blue";
    case "proposed":
    case "hearsay":
    case "inbox":
      return "badge badge-amber";
    case "disproved":
      return "badge badge-red";
    default:
      return "badge badge-gray";
  }
}

export const Layout: FC<
  PropsWithChildren<{ title: string; activeNav: string; pendingCount?: number }>
> = ({ title, activeNav, pendingCount = 0, children }) => (
  <html lang="en" data-theme="light">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title} — Kin</title>
      <link
        rel="stylesheet"
        href="https://cdn.jsdelivr.net/npm/@picocss/pico@2/css/pico.min.css"
      />
      <script src="https://unpkg.com/htmx.org@2.0.4"></script>
      <style>{raw(APP_STYLES)}</style>
    </head>
    <body>
      <header class="container">
        <nav class="top-nav">
          <ul>
            <li>
              <a
                href="/"
                style="font-weight: 800; font-size: 1.15rem; text-decoration: none;"
              >
                Kin
              </a>
            </li>
          </ul>
          <ul>
            <li>
              <a href="/" class={activeNav === "inbox" ? "active" : ""}>
                Inbox
              </a>
            </li>
            <li>
              <a href="/people" class={activeNav === "people" ? "active" : ""}>
                People
              </a>
            </li>
            <li>
              <a href="/tree" class={activeNav === "tree" ? "active" : ""}>
                Tree
              </a>
            </li>
            <li>
              <a href="/review" class={activeNav === "review" ? "active" : ""}>
                Review{" "}
                {pendingCount > 0 ? (
                  <span class="badge badge-amber">{pendingCount}</span>
                ) : null}
              </a>
            </li>
          </ul>
        </nav>
      </header>
      <main class="container">{children}</main>
    </body>
  </html>
);
