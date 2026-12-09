export function ButtonLoader() {
  return <span className="loading-spinner" aria-hidden="true" />;
}

export function DataLoader({ label = "Loading records…" }) {
  return (
    <div className="data-loader" role="status">
      <ButtonLoader />
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({ shape = "line" }) {
  return <span className={`skeleton skeleton-${shape}`} aria-hidden="true" />;
}

export function TableSkeleton({ headers }) {
  return Array.from({ length: 4 }, (_, row) => (
    <tr className="table-skeleton-row" key={row} aria-hidden="true">
      {headers.map((header) => (
        <td key={header} data-label={header}>
          <Skeleton
            shape={
              /action|receipt|edit|manage/i.test(header) ? "button" : "line"
            }
          />
        </td>
      ))}
    </tr>
  ));
}

export function DashboardSkeleton({ items }) {
  return (
    <div
      className="stats-grid"
      style={{ "--columns": Math.min(items.length, 4) }}
    >
      {items.map(({ label, plain }, index) => (
        <div
          key={label}
          className={`stat ${index === 0 && !plain ? "stat-featured" : ""}`}
        >
          <div className="stat-title">{label}</div>
          <div className="stat-body skeleton-stat-body">
            <Skeleton shape="icon" />
            <Skeleton shape="value" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageLoader({ label = "Loading records…", compact = false }) {
  return (
    <div className={compact ? "page-loader" : "card page-loader"}>
      <DataLoader label={label} />
      <div className="loader-lines" aria-hidden="true">
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </div>
    </div>
  );
}
