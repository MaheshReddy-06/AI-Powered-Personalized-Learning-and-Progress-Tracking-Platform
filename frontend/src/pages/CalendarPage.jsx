import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../services/api';
import './CalendarPage.css';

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

function formatDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getTodayParts() {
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

function formatReadableDate(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') {
    return '';
  }
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return dateKey;
  }
  const [year, month, day] = parts;
  const localDate = new Date(year, month - 1, day);
  return localDate.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default function CalendarPage() {
  const today = useMemo(() => getTodayParts(), []);

  const [year, setYear] = useState(today.year);
  const [month, setMonth] = useState(today.month);
  const [selectedDate, setSelectedDate] = useState(today.dateKey);

  const [daysData, setDaysData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  const latestRequestIdRef = useRef(0);

  const fetchCalendar = useCallback(async () => {
    const requestId = ++latestRequestIdRef.current;
    setLoading(true);
    setError('');

    try {
      const data = await apiRequest(
        `/progress/calendar/?year=${year}&month=${month}`
      );
      if (requestId === latestRequestIdRef.current) {
        setDaysData(Array.isArray(data?.days) ? data.days : []);
      }
    } catch (err) {
      if (requestId === latestRequestIdRef.current) {
        setError(err.message || 'Unable to load calendar data.');
      }
    } finally {
      if (requestId === latestRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [year, month]);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar]);

  function handlePrevMonth() {
    const nextMonth = month === 1 ? 12 : month - 1;
    const nextYear = month === 1 ? year - 1 : year;
    setYear(nextYear);
    setMonth(nextMonth);
    setSelectedDate(formatDateKey(nextYear, nextMonth, 1));
    setStatusAnnouncement(`Showing ${MONTH_NAMES[nextMonth - 1]} ${nextYear}.`);
  }

  function handleNextMonth() {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    setYear(nextYear);
    setMonth(nextMonth);
    setSelectedDate(formatDateKey(nextYear, nextMonth, 1));
    setStatusAnnouncement(`Showing ${MONTH_NAMES[nextMonth - 1]} ${nextYear}.`);
  }

  function handleToday() {
    const current = getTodayParts();
    setYear(current.year);
    setMonth(current.month);
    setSelectedDate(current.dateKey);
    setStatusAnnouncement(
      `Showing ${MONTH_NAMES[current.month - 1]} ${current.year}, selected ${formatReadableDate(current.dateKey)}.`
    );
  }

  function handleSelectDate(dateKey) {
    setSelectedDate(dateKey);
    setStatusAnnouncement(`Selected ${formatReadableDate(dateKey)}.`);
  }

  const daysByDate = useMemo(() => {
    const map = {};
    for (const entry of daysData) {
      if (entry && entry.date) {
        map[entry.date] = entry;
      }
    }
    return map;
  }, [daysData]);

  const totalDaysInMonth = new Date(year, month, 0).getDate();
  const leadingEmptyCells = new Date(year, month - 1, 1).getDay();

  const calendarCells = useMemo(() => {
    const cells = [];
    for (let day = 1; day <= totalDaysInMonth; day += 1) {
      const dateKey = formatDateKey(year, month, day);
      const apiDay = daysByDate[dateKey];
      const completions = Array.isArray(apiDay?.completions)
        ? apiDay.completions
        : [];
      const completionCount = Number(apiDay?.completion_count) || 0;
      cells.push({
        day,
        dateKey,
        completionCount,
        completions,
      });
    }
    return cells;
  }, [year, month, totalDaysInMonth, daysByDate]);

  const monthlySummary = useMemo(() => {
    let totalCompleted = 0;
    let activeDays = 0;
    for (const entry of daysData) {
      const count = Number(entry?.completion_count) || 0;
      totalCompleted += count;
      if (count > 0) {
        activeDays += 1;
      }
    }
    return { totalCompleted, activeDays };
  }, [daysData]);

  const selectedDayRecord = daysByDate[selectedDate];
  const selectedCompletions = Array.isArray(selectedDayRecord?.completions)
    ? selectedDayRecord.completions
    : [];

  return (
    <div className="calendar-page">
      <div role="status" aria-live="polite" style={srOnlyStyle}>
        {statusAnnouncement}
      </div>

      <section className="card calendar-header">
        <div>
          <h1>Learning Calendar</h1>
          <p>Track completed topics by date and review your monthly consistency.</p>
        </div>

        <div className="calendar-summary-strip" aria-label="Monthly summary">
          <div className="calendar-summary-pill">
            <span className="calendar-summary-label">Completed This Month</span>
            <strong className="calendar-summary-value">
              {monthlySummary.totalCompleted}
            </strong>
          </div>
          <div className="calendar-summary-pill">
            <span className="calendar-summary-label">Active Days</span>
            <strong className="calendar-summary-value">
              {monthlySummary.activeDays}
            </strong>
          </div>
        </div>
      </section>

      <div className="calendar-layout">
        <section className="card" aria-label="Monthly calendar">
          <div className="calendar-controls">
            <h2 className="calendar-month-title">
              {MONTH_NAMES[month - 1]} {year}
            </h2>

            <div className="calendar-nav-buttons">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePrevMonth}
                aria-label="Previous month"
              >
                Prev
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleToday}
              >
                Today
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleNextMonth}
                aria-label="Next month"
              >
                Next
              </button>
            </div>
          </div>

          {loading ? (
            <div
              className="calendar-state-box"
              role="status"
              aria-live="polite"
              aria-busy="true"
            >
              <p>Loading calendar...</p>
            </div>
          ) : error ? (
            <div className="calendar-state-box" role="alert">
              <p style={{ color: '#FCA5A5', marginBottom: '1rem' }}>{error}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={fetchCalendar}
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <div className="calendar-weekdays">
                {WEEKDAYS.map((dayName) => (
                  <div key={dayName} className="calendar-weekday">
                    {dayName}
                  </div>
                ))}
              </div>

              <div
                className="calendar-grid"
                role="group"
                aria-label={`${MONTH_NAMES[month - 1]} ${year} calendar dates`}
              >
                {Array.from({ length: leadingEmptyCells }, (_, idx) => (
                  <div
                    key={`spacer-${idx}`}
                    className="calendar-spacer"
                    aria-hidden="true"
                  />
                ))}

                {calendarCells.map((cell) => {
                  const isToday = cell.dateKey === today.dateKey;
                  const isSelected = cell.dateKey === selectedDate;
                  const hasActivity = cell.completionCount > 0;

                  const classNames = ['calendar-day'];
                  if (hasActivity) classNames.push('has-activity');
                  if (isToday) classNames.push('is-today');
                  if (isSelected) classNames.push('is-selected');

                  const ariaLabel = `${formatReadableDate(cell.dateKey)}, ${cell.completionCount} ${
                    cell.completionCount === 1 ? 'completion' : 'completions'
                  }`;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      className={classNames.join(' ')}
                      onClick={() => handleSelectDate(cell.dateKey)}
                      aria-label={ariaLabel}
                      aria-pressed={isSelected}
                    >
                      <div className="calendar-day-top">
                        <span className="calendar-day-number">{cell.day}</span>
                        {isToday && (
                          <span
                            className="calendar-today-dot"
                            title="Today"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      {hasActivity && (
                        <span className="calendar-day-badge">
                          {cell.completionCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {monthlySummary.totalCompleted === 0 && (
                <p className="calendar-month-note">
                  No completed topics recorded for {MONTH_NAMES[month - 1]} {year}.
                </p>
              )}
            </>
          )}
        </section>

        <section className="card" aria-labelledby="selected-date-heading">
          <div className="calendar-details-header">
            <h2 id="selected-date-heading">{formatReadableDate(selectedDate)}</h2>
            <span className="calendar-details-subtitle">
              {selectedCompletions.length}{' '}
              {selectedCompletions.length === 1
                ? 'topic completed'
                : 'topics completed'}
            </span>
          </div>

          {loading ? (
            <div className="calendar-state-box">
              <p>Loading completions...</p>
            </div>
          ) : error ? (
            <div className="calendar-empty-day">
              Unable to display completions while calendar data is unavailable.
            </div>
          ) : selectedCompletions.length === 0 ? (
            <div className="calendar-empty-day">
              No topics were completed on this date.
            </div>
          ) : (
            <ul className="calendar-completions-list">
              {selectedCompletions.map((item) => {
                const categoryLabel =
                  CATEGORY_LABELS[item.category] || item.category || 'Other';

                return (
                  <li key={item.id} className="calendar-completion-item">
                    <span className="calendar-completion-topic">
                      {item.topic_title}
                    </span>
                    <div className="calendar-completion-meta">
                      <span className="calendar-completion-parent">
                        {item.learning_item_title}
                      </span>
                      <span className="badge">{categoryLabel}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
