export default function Flash({ message, error = false }) {
  if (!message) return null;
  return (
    <p role={error ? 'alert' : 'status'} className={'flash' + (error ? ' flash--error' : '')}>
      {message}
    </p>
  );
}
