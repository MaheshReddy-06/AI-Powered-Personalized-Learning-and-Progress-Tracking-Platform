import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import './DashboardPage.css';

const CATEGORY_LABELS = {
  technology: 'Programming & Technology',
  academic: 'Academic Subjects',
  languages: 'Languages',
  art: 'Art & Drawing',
  music: 'Music & Instruments',
  sports: 'Sports & Fitness',
  hobbies: 'Hobbies',
  professional: 'Professional Development',
  other: 'Other',
};

function clampPercentage(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return Math.min(Math.max(numeric, 0), 100);
}

function formatShortDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') {
    return '';
  }
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  return `${parts[1]}/${parts[2]}`;
}

function getActivityLevelClass(count) {
  if (count <= 0) {
    return 'inactive';
  }
  if (count === 1) {
    return 'active-low';
  }
  if (count <= 3) {
    return 'active-med';
  }
  return 'active-high';
}

export default function DashboardPage() {
  const { user, profile } = useAuth();

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/progress/dashboard/');
      setDashboard(data || {});
    } catch (err) {
      setError(err.message || 'Unable to load dashboard statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const displayName =
    profile?.display_name?.trim() || user?.username || 'Student';

  if (loading) {
    return (
      <section
        className="card dashboard-state-card"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <p style={{ color: 'var(--text-muted)' }}>Loading dashboard...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="card dashboard-state-card" role="alert">
        <p className="dashboard-error-text">{error}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={loadDashboard}
        >
          Retry
        </button>
      </section>
    );
  }

  const totalLearningTitles = Number(dashboard?.total_learning_titles) || 0;
  const totalTopics = Number(dashboard?.total_topics) || 0;
  const uniqueCompletedTopics = Number(dashboard?.unique_completed_topics) || 0;
  const currentStreak = Number(dashboard?.current_streak) || 0;

  const dailyGoal = dashboard?.daily_goal_progress || {};
  const goalCompleted = Number(dailyGoal.completed) || 0;
  const goalTarget = Math.max(Number(dailyGoal.goal) || 1, 1);
  const goalPercentage = clampPercentage(dailyGoal.percentage);

  const learningProgress = Array.isArray(dashboard?.learning_progress)
    ? dashboard.learning_progress
    : [];
  const dailyActivity = Array.isArray(dashboard?.daily_activity)
    ? dashboard.daily_activity
    : [];

  return (
    <div className="dashboard-page">
      <section className="card dashboard-welcome">
        <h1>Welcome back, {displayName}</h1>
        <p>Keep learning. Small steps lead to progress.</p>
      </section>

      <section
        className="dashboard-stats-grid"
        aria-label="Learning summary statistics"
      >
        <article className="card stat-card">
          <span className="stat-label">Learning Titles</span>
          <strong className="stat-value">{totalLearningTitles}</strong>
        </article>

        <article className="card stat-card">
          <span className="stat-label">Total Topics</span>
          <strong className="stat-value">{totalTopics}</strong>
        </article>

        <article className="card stat-card">
          <span className="stat-label">Topics Completed</span>
          <strong className="stat-value stat-value-accent">
            {uniqueCompletedTopics}
          </strong>
        </article>

        <article className="card stat-card">
          <span className="stat-label">Current Streak</span>
          <strong className="stat-value stat-value-accent">
            {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
          </strong>
        </article>
      </section>

      <section className="card" aria-labelledby="daily-goal-heading">
        <div className="dashboard-section-header">
          <h2 id="daily-goal-heading">Daily Goal</h2>
          <span className="dashboard-section-meta">
            {goalPercentage.toFixed(0)}%
          </span>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-label="Daily learning goal progress"
          aria-valuenow={goalPercentage}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="progress-fill"
            style={{ width: `${goalPercentage}%` }}
          />
        </div>

        <div className="daily-goal-summary">
          <span>
            {goalCompleted} of {goalTarget}{' '}
            {goalTarget === 1 ? 'topic' : 'topics'} completed today
          </span>
          <span>
            {goalCompleted >= goalTarget
              ? 'Goal reached'
              : `${goalTarget - goalCompleted} remaining`}
          </span>
        </div>
      </section>

      <div className="dashboard-two-col">
        <section className="card" aria-labelledby="learning-progress-heading">
          <div className="dashboard-section-header">
            <h2 id="learning-progress-heading">Learning Progress</h2>
            <span className="stat-label">{learningProgress.length} active</span>
          </div>

          {learningProgress.length === 0 ? (
            <div className="empty-state-box">
              <p style={{ marginBottom: '0.75rem' }}>
                You haven&apos;t added any learning titles yet.
              </p>
              <Link to="/learning" className="btn btn-secondary">
                Add a Learning Title
              </Link>
            </div>
          ) : (
            <ul className="learning-progress-list">
              {learningProgress.map((item) => {
                const pct = clampPercentage(item.completion_percentage);
                const categoryLabel =
                  CATEGORY_LABELS[item.category] || item.category || 'Other';

                return (
                  <li key={item.id} className="learning-progress-item">
                    <div className="learning-progress-row">
                      <div className="learning-progress-title-group">
                        <span className="learning-progress-title">
                          {item.title}
                        </span>
                        <span className="badge">{categoryLabel}</span>
                      </div>
                      <span className="learning-progress-counts">
                        {item.completed_topics} / {item.total_topics} ({pct}%)
                      </span>
                    </div>

                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-label={`${item.title} completion progress`}
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="progress-fill"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="recent-activity-heading">
          <div className="dashboard-section-header">
            <h2 id="recent-activity-heading">Recent Activity</h2>
            <span className="stat-label">Last 30 days</span>
          </div>

          {dailyActivity.length === 0 ? (
            <div className="empty-state-box">
              No recent activity recorded yet.
            </div>
          ) : (
            <>
              <div className="activity-grid" role="list" aria-label="30-day completion activity">
                {dailyActivity.map((day) => {
                  const count = Number(day.completion_count) || 0;
                  const levelClass = getActivityLevelClass(count);
                  const label = `${day.date}: ${count} ${
                    count === 1 ? 'completion' : 'completions'
                  }`;

                  return (
                    <div
                      key={day.date}
                      role="listitem"
                      className={`activity-cell ${levelClass}`}
                      title={label}
                      aria-label={label}
                    >
                      <span className="activity-count">{count}</span>
                      <span className="activity-date">
                        {formatShortDate(day.date)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="activity-legend">
                <span>0 = no activity</span>
                <span>Highlighted = active days</span>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
