export default function PageHeader({ title, description, action, compact = false }) {
  return (
    <header className={'page-header' + (compact ? ' page-header--compact' : '')}>
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}
