export default function StatusPanel({ kind = 'info', title, children, action }) {
  return (
    <section
      className={'status-panel status-panel--' + kind}
      role={kind === 'error' ? 'alert' : 'status'}
      aria-busy={kind === 'loading' || undefined}
    >
      {kind === 'loading' && <span className="spinner" aria-hidden="true" />}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action && <div>{action}</div>}
    </section>
  );
}
