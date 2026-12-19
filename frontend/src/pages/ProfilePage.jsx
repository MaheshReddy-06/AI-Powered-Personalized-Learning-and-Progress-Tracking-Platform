import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'activity', label: 'Activity' },
  { id: 'settings', label: 'Settings' },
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

function formatShortDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') {
    return '';
  }
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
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

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function getInitials(displayName) {
  const cleaned = (displayName || '').trim();
  if (!cleaned) {
    return 'S';
  }
  return cleaned.charAt(0).toUpperCase();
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

function getKolkataTodayIso(dailyActivity) {
  if (Array.isArray(dailyActivity) && dailyActivity.length > 0) {
    const last = dailyActivity[dailyActivity.length - 1];
    if (last?.date) {
      return last.date;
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

function buildActivitySeries(period, completions, dailyActivity, anchorIso) {
  const anchor = parseIsoDate(anchorIso) || new Date();

  if (period === '30d') {
    const list = Array.isArray(dailyActivity) ? dailyActivity : [];
    const points = list.map((entry, idx) => {
      const d = parseIsoDate(entry.date);
      const count = Number(entry.completion_count) || 0;
      const showLabel = idx === 0 || idx === list.length - 1 || idx % 6 === 0;
      const fullDate = d
        ? `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`
        : entry.date;
      return {
        key: entry.date,
        label: showLabel ? fullDate : '',
        fullLabel: `${fullDate}: ${count} ${count === 1 ? 'completion' : 'completions'}`,
        value: count,
      };
    });
    return points;
  }

  const monthCount = period === '12m' ? 12 : 6;
  const countsByMonth = {};
  for (const item of completions) {
    if (item?.completed_date && typeof item.completed_date === 'string') {
      const prefix = item.completed_date.slice(0, 7);
      countsByMonth[prefix] = (countsByMonth[prefix] || 0) + 1;
    }
  }

  const points = [];
  for (let i = monthCount - 1; i >= 0; i -= 1) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
    const value = countsByMonth[prefix] || 0;
    const monthLabel = MONTH_SHORT[m];
    points.push({
      key: prefix,
      label: monthLabel,
      fullLabel: `${monthLabel} ${y}: ${value} ${
        value === 1 ? 'completion' : 'completions'
      }`,
      value,
    });
  }
  return points;
}

function buildSmoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = (prev.x + curr.x) / 2;
    d += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  return d;
}

function buildAchievements({
  currentStreak,
  uniqueCompletedTopics,
  totalLearningTitles,
  totalCompletions,
}) {
  return [
    {
      id: 'streak-7',
      icon: 'calendar',
      title: '7 Day Streak',
      description: 'Stay active for 7 consecutive days',
      earned: currentStreak >= 7,
      current: Math.min(currentStreak, 7),
      target: 7,
      unit: 'days',
      featured: true,
    },
    {
      id: 'topics-10',
      icon: 'check',
      title: '10 Topics Done',
      description: 'Complete 10 unique topics',
      earned: uniqueCompletedTopics >= 10,
      current: Math.min(uniqueCompletedTopics, 10),
      target: 10,
      unit: 'topics',
      featured: true,
    },
    {
      id: 'first-step',
      icon: 'star',
      title: 'First Milestone',
      description: 'Complete your first learning topic',
      earned: uniqueCompletedTopics >= 1,
      current: Math.min(uniqueCompletedTopics, 1),
      target: 1,
      unit: 'topic',
      featured: true,
    },
    {
      id: 'explore-more',
      icon: 'rocket',
      title: 'Explore More',
      description: 'Create 3 or more learning areas',
      earned: totalLearningTitles >= 3,
      current: Math.min(totalLearningTitles, 3),
      target: 3,
      unit: 'areas',
      featured: true,
    },
    {
      id: 'first-area',
      icon: 'book',
      title: 'First Learning Area',
      description: 'Create your first learning item',
      earned: totalLearningTitles >= 1,
      current: Math.min(totalLearningTitles, 1),
      target: 1,
      unit: 'area',
      featured: false,
    },
    {
      id: 'streak-3',
      icon: 'flame',
      title: '3 Day Streak',
      description: 'Keep studying for 3 days in a row',
      earned: currentStreak >= 3,
      current: Math.min(currentStreak, 3),
      target: 3,
      unit: 'days',
      featured: false,
    },
    {
      id: 'topics-25',
      icon: 'trophy',
      title: '25 Topics Done',
      description: 'Complete 25 unique learning topics',
      earned: uniqueCompletedTopics >= 25,
      current: Math.min(uniqueCompletedTopics, 25),
      target: 25,
      unit: 'topics',
      featured: false,
    },
    {
      id: 'completions-50',
      icon: 'star',
      title: 'Consistent Learner',
      description: 'Log 50 total topic completions',
      earned: totalCompletions >= 50,
      current: Math.min(totalCompletions, 50),
      target: 50,
      unit: 'completions',
      featured: false,
    },
  ];
}

function TabIcon({ id }) {
  switch (id) {
    case 'overview':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <rect x="4" y="13" width="3.5" height="7" rx="1" />
          <rect x="10.25" y="7" width="3.5" height="13" rx="1" />
          <rect x="16.5" y="10" width="3.5" height="10" rx="1" />
        </svg>
      );
    case 'achievements':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2z" />
        </svg>
      );
    case 'activity':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <polyline points="12 7 12 12 15.5 14" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
  }
}

function AchievementIcon({ name }) {
  switch (name) {
    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
          <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" />
        </svg>
      );
    case 'check':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <polyline points="8.5 12.2 11 14.7 15.8 9.5" />
        </svg>
      );
    case 'star':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <polygon points="12 2.5 14.9 8.4 21.4 9.3 16.7 13.9 17.8 20.4 12 17.3 6.2 20.4 7.3 13.9 2.6 9.3 9.1 8.4 12 2.5" />
        </svg>
      );
    case 'rocket':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
          <path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
          <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
          <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
        </svg>
      );
    case 'flame':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12.6 2.3c.4 2.5-.9 4.4-2.3 5.8-1.4 1.4-2.6 2.8-2.6 5.1 0 1.9 1.4 3.8 3.6 4.2-.8-.9-1.1-2.1-.6-3.4.5-1.3 1.8-2.2 2-3.9 1.9 1.2 3.3 3.4 3.3 5.8 0 3.2-2.6 5.8-5.9 5.8A6 6 0 0 1 4 15.6c0-4.2 3.4-6.9 5.6-9.2 1.2-1.2 2.2-2.6 3-4.1Z" />
        </svg>
      );
    case 'trophy':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18 4h-2V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v1H6a2 2 0 0 0-2 2v1.5C4 9.8 5.6 11.7 7.8 12A5 5 0 0 0 11 14.9V18H8.5a1 1 0 0 0 0 2h7a1 1 0 0 0 0-2H13v-3.1A5 5 0 0 0 16.2 12c2.2-.3 3.8-2.2 3.8-4.5V6a2 2 0 0 0-2-2ZM6 7.5V6h2v4a3 3 0 0 1-2-2.5ZM18 7.5A3 3 0 0 1 16 10V6h2v1.5Z" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      );
  }
}

function ActivityAreaChart({ series }) {
  const hasAnyData = series.some((pt) => pt.value > 0);
  if (!hasAnyData) {
    return (
      <div className="profile-chart-empty">
        No learning activity recorded in this period yet.
      </div>
    );
  }

  const width = 520;
  const height = 165;
  const padTop = 16;
  const padRight = 18;
  const padBottom = 30;
  const padLeft = 34;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxRaw = Math.max(...series.map((pt) => pt.value), 1);
  const maxVal = maxRaw <= 2 ? 2 : Math.ceil(maxRaw / 2) * 2;
  const midVal = maxVal / 2;

  const coords = series.map((pt, idx) => {
    const x =
      series.length > 1
        ? padLeft + (idx / (series.length - 1)) * innerW
        : padLeft + innerW / 2;
    const y = padTop + innerH - (pt.value / maxVal) * innerH;
    return { ...pt, x, y };
  });

  const linePath = buildSmoothPath(coords);
  const baseY = padTop + innerH;
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${baseY} L ${coords[0].x} ${baseY} Z`
      : '';

  const ticks = [
    { val: maxVal, y: padTop },
    { val: midVal, y: padTop + innerH / 2 },
    { val: 0, y: baseY },
  ];

  return (
    <div className="profile-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="profile-chart-svg"
        role="img"
        aria-label="Topic completions over time"
      >
        <defs>
          <linearGradient id="profileActivityArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F5B942" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#F5B942" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((t) => (
          <g key={t.val}>
            <line
              x1={padLeft}
              y1={t.y}
              x2={width - padRight}
              y2={t.y}
              stroke="rgba(255, 255, 255, 0.08)"
              strokeDasharray="3 3"
            />
            <text
              x={padLeft - 8}
              y={t.y + 4}
              textAnchor="end"
              fill="#A8A8A3"
              fontSize="11"
            >
              {t.val}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill="url(#profileActivityArea)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#F5B942"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}

        {coords.map((pt) => (
          <g key={pt.key}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={series.length > 15 ? 2.6 : 4}
              fill="#F5B942"
              stroke="#171717"
              strokeWidth="1.5"
            >
              <title>{pt.fullLabel}</title>
            </circle>
            {pt.label && (
              <text
                x={pt.x}
                y={height - 8}
                textAnchor="middle"
                fill="#A8A8A3"
                fontSize="11"
              >
                {pt.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function ProfilePage() {
  const { updateProfile } = useAuth();

  const [activeTab, setActiveTab] = useState('overview');
  const [activityPeriod, setActivityPeriod] = useState('6m');

  const [profileData, setProfileData] = useState(null);
  const [stats, setStats] = useState(null);
  const [completions, setCompletions] = useState([]);
  const [completionsError, setCompletionsError] = useState('');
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
  const tabRefs = useRef({});
  const displayNameInputRef = useRef(null);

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
    setCompletionsError('');

    try {
      const [profileRes, dashboardRes, completionsResult] = await Promise.all([
        apiRequest('/users/me/'),
        apiRequest('/progress/dashboard/'),
        apiRequest('/progress/completions/').then(
          (data) => ({ ok: true, data }),
          (err) => ({ ok: false, error: err })
        ),
      ]);

      if (requestId === latestRequestIdRef.current) {
        setProfileData(profileRes || null);
        setStats(dashboardRes || null);
        populateForm(profileRes);

        if (completionsResult.ok) {
          setCompletions(
            Array.isArray(completionsResult.data) ? completionsResult.data : []
          );
        } else {
          setCompletions([]);
          setCompletionsError(
            completionsResult.error?.message ||
              'Unable to load completion history.'
          );
        }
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

  const retryCompletions = useCallback(async () => {
    setCompletionsError('');
    try {
      const data = await apiRequest('/progress/completions/');
      setCompletions(Array.isArray(data) ? data : []);
    } catch (err) {
      setCompletionsError(
        err.message || 'Unable to load completion history.'
      );
    }
  }, []);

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

  async function saveProfile(overridePictureOnly = false) {
    if (saving) {
      return;
    }
    if (overridePictureOnly && !selectedPicture) {
      return;
    }

    setSuccessMessage('');
    setGeneralError('');
    setFieldErrors({});

    if (!overridePictureOnly) {
      const clientErrors = validateForm();
      if (Object.keys(clientErrors).length > 0) {
        setFieldErrors(clientErrors);
        return;
      }
    }

    setSaving(true);
    try {
      let requestOptions;
      if (overridePictureOnly && selectedPicture) {
        const body = new FormData();
        body.append('profile_picture', selectedPicture);
        requestOptions = { method: 'PATCH', body };
      } else {
        const parsedInterests = formData.interests
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        const dailyGoal = Number(formData.daily_goal_topics);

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
          requestOptions = { method: 'PATCH', body };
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
      }

      const updatedProfile = await apiRequest('/users/me/', requestOptions);
      setProfileData(updatedProfile);
      if (!overridePictureOnly) {
        populateForm(updatedProfile);
      }
      clearSelectedPicture();
      updateProfile(updatedProfile);
      setSuccessMessage(
        overridePictureOnly
          ? 'Profile picture updated successfully.'
          : 'Profile updated successfully.'
      );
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

  function handleSubmit(event) {
    event.preventDefault();
    saveProfile(false);
  }

  function handleEditProfileClick() {
    setActiveTab('settings');
    requestAnimationFrame(() => {
      displayNameInputRef.current?.focus();
    });
  }

  function handleTabKeyDown(event, index) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') {
      return;
    }
    event.preventDefault();
    const nextIndex =
      event.key === 'ArrowRight'
        ? (index + 1) % TABS.length
        : (index - 1 + TABS.length) % TABS.length;
    const nextTab = TABS[nextIndex];
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  }

  const totalLearningTitles = Number(stats?.total_learning_titles) || 0;
  const totalTopics = Number(stats?.total_topics) || 0;
  const uniqueCompletedTopics = Number(stats?.unique_completed_topics) || 0;
  const totalCompletions =
    stats?.total_completions != null
      ? Number(stats.total_completions) || 0
      : completions.length;
  const currentStreak = Number(stats?.current_streak) || 0;
  const overallProgressPct =
    totalTopics > 0
      ? Number(((uniqueCompletedTopics / totalTopics) * 100).toFixed(1))
      : 0;

  const dailyActivity = useMemo(
    () => (Array.isArray(stats?.daily_activity) ? stats.daily_activity : []),
    [stats]
  );

  const learningProgress = useMemo(
    () =>
      Array.isArray(stats?.learning_progress) ? stats.learning_progress : [],
    [stats]
  );

  const anchorIso = useMemo(
    () => getKolkataTodayIso(dailyActivity),
    [dailyActivity]
  );

  const activitySeries = useMemo(
    () =>
      buildActivitySeries(
        activityPeriod,
        completions,
        dailyActivity,
        anchorIso
      ),
    [activityPeriod, completions, dailyActivity, anchorIso]
  );

  const achievements = useMemo(
    () =>
      buildAchievements({
        currentStreak,
        uniqueCompletedTopics,
        totalLearningTitles,
        totalCompletions,
      }),
    [
      currentStreak,
      uniqueCompletedTopics,
      totalLearningTitles,
      totalCompletions,
    ]
  );

  const sortedCompletions = useMemo(() => {
    return [...completions].sort((a, b) => {
      const dateCmp = String(b?.completed_date || '').localeCompare(
        String(a?.completed_date || '')
      );
      if (dateCmp !== 0) return dateCmp;
      return (Number(b?.id) || 0) - (Number(a?.id) || 0);
    });
  }, [completions]);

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
        <p className="profile-error-text">{error}</p>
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
  const avatarInitial = getInitials(displayedName);
  const interestsList = Array.isArray(profileData?.interests)
    ? profileData.interests.filter((item) => typeof item === 'string' && item.trim())
    : [];

  const featuredAchievements = achievements.filter((a) => a.featured);
  const earnedAchievements = achievements.filter((a) => a.earned);
  const lockedAchievements = achievements.filter((a) => !a.earned);

  return (
    <div className="profile-page">
      <div role="status" aria-live="polite" className="profile-sr-only">
        {saving ? 'Saving profile...' : ''}
      </div>

      {/* Shared hidden file input wired to both avatar pencil button and Settings tab */}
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
          fieldErrors.profile_picture ? 'profile-picture-error' : undefined
        }
      />

      <div className="profile-dashboard-grid">
        {/* Left Profile Card */}
        <aside className="profile-sidebar-card" aria-label="Student profile summary">
          <div className="profile-card-glow-top" aria-hidden="true" />
          <div className="profile-card-glow-bottom" aria-hidden="true" />

          <div className="profile-avatar-block">
            <div className="profile-avatar-ring">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={`${displayedName}'s profile`}
                  className="profile-avatar-img"
                />
              ) : (
                <div className="profile-avatar-initials" aria-hidden="true">
                  {avatarInitial}
                </div>
              )}

              <label
                htmlFor="profile-picture-input"
                className={`profile-avatar-edit-btn${saving ? ' is-disabled' : ''}`}
                aria-label="Change profile picture"
                title="Change profile picture"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </label>
            </div>

            {selectedPicture && (
              <div className="profile-avatar-pending-actions">
                <button
                  type="button"
                  className="btn btn-primary profile-mini-btn"
                  onClick={() => saveProfile(true)}
                  disabled={saving}
                  aria-busy={saving}
                >
                  {saving ? 'Saving...' : 'Save Photo'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary profile-mini-btn"
                  onClick={clearSelectedPicture}
                  disabled={saving}
                >
                  Cancel
                </button>
              </div>
            )}

            {fieldErrors.profile_picture && activeTab !== 'settings' && (
              <span
                id="profile-picture-error"
                role="alert"
                className="profile-field-error profile-avatar-error"
              >
                {fieldErrors.profile_picture}
              </span>
            )}

            {successMessage && activeTab !== 'settings' && (
              <div
                role="status"
                className="profile-banner profile-banner-success profile-avatar-feedback"
              >
                {successMessage}
              </div>
            )}

            {generalError && activeTab !== 'settings' && (
              <div
                role="alert"
                className="profile-banner profile-banner-error profile-avatar-feedback"
              >
                {generalError}
              </div>
            )}

            <h1 className="profile-display-name">{displayedName}</h1>
            <p className="profile-email-text">{user.email || '—'}</p>
          </div>

          <div className="profile-sidebar-divider" aria-hidden="true" />

          <ul className="profile-sidebar-stats" aria-label="Profile statistics">
            <li className="profile-sidebar-stat-row">
              <span className="profile-sidebar-stat-icon" aria-hidden="true">
                <AchievementIcon name="flame" />
              </span>
              <div>
                <strong className="profile-sidebar-stat-val">
                  {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
                </strong>
                <span className="profile-sidebar-stat-label">Study Streak</span>
              </div>
            </li>

            <li className="profile-sidebar-stat-row">
              <span className="profile-sidebar-stat-icon" aria-hidden="true">
                <TabIcon id="overview" />
              </span>
              <div>
                <strong className="profile-sidebar-stat-val">
                  {overallProgressPct}%
                </strong>
                <span className="profile-sidebar-stat-label">
                  Overall Progress
                </span>
              </div>
            </li>

            <li className="profile-sidebar-stat-row">
              <span className="profile-sidebar-stat-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v15.5a3 3 0 0 0-3-1.5H4V5.5Zm9 13V3h4.5A2.5 2.5 0 0 1 20 5.5V17h-4a3 3 0 0 0-3 1.5Z" />
                </svg>
              </span>
              <div>
                <strong className="profile-sidebar-stat-val">{totalTopics}</strong>
                <span className="profile-sidebar-stat-label">Total Topics</span>
              </div>
            </li>
          </ul>

          <button
            type="button"
            className="profile-edit-outline-btn"
            onClick={handleEditProfileClick}
          >
            <TabIcon id="settings" />
            <span>Edit Profile</span>
          </button>
        </aside>

        {/* Right Tabs + Tab Panels */}
        <div className="profile-main-col">
          <div
            className="profile-tabs-bar"
            role="tablist"
            aria-label="Profile sections"
          >
            {TABS.map((tab, index) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  id={`profile-tab-${tab.id}`}
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`profile-panel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  className={`profile-tab-btn${isActive ? ' active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                >
                  <TabIcon id={tab.id} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'overview' && (
            <div
              id="profile-panel-overview"
              role="tabpanel"
              aria-labelledby="profile-tab-overview"
              className="profile-tab-panel"
            >
              {/* About Me & Interests */}
              <section
                className="profile-card profile-about-card"
                aria-label="About and interests"
              >
                <div className="profile-about-col">
                  <div className="profile-section-heading">
                    <span className="profile-amber-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 20c0-3.9 3.6-6.5 8-6.5s8 2.6 8 6.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" />
                      </svg>
                    </span>
                    <h2>About Me</h2>
                  </div>
                  <p className="profile-bio-text">
                    {profileData?.bio?.trim()
                      ? profileData.bio
                      : 'No bio added yet. Click Edit Profile to share what you are learning and your goals.'}
                  </p>
                </div>

                <div className="profile-interests-col">
                  <div className="profile-interests-header">
                    <h2>Interests</h2>
                    <button
                      type="button"
                      className="profile-text-link"
                      onClick={handleEditProfileClick}
                    >
                      Edit
                    </button>
                  </div>
                  {interestsList.length === 0 ? (
                    <p className="profile-muted-copy">
                      No interests added yet. Add interests in Settings to
                      improve recommendations.
                    </p>
                  ) : (
                    <ul className="profile-interest-tags" aria-label="User interests">
                      {interestsList.map((interest, idx) => (
                        <li
                          key={`${interest}-${idx}`}
                          className="profile-interest-tag"
                        >
                          {interest}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              {/* My Achievements */}
              <section
                className="profile-card"
                aria-labelledby="overview-achievements-heading"
              >
                <div className="profile-card-header-row">
                  <div className="profile-section-heading">
                    <span className="profile-amber-icon" aria-hidden="true">
                      <AchievementIcon name="trophy" />
                    </span>
                    <h2 id="overview-achievements-heading">My Achievements</h2>
                  </div>
                  <button
                    type="button"
                    className="profile-view-all-btn"
                    onClick={() => setActiveTab('achievements')}
                  >
                    View all &rarr;
                  </button>
                </div>

                <div className="profile-achievements-row">
                  {featuredAchievements.map((ach) => (
                    <article
                      key={ach.id}
                      className={`profile-achievement-tile${
                        ach.earned ? ' is-earned' : ' is-locked'
                      }`}
                    >
                      <div className="profile-achievement-badge" aria-hidden="true">
                        <AchievementIcon name={ach.icon} />
                      </div>
                      <h3>{ach.title}</h3>
                      <p>
                        {ach.earned
                          ? ach.description
                          : `${ach.current} / ${ach.target} ${ach.unit}`}
                      </p>
                      <span className="profile-achievement-pill">
                        {ach.earned ? 'Earned' : 'Locked'}
                      </span>
                    </article>
                  ))}
                </div>
              </section>

              {/* Bottom 2-col row: Learning Activity & Quick Stats */}
              <div className="profile-bottom-grid">
                <section
                  className="profile-card"
                  aria-labelledby="overview-activity-heading"
                >
                  <div className="profile-card-header-row">
                    <div className="profile-section-heading">
                      <span className="profile-amber-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                          <polyline points="16 7 22 7 22 13" />
                        </svg>
                      </span>
                      <div>
                        <h2 id="overview-activity-heading">Learning Activity</h2>
                        <span className="profile-tiny-caption">
                          Topic completions
                        </span>
                      </div>
                    </div>

                    <select
                      aria-label="Activity time range"
                      className="profile-period-select"
                      value={activityPeriod}
                      onChange={(e) => setActivityPeriod(e.target.value)}
                    >
                      <option value="6m">Last 6 Months</option>
                      <option value="12m">Last 12 Months</option>
                      <option value="30d">Last 30 Days</option>
                    </select>
                  </div>

                  {completionsError && activityPeriod !== '30d' ? (
                    <div className="profile-chart-empty" role="alert">
                      <p style={{ marginBottom: '0.65rem' }}>
                        {completionsError}
                      </p>
                      <button
                        type="button"
                        className="btn btn-secondary profile-mini-btn"
                        onClick={retryCompletions}
                      >
                        Retry
                      </button>
                    </div>
                  ) : (
                    <ActivityAreaChart series={activitySeries} />
                  )}
                </section>

                <section
                  className="profile-card"
                  aria-labelledby="overview-quick-stats-heading"
                >
                  <div className="profile-section-heading" style={{ marginBottom: '1rem' }}>
                    <span className="profile-amber-icon" aria-hidden="true">
                      <TabIcon id="overview" />
                    </span>
                    <h2 id="overview-quick-stats-heading">Quick Stats</h2>
                  </div>

                  <ul className="profile-quick-stats-list">
                    <li className="profile-quick-stat-row">
                      <span className="profile-quick-stat-left">
                        <span className="profile-qs-icon is-neutral" aria-hidden="true">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                            <line x1="12" y1="22.08" x2="12" y2="12" />
                          </svg>
                        </span>
                        <span>Technologies Learned</span>
                      </span>
                      <strong>{totalLearningTitles}</strong>
                    </li>

                    <li className="profile-quick-stat-row">
                      <span className="profile-quick-stat-left">
                        <span className="profile-qs-icon is-amber" aria-hidden="true">
                          <AchievementIcon name="check" />
                        </span>
                        <span>Topics Completed</span>
                      </span>
                      <strong>{uniqueCompletedTopics}</strong>
                    </li>

                    <li className="profile-quick-stat-row">
                      <span className="profile-quick-stat-left">
                        <span className="profile-qs-icon is-amber" aria-hidden="true">
                          <AchievementIcon name="flame" />
                        </span>
                        <span>Current Streak</span>
                      </span>
                      <strong>
                        {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
                      </strong>
                    </li>
                  </ul>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'achievements' && (
            <div
              id="profile-panel-achievements"
              role="tabpanel"
              aria-labelledby="profile-tab-achievements"
              className="profile-tab-panel"
            >
              <section className="profile-card">
                <div className="profile-card-header-row">
                  <div className="profile-section-heading">
                    <span className="profile-amber-icon" aria-hidden="true">
                      <AchievementIcon name="trophy" />
                    </span>
                    <h2>Earned Achievements</h2>
                  </div>
                  <span className="profile-count-badge">
                    {earnedAchievements.length} / {achievements.length} Earned
                  </span>
                </div>

                {earnedAchievements.length === 0 ? (
                  <p className="profile-muted-copy">
                    No achievements earned yet. Complete topics and keep your
                    streak going to unlock milestones.
                  </p>
                ) : (
                  <div className="profile-achievements-grid">
                    {earnedAchievements.map((ach) => (
                      <article
                        key={ach.id}
                        className="profile-achievement-tile is-earned"
                      >
                        <div className="profile-achievement-badge" aria-hidden="true">
                          <AchievementIcon name={ach.icon} />
                        </div>
                        <h3>{ach.title}</h3>
                        <p>{ach.description}</p>
                        <span className="profile-achievement-pill">Earned</span>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section className="profile-card">
                <div className="profile-section-heading" style={{ marginBottom: '1rem' }}>
                  <h2>Locked Milestones</h2>
                </div>

                {lockedAchievements.length === 0 ? (
                  <p className="profile-muted-copy">
                    You have earned every available milestone!
                  </p>
                ) : (
                  <div className="profile-achievements-grid">
                    {lockedAchievements.map((ach) => {
                      const pct = Math.min(
                        Math.round((ach.current / ach.target) * 100),
                        100
                      );
                      return (
                        <article
                          key={ach.id}
                          className="profile-achievement-tile is-locked"
                        >
                          <div className="profile-achievement-badge" aria-hidden="true">
                            <AchievementIcon name={ach.icon} />
                          </div>
                          <h3>{ach.title}</h3>
                          <p>{ach.description}</p>
                          <div
                            className="profile-milestone-track"
                            role="progressbar"
                            aria-label={`${ach.title} progress`}
                            aria-valuenow={pct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <div
                              className="profile-milestone-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="profile-achievement-pill">
                            {ach.current} / {ach.target} {ach.unit}
                          </span>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'activity' && (
            <div
              id="profile-panel-activity"
              role="tabpanel"
              aria-labelledby="profile-tab-activity"
              className="profile-tab-panel"
            >
              <section className="profile-card">
                <div className="profile-card-header-row">
                  <div className="profile-section-heading">
                    <span className="profile-amber-icon" aria-hidden="true">
                      <TabIcon id="activity" />
                    </span>
                    <h2>Recent Topic Completions</h2>
                  </div>
                  <span className="profile-count-badge">
                    {sortedCompletions.length} total
                  </span>
                </div>

                {completionsError ? (
                  <div className="profile-chart-empty" role="alert">
                    <p style={{ marginBottom: '0.65rem' }}>
                      {completionsError}
                    </p>
                    <button
                      type="button"
                      className="btn btn-secondary profile-mini-btn"
                      onClick={retryCompletions}
                    >
                      Retry
                    </button>
                  </div>
                ) : sortedCompletions.length === 0 ? (
                  <p className="profile-muted-copy">
                    No topic completions recorded yet. Complete topics in My
                    Learning to build your activity history.
                  </p>
                ) : (
                  <ul className="profile-history-list">
                    {sortedCompletions.slice(0, 25).map((entry) => {
                      const catLabel =
                        CATEGORY_LABELS[entry.category] ||
                        entry.category ||
                        'Other';
                      return (
                        <li key={entry.id} className="profile-history-item">
                          <span className="profile-history-dot" aria-hidden="true" />
                          <div className="profile-history-info">
                            <strong>{entry.topic_title}</strong>
                            <span>
                              {entry.learning_item_title} &middot; {catLabel}
                            </span>
                            {entry.notes?.trim() && (
                              <p className="profile-history-note">{entry.notes}</p>
                            )}
                          </div>
                          <time className="profile-history-date">
                            {formatShortDate(entry.completed_date)}
                          </time>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="profile-card">
                <div className="profile-section-heading" style={{ marginBottom: '1rem' }}>
                  <h2>Learning Progress</h2>
                </div>

                {learningProgress.length === 0 ? (
                  <p className="profile-muted-copy">
                    No learning areas created yet.
                  </p>
                ) : (
                  <ul className="profile-progress-summary-list">
                    {learningProgress.map((item) => {
                      const pct = Math.min(
                        Math.max(Number(item.completion_percentage) || 0, 0),
                        100
                      );
                      return (
                        <li key={item.id} className="profile-progress-summary-item">
                          <div className="profile-progress-summary-row">
                            <strong>{item.title}</strong>
                            <span>
                              {item.completed_topics} / {item.total_topics} ({Math.round(pct)}%)
                            </span>
                          </div>
                          <div
                            className="profile-milestone-track"
                            role="progressbar"
                            aria-label={`${item.title} progress`}
                            aria-valuenow={Math.round(pct)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <div
                              className="profile-milestone-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}

          {activeTab === 'settings' && (
            <div
              id="profile-panel-settings"
              role="tabpanel"
              aria-labelledby="profile-tab-settings"
              className="profile-tab-panel"
            >
              <section className="profile-card" aria-label="Edit profile settings">
                {successMessage && (
                  <div
                    role="status"
                    className="profile-banner profile-banner-success"
                    style={{ marginBottom: '1rem' }}
                  >
                    {successMessage}
                  </div>
                )}

                {generalError && (
                  <div
                    role="alert"
                    className="profile-banner profile-banner-error"
                    style={{ marginBottom: '1rem' }}
                  >
                    {generalError}
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate>
                  <h2 className="profile-form-section-title">
                    Personal Information
                  </h2>

                  <div className="profile-settings-photo-row">
                    <label
                      htmlFor="profile-picture-input"
                      className="btn btn-secondary profile-upload-label"
                    >
                      {selectedPicture
                        ? 'Choose Different Photo'
                        : 'Upload Profile Picture'}
                    </label>
                    {selectedPicture && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={clearSelectedPicture}
                        disabled={saving}
                      >
                        Cancel New Photo
                      </button>
                    )}
                    <span className="profile-field-hint">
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
                        ref={displayNameInputRef}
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
                    className="profile-form-section-title"
                    style={{ marginTop: '1.5rem' }}
                  >
                    Learning Preferences
                  </h2>
                  <div className="profile-form-grid">
                    <div className="profile-field profile-field-full">
                      <label htmlFor="profile-interests">
                        Learning Interests
                      </label>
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

                    <div className="profile-field">
                      <span className="profile-readonly-label">Account Info</span>
                      <div className="profile-readonly-box">
                        <span>@{user.username || '—'}</span>
                        <span>Joined {formatJoinedDate(user.date_joined)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="profile-form-actions">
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
          )}
        </div>
      </div>
    </div>
  );
}
