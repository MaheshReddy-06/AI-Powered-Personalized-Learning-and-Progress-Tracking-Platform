import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const pageStyle = {
  maxWidth: '520px',
  margin: '2rem auto',
};

const fieldGroupStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.35rem',
  marginBottom: '1rem',
};

const labelStyle = {
  fontSize: '0.9rem',
  fontWeight: 500,
  color: 'var(--text-primary)',
};

const inputStyle = {
  width: '100%',
  padding: '0.65rem 0.85rem',
  borderRadius: 'var(--radius-sm)',
  border: '1px solid var(--border-subtle)',
  backgroundColor: 'var(--bg-primary)',
  color: 'var(--text-primary)',
  fontSize: '0.95rem',
};

const fieldErrorStyle = {
  color: '#FCA5A5',
  fontSize: '0.82rem',
};

const errorBoxStyle = {
  padding: '0.75rem 1rem',
  borderRadius: 'var(--radius-sm)',
  border: '1px solid rgba(239, 68, 68, 0.45)',
  backgroundColor: 'rgba(239, 68, 68, 0.12)',
  color: '#FCA5A5',
  fontSize: '0.9rem',
  marginBottom: '1rem',
};

function formatFieldError(value) {
  if (Array.isArray(value)) {
    return value.join(' ');
  }
  if (typeof value === 'string') {
    return value;
  }
  return '';
}

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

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
    <section className="card" style={pageStyle}>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.35rem' }}>
        Create your Track<span style={{ color: 'var(--accent-primary)' }}>&amp;Learn</span> account
      </h1>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
        Start organizing what you want to learn and track your daily progress.
      </p>

      {generalError && (
        <div role="alert" style={errorBoxStyle}>
          {generalError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div style={fieldGroupStyle}>
          <label htmlFor="register-username" style={labelStyle}>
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
            style={inputStyle}
          />
          {fieldErrors.username && (
            <span
              id="register-username-error"
              role="alert"
              style={fieldErrorStyle}
            >
              {fieldErrors.username}
            </span>
          )}
        </div>

        <div style={fieldGroupStyle}>
          <label htmlFor="register-email" style={labelStyle}>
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
            style={inputStyle}
          />
          {fieldErrors.email && (
            <span
              id="register-email-error"
              role="alert"
              style={fieldErrorStyle}
            >
              {fieldErrors.email}
            </span>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.85rem',
          }}
        >
          <div style={fieldGroupStyle}>
            <label htmlFor="register-first-name" style={labelStyle}>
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
              placeholder="Enter your first name"
              style={inputStyle}
            />
            {fieldErrors.first_name && (
              <span
                id="register-first-name-error"
                role="alert"
                style={fieldErrorStyle}
              >
                {fieldErrors.first_name}
              </span>
            )}
          </div>

          <div style={fieldGroupStyle}>
            <label htmlFor="register-last-name" style={labelStyle}>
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
              placeholder="Enter your last name"
              style={inputStyle}
            />
            {fieldErrors.last_name && (
              <span
                id="register-last-name-error"
                role="alert"
                style={fieldErrorStyle}
              >
                {fieldErrors.last_name}
              </span>
            )}
          </div>
        </div>

        <div style={fieldGroupStyle}>
          <label htmlFor="register-password" style={labelStyle}>
            Password *
          </label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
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
              style={{ ...inputStyle, flex: 1 }}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              style={{ padding: '0.6rem 0.9rem', fontSize: '0.85rem' }}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {fieldErrors.password && (
            <span
              id="register-password-error"
              role="alert"
              style={fieldErrorStyle}
            >
              {fieldErrors.password}
            </span>
          )}
        </div>

        <div style={fieldGroupStyle}>
          <label htmlFor="register-password-confirm" style={labelStyle}>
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
            style={inputStyle}
          />
          {fieldErrors.password_confirm && (
            <span
              id="register-password-confirm-error"
              role="alert"
              style={fieldErrorStyle}
            >
              {fieldErrors.password_confirm}
            </span>
          )}
        </div>

        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            width: '1px',
            height: '1px',
            padding: 0,
            margin: '-1px',
            overflow: 'hidden',
            clip: 'rect(0, 0, 0, 0)',
            whiteSpace: 'nowrap',
            border: 0,
          }}
        >
          {submitting ? 'Creating account...' : ''}
        </div>

        <button
          type="submit"
          className="btn btn-primary"
          disabled={submitting}
          aria-busy={submitting}
          style={{ width: '100%', marginTop: '0.5rem' }}
        >
          {submitting ? 'Creating account...' : 'Create Account'}
        </button>
      </form>

      <p
        style={{
          marginTop: '1.25rem',
          textAlign: 'center',
          fontSize: '0.9rem',
          color: 'var(--text-muted)',
        }}
      >
        Already have an account?{' '}
        <Link
          to="/login"
          style={{ color: 'var(--accent-primary)', fontWeight: 600 }}
        >
          Sign in
        </Link>
      </p>
    </section>
  );
}
