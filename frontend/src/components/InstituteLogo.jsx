export default function InstituteLogo({
  compact = false,
  decorative = false,
  className = "",
}) {
  const variant = compact ? "ziyora-logo--mark" : "";
  const classes = ["ziyora-logo", variant, className].filter(Boolean).join(" ");

  return (
    <span
      className={classes}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : "Ziyora Educational Institute"}
    >
      <span className="ziyora-logo__mark" aria-hidden="true">
        <i className="ziyora-logo__navy" />
        <i className="ziyora-logo__red" />
        <i className="ziyora-logo__z" />
      </span>
      {!compact && (
        <>
          <span className="ziyora-logo__name">ZIYORA</span>
          <span className="ziyora-logo__sub">Educational Institute</span>
        </>
      )}
    </span>
  );
}
