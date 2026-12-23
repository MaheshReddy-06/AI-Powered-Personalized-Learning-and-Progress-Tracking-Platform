import { useState } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import './LandingPage.css';

const FEATURES = [
  {
    id: 'goals',
    title: 'Structured Learning Goals',
    description:
      'Organize technologies, academic subjects, languages, arts, or hobbies into clear topics you control.',
  },
  {
    id: 'progress',
    title: 'Daily Progress & Streaks',
    description:
      'Log completed topics by date, keep your study streak going, and track consistency on your calendar.',
  },
  {
    id: 'recommendations',
    title: 'AI Recommendations',
    description:
      'Discover new learning areas matched to your stated interests and ongoing progress.',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Set your learning goals',
    description:
      'Add the subjects or skills you want to learn and break each one into manageable topics.',
  },
  {
    number: '02',
    title: 'Track progress daily',
    description:
      'Mark topics completed as you finish them to update your progress bars, streaks, and calendar.',
  },
  {
    number: '03',
    title: 'Discover what comes next',
    description:
      'Review personalized recommendations and add new learning areas directly to your list.',
  },
];

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  function closeMenu() {
    setMenuOpen(false);
  }

  function handleSectionScroll(event, sectionId) {
    event.preventDefault();
    closeMenu();
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <div className="landing-page" id="top">
      <header className="landing-navbar">
        <div className="landing-navbar-inner">
          <Link
            to="/"
            className="landing-brand"
            aria-label="Track&Learn home"
            onClick={closeMenu}
          >
            <BrandLogo />
          </Link>

          <nav className="landing-nav-links" aria-label="Primary navigation">
            <a
              href="#features"
              className="landing-nav-link"
              onClick={(e) => handleSectionScroll(e, 'features')}
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="landing-nav-link"
              onClick={(e) => handleSectionScroll(e, 'how-it-works')}
            >
              How It Works
            </a>
            <a
              href="#about"
              className="landing-nav-link"
              onClick={(e) => handleSectionScroll(e, 'about')}
            >
              About
            </a>
          </nav>

          <div className="landing-nav-actions">
            <Link to="/login" className="landing-login-link">
              Log in
            </Link>
            <Link to="/register" className="landing-get-started-btn">
              Get Started
            </Link>
          </div>

          <button
            type="button"
            className="landing-menu-toggle"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="landing-mobile-menu"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? (
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </svg>
            ) : (
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            )}
          </button>
        </div>

        {menuOpen && (
          <nav
            id="landing-mobile-menu"
            className="landing-mobile-menu"
            aria-label="Mobile navigation"
          >
            <a
              href="#features"
              className="landing-mobile-link"
              onClick={(e) => handleSectionScroll(e, 'features')}
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="landing-mobile-link"
              onClick={(e) => handleSectionScroll(e, 'how-it-works')}
            >
              How It Works
            </a>
            <a
              href="#about"
              className="landing-mobile-link"
              onClick={(e) => handleSectionScroll(e, 'about')}
            >
              About
            </a>
            <div className="landing-mobile-divider" aria-hidden="true" />
            <Link
              to="/login"
              className="landing-mobile-link"
              onClick={closeMenu}
            >
              Log in
            </Link>
            <Link
              to="/register"
              className="landing-get-started-btn landing-mobile-cta"
              onClick={closeMenu}
            >
              Get Started
            </Link>
          </nav>
        )}
      </header>

      <main className="landing-main">
        <section className="landing-hero" aria-labelledby="landing-hero-heading">
          <div className="landing-hero-inner">
            <h1 id="landing-hero-heading" className="landing-hero-title">
              <span className="landing-hero-line-primary">Your goals.</span>
              <span className="landing-hero-line-accent">
                Your learning journey.
              </span>
            </h1>

            <p className="landing-hero-description">
              Set learning goals, track your daily progress, and discover new
              skills with personalized AI-powered recommendations.
            </p>

            <div className="landing-hero-actions">
              <Link to="/register" className="landing-primary-cta">
                <span>Create free account</span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
              <a
                href="#how-it-works"
                className="landing-secondary-cta"
                onClick={(e) => handleSectionScroll(e, 'how-it-works')}
              >
                See how it works
              </a>
            </div>
          </div>
        </section>

        <section
          id="features"
          className="landing-section"
          aria-labelledby="features-heading"
        >
          <div className="landing-section-inner">
            <p className="landing-section-eyebrow">Features</p>
            <h2 id="features-heading" className="landing-section-title">
              Everything you need to stay consistent
            </h2>
            <p className="landing-section-subtitle">
              A focused workspace designed for students learning at their own
              pace.
            </p>

            <div className="landing-features-grid">
              {FEATURES.map((feature) => (
                <article key={feature.id} className="landing-feature-card">
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          className="landing-section"
          aria-labelledby="how-it-works-heading"
        >
          <div className="landing-section-inner">
            <p className="landing-section-eyebrow">How It Works</p>
            <h2 id="how-it-works-heading" className="landing-section-title">
              Three simple steps to build momentum
            </h2>
            <p className="landing-section-subtitle">
              Move from scattered study notes to a clear daily learning routine.
            </p>

            <ol className="landing-steps-grid">
              {STEPS.map((step) => (
                <li key={step.number} className="landing-step-card">
                  <span className="landing-step-number">{step.number}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="about"
          className="landing-section landing-about-section"
          aria-labelledby="about-heading"
        >
          <div className="landing-section-inner landing-about-inner">
            <p className="landing-section-eyebrow">About</p>
            <h2 id="about-heading" className="landing-section-title">
              Built for focused, self-directed learning
            </h2>
            <p className="landing-about-copy">
              Track&amp;Learn helps students organize any subject they care
              about, build measurable daily habits, and explore related skills
              without clutter or distractions.
            </p>

            <div className="landing-bottom-actions">
              <Link to="/register" className="landing-primary-cta">
                <span>Create free account</span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
              <Link to="/login" className="landing-secondary-cta">
                Log in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <Link to="/" className="landing-brand" aria-label="Track&Learn home">
            <BrandLogo />
          </Link>
          <p className="landing-footer-note">
            Personalized learning and progress tracking.
          </p>
        </div>
      </footer>
    </div>
  );
}
