export default function Field({
  label, name, as: Control = 'input', hint, error, required, className, ...controlProps
}) {
  const describedBy = [hint && name + '-hint', error && name + '-error'].filter(Boolean).join(' ');
  return (
    <div className={'field' + (className ? ' ' + className : '')}>
      <label htmlFor={name}>
        {label}{required && <span className="required">필수</span>}
      </label>
      <Control
        id={name}
        name={name}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy || undefined}
        {...controlProps}
      />
      {hint && <small id={name + '-hint'}>{hint}</small>}
      {error && <small id={name + '-error'} className="field-error">{error}</small>}
    </div>
  );
}
