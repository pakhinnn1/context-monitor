import { Skeleton } from "./ui/skeleton.tsx";

const PRIMARY_ROW_WIDTHS = ["", "skel-w-md", "skel-w-sm", "skel-w-lg", "skel-w-md", "skel-w-sm"];
const SECONDARY_ROW_WIDTHS = ["skel-w-md", "skel-w-lg", "skel-w-lg"];

function SkeletonRow({ labelWidthClass }: { labelWidthClass: string }) {
  return (
    <div className="skel-row">
      <Skeleton className="skel-swatch" />
      <Skeleton className={labelWidthClass ? `skel-label ${labelWidthClass}` : "skel-label"} />
      <Skeleton className="skel-val" />
      <Skeleton className="skel-pct" />
    </div>
  );
}

function SkeletonDrawer({ card = false }: { card?: boolean }) {
  return (
    <div className={card ? "drawer drawer-card" : "drawer"}>
      <div className="skel-drawer">
        <Skeleton className="skel-drawer-line" />
        <Skeleton className="skel-drawer-count" />
      </div>
    </div>
  );
}

export function SkeletonShell() {
  return (
    <div className="shell">
      <section className="inspector">
        <div className="inspector-inner">
          <header className="header">
            <div className="header-top">
              <div className="header-left">
                <h1 className="title">Context</h1>
                <Skeleton className="skel-title" />
              </div>
              <div className="header-icon-actions" aria-hidden="true">
                <Skeleton className="skel-icon" />
                <Skeleton className="skel-icon" />
              </div>
            </div>
            <div className="header-toolbar header-actions" aria-hidden="true">
              <Skeleton className="skel-ws" />
              <Skeleton className="skel-attach" />
            </div>
          </header>
          <div className="skeleton-panel" aria-hidden="true">
            <div className="thread-bar">
              <div className="thread-select-row">
                <Skeleton className="skel-select" />
                <Skeleton className="skel-toggle" />
              </div>
              <div className="thread-meta">
                <Skeleton className="skel-meta" />
              </div>
            </div>
            <div className="usage-block">
              <div className="usage-summary">
                <Skeleton className="skel-hero" />
                <Skeleton className="skel-fraction" />
              </div>
              <div className="commit-grid-card">
                <div className="commit-grid-axis">
                  <Skeleton className="skel-grid-axis-tick" />
                </div>
                <div className="skel-grid-matrix">
                  <span className="skel-grid-spacer" />
                  <span className="skel-grid-spacer" />
                  <span className="skel-grid-spacer" />
                  <span className="skel-grid-spacer" />
                  <span className="skel-grid-spacer" />
                  <Skeleton className="skel-grid-fill" />
                </div>
                <div className="commit-grid-footer">
                  <Skeleton className="skel-grid-status" />
                </div>
              </div>
            </div>
            <div className="rows">
              {PRIMARY_ROW_WIDTHS.map((w, idx) => (
                <SkeletonRow key={idx} labelWidthClass={w} />
              ))}
            </div>
            <div className="rows rows-secondary">
              {SECONDARY_ROW_WIDTHS.map((w, idx) => (
                <SkeletonRow key={idx} labelWidthClass={w} />
              ))}
            </div>
            <div className="drawers">
              <SkeletonDrawer card />
              <div className="detail-pair">
                <SkeletonDrawer card />
                <SkeletonDrawer card />
              </div>
              <SkeletonDrawer />
              <SkeletonDrawer />
              <SkeletonDrawer />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
