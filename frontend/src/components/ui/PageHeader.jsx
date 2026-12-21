function PageHeader({ eyebrow, title, description, meta = [], actions, action }) {
  const headerActions = actions ?? action;
  return (
    <header className="dash-page-header">
      <div className="dash-page-heading">
        {eyebrow && <p className="dash-eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="dash-description">{description}</p>}
        {meta.length > 0 && (
          <div className="dash-header-meta">
            {meta.map((item) => (
              <span className="dash-meta-chip" key={item}>{item}</span>
            ))}
          </div>
        )}
      </div>
      {headerActions && <div className="dash-header-actions">{headerActions}</div>}
    </header>
  );
}

export default PageHeader;
