import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import './ProfilePage.css';

const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function formatJoinedDate(isoTimestamp) {
  if (!isoTimestamp) {
    return 'Unknown';
  }
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown';
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatFieldError(value) {
  if (Array.isArray(value)) {
    return value.join(' ');
  }
  if (typeof value === 'string') {
    return value;
  }
  return '';
}

const srOnlyStyle = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: 0,
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export default function ProfilePage() {
  const { updateProfile } = useAuth();

  const [profileData, setProfileData] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    display_name: '',
    email: '',
    bio: '',
    interests: '',
    daily_goal_topics: '1',
  });

  const [selectedPicture, setSelectedPicture] = useState(null);
  const [picturePreviewUrl, setPicturePreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [generalError, setGeneralError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const latestRequestIdRef = useRef(0);
  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (picturePreviewUrl) {
        URL.revokeObjectURL(picturePreviewUrl);
      }
    };
  }, [picturePreviewUrl]);

  const populateForm = useCallback((profile) => {
    const user = profile?.user || {};
    const interestsArray = Array.isArray(profile?.interests)
      ? profile.interests
      : [];

    setFormData({
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      display_name: profile?.display_name || '',
      email: user.email || '',
      bio: profile?.bio || '',
      interests: interestsArray.join(', '),
      daily_goal_topics: String(profile?.daily_goal_topics ?? 1),
    });
  }, []);

  const loadProfileAndStats = useCallback(async () => {
    const requestId = ++latestRequestIdRef.current;
    setLoading(true);
    setError('');

    try {
      const [profileRes, dashboardRes] = await Promise.all([
        apiRequest('/users/me/'),
        apiRequest('/progress/dashboard/'),
      ]);

      if (requestId === latestRequestIdRef.current) {
        setProfileData(profileRes || null);
        setStats(dashboardRes || null);
        populateForm(profileRes);
      }
    } catch (err) {
      if (requestId === latestRequestIdRef.current) {
        setError(err.message || 'Unable to load profile data.');
      }
    } finally {
      if (requestId === latestRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [populateForm]);

  useEffect(() => {
    loadProfileAndStats();
  }, [loadProfileAndStats]);

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  }

  function handlePictureChange(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setFieldErrors((prev) => ({ ...prev, profile_picture: '' }));
    setGeneralError('');
    setSuccessMessage('');

    const lowerName = file.name.toLowerCase();
    const hasAllowedExt = ALLOWED_IMAGE_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext)
    );
    const hasAllowedType = !file.type || ALLOWED_IMAGE_TYPES.has(file.type);

    if (!hasAllowedExt || !hasAllowedType) {
      setFieldErrors((prev) => ({
        ...prev,
        profile_picture:
          'Unsupported format. Please select a JPG, JPEG, PNG, WEBP, or GIF image.',
      }));
      event.target.value = '';
      return;
    }

    if (file.size > MAX_PICTURE_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        profile_picture: 'Profile picture size cannot exceed 5 MB.',
      }));
      event.target.value = '';
      return;
    }

    if (picturePreviewUrl) {
      URL.revokeObjectURL(picturePreviewUrl);
    }
    setSelectedPicture(file);
    setPicturePreviewUrl(URL.createObjectURL(file));
  }

  function clearSelectedPicture() {
    if (picturePreviewUrl) {
      URL.revokeObjectURL(picturePreviewUrl);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setSelectedPicture(null);
    setPicturePreviewUrl('');
    setFieldErrors((prev) => ({ ...prev, profile_picture: '' }));
  }

  function validateForm() {
    const errors = {};
    const trimmedEmail = formData.email.trim();
    if (!trimmedEmail) {
      errors.email = 'Email is required.';
    } else if (!isValidEmail(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    const goalValue = Number(formData.daily_goal_topics);
    if (
      !Number.isInteger(goalValue) ||
      goalValue < 1 ||
      String(formData.daily_goal_topics).trim() === ''
    ) {
      errors.daily_goal_topics = 'Daily goal must be a whole number of at least 1.';
    }

    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) {
      return;
    }

    setSuccessMessage('');
    setGeneralError('');
    setFieldErrors({});

    const clientErrors = validateForm();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    const parsedInterests = formData.interests
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const dailyGoal = Number(formData.daily_goal_topics);

    setSaving(true);
    try {
      let requestOptions;
      if (selectedPicture) {
        const body = new FormData();
        body.append('first_name', formData.first_name.trim());
        body.append('last_name', formData.last_name.trim());
        body.append('display_name', formData.display_name.trim());
        body.append('email', formData.email.trim());
        body.append('bio', formData.bio.trim());
        body.append('interests', JSON.stringify(parsedInterests));
        body.append('daily_goal_topics', String(dailyGoal));
        body.append('profile_picture', selectedPicture);

        requestOptions = {
          method: 'PATCH',
          body,
        };
      } else {
        requestOptions = {
          method: 'PATCH',
          body: JSON.stringify({
            first_name: formData.first_name.trim(),
            last_name: formData.last_name.trim(),
            display_name: formData.display_name.trim(),
            email: formData.email.trim(),
            bio: formData.bio.trim(),
            interests: parsedInterests,
            daily_goal_topics: dailyGoal,
          }),
        };
      }

      const updatedProfile = await apiRequest('/users/me/', requestOptions);
      setProfileData(updatedProfile);
      populateForm(updatedProfile);
      clearSelectedPicture();
      updateProfile(updatedProfile);
      setSuccessMessage('Profile updated successfully.');
    } catch (err) {
      const data = err.data;
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const nextFieldErrors = {};
        const knownFields = [
          'first_name',
          'last_name',
          'display_name',
          'email',
          'bio',
          'interests',
          'daily_goal_topics',
          'profile_picture',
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
          setGeneralError(err.message || 'Unable to save profile.');
        }
      } else {
        setGeneralError(err.message || 'Unable to save profile.');
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <section
        className="card profile-state-card"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <p>Loading profile...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="card profile-state-card" role="alert">
        <p style={{ color: '#FCA5A5', marginBottom: '1rem' }}>{error}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={loadProfileAndStats}
        >
          Retry
        </button>
      </section>
    );
  }

  const user = profileData?.user || {};
  const displayedName =
    profileData?.display_name?.trim() || user.username || 'Student';
  const avatarSrc = picturePreviewUrl || profileData?.profile_picture || '';
  const avatarInitial = displayedName.charAt(0).toUpperCase();

  const totalLearningTitles = Number(stats?.total_learning_titles) || 0;
  const totalTopics = Number(stats?.total_topics) || 0;
  const uniqueCompletedTopics = Number(stats?.unique_completed_topics) || 0;
  const currentStreak = Number(stats?.current_streak) || 0;

  return (
    <div className="profile-page">
      <section className="card profile-header">
        <div>
          <h1>Student Profile</h1>
          <p>Manage your personal details, learning preferences, and goals.</p>
        </div>
      </section>

      <section
        className="profile-stats-grid"
        aria-label="Account learning statistics"
      >
        <article className="card profile-stat-card">
          <span className="profile-stat-label">Learning Titles</span>
          <strong className="profile-stat-value">{totalLearningTitles}</strong>
        </article>
        <article className="card profile-stat-card">
          <span className="profile-stat-label">Total Topics</span>
          <strong className="profile-stat-value">{totalTopics}</strong>
        </article>
        <article className="card profile-stat-card">
          <span className="profile-stat-label">Unique Completed Topics</span>
          <strong className="profile-stat-value profile-stat-value-accent">
            {uniqueCompletedTopics}
          </strong>
        </article>
        <article className="card profile-stat-card">
          <span className="profile-stat-label">Current Streak</span>
          <strong className="profile-stat-value profile-stat-value-accent">
            {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
          </strong>
        </article>
      </section>

      <div className="profile-layout">
        <aside className="card profile-summary-card" aria-label="Account summary">
          <div className="profile-avatar-section">
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={`${displayedName}'s profile`}
                className="profile-avatar"
              />
            ) : (
              <div className="profile-avatar-fallback" aria-hidden="true">
                {avatarInitial}
              </div>
            )}

            <div className="profile-upload-controls">
              <input
                ref={fileInputRef}
                id="profile-picture-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
                onChange={handlePictureChange}
                className="profile-file-input"
                disabled={saving}
                aria-invalid={Boolean(fieldErrors.profile_picture)}
                aria-describedby={
                  fieldErrors.profile_picture
                    ? 'profile-picture-error'
                    : undefined
                }
              />
              <label
                htmlFor="profile-picture-input"
                className="btn btn-secondary profile-upload-label"
                style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}
              >
                {selectedPicture ? 'Choose Different Photo' : 'Upload Photo'}
              </label>
              {selectedPicture && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={clearSelectedPicture}
                  disabled={saving}
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
                >
                  Cancel New Photo
                </button>
              )}
              <span className="profile-upload-hint">
                JPG, PNG, WEBP, or GIF up to 5 MB.
              </span>
              {fieldErrors.profile_picture && (
                <span
                  id="profile-picture-error"
                  role="alert"
                  className="profile-field-error"
                >
                  {fieldErrors.profile_picture}
                </span>
              )}
            </div>
          </div>

          <div className="profile-meta-list">
            <div className="profile-meta-row">
              <span className="profile-meta-label">Username</span>
              <span className="profile-meta-value">{user.username || '—'}</span>
            </div>
            <div className="profile-meta-row">
              <span className="profile-meta-label">Joined</span>
              <span className="profile-meta-value">
                {formatJoinedDate(user.date_joined)}
              </span>
            </div>
          </div>
        </aside>

        <section className="card profile-form-card" aria-label="Edit profile">
          {successMessage && (
            <div role="status" className="profile-banner profile-banner-success">
              {successMessage}
            </div>
          )}

          {generalError && (
            <div role="alert" className="profile-banner profile-banner-error">
              {generalError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <h2 className="profile-section-title">Personal Information</h2>
            <div className="profile-form-grid">
              <div className="profile-field">
                <label htmlFor="profile-first-name">First Name</label>
                <input
                  id="profile-first-name"
                  name="first_name"
                  type="text"
                  value={formData.first_name}
                  onChange={handleChange}
                  className="profile-input"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.first_name)}
                  aria-describedby={
                    fieldErrors.first_name
                      ? 'profile-first-name-error'
                      : undefined
                  }
                />
                {fieldErrors.first_name && (
                  <span
                    id="profile-first-name-error"
                    role="alert"
                    className="profile-field-error"
                  >
                    {fieldErrors.first_name}
                  </span>
                )}
              </div>

              <div className="profile-field">
                <label htmlFor="profile-last-name">Last Name</label>
                <input
                  id="profile-last-name"
                  name="last_name"
                  type="text"
                  value={formData.last_name}
                  onChange={handleChange}
                  className="profile-input"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.last_name)}
                  aria-describedby={
                    fieldErrors.last_name
                      ? 'profile-last-name-error'
                      : undefined
                  }
                />
                {fieldErrors.last_name && (
                  <span
                    id="profile-last-name-error"
                    role="alert"
                    className="profile-field-error"
                  >
                    {fieldErrors.last_name}
                  </span>
                )}
              </div>

              <div className="profile-field">
                <label htmlFor="profile-display-name">Display Name</label>
                <input
                  id="profile-display-name"
                  name="display_name"
                  type="text"
                  value={formData.display_name}
                  onChange={handleChange}
                  placeholder="How your name appears in the app"
                  className="profile-input"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.display_name)}
                  aria-describedby={
                    fieldErrors.display_name
                      ? 'profile-display-name-error'
                      : undefined
                  }
                />
                {fieldErrors.display_name && (
                  <span
                    id="profile-display-name-error"
                    role="alert"
                    className="profile-field-error"
                  >
                    {fieldErrors.display_name}
                  </span>
                )}
              </div>

              <div className="profile-field">
                <label htmlFor="profile-email">Email *</label>
                <input
                  id="profile-email"
                  name="email"
                  type="email"
                  required
                  value={formData.email}
                  onChange={handleChange}
                  className="profile-input"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={
                    fieldErrors.email ? 'profile-email-error' : undefined
                  }
                />
                {fieldErrors.email && (
                  <span
                    id="profile-email-error"
                    role="alert"
                    className="profile-field-error"
                  >
                    {fieldErrors.email}
                  </span>
                )}
              </div>

              <div className="profile-field profile-field-full">
                <label htmlFor="profile-bio">Bio</label>
                <textarea
                  id="profile-bio"
                  name="bio"
                  value={formData.bio}
                  onChange={handleChange}
                  placeholder="Share what you are learning or your goals"
                  className="profile-textarea"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.bio)}
                  aria-describedby={
                    fieldErrors.bio ? 'profile-bio-error' : undefined
                  }
                />
                {fieldErrors.bio && (
                  <span
                    id="profile-bio-error"
                    role="alert"
                    className="profile-field-error"
                  >
                    {fieldErrors.bio}
                  </span>
                )}
              </div>
            </div>

            <h2
              className="profile-section-title"
              style={{ marginTop: '1.5rem' }}
            >
              Learning Preferences
            </h2>
            <div className="profile-form-grid">
              <div className="profile-field profile-field-full">
                <label htmlFor="profile-interests">Learning Interests</label>
                <input
                  id="profile-interests"
                  name="interests"
                  type="text"
                  value={formData.interests}
                  onChange={handleChange}
                  placeholder="e.g., Python, Guitar, Drawing, Statistics"
                  className="profile-input"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.interests)}
                  aria-describedby={
                    fieldErrors.interests
                      ? 'profile-interests-error'
                      : undefined
                  }
                />
                <span className="profile-field-hint">
                  Separate multiple interests with commas.
                </span>
                {fieldErrors.interests && (
                  <span
                    id="profile-interests-error"
                    role="alert"
                    className="profile-field-error"
                  >
                    {fieldErrors.interests}
                  </span>
                )}
              </div>

              <div className="profile-field">
                <label htmlFor="profile-daily-goal">
                  Daily Learning Goal (topics/day) *
                </label>
                <input
                  id="profile-daily-goal"
                  name="daily_goal_topics"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={formData.daily_goal_topics}
                  onChange={handleChange}
                  className="profile-input"
                  disabled={saving}
                  aria-invalid={Boolean(fieldErrors.daily_goal_topics)}
                  aria-describedby={
                    fieldErrors.daily_goal_topics
                      ? 'profile-daily-goal-error'
                      : undefined
                  }
                />
                {fieldErrors.daily_goal_topics && (
                  <span
                    id="profile-daily-goal-error"
                    role="alert"
                    className="profile-field-error"
                  >
                    {fieldErrors.daily_goal_topics}
                  </span>
                )}
              </div>
            </div>

            <div role="status" aria-live="polite" style={srOnlyStyle}>
              {saving ? 'Saving...' : ''}
            </div>

            <div className="profile-form-actions" style={{ marginTop: '1.5rem' }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
                aria-busy={saving}
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
