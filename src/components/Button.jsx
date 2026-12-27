import { Link } from 'react-router';

export default function Button({
  children, to, variant = 'primary', type = 'button', ...buttonProps
}) {
  const className = 'button button--' + variant;
  if (to) return <Link className={className} to={to}>{children}</Link>;
  return <button className={className} type={type} {...buttonProps}>{children}</button>;
}
