import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { useAuth } from '../context/AuthContext';

function formatFieldError(value) {
  if (Array.isArray(value)) {
    return value.join(' ');
  }
  if (typeof value === 'string') {
    return value;
  }
  return '';
}

function EyeIcon({ visible }) {
  if (visible) {
    return (
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    first_name: '',
    last_name: '',
    password: '',
    password_confirm: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  }

  function validateForm() {
    const errors = {};
    if (!formData.username.trim()) {
      errors.username = 'Username is required.';
    }
    if (!formData.email.trim()) {
      errors.email = 'Email is required.';
    }
    if (!formData.first_name.trim()) {
      errors.first_name = 'First name is required.';
    }
    if (!formData.last_name.trim()) {
      errors.last_name = 'Last name is required.';
    }
    if (!formData.password) {
      errors.password = 'Password is required.';
    }
    if (!formData.password_confirm) {
      errors.password_confirm = 'Please confirm your password.';
    } else if (formData.password !== formData.password_confirm) {
      errors.password_confirm = 'Passwords do not match.';
    }
    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setGeneralError('');
    setFieldErrors({});

    const clientErrors = validateForm();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register({
        username: formData.username.trim(),
        email: formData.email.trim(),
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        password: formData.password,
        password_confirm: formData.password_confirm,
      });
      navigate('/', { replace: true });
    } catch (err) {
      const data = err.data;
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const nextFieldErrors = {};
        const knownFields = [
          'username',
          'email',
          'first_name',
          'last_name',
          'password',
          'password_confirm',
        ];
        for (const field of knownFields) {
          if (data[field]) {
            nextFieldErrors[field] = formatFieldError(data[field]);
          }
        }
        setFieldErrors(nextFieldErrors);

        const nonField = data.detail || data.non_field_errors;
        if (nonField) {
          setGeneralError(formatFieldError(nonField));
        } else if (Object.keys(nextFieldErrors).length === 0) {
          setGeneralError(err.message || 'Registration failed.');
        }
      } else {
        setGeneralError(err.message || 'Registration failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout activeTab="register">
      <h2 className="auth-form-title">Create Account</h2>
      <p className="auth-form-subtitle">
        Start organizing what you want to learn today
      </p>

      {generalError && (
        <div role="alert" className="auth-error-banner">
          {generalError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="auth-field-group">
          <label htmlFor="register-username" className="auth-label">
            Username *
          </label>
          <input
            id="register-username"
            name="username"
            type="text"
            autoComplete="username"
            required
            aria-invalid={Boolean(fieldErrors.username)}
            aria-describedby={
              fieldErrors.username ? 'register-username-error' : undefined
            }
            value={formData.username}
            onChange={handleChange}
            placeholder="Choose a username"
            className="auth-input"
          />
          {fieldErrors.username && (
            <span
              id="register-username-error"
              role="alert"
              className="auth-field-error"
            >
              {fieldErrors.username}
            </span>
          )}
        </div>

        <div className="auth-field-group">
          <label htmlFor="register-email" className="auth-label">
            Email *
          </label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={
              fieldErrors.email ? 'register-email-error' : undefined
            }
            value={formData.email}
            onChange={handleChange}
            placeholder="you@example.com"
            className="auth-input"
          />
          {fieldErrors.email && (
            <span
              id="register-email-error"
              role="alert"
              className="auth-field-error"
            >
              {fieldErrors.email}
            </span>
          )}
        </div>

        <div className="auth-name-grid">
          <div className="auth-field-group">
            <label htmlFor="register-first-name" className="auth-label">
              First Name *
            </label>
            <input
              id="register-first-name"
              name="first_name"
              type="text"
              autoComplete="given-name"
              required
              aria-invalid={Boolean(fieldErrors.first_name)}
              aria-describedby={
                fieldErrors.first_name ? 'register-first-name-error' : undefined
              }
              value={formData.first_name}
              onChange={handleChange}
              placeholder="First name"
              className="auth-input"
            />
            {fieldErrors.first_name && (
              <span
                id="register-first-name-error"
                role="alert"
                className="auth-field-error"
              >
                {fieldErrors.first_name}
              </span>
            )}
          </div>

          <div className="auth-field-group">
            <label htmlFor="register-last-name" className="auth-label">
              Last Name *
            </label>
            <input
              id="register-last-name"
              name="last_name"
              type="text"
              autoComplete="family-name"
              required
              aria-invalid={Boolean(fieldErrors.last_name)}
              aria-describedby={
                fieldErrors.last_name ? 'register-last-name-error' : undefined
              }
              value={formData.last_name}
              onChange={handleChange}
              placeholder="Last name"
              className="auth-input"
            />
            {fieldErrors.last_name && (
              <span
                id="register-last-name-error"
                role="alert"
                className="auth-field-error"
              >
                {fieldErrors.last_name}
              </span>
            )}
          </div>
        </div>

        <div className="auth-field-group">
          <label htmlFor="register-password" className="auth-label">
            Password *
          </label>
          <div className="auth-input-wrap">
            <input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? 'register-password-error' : undefined
              }
              value={formData.password}
              onChange={handleChange}
              placeholder="Create a strong password"
              className="auth-input has-right-toggle"
            />
            <button
              type="button"
              className="auth-eye-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              <EyeIcon visible={showPassword} />
            </button>
          </div>
          {fieldErrors.password && (
            <span
              id="register-password-error"
              role="alert"
              className="auth-field-error"
            >
              {fieldErrors.password}
            </span>
          )}
        </div>

        <div className="auth-field-group">
          <label htmlFor="register-password-confirm" className="auth-label">
            Confirm Password *
          </label>
          <input
            id="register-password-confirm"
            name="password_confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            aria-invalid={Boolean(fieldErrors.password_confirm)}
            aria-describedby={
              fieldErrors.password_confirm
                ? 'register-password-confirm-error'
                : undefined
            }
            value={formData.password_confirm}
            onChange={handleChange}
            placeholder="Re-enter your password"
            className="auth-input"
          />
          {fieldErrors.password_confirm && (
            <span
              id="register-password-confirm-error"
              role="alert"
              className="auth-field-error"
            >
              {fieldErrors.password_confirm}
            </span>
          )}
        </div>

        <div role="status" aria-live="polite" className="auth-sr-only">
          {submitting ? 'Creating account...' : ''}
        </div>

        <button
          type="submit"
          className="btn btn-primary auth-submit-btn"
          disabled={submitting}
          aria-busy={submitting}
        >
          {submitting ? (
            'Creating account...'
          ) : (
            <>
              <span>Create Account</span>
              <ArrowRightIcon />
            </>
          )}
        </button>
      </form>

      <p className="auth-switch-text">
        Already have an account?{' '}
        <Link to="/login" state={location.state} className="auth-switch-link">
          Login here
        </Link>
      </p>
    </AuthLayout>
  );
}
