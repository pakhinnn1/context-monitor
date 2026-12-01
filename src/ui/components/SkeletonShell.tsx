import { Skeleton } from "./ui/skeleton.tsx";

export function SkeletonShell() {
  return (
    <div className="shell">
      <aside className="rail-skeleton" aria-hidden="true">
        <Skeleton className="rail-skel-kpi" />
        <Skeleton className="skel-select" />
        <Skeleton className="rail-skel-item" />
        <Skeleton className="rail-skel-item" />
        <Skeleton className="rail-skel-item" />
      </aside>
      <section className="inspector">
        <div className="inspector-inner">
          <header className="header">
            <div className="header-left">
              <h1 className="title">Context</h1>
            </div>
            <div className="header-actions" aria-hidden="true">
              <Skeleton className="skel-icon" />
              <Skeleton className="skel-icon" />
            </div>
          </header>
          <div className="skeleton-panel" aria-hidden="true">
            <div className="thread-bar">
              <Skeleton className="skel-select" />
              <Skeleton className="skel-meta" />
            </div>
            <div className="usage-block">
              <div className="usage-summary">
                <Skeleton className="skel-hero" />
                <Skeleton className="skel-fraction" />
              </div>
              <Skeleton className="skel-bar" />
            </div>
            <div className="rows">
              <div className="skel-row">
                <Skeleton className="skel-swatch" />
                <Skeleton className="skel-label" />
                <Skeleton className="skel-val" />
              </div>
              <div className="skel-row">
                <Skeleton className="skel-swatch" />
                <Skeleton className="skel-label skel-w-md" />
                <Skeleton className="skel-val" />
              </div>
              <div className="skel-row">
                <Skeleton className="skel-swatch" />
                <Skeleton className="skel-label skel-w-sm" />
                <Skeleton className="skel-val" />
              </div>
              <div className="skel-row">
                <Skeleton className="skel-swatch" />
                <Skeleton className="skel-label skel-w-lg" />
                <Skeleton className="skel-val" />
              </div>
            </div>
            <div className="drawers">
              <Skeleton className="skel-drawer" />
              <Skeleton className="skel-drawer" />
              <Skeleton className="skel-drawer" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
