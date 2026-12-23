import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo';
import './AuthLayout.css';

export default function AuthLayout({ children }) {
  return (
    <div className="auth-shell">
      <main className="auth-main">
        <div className="auth-container">
          <Link
            to="/"
            className="auth-brand-link"
            aria-label="Track&Learn home"
          >
            <BrandLogo />
          </Link>

          <section className="auth-panel-card">
            <div className="auth-panel-body">{children}</div>
          </section>
        </div>
      </main>
    </div>
  );
}
