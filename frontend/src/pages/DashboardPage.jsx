import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import TechIcon from '../components/TechIcon';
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

const PERIOD_OPTIONS = [
  { id: '7D', label: 'Last 7 days' },
  { id: '30D', label: 'Last 30 days' },
  { id: '3M', label: 'Last 3 months' },
  { id: '1Y', label: 'Last 12 months' },
];

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function clampPercentage(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return Math.min(Math.max(numeric, 0), 100);
}

function parseIsoDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') {
    return null;
  }
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return null;
  }
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function toIsoDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatCreatedDate(isoTimestamp) {
  if (!isoTimestamp) {
    return '';
  }
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function getKolkataTodayIso(fallbackFromActivity) {
  if (Array.isArray(fallbackFromActivity) && fallbackFromActivity.length > 0) {
    const lastEntry = fallbackFromActivity[fallbackFromActivity.length - 1];
    if (lastEntry?.date) {
      return lastEntry.date;
    }
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function buildChartSeries(period, dailyActivity, completions, anchorIso) {
  const anchorDate = parseIsoDate(anchorIso) || new Date();

  if (period === '7D') {
    const recent = dailyActivity.slice(-7);
    return recent.map((entry) => {
      const d = parseIsoDate(entry.date);
      const count = Number(entry.completion_count) || 0;
      const weekday = d ? WEEKDAY_SHORT[d.getDay()] : entry.date;
      return {
        key: entry.date,
        label: weekday,
        fullLabel: `${entry.date} (${weekday}): ${count} ${
          count === 1 ? 'completion' : 'completions'
        }`,
        count,
      };
    });
  }

  if (period === '30D') {
    return dailyActivity.map((entry, idx) => {
      const d = parseIsoDate(entry.date);
      const count = Number(entry.completion_count) || 0;
      const showLabel =
        idx === 0 || idx === dailyActivity.length - 1 || idx % 5 === 0;
      const short = d ? `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}` : entry.date;
      return {
        key: entry.date,
        label: showLabel ? (d ? `${d.getMonth() + 1}/${d.getDate()}` : '') : '',
        fullLabel: `${short}: ${count} ${
          count === 1 ? 'completion' : 'completions'
        }`,
        count,
      };
    });
  }

  const countsByDate = {};
  for (const item of completions) {
    if (item?.completed_date) {
      countsByDate[item.completed_date] =
        (countsByDate[item.completed_date] || 0) + 1;
    }
  }

  if (period === '3M') {
    const weeksCount = 12;
    const buckets = [];
    for (let w = weeksCount - 1; w >= 0; w -= 1) {
      const end = new Date(anchorDate);
      end.setDate(anchorDate.getDate() - w * 7);
      const start = new Date(end);
      start.setDate(end.getDate() - 6);

      let sum = 0;
      for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + dayOffset);
        sum += countsByDate[toIsoDate(cur)] || 0;
      }

      const startLabel = `${MONTH_SHORT[start.getMonth()]} ${start.getDate()}`;
      const endLabel = `${MONTH_SHORT[end.getMonth()]} ${end.getDate()}`;
      buckets.push({
        key: toIsoDate(start),
        label: w % 2 === 0 ? `${start.getMonth() + 1}/${start.getDate()}` : '',
        fullLabel: `${startLabel} – ${endLabel}: ${sum} ${
          sum === 1 ? 'completion' : 'completions'
        }`,
        count: sum,
      });
    }
    return buckets;
  }

  // 1Y: last 12 calendar months
  const months = [];
  for (let mOffset = 11; mOffset >= 0; mOffset -= 1) {
    const monthDate = new Date(
      anchorDate.getFullYear(),
      anchorDate.getMonth() - mOffset,
      1
    );
    const y = monthDate.getFullYear();
    const m = monthDate.getMonth();
    const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;

    let sum = 0;
    for (const [iso, count] of Object.entries(countsByDate)) {
      if (iso.startsWith(prefix)) {
        sum += count;
      }
    }

    const label = MONTH_SHORT[m];
    months.push({
      key: `${y}-${m + 1}`,
      label,
      fullLabel: `${label} ${y}: ${sum} ${
        sum === 1 ? 'completion' : 'completions'
      }`,
      count: sum,
    });
  }
  return months;
}

function CircularProgressRing({ percentage }) {
  const pct = clampPercentage(percentage);
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div
      className="progress-ring-wrap"
      role="progressbar"
      aria-label="Overall topic completion progress"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg className="progress-ring-svg" viewBox="0 0 52 52" aria-hidden="true">
        <circle className="progress-ring-track" cx="26" cy="26" r={radius} />
        <circle
          className="progress-ring-fill"
          cx="26"
          cy="26"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="progress-ring-text">{Math.round(pct)}%</span>
    </div>
  );
}

export default function DashboardPage() {
  const { user, profile } = useAuth();

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [recommendations, setRecommendations] = useState([]);
  const [recsLoading, setRecsLoading] = useState(true);
  const [recsError, setRecsError] = useState('');

  const [learningItems, setLearningItems] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState('');

  const [completingTopicId, setCompletingTopicId] = useState(null);
  const [taskActionError, setTaskActionError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [activePeriod, setActivePeriod] = useState('7D');
  const latestLoadIdRef = useRef(0);

  const loadAllDashboardData = useCallback(async () => {
    const loadId = ++latestLoadIdRef.current;
    setLoading(true);
    setError('');
    setRecsLoading(true);
    setRecsError('');
    setTasksLoading(true);
    setTasksError('');

    try {
      const dashData = await apiRequest('/progress/dashboard/');
      if (loadId !== latestLoadIdRef.current) {
        return;
      }
      setDashboard(dashData || {});
      setLoading(false);
    } catch (err) {
      if (loadId === latestLoadIdRef.current) {
        setError(err.message || 'Unable to load dashboard statistics.');
        setLoading(false);
        setRecsLoading(false);
        setTasksLoading(false);
      }
      return;
    }

    const [recsResult, learningResult, completionsResult] =
      await Promise.allSettled([
        apiRequest('/recommendations/'),
        apiRequest('/learning/'),
        apiRequest('/progress/completions/'),
      ]);

    if (loadId !== latestLoadIdRef.current) {
      return;
    }

    if (recsResult.status === 'fulfilled') {
      setRecommendations(
        Array.isArray(recsResult.value) ? recsResult.value.slice(0, 3) : []
      );
    } else {
      setRecsError(
        recsResult.reason?.message || 'Unable to load recommendations.'
      );
    }
    setRecsLoading(false);

    if (
      learningResult.status === 'fulfilled' &&
      completionsResult.status === 'fulfilled'
    ) {
      setLearningItems(
        Array.isArray(learningResult.value) ? learningResult.value : []
      );
      setCompletions(
        Array.isArray(completionsResult.value) ? completionsResult.value : []
      );
    } else {
      setTasksError('Unable to load topic progress details.');
    }
    setTasksLoading(false);
  }, []);

  useEffect(() => {
    loadAllDashboardData();
  }, [loadAllDashboardData]);

  const retryRecommendations = useCallback(async () => {
    setRecsLoading(true);
    setRecsError('');
    try {
      const data = await apiRequest('/recommendations/');
      setRecommendations(Array.isArray(data) ? data.slice(0, 3) : []);
    } catch (err) {
      setRecsError(err.message || 'Unable to load recommendations.');
    } finally {
      setRecsLoading(false);
    }
  }, []);

  const refreshAfterCompletion = useCallback(async () => {
    try {
      const [dashData, completionsData] = await Promise.all([
        apiRequest('/progress/dashboard/'),
        apiRequest('/progress/completions/'),
      ]);
      setDashboard(dashData || {});
      setCompletions(Array.isArray(completionsData) ? completionsData : []);
    } catch {
      // Keep optimistic completion state if background refresh fails
    }
  }, []);

  async function handleCompleteTopic(topic) {
    if (completingTopicId !== null) {
      return;
    }

    setCompletingTopicId(topic.id);
    setTaskActionError('');
    setStatusMessage('');

    try {
      const created = await apiRequest('/progress/completions/', {
        method: 'POST',
        body: JSON.stringify({ topic: topic.id }),
      });
      if (created) {
        setCompletions((prev) => [created, ...prev]);
      }
      setStatusMessage(`Marked "${topic.title}" as completed today.`);
      await refreshAfterCompletion();
    } catch (err) {
      setTaskActionError(
        err.message || `Unable to mark "${topic.title}" as completed.`
      );
    } finally {
      setCompletingTopicId(null);
    }
  }

  const displayName =
    profile?.display_name?.trim() || user?.username || 'Student';

  const totalLearningTitles = Number(dashboard?.total_learning_titles) || 0;
  const totalTopics = Number(dashboard?.total_topics) || 0;
  const uniqueCompletedTopics = Number(dashboard?.unique_completed_topics) || 0;
  const currentStreak = Number(dashboard?.current_streak) || 0;

  const overallProgress =
    totalTopics > 0
      ? Math.round((uniqueCompletedTopics / totalTopics) * 100)
      : 0;

  const dailyGoal = dashboard?.daily_goal_progress || {};
  const goalCompleted = Number(dailyGoal.completed) || 0;
  const goalTarget = Math.max(Number(dailyGoal.goal) || 1, 1);

  const learningProgress = Array.isArray(dashboard?.learning_progress)
    ? dashboard.learning_progress
    : [];
  const dailyActivity = Array.isArray(dashboard?.daily_activity)
    ? dashboard.daily_activity
    : [];

  const anchorIso = useMemo(
    () => getKolkataTodayIso(dailyActivity),
    [dailyActivity]
  );

  const chartSeries = useMemo(
    () => buildChartSeries(activePeriod, dailyActivity, completions, anchorIso),
    [activePeriod, dailyActivity, completions, anchorIso]
  );

  const chartMax = useMemo(() => {
    let maxVal = 0;
    for (const bar of chartSeries) {
      if (bar.count > maxVal) {
        maxVal = bar.count;
      }
    }
    return Math.max(maxVal, 4);
  }, [chartSeries]);

  const chartPeriodTotal = useMemo(
    () => chartSeries.reduce((sum, item) => sum + item.count, 0),
    [chartSeries]
  );

  const incompleteTopics = useMemo(() => {
    const completedTopicIds = new Set(
      completions.map((entry) => entry?.topic).filter(Boolean)
    );
    const list = [];
    for (const item of learningItems) {
      const topics = Array.isArray(item?.topics) ? item.topics : [];
      for (const topic of topics) {
        if (!completedTopicIds.has(topic.id)) {
          list.push({
            id: topic.id,
            title: topic.title,
            created_at: topic.created_at,
            learningItemId: item.id,
            learningItemTitle: item.title,
            category: item.category || 'other',
          });
        }
      }
    }
    return list.slice(0, 5);
  }, [learningItems, completions]);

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
          onClick={loadAllDashboardData}
        >
          Retry
        </button>
      </section>
    );
  }

  const midTick = Math.ceil(chartMax / 2);

  return (
    <div className="dashboard-page">
      <div role="status" aria-live="polite" className="dashboard-sr-only">
        {statusMessage}
      </div>

      <header className="dashboard-top-bar">
        <div className="dashboard-welcome-text">
          <h1>Welcome back, {displayName}</h1>
          <p>Here&apos;s an overview of your learning progress and recent activity.</p>
        </div>

        <Link to="/learning" className="btn btn-primary dashboard-add-btn">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Add Learning</span>
        </Link>
      </header>

      <section
        className="dashboard-stats-grid"
        aria-label="Learning summary statistics"
      >
        <div className="card stat-card">
          <div className="stat-card-header">
            <span className="stat-label">Total Learning Items</span>
            <span className="stat-icon stat-icon-amber" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </span>
          </div>
          <strong className="stat-value">{totalLearningTitles}</strong>
          <span className="stat-sublabel">
            {totalLearningTitles === 1 ? 'Active subject' : 'Active subjects'}
          </span>
        </div>

        <div className="card stat-card">
          <div className="stat-card-header">
            <span className="stat-label">Topics Completed</span>
            <span className="stat-icon stat-icon-green" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            </span>
          </div>
          <strong className="stat-value">{uniqueCompletedTopics}</strong>
          <span className="stat-sublabel">
            of {totalTopics} total {totalTopics === 1 ? 'topic' : 'topics'}
          </span>
        </div>

        <div className="card stat-card stat-card-progress">
          <div className="stat-progress-copy">
            <div className="stat-card-header">
              <span className="stat-label">Overall Progress</span>
            </div>
            <strong className="stat-value">{overallProgress}%</strong>
            <span className="stat-sublabel">
              {uniqueCompletedTopics}/{totalTopics} topics done
            </span>
          </div>
          <CircularProgressRing percentage={overallProgress} />
        </div>

        <div className="card stat-card">
          <div className="stat-card-header">
            <span className="stat-label">Study Streak</span>
            <span className="stat-icon stat-icon-neutral" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
              </svg>
            </span>
          </div>
          <strong className="stat-value stat-value-accent">
            {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
          </strong>
          <span className="stat-sublabel">
            Today: {goalCompleted}/{goalTarget} goal
          </span>
        </div>
      </section>

      <div className="dashboard-main-grid">
        <div className="dashboard-col-left">
          <section className="card" aria-labelledby="activity-heading">
            <div className="dashboard-section-header">
              <div>
                <h2 id="activity-heading">Learning Activity</h2>
                <p className="dashboard-section-subtitle">
                  {chartPeriodTotal}{' '}
                  {chartPeriodTotal === 1
                    ? 'topic completion'
                    : 'topic completions'}{' '}
                  in selected period
                </p>
              </div>

              <div
                className="period-selector"
                role="group"
                aria-label="Activity time period"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`period-btn${
                      activePeriod === opt.id ? ' active' : ''
                    }`}
                    aria-pressed={activePeriod === opt.id}
                    aria-label={opt.label}
                    onClick={() => setActivePeriod(opt.id)}
                  >
                    {opt.id}
                  </button>
                ))}
              </div>
            </div>

            <div className="activity-chart-frame">
              <div className="activity-y-axis" aria-hidden="true">
                <span>{chartMax}</span>
                <span>{midTick}</span>
                <span>0</span>
              </div>

              <div className="activity-plot-area">
                <div className="activity-grid-lines" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>

                <div
                  className={`activity-bars${
                    activePeriod === '30D' ? ' is-dense' : ''
                  }`}
                  role="list"
                  aria-label={`${
                    PERIOD_OPTIONS.find((p) => p.id === activePeriod)?.label ||
                    activePeriod
                  } topic completion chart`}
                >
                  {chartSeries.map((bar) => {
                    const heightPct =
                      chartMax > 0 ? Math.round((bar.count / chartMax) * 100) : 0;

                    return (
                      <div
                        key={bar.key}
                        role="listitem"
                        className="activity-bar-col"
                        title={bar.fullLabel}
                        aria-label={bar.fullLabel}
                      >
                        <div className="activity-bar-track">
                          <div
                            className={`activity-bar-fill${
                              bar.count > 0 ? ' has-value' : ''
                            }`}
                            style={{
                              height: `${bar.count > 0 ? Math.max(heightPct, 6) : 0}%`,
                            }}
                          />
                        </div>
                        <span className="activity-x-label">{bar.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section className="card" aria-labelledby="my-learning-heading">
            <div className="dashboard-section-header">
              <div>
                <h2 id="my-learning-heading">My Learning</h2>
                <p className="dashboard-section-subtitle">
                  {learningProgress.length} active{' '}
                  {learningProgress.length === 1 ? 'subject' : 'subjects'}
                </p>
              </div>
              <Link to="/learning" className="dashboard-section-link">
                View All
              </Link>
            </div>

            {learningProgress.length === 0 ? (
              <div className="empty-state-box">
                <p style={{ marginBottom: '0.75rem' }}>
                  You haven&apos;t created any learning items yet.
                </p>
                <Link to="/learning" className="btn btn-secondary btn-sm">
                  Add a Learning Item
                </Link>
              </div>
            ) : (
              <div className="my-learning-grid">
                {learningProgress.slice(0, 6).map((item) => {
                  const pct = clampPercentage(item.completion_percentage);
                  const categoryLabel =
                    CATEGORY_LABELS[item.category] || item.category || 'Other';

                  return (
                    <article key={item.id} className="my-learning-card">
                      <div className="my-learning-card-top">
                        <TechIcon
                          title={item.title}
                          category={item.category}
                          size="md"
                        />
                        <div className="my-learning-meta">
                          <h3 className="my-learning-title" title={categoryLabel}>
                            {item.title}
                          </h3>
                          <span className="my-learning-counts">
                            {item.completed_topics} / {item.total_topics} topics
                          </span>
                        </div>
                        <span className="my-learning-pct">{Math.round(pct)}%</span>
                      </div>

                      <div
                        className="progress-track"
                        role="progressbar"
                        aria-label={`${item.title} completion progress`}
                        aria-valuenow={Math.round(pct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="progress-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="dashboard-col-right">
          <section className="card" aria-labelledby="recs-heading">
            <div className="dashboard-section-header">
              <div className="dashboard-heading-with-icon">
                <span className="dashboard-heading-star" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                </span>
                <h2 id="recs-heading">Recommendations</h2>
              </div>
              <Link to="/recommendations" className="dashboard-section-link">
                See All
              </Link>
            </div>

            {recsLoading ? (
              <div
                className="panel-state-box"
                role="status"
                aria-live="polite"
                aria-busy="true"
              >
                Loading recommendations...
              </div>
            ) : recsError ? (
              <div className="panel-state-box" role="alert">
                <p className="dashboard-error-text">{recsError}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={retryRecommendations}
                >
                  Retry
                </button>
              </div>
            ) : recommendations.length === 0 ? (
              <div className="empty-state-box">
                <p style={{ marginBottom: '0.65rem' }}>
                  No pending recommendations right now.
                </p>
                <Link to="/recommendations" className="btn btn-secondary btn-sm">
                  Generate Recommendations
                </Link>
              </div>
            ) : (
              <ul className="dashboard-recs-list">
                {recommendations.map((rec) => (
                  <li key={rec.id} className="dashboard-rec-item">
                    <TechIcon
                      title={rec.recommended_title}
                      category={rec.category}
                      size="md"
                    />

                    <div className="dashboard-rec-content">
                      <strong className="dashboard-rec-title">
                        {rec.recommended_title}
                      </strong>
                      <p className="dashboard-rec-desc">
                        {rec.explanation?.trim() ||
                          'Suggested based on your interests and learning activity.'}
                      </p>
                    </div>

                    <Link
                      to="/recommendations"
                      className="btn btn-secondary btn-sm dashboard-explore-btn"
                      aria-label={`Explore ${rec.recommended_title}`}
                    >
                      Explore
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="upcoming-heading">
            <div className="dashboard-section-header">
              <div>
                <h2 id="upcoming-heading">Incomplete Topics</h2>
                <p className="dashboard-section-subtitle">
                  Mark topics completed today
                </p>
              </div>
              <Link to="/calendar" className="dashboard-section-link">
                Calendar
              </Link>
            </div>

            {taskActionError && (
              <div
                role="alert"
                className="dashboard-inline-error"
                style={{ marginBottom: '0.75rem' }}
              >
                {taskActionError}
              </div>
            )}

            {tasksLoading ? (
              <div
                className="panel-state-box"
                role="status"
                aria-live="polite"
                aria-busy="true"
              >
                Loading topics...
              </div>
            ) : tasksError ? (
              <div className="panel-state-box" role="alert">
                <p className="dashboard-error-text">{tasksError}</p>
              </div>
            ) : incompleteTopics.length === 0 ? (
              <div className="empty-state-box">
                <p style={{ marginBottom: '0.65rem' }}>
                  {totalTopics === 0
                    ? 'Add topics under your learning items to track daily progress.'
                    : 'All current topics have at least one completion recorded.'}
                </p>
                <Link to="/learning" className="btn btn-secondary btn-sm">
                  Go to My Learning
                </Link>
              </div>
            ) : (
              <ul className="upcoming-tasks-list">
                {incompleteTopics.map((topic) => {
                  const isCompleting = completingTopicId === topic.id;
                  const addedDate = formatCreatedDate(topic.created_at);

                  return (
                    <li key={topic.id} className="upcoming-task-item">
                      <div className="upcoming-task-info">
                        <span className="upcoming-task-title">{topic.title}</span>
                        <span className="upcoming-task-meta">
                          {topic.learningItemTitle}
                          {addedDate ? ` · Added ${addedDate}` : ''}
                        </span>
                      </div>

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm upcoming-complete-btn"
                        disabled={completingTopicId !== null}
                        aria-busy={isCompleting}
                        aria-label={`Mark ${topic.title} completed today`}
                        onClick={() => handleCompleteTopic(topic)}
                      >
                        {isCompleting ? 'Saving...' : 'Complete'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
