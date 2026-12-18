import { Link } from 'react-router-dom';

export function Brand({ className = '' }) {
  return (
    <Link to="/" className={`brand ${className}`.trim()} aria-label="VeloCity home">
      <img className="brand-logo" src="/velocity-logo.png" alt="VeloCity" />
    </Link>
  );
}
