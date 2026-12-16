import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TechIcon from '../components/TechIcon';
import { apiRequest } from '../services/api';
import './LearningPage.css';

const CATEGORY_OPTIONS = [
  { value: 'technology', label: 'Programming & Technology' },
  { value: 'academic', label: 'Academic Subjects' },
  { value: 'languages', label: 'Languages' },
  { value: 'art', label: 'Art & Drawing' },
  { value: 'music', label: 'Music & Instruments' },
  { value: 'sports', label: 'Sports & Fitness' },
  { value: 'hobbies', label: 'Hobbies' },
  { value: 'professional', label: 'Professional & Personal Development' },
  { value: 'other', label: 'Other' },
];

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORY_OPTIONS.map((opt) => [opt.value, opt.label])
);

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const EMPTY_FORM = {
  title: '',
  category: 'technology',
  description: '',
};

const EMPTY_TOPIC_FORM = {
  title: '',
  description: '',
};

function formatDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getKolkataTodayParts() {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  return {
    year,
    month,
    day,
    dateKey: formatDateKey(year, month, day),
  };
}

function formatReadableShortDate(isoDate) {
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

function CircularSummaryRing({ percentage }) {
  const numeric = Number(percentage);
  const pct = Number.isFinite(numeric)
    ? Math.min(Math.max(numeric, 0), 100)
    : 0;
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div
      className="learning-summary-ring"
      role="progressbar"
      aria-label="Overall topic completion progress"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg viewBox="0 0 58 58" aria-hidden="true">
        <circle className="learning-ring-track" cx="29" cy="29" r={radius} />
        <circle
          className="learning-ring-fill"
          cx="29"
          cy="29"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
    </div>
  );
}

export default function LearningPage() {
  const today = useMemo(() => getKolkataTodayParts(), []);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [dashboardStats, setDashboardStats] = useState(null);
  const [completions, setCompletions] = useState([]);

  const [calYear, setCalYear] = useState(today.year);
  const [calMonth, setCalMonth] = useState(today.month);
  const [calDays, setCalDays] = useState([]);
  const [calLoading, setCalLoading] = useState(true);
  const [calError, setCalError] = useState('');

  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  const [expandedIds, setExpandedIds] = useState({});
  const [topicsLoadingIds, setTopicsLoadingIds] = useState({});
  const [topicsErrorByItem, setTopicsErrorByItem] = useState({});
  const [topicFormItemId, setTopicFormItemId] = useState(null);
  const [editingTopic, setEditingTopic] = useState(null);
  const [topicFormData, setTopicFormData] = useState(EMPTY_TOPIC_FORM);
  const [topicFormError, setTopicFormError] = useState('');
  const [topicSubmitting, setTopicSubmitting] = useState(false);
  const [deletingTopicId, setDeletingTopicId] = useState(null);
  const [togglingTopicId, setTogglingTopicId] = useState(null);
  const [highlightedTopicId, setHighlightedTopicId] = useState(null);
  const [continueNoticeByItem, setContinueNoticeByItem] = useState({});

  const latestRequestIdRef = useRef(0);
  const latestCalRequestRef = useRef(0);
  const hasAutoExpandedRef = useRef(false);
  const topicRowRefs = useRef({});
  const topicCheckboxRefs = useRef({});

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLearningItems = useCallback(async () => {
    const requestId = ++latestRequestIdRef.current;
    setLoading(true);
    setError('');

    const params = new URLSearchParams();
    if (selectedCategory) {
      params.set('category', selectedCategory);
    }
    if (debouncedSearch) {
      params.set('search', debouncedSearch);
    }

    const query = params.toString();
    const endpoint = query ? `/learning/?${query}` : '/learning/';

    try {
      const data = await apiRequest(endpoint);
      if (requestId === latestRequestIdRef.current) {
        const list = Array.isArray(data) ? data : [];
        setItems(list);
        if (!hasAutoExpandedRef.current && list.length > 0) {
          hasAutoExpandedRef.current = true;
          setExpandedIds({ [list[0].id]: true });
        }
      }
    } catch (err) {
      if (requestId === latestRequestIdRef.current) {
        setError(err.message || 'Unable to load learning titles.');
      }
    } finally {
      if (requestId === latestRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [selectedCategory, debouncedSearch]);

  const fetchProgressOverview = useCallback(async () => {
    const [dashRes, completionsRes] = await Promise.allSettled([
      apiRequest('/progress/dashboard/'),
      apiRequest('/progress/completions/'),
    ]);

    if (dashRes.status === 'fulfilled') {
      setDashboardStats(dashRes.value || null);
    }
    if (completionsRes.status === 'fulfilled') {
      setCompletions(
        Array.isArray(completionsRes.value) ? completionsRes.value : []
      );
    }
  }, []);

  const fetchCalendarWidget = useCallback(async () => {
    const reqId = ++latestCalRequestRef.current;
    setCalLoading(true);
    setCalError('');

    try {
      const data = await apiRequest(
        `/progress/calendar/?year=${calYear}&month=${calMonth}`
      );
      if (reqId === latestCalRequestRef.current) {
        setCalDays(Array.isArray(data?.days) ? data.days : []);
      }
    } catch (err) {
      if (reqId === latestCalRequestRef.current) {
        setCalError(err.message || 'Unable to load calendar.');
      }
    } finally {
      if (reqId === latestCalRequestRef.current) {
        setCalLoading(false);
      }
    }
  }, [calYear, calMonth]);

  useEffect(() => {
    fetchLearningItems();
  }, [fetchLearningItems]);

  useEffect(() => {
    fetchProgressOverview();
  }, [fetchProgressOverview]);

  useEffect(() => {
    fetchCalendarWidget();
  }, [fetchCalendarWidget]);

  function openCreateForm() {
    if (submitting) {
      return;
    }
    setEditingItem(null);
    setFormData(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  }

  function openEditForm(item) {
    if (submitting) {
      return;
    }
    setEditingItem(item);
    setFormData({
      title: item.title || '',
      category: item.category || 'other',
      description: item.description || '',
    });
    setFormError('');
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingItem(null);
    setFormData(EMPTY_FORM);
    setFormError('');
  }

  function handleFormChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    setFormError('');

    const trimmedTitle = formData.title.trim();
    if (!trimmedTitle) {
      setFormError('Learning title is required.');
      return;
    }

    const payload = {
      title: trimmedTitle,
      category: formData.category,
      description: formData.description.trim(),
    };

    setSubmitting(true);
    try {
      if (editingItem) {
        await apiRequest(`/learning/${editingItem.id}/`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setStatusAnnouncement(`Updated learning title "${trimmedTitle}".`);
      } else {
        await apiRequest('/learning/', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setStatusAnnouncement(`Created learning title "${trimmedTitle}".`);
      }
      closeForm();
      await Promise.all([fetchLearningItems(), fetchProgressOverview()]);
    } catch (err) {
      setFormError(err.message || 'Failed to save learning title.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(item) {
    const confirmed = window.confirm(
      `Delete "${item.title}"? This will also remove its topics.`
    );
    if (!confirmed) {
      return;
    }

    setDeletingId(item.id);
    setError('');
    try {
      await apiRequest(`/learning/${item.id}/`, {
        method: 'DELETE',
      });
      setItems((prev) => prev.filter((entry) => entry.id !== item.id));
      if (editingItem && editingItem.id === item.id) {
        closeForm();
      }
      if (topicFormItemId === item.id) {
        closeTopicForm();
      }
      setStatusAnnouncement(`Deleted learning title "${item.title}".`);
      await Promise.all([fetchProgressOverview(), fetchCalendarWidget()]);
    } catch (err) {
      setError(err.message || 'Unable to delete learning title.');
    } finally {
      setDeletingId(null);
    }
  }

  function clearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedCategory('');
    setStatusFilter('all');
  }

  const fetchTopicsForItem = useCallback(async (itemId) => {
    setTopicsLoadingIds((prev) => ({ ...prev, [itemId]: true }));
    setTopicsErrorByItem((prev) => ({ ...prev, [itemId]: '' }));

    try {
      const data = await apiRequest(`/learning/${itemId}/topics/`);
      const nextTopics = Array.isArray(data) ? data : [];
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === itemId ? { ...entry, topics: nextTopics } : entry
        )
      );
    } catch (err) {
      setTopicsErrorByItem((prev) => ({
        ...prev,
        [itemId]: err.message || 'Unable to load topics.',
      }));
    } finally {
      setTopicsLoadingIds((prev) => ({ ...prev, [itemId]: false }));
    }
  }, []);

  function toggleTopics(itemId) {
    const isCurrentlyExpanded = Boolean(expandedIds[itemId]);
    setExpandedIds((prev) => ({
      ...prev,
      [itemId]: !isCurrentlyExpanded,
    }));

    if (!isCurrentlyExpanded) {
      fetchTopicsForItem(itemId);
    } else if (topicFormItemId === itemId) {
      closeTopicForm();
    }
  }

  function openAddTopicForm(itemId) {
    if (topicSubmitting) {
      return;
    }
    setTopicFormItemId(itemId);
    setEditingTopic(null);
    setTopicFormData(EMPTY_TOPIC_FORM);
    setTopicFormError('');
  }

  function openEditTopicForm(itemId, topic) {
    if (topicSubmitting) {
      return;
    }
    setTopicFormItemId(itemId);
    setEditingTopic(topic);
    setTopicFormData({
      title: topic.title || '',
      description: topic.description || '',
    });
    setTopicFormError('');
  }

  function closeTopicForm() {
    setTopicFormItemId(null);
    setEditingTopic(null);
    setTopicFormData(EMPTY_TOPIC_FORM);
    setTopicFormError('');
  }

  function handleTopicFormChange(event) {
    const { name, value } = event.target;
    setTopicFormData((prev) => ({ ...prev, [name]: value }));
  }

  async function handleTopicFormSubmit(event, itemId) {
    event.preventDefault();
    if (topicSubmitting) {
      return;
    }

    setTopicFormError('');
    const trimmedTitle = topicFormData.title.trim();
    if (!trimmedTitle) {
      setTopicFormError('Topic title is required.');
      return;
    }

    const payload = {
      title: trimmedTitle,
      description: topicFormData.description.trim(),
    };

    setTopicSubmitting(true);
    try {
      if (editingTopic) {
        await apiRequest(`/topics/${editingTopic.id}/`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setStatusAnnouncement(`Updated topic "${trimmedTitle}".`);
      } else {
        await apiRequest(`/learning/${itemId}/topics/`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setStatusAnnouncement(`Added topic "${trimmedTitle}".`);
      }
      closeTopicForm();
      setContinueNoticeByItem((prev) => ({ ...prev, [itemId]: '' }));
      await Promise.all([
        fetchTopicsForItem(itemId),
        fetchProgressOverview(),
      ]);
    } catch (err) {
      setTopicFormError(err.message || 'Unable to save topic.');
    } finally {
      setTopicSubmitting(false);
    }
  }

  async function handleDeleteTopic(itemId, topic) {
    if (deletingTopicId === topic.id) {
      return;
    }

    const confirmed = window.confirm(`Delete topic "${topic.title}"?`);
    if (!confirmed) {
      return;
    }

    setDeletingTopicId(topic.id);
    setTopicsErrorByItem((prev) => ({ ...prev, [itemId]: '' }));
    try {
      await apiRequest(`/topics/${topic.id}/`, {
        method: 'DELETE',
      });
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === itemId
            ? {
                ...entry,
                topics: (entry.topics || []).filter((t) => t.id !== topic.id),
              }
            : entry
        )
      );
      if (editingTopic && editingTopic.id === topic.id) {
        closeTopicForm();
      }
      setStatusAnnouncement(`Deleted topic "${topic.title}".`);
      await Promise.all([fetchProgressOverview(), fetchCalendarWidget()]);
    } catch (err) {
      setTopicsErrorByItem((prev) => ({
        ...prev,
        [itemId]: err.message || 'Unable to delete topic.',
      }));
    } finally {
      setDeletingTopicId(null);
    }
  }

  async function handleToggleTopicCompletion(itemId, topic) {
    if (togglingTopicId !== null) {
      return;
    }

    const topicCompletions = completions.filter(
      (entry) => entry?.topic === topic.id
    );
    const todayRecord = topicCompletions.find(
      (entry) => entry?.completed_date === today.dateKey
    );
    const isCompletedEver = topicCompletions.length > 0;

    setTogglingTopicId(topic.id);
    setTopicsErrorByItem((prev) => ({ ...prev, [itemId]: '' }));

    try {
      if (todayRecord) {
        await apiRequest(`/progress/completions/${todayRecord.id}/`, {
          method: 'DELETE',
        });
        setCompletions((prev) =>
          prev.filter((entry) => entry.id !== todayRecord.id)
        );
        setStatusAnnouncement(`Removed today's completion for "${topic.title}".`);
      } else {
        const created = await apiRequest('/progress/completions/', {
          method: 'POST',
          body: JSON.stringify({ topic: topic.id }),
        });
        if (created) {
          setCompletions((prev) => [created, ...prev]);
        }
        setStatusAnnouncement(
          isCompletedEver
            ? `Logged completion today for "${topic.title}".`
            : `Marked "${topic.title}" as completed today.`
        );
      }

      if (highlightedTopicId === topic.id) {
        setHighlightedTopicId(null);
      }
      setContinueNoticeByItem((prev) => ({ ...prev, [itemId]: '' }));

      await Promise.all([fetchProgressOverview(), fetchCalendarWidget()]);
    } catch (err) {
      setTopicsErrorByItem((prev) => ({
        ...prev,
        [itemId]: err.message || `Unable to update completion for "${topic.title}".`,
      }));
    } finally {
      setTogglingTopicId(null);
    }
  }

  function handleContinueLearning(item) {
    const topics = Array.isArray(item.topics) ? item.topics : [];

    if (!expandedIds[item.id]) {
      setExpandedIds((prev) => ({ ...prev, [item.id]: true }));
    }

    if (topics.length === 0) {
      setHighlightedTopicId(null);
      openAddTopicForm(item.id);
      setContinueNoticeByItem((prev) => ({
        ...prev,
        [item.id]: 'No topics yet. Add a topic to start tracking your progress.',
      }));
      return;
    }

    const nextTopic = topics.find((t) => !completedTopicIdSet.has(t.id));
    if (nextTopic) {
      setHighlightedTopicId(nextTopic.id);
      setContinueNoticeByItem((prev) => ({
        ...prev,
        [item.id]: `Up next: "${nextTopic.title}". Use its checkbox to mark it completed when done.`,
      }));

      requestAnimationFrame(() => {
        const rowEl = topicRowRefs.current[nextTopic.id];
        if (rowEl && typeof rowEl.scrollIntoView === 'function') {
          rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        const checkboxEl = topicCheckboxRefs.current[nextTopic.id];
        if (checkboxEl && typeof checkboxEl.focus === 'function') {
          checkboxEl.focus({ preventScroll: true });
        }
      });
      return;
    }

    setHighlightedTopicId(null);
    setContinueNoticeByItem((prev) => ({
      ...prev,
      [item.id]: 'All topics in this learning item are completed!',
    }));
  }

  function handlePrevCalendarMonth() {
    const nextMonth = calMonth === 1 ? 12 : calMonth - 1;
    const nextYear = calMonth === 1 ? calYear - 1 : calYear;
    setCalYear(nextYear);
    setCalMonth(nextMonth);
  }

  function handleNextCalendarMonth() {
    const nextMonth = calMonth === 12 ? 1 : calMonth + 1;
    const nextYear = calMonth === 12 ? calYear + 1 : calYear;
    setCalYear(nextYear);
    setCalMonth(nextMonth);
  }

  const completedTopicIdSet = useMemo(() => {
    const ids = new Set();
    for (const entry of completions) {
      if (entry?.topic) {
        ids.add(entry.topic);
      }
    }
    return ids;
  }, [completions]);

  const lastStudiedByItem = useMemo(() => {
    const map = {};
    for (const entry of completions) {
      const itemId = entry?.learning_item;
      const dateStr = entry?.completed_date;
      if (itemId && dateStr) {
        if (!map[itemId] || dateStr > map[itemId]) {
          map[itemId] = dateStr;
        }
      }
    }
    return map;
  }, [completions]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') {
      return items;
    }
    return items.filter((item) => {
      const topics = Array.isArray(item.topics) ? item.topics : [];
      const total = topics.length;
      const done = topics.filter((t) => completedTopicIdSet.has(t.id)).length;
      const isCompleted = total > 0 && done === total;

      if (statusFilter === 'completed') {
        return isCompleted;
      }
      return !isCompleted;
    });
  }, [items, statusFilter, completedTopicIdSet]);

  const calendarGridDays = useMemo(() => {
    const firstWeekday = new Date(calYear, calMonth - 1, 1).getDay();
    const totalDays = new Date(calYear, calMonth, 0).getDate();
    const prevMonthLastDay = new Date(calYear, calMonth - 1, 0).getDate();

    const apiCountByDate = {};
    for (const entry of calDays) {
      if (entry?.date) {
        apiCountByDate[entry.date] = Number(entry.completion_count) || 0;
      }
    }

    const cells = [];

    for (let i = firstWeekday - 1; i >= 0; i -= 1) {
      cells.push({
        key: `prev-${i}`,
        day: prevMonthLastDay - i,
        outside: true,
      });
    }

    for (let day = 1; day <= totalDays; day += 1) {
      const dateKey = formatDateKey(calYear, calMonth, day);
      const count = apiCountByDate[dateKey] || 0;
      cells.push({
        key: dateKey,
        day,
        dateKey,
        count,
        isToday: dateKey === today.dateKey,
        outside: false,
      });
    }

    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const trailing = 7 - remainder;
      for (let d = 1; d <= trailing; d += 1) {
        cells.push({
          key: `next-${d}`,
          day: d,
          outside: true,
        });
      }
    }

    return cells;
  }, [calYear, calMonth, calDays, today.dateKey]);

  const totalTopicsStat =
    dashboardStats?.total_topics ??
    items.reduce(
      (sum, item) => sum + (Array.isArray(item.topics) ? item.topics.length : 0),
      0
    );
  const completedTopicsStat =
    dashboardStats?.unique_completed_topics ?? completedTopicIdSet.size;
  const overallProgressPct =
    totalTopicsStat > 0
      ? Number(((completedTopicsStat / totalTopicsStat) * 100).toFixed(1))
      : 0;
  const studyStreakStat = Number(dashboardStats?.current_streak) || 0;

  const hasActiveFilters = Boolean(
    selectedCategory || debouncedSearch || statusFilter !== 'all'
  );

  return (
    <div className="learning-page">
      <div role="status" aria-live="polite" className="learning-sr-only">
        {statusAnnouncement}
      </div>

      <header className="learning-page-header">
        <div>
          <h1>My Learning</h1>
          <p>Track your learning topics and stay consistent.</p>
        </div>

        <button
          type="button"
          className="btn btn-primary learning-add-main-btn"
          onClick={openCreateForm}
        >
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
          <span>Add Technology</span>
        </button>
      </header>

      <section
        className="learning-summary-grid"
        aria-label="Learning statistics summary"
      >
        <div className="card learning-summary-card">
          <div className="learning-summary-icon is-amber" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v15.5a3 3 0 0 0-3-1.5H4V5.5Zm9 13V3h4.5A2.5 2.5 0 0 1 20 5.5V17h-4a3 3 0 0 0-3 1.5Z" />
            </svg>
          </div>
          <div className="learning-summary-meta">
            <span className="learning-summary-label">Total Learning Topics</span>
            <strong className="learning-summary-value">{totalTopicsStat}</strong>
          </div>
        </div>

        <div className="card learning-summary-card">
          <div className="learning-summary-icon is-green" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9.5" />
              <polyline points="8.5 12.2 11 14.7 15.8 9.5" />
            </svg>
          </div>
          <div className="learning-summary-meta">
            <span className="learning-summary-label">Completed Topics</span>
            <strong className="learning-summary-value">{completedTopicsStat}</strong>
          </div>
        </div>

        <div className="card learning-summary-card">
          <CircularSummaryRing percentage={overallProgressPct} />
          <div className="learning-summary-meta">
            <span className="learning-summary-label">Overall Progress</span>
            <strong className="learning-summary-value">
              {overallProgressPct}%
            </strong>
          </div>
        </div>

        <div className="card learning-summary-card">
          <div className="learning-summary-icon is-amber" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12.6 2.3c.4 2.5-.9 4.4-2.3 5.8-1.4 1.4-2.6 2.8-2.6 5.1 0 1.9 1.4 3.8 3.6 4.2-.8-.9-1.1-2.1-.6-3.4.5-1.3 1.8-2.2 2-3.9 1.9 1.2 3.3 3.4 3.3 5.8 0 3.2-2.6 5.8-5.9 5.8A6 6 0 0 1 4 15.6c0-4.2 3.4-6.9 5.6-9.2 1.2-1.2 2.2-2.6 3-4.1Z" />
            </svg>
          </div>
          <div className="learning-summary-meta">
            <span className="learning-summary-label">Study Streak</span>
            <strong className="learning-summary-value">
              {studyStreakStat} {studyStreakStat === 1 ? 'day' : 'days'}
            </strong>
            <span className="learning-streak-note">
              {studyStreakStat > 0 ? 'Keep going!' : 'Complete a topic today'}
            </span>
          </div>
        </div>
      </section>

      {formOpen && (
        <section
          className="card learning-form-card"
          aria-labelledby="learning-form-heading"
        >
          <div className="learning-form-header">
            <h2 id="learning-form-heading">
              {editingItem ? 'Edit Learning Title' : 'Add Learning Title'}
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={closeForm}
              disabled={submitting}
            >
              Cancel
            </button>
          </div>

          {formError && (
            <div
              id="learning-form-error"
              role="alert"
              className="learning-error-banner"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleFormSubmit} noValidate>
            <div className="learning-form-grid">
              <div className="learning-field">
                <label htmlFor="learning-title-input">Title *</label>
                <input
                  id="learning-title-input"
                  name="title"
                  type="text"
                  required
                  aria-invalid={Boolean(formError)}
                  aria-describedby={formError ? 'learning-form-error' : undefined}
                  value={formData.title}
                  onChange={handleFormChange}
                  placeholder="e.g., Python, Guitar, Drawing, Spanish"
                  className="learning-input"
                />
              </div>

              <div className="learning-field">
                <label htmlFor="learning-category-input">Category</label>
                <select
                  id="learning-category-input"
                  name="category"
                  value={formData.category}
                  onChange={handleFormChange}
                  className="learning-select"
                >
                  {CATEGORY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="learning-field" style={{ marginTop: '0.85rem' }}>
              <label htmlFor="learning-description-input">Description</label>
              <textarea
                id="learning-description-input"
                name="description"
                value={formData.description}
                onChange={handleFormChange}
                placeholder="Optional notes about what you want to learn"
                className="learning-textarea"
              />
            </div>

            <div className="learning-form-actions" style={{ marginTop: '0.95rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closeForm}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                {submitting
                  ? 'Saving...'
                  : editingItem
                    ? 'Save Changes'
                    : 'Create Title'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="learning-main-split">
        <section
          className="card learning-list-panel"
          aria-label="Learning items list"
        >
          <div className="learning-panel-toolbar">
            <div
              className="learning-status-tabs"
              role="group"
              aria-label="Filter by completion status"
            >
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`learning-status-tab${
                    statusFilter === tab.id ? ' active' : ''
                  }`}
                  aria-pressed={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="learning-toolbar-right">
              <select
                aria-label="Filter by category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="learning-select learning-category-filter"
              >
                <option value="">All Categories</option>
                {CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              <div className="learning-search-wrap">
                <svg
                  className="learning-search-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  aria-label="Search your learning"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search your learning..."
                  className="learning-input learning-search-input"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div
              className="learning-state-box"
              role="status"
              aria-live="polite"
              aria-busy="true"
            >
              <p>Loading learning titles...</p>
            </div>
          ) : error ? (
            <div className="learning-state-box" role="alert">
              <p className="learning-error-text">{error}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={fetchLearningItems}
              >
                Retry
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="learning-state-box">
              {hasActiveFilters ? (
                <>
                  <p style={{ marginBottom: '0.9rem' }}>
                    No learning titles match your current filter or search.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={clearFilters}
                  >
                    Clear Filters
                  </button>
                </>
              ) : (
                <>
                  <p style={{ marginBottom: '0.9rem' }}>
                    You haven&apos;t created any learning titles yet.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={openCreateForm}
                  >
                    Create Your First Learning Title
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="learning-rows-stack">
              {filteredItems.map((item) => {
                const topics = Array.isArray(item.topics) ? item.topics : [];
                const totalCount = topics.length;
                const completedCount = topics.filter((t) =>
                  completedTopicIdSet.has(t.id)
                ).length;
                const pct =
                  totalCount > 0
                    ? Math.round((completedCount / totalCount) * 100)
                    : 0;
                const categoryLabel =
                  CATEGORY_LABELS[item.category] || item.category || 'Other';

                const isExpanded = Boolean(expandedIds[item.id]);
                const isTopicsLoading = Boolean(topicsLoadingIds[item.id]);
                const topicsError = topicsErrorByItem[item.id] || '';
                const isTopicFormOpen = topicFormItemId === item.id;
                const lastStudiedIso = lastStudiedByItem[item.id];
                const hasIncomplete = topics.some(
                  (t) => !completedTopicIdSet.has(t.id)
                );
                const continueNotice = continueNoticeByItem[item.id] || '';

                return (
                  <article key={item.id} className="learning-row-card">
                    <div className="learning-row-header">
                      <TechIcon
                        title={item.title}
                        category={item.category}
                        size="lg"
                        className="learning-row-tech-icon"
                      />

                      <div className="learning-row-summary">
                        <div className="learning-row-title-line">
                          <h2 className="learning-row-title">{item.title}</h2>
                          <span className="badge">{categoryLabel}</span>
                        </div>
                        {item.description?.trim() && (
                          <p className="learning-row-description">
                            {item.description}
                          </p>
                        )}
                        <div className="learning-row-progress-line">
                          <div
                            className="learning-progress-track"
                            role="progressbar"
                            aria-label={`${item.title} completion progress`}
                            aria-valuenow={pct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <div
                              className="learning-progress-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="learning-row-pct">
                            <strong>{pct}%</strong> Complete
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="learning-expand-btn"
                        onClick={() => toggleTopics(item.id)}
                        aria-expanded={isExpanded}
                        aria-controls={`topics-section-${item.id}`}
                        aria-label={
                          isExpanded
                            ? `Collapse topics for ${item.title}`
                            : `Expand topics for ${item.title}`
                        }
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          style={{
                            transform: isExpanded
                              ? 'rotate(180deg)'
                              : 'rotate(0deg)',
                          }}
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                    </div>

                    {isExpanded && (
                      <div
                        id={`topics-section-${item.id}`}
                        className="learning-row-expanded"
                        aria-label={`Topics for ${item.title}`}
                      >
                        <div className="learning-topics-col">
                          <div className="topics-section-header">
                            <h3 className="topics-section-title">Topics</h3>
                            <div className="topics-header-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs"
                                onClick={() => openAddTopicForm(item.id)}
                                disabled={topicSubmitting}
                              >
                                + Add Topic
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs"
                                onClick={() => openEditForm(item)}
                                aria-label={`Edit ${item.title}`}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-danger-outline"
                                onClick={() => handleDelete(item)}
                                disabled={deletingId === item.id}
                                aria-label={`Delete ${item.title}`}
                              >
                                {deletingId === item.id
                                  ? 'Deleting...'
                                  : 'Delete'}
                              </button>
                            </div>
                          </div>

                          {topicsError && (
                            <div role="alert" className="learning-error-banner">
                              {topicsError}
                            </div>
                          )}

                          {isTopicFormOpen && (
                            <form
                              className="topic-form"
                              onSubmit={(e) => handleTopicFormSubmit(e, item.id)}
                              noValidate
                            >
                              {topicFormError && (
                                <div
                                  id={`topic-form-error-${item.id}`}
                                  role="alert"
                                  className="learning-error-banner"
                                >
                                  {topicFormError}
                                </div>
                              )}

                              <div className="learning-field">
                                <label htmlFor={`topic-title-${item.id}`}>
                                  {editingTopic
                                    ? 'Edit Topic Title *'
                                    : 'Topic Title *'}
                                </label>
                                <input
                                  id={`topic-title-${item.id}`}
                                  name="title"
                                  type="text"
                                  required
                                  aria-invalid={Boolean(topicFormError)}
                                  aria-describedby={
                                    topicFormError
                                      ? `topic-form-error-${item.id}`
                                      : undefined
                                  }
                                  value={topicFormData.title}
                                  onChange={handleTopicFormChange}
                                  placeholder="e.g., Functions, Chord Progressions"
                                  className="learning-input"
                                  disabled={topicSubmitting}
                                />
                              </div>

                              <div className="learning-field">
                                <label htmlFor={`topic-desc-${item.id}`}>
                                  Description
                                </label>
                                <textarea
                                  id={`topic-desc-${item.id}`}
                                  name="description"
                                  value={topicFormData.description}
                                  onChange={handleTopicFormChange}
                                  placeholder="Optional topic notes"
                                  className="learning-textarea"
                                  disabled={topicSubmitting}
                                />
                              </div>

                              <div className="topic-form-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-xs"
                                  onClick={closeTopicForm}
                                  disabled={topicSubmitting}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  className="btn btn-primary btn-xs"
                                  disabled={topicSubmitting}
                                >
                                  {topicSubmitting
                                    ? 'Saving...'
                                    : editingTopic
                                      ? 'Save Topic'
                                      : 'Add Topic'}
                                </button>
                              </div>
                            </form>
                          )}

                          {isTopicsLoading ? (
                            <p
                              className="topics-status-text"
                              role="status"
                              aria-live="polite"
                            >
                              Loading topics...
                            </p>
                          ) : topics.length === 0 ? (
                            <p className="topics-status-text">
                              No topics yet. Add your first topic manually.
                            </p>
                          ) : (
                            <ul className="topics-checklist">
                              {topics.map((topic) => {
                                const isCompleted = completedTopicIdSet.has(
                                  topic.id
                                );
                                const isToggling = togglingTopicId === topic.id;
                                const isHighlighted =
                                  highlightedTopicId === topic.id;

                                return (
                                  <li
                                    key={topic.id}
                                    ref={(el) => {
                                      if (el) {
                                        topicRowRefs.current[topic.id] = el;
                                      } else {
                                        delete topicRowRefs.current[topic.id];
                                      }
                                    }}
                                    className={`topic-check-row${
                                      isCompleted ? ' is-done' : ''
                                    }${isHighlighted ? ' is-highlighted' : ''}`}
                                  >
                                    <button
                                      ref={(el) => {
                                        if (el) {
                                          topicCheckboxRefs.current[topic.id] =
                                            el;
                                        } else {
                                          delete topicCheckboxRefs.current[
                                            topic.id
                                          ];
                                        }
                                      }}
                                      type="button"
                                      className={`topic-checkbox-btn${
                                        isCompleted ? ' checked' : ''
                                      }`}
                                      onClick={() =>
                                        handleToggleTopicCompletion(
                                          item.id,
                                          topic
                                        )
                                      }
                                      disabled={
                                        togglingTopicId !== null || isToggling
                                      }
                                      aria-pressed={isCompleted}
                                      aria-label={
                                        isCompleted
                                          ? `Log or update completion for topic ${topic.title}`
                                          : `Mark topic ${topic.title} as completed today`
                                      }
                                    >
                                      {isCompleted && (
                                        <svg
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="3"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          aria-hidden="true"
                                        >
                                          <polyline points="20 6 9 17 4 12" />
                                        </svg>
                                      )}
                                    </button>

                                    <div className="topic-check-info">
                                      <span className="topic-check-title">
                                        {topic.title}
                                      </span>
                                      {topic.description?.trim() && (
                                        <span className="topic-check-desc">
                                          {topic.description}
                                        </span>
                                      )}
                                    </div>

                                    <div className="topic-row-actions">
                                      <button
                                        type="button"
                                        className="topic-text-action"
                                        onClick={() =>
                                          openEditTopicForm(item.id, topic)
                                        }
                                        disabled={topicSubmitting}
                                        aria-label={`Edit topic ${topic.title}`}
                                      >
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        className="topic-text-action is-danger"
                                        onClick={() =>
                                          handleDeleteTopic(item.id, topic)
                                        }
                                        disabled={deletingTopicId === topic.id}
                                        aria-label={`Delete topic ${topic.title}`}
                                      >
                                        {deletingTopicId === topic.id
                                          ? '...'
                                          : 'Delete'}
                                      </button>
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>

                        <div className="learning-meta-col">
                          <div className="learning-meta-list">
                            <div className="learning-meta-entry">
                              <span
                                className="learning-meta-icon"
                                aria-hidden="true"
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.9"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <rect x="3" y="4" width="18" height="18" rx="2" />
                                  <line x1="16" y1="2" x2="16" y2="6" />
                                  <line x1="8" y1="2" x2="8" y2="6" />
                                  <line x1="3" y1="10" x2="21" y2="10" />
                                </svg>
                              </span>
                              <div>
                                <span className="learning-meta-label">
                                  Last Studied
                                </span>
                                <strong className="learning-meta-value">
                                  {lastStudiedIso
                                    ? formatReadableShortDate(lastStudiedIso)
                                    : 'Not studied yet'}
                                </strong>
                              </div>
                            </div>

                            <div className="learning-meta-entry">
                              <span
                                className="learning-meta-icon"
                                aria-hidden="true"
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.9"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                  <polyline points="22 4 12 14.01 9 11.01" />
                                </svg>
                              </span>
                              <div>
                                <span className="learning-meta-label">
                                  Topics Done
                                </span>
                                <strong className="learning-meta-value">
                                  {completedCount} of {totalCount}{' '}
                                  {totalCount === 1 ? 'topic' : 'topics'}
                                </strong>
                              </div>
                            </div>
                          </div>

                          {continueNotice && (
                            <p
                              className="learning-continue-notice"
                              role="status"
                              aria-live="polite"
                            >
                              {continueNotice}
                            </p>
                          )}

                          <button
                            type="button"
                            className="learning-continue-btn"
                            onClick={() => handleContinueLearning(item)}
                            disabled={isTopicsLoading}
                          >
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="10" />
                              <polygon points="10 8 16 12 10 16 10 8" />
                            </svg>
                            <span>
                              {totalCount === 0
                                ? 'Add First Topic'
                                : hasIncomplete
                                  ? 'Continue Learning'
                                  : 'All Topics Completed'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="learning-right-col" aria-label="Calendar and motivation">
          <section
            className="card learning-calendar-card"
            aria-labelledby="learning-calendar-heading"
          >
            <div className="learning-calendar-top">
              <div className="learning-calendar-title-wrap">
                <span className="learning-calendar-icon" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                </span>
                <h2 id="learning-calendar-heading">Learning Calendar</h2>
              </div>
            </div>

            <div className="learning-calendar-nav">
              <button
                type="button"
                className="learning-cal-arrow"
                onClick={handlePrevCalendarMonth}
                aria-label="Previous month"
              >
                &lsaquo;
              </button>
              <span className="learning-cal-month">
                {MONTH_NAMES[calMonth - 1]} {calYear}
              </span>
              <button
                type="button"
                className="learning-cal-arrow"
                onClick={handleNextCalendarMonth}
                aria-label="Next month"
              >
                &rsaquo;
              </button>
            </div>

            {calLoading ? (
              <p
                className="learning-cal-status"
                role="status"
                aria-live="polite"
                aria-busy="true"
              >
                Loading calendar...
              </p>
            ) : calError ? (
              <div className="learning-cal-status" role="alert">
                <p className="learning-error-text">{calError}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={fetchCalendarWidget}
                >
                  Retry
                </button>
              </div>
            ) : (
              <>
                <div className="learning-cal-weekdays">
                  {WEEKDAYS.map((day) => (
                    <span key={day}>{day}</span>
                  ))}
                </div>

                <div
                  className="learning-cal-grid"
                  role="group"
                  aria-label={`${MONTH_NAMES[calMonth - 1]} ${calYear}`}
                >
                  {calendarGridDays.map((cell) => {
                    if (cell.outside) {
                      return (
                        <span
                          key={cell.key}
                          className="learning-cal-day is-outside"
                          aria-hidden="true"
                        >
                          {cell.day}
                        </span>
                      );
                    }

                    const classes = ['learning-cal-day'];
                    if (cell.isToday) classes.push('is-today');
                    if (cell.count > 0) classes.push('has-activity');

                    const label = `${cell.dateKey}: ${cell.count} ${
                      cell.count === 1 ? 'completion' : 'completions'
                    }`;

                    return (
                      <span
                        key={cell.key}
                        className={classes.join(' ')}
                        title={label}
                        aria-label={label}
                        aria-current={cell.isToday ? 'date' : undefined}
                      >
                        <span>{cell.day}</span>
                        {cell.count > 0 && !cell.isToday && (
                          <span className="learning-cal-dot" aria-hidden="true" />
                        )}
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <section
            className="card learning-motivation-card"
            aria-label="Motivation"
          >
            <div className="learning-motivation-content">
              <div className="learning-trophy-box" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18 4h-2V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v1H6a2 2 0 0 0-2 2v1.5C4 9.8 5.6 11.7 7.8 12A5 5 0 0 0 11 14.9V18H8.5a1 1 0 0 0 0 2h7a1 1 0 0 0 0-2H13v-3.1A5 5 0 0 0 16.2 12c2.2-.3 3.8-2.2 3.8-4.5V6a2 2 0 0 0-2-2ZM6 7.5V6h2v4a3 3 0 0 1-2-2.5ZM18 7.5A3 3 0 0 1 16 10V6h2v1.5Z" />
                </svg>
              </div>
              <div>
                <h2>You&apos;re doing great!</h2>
                <p>
                  Keep up the consistency and reach new milestones.
                </p>
              </div>
            </div>

            <svg
              className="learning-motivation-graphic"
              viewBox="0 0 88 54"
              fill="none"
              aria-hidden="true"
            >
              <rect x="6" y="40" width="9" height="12" rx="2" fill="#F5B942" fillOpacity="0.28" />
              <rect x="20" y="34" width="9" height="18" rx="2" fill="#F5B942" fillOpacity="0.42" />
              <rect x="34" y="28" width="9" height="24" rx="2" fill="#F5B942" fillOpacity="0.58" />
              <rect x="48" y="21" width="9" height="31" rx="2" fill="#F5B942" fillOpacity="0.78" />
              <rect x="62" y="13" width="9" height="39" rx="2" fill="#F5B942" />
              <path
                d="M12 31C30 27 48 19 68 6"
                stroke="#F8D58A"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M61 5.5H68.5V13"
                stroke="#F8D58A"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </section>
        </aside>
      </div>
    </div>
  );
}
