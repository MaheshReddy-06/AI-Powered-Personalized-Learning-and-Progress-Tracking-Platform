import { Link, useLocation } from 'react-router-dom';
import './AuthLayout.css';

const FEATURES = [
  {
    id: 'track-progress',
    label: 'Track Progress',
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <rect x="4" y="13" width="3.5" height="7" rx="1" />
        <rect x="10.25" y="8" width="3.5" height="12" rx="1" />
        <rect x="16.5" y="4" width="3.5" height="16" rx="1" />
      </svg>
    ),
  },
  {
    id: 'ai-recommendations',
    label: 'Get AI Recommendations',
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 18h6" />
        <path d="M10 22h4" />
        <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
      </svg>
    ),
  },
  {
    id: 'stay-consistent',
    label: 'Stay Consistent',
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4" />
        <path d="M8 2v4" />
        <path d="M3 10h18" />
        <path d="M9 15.5l2 2 4-4" />
      </svg>
    ),
  },
];

function OpenBookLogo() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="auth-brand-icon"
    >
      <path
        d="M3.5 6.5C3.5 5.4 4.4 4.5 5.5 4.5H10.5C12.4 4.5 14 6.1 14 8V22.5C14 21.1 12.7 20 11 20H5.5C4.4 20 3.5 19.1 3.5 18V6.5Z"
        fill="#242424"
        stroke="#FAFAF9"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M24.5 6.5C24.5 5.4 23.6 4.5 22.5 4.5H17.5C15.6 4.5 14 6.1 14 8V22.5C14 21.1 15.3 20 17 20H22.5C23.6 20 24.5 19.1 24.5 18V6.5Z"
        fill="#242424"
        stroke="#FAFAF9"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M7 9.5H10.8" stroke="#F5B942" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M7 13.5H10.8" stroke="#A8A8A3" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M17.2 9.5H21" stroke="#F5B942" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M17.2 13.5H21" stroke="#A8A8A3" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function DecorativeBackgroundCurves() {
  return (
    <div className="auth-bg-decor" aria-hidden="true">
      {/* Upper-left decorative amber curves */}
      <svg
        className="auth-curve auth-curve-top-left"
        viewBox="0 0 420 300"
        fill="none"
      >
        <path
          d="M-40 -20H240C215 80 135 135 40 165C-10 180 -35 205 -40 245V-20Z"
          fill="#F5B942"
          fillOpacity="0.06"
        />
        <path
          d="M-30 140C50 95 165 95 245 0"
          stroke="#F5B942"
          strokeOpacity="0.24"
          strokeWidth="1.25"
        />
        <path
          d="M-30 195C65 135 185 130 285 20"
          stroke="#F8D58A"
          strokeOpacity="0.12"
          strokeWidth="1"
        />
      </svg>

      {/* Lower-right decorative amber curves */}
      <svg
        className="auth-curve auth-curve-bottom-right"
        viewBox="0 0 420 260"
        fill="none"
      >
        <path
          d="M440 280H140C210 215 295 185 375 115C405 88 425 50 440 10V280Z"
          fill="#F5B942"
          fillOpacity="0.07"
        />
        <path
          d="M170 270C250 195 340 165 430 65"
          stroke="#F5B942"
          strokeOpacity="0.28"
          strokeWidth="1.35"
        />
        <path
          d="M235 270C305 215 375 185 435 115"
          stroke="#F8D58A"
          strokeOpacity="0.14"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}

function StudentIllustration() {
  return (
    <div className="auth-illustration" aria-hidden="true">
      <img
        src="/images/tracklearn-student-illustration.webp"
        alt=""
        className="auth-illustration-img"
      />
    </div>
  );
}

export default function AuthLayout({ activeTab, children }) {
  const location = useLocation();
  const isLogin = activeTab === 'login';

  return (
    <div className="auth-shell" id="home">
      <DecorativeBackgroundCurves />

      <header className="auth-navbar">
        <div className="auth-navbar-inner">
          <Link
            to="/login"
            className="auth-brand"
            aria-label="Track&Learn home"
          >
            <OpenBookLogo />
            <span>
              Track<span className="auth-brand-accent">&amp;Learn</span>
            </span>
          </Link>

          <nav className="auth-nav-links" aria-label="Landing navigation">
            <a href="#home" className="auth-nav-link">
              Home
            </a>
            <a href="#features" className="auth-nav-link">
              Features
            </a>
            <a href="#about" className="auth-nav-link">
              About
            </a>
            <a href="#contact" className="auth-nav-link">
              Contact
            </a>
          </nav>

          <div className="auth-nav-actions">
            <Link
              to="/login"
              state={location.state}
              className={`auth-header-login${isLogin ? ' is-current' : ''}`}
            >
              Login
            </Link>
            <Link
              to="/register"
              state={location.state}
              className="auth-header-cta"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="auth-main">
        <div className="auth-two-col">
          <section className="auth-hero" aria-labelledby="auth-hero-heading">
            <div className="auth-hero-copy">
              <h1 id="auth-hero-heading" className="auth-hero-title">
                Track your learning.
                <span className="auth-hero-highlight">See your progress.</span>
              </h1>
              <p className="auth-hero-subtitle">
                Build consistency, discover new technologies, and achieve your
                goals with Track&amp;Learn.
              </p>
            </div>

            <ul
              id="features"
              className="auth-feature-row"
              aria-label="Platform highlights"
            >
              {FEATURES.map((feature) => (
                <li key={feature.id} className="auth-feature-col">
                  <span className="auth-feature-badge">{feature.icon}</span>
                  <span className="auth-feature-label">{feature.label}</span>
                </li>
              ))}
            </ul>

            <StudentIllustration />
          </section>

          <section
            className="auth-panel-wrapper"
            aria-label={isLogin ? 'Sign in panel' : 'Create account panel'}
          >
            <div className="auth-panel-card">
              <div
                className="auth-tabs"
                role="tablist"
                aria-label="Authentication mode"
              >
                <Link
                  to="/login"
                  state={location.state}
                  role="tab"
                  aria-selected={isLogin}
                  className={`auth-tab${isLogin ? ' active' : ''}`}
                >
                  <span>Login</span>
                </Link>
                <Link
                  to="/register"
                  state={location.state}
                  role="tab"
                  aria-selected={!isLogin}
                  className={`auth-tab${!isLogin ? ' active' : ''}`}
                >
                  <span>Register</span>
                </Link>
              </div>

              <div className="auth-panel-body">{children}</div>
            </div>
          </section>
        </div>
      </main>

      <footer className="auth-footer">
        <div className="auth-footer-inner">
          <div id="about" className="auth-footer-block">
            <h2>About Track&amp;Learn</h2>
            <p>
              Organize custom learning subjects, log daily topic completions,
              and discover new learning areas.
            </p>
          </div>
          <div id="contact" className="auth-footer-block">
            <h2>Contact</h2>
            <p>
              Reach the Track&amp;Learn team through your student workspace or
              project repository.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
