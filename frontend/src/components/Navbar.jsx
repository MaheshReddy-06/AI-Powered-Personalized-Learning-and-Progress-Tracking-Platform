import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Navbar.css';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard' },
  { to: '/learning', label: 'My Learning' },
  { to: '/calendar', label: 'Calendar' },
  { to: '/recommendations', label: 'Recommendations' },
  { to: '/profile', label: 'Profile' },
];

export default function Navbar() {
  const { user, profile, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName =
    profile?.display_name?.trim() || user?.username || 'Student';

  async function handleLogout() {
    if (loggingOut) {
      return;
    }

    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="navbar">
      <nav className="navbar-inner" aria-label="Main navigation">
        <NavLink
          to="/"
          className="navbar-brand"
          aria-label="Track&Learn home"
        >
          <span>Track</span>
          <span className="navbar-brand-accent">&amp;Learn</span>
        </NavLink>

        <ul className="navbar-links">
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `navbar-link${isActive ? ' active' : ''}`
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="navbar-user">
          <span className="navbar-username" title={displayName}>
            {displayName}
          </span>
          <button
            type="button"
            className="btn btn-secondary navbar-logout-btn"
            onClick={handleLogout}
            disabled={loggingOut}
            aria-busy={loggingOut}
          >
            {loggingOut ? 'Logging out...' : 'Logout'}
          </button>
        </div>
      </nav>
    </header>
  );
}
