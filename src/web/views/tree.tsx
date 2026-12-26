import type { FC } from "hono/jsx";
import { Layout } from "./layout";

export const TreePage: FC<{ pendingCount: number }> = ({ pendingCount }) => (
  <Layout title="Family Tree" activeNav="tree" pendingCount={pendingCount}>
    <div class="tree-controls">
      <h2 style="margin: 0; margin-right: auto;">Family Tree</h2>
      <button type="button" class="secondary outline" id="btn-zoom-in">
        + Zoom
      </button>
      <button type="button" class="secondary outline" id="btn-zoom-out">
        &minus; Zoom
      </button>
      <button type="button" class="secondary outline" id="btn-reset">
        Fit View
      </button>
    </div>
    <div class="meta" style="margin-bottom: 0.5rem;">
      Click any person to open their profile. Drag to pan, scroll to zoom. Solid
      line = biological, dashed = adoptive/step, pink line = partnership.
    </div>
    <div class="tree-container" id="tree-container"></div>

    <script src="https://cdn.jsdelivr.net/npm/d3@7"></script>
    <script src="/tree.js"></script>
  </Layout>
);

export function renderTreePage(props: Parameters<typeof TreePage>[0]) {
  return <TreePage {...props} />;
}
