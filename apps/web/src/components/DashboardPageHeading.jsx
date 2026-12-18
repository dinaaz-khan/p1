export function DashboardPageHeading({ eyebrow, title, description, actions }) {
  return (
    <header className="dashboard-page-heading">
      <div>
        {eyebrow && <span className="dashboard-page-eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="dashboard-page-actions">{actions}</div>}
    </header>
  );
}
