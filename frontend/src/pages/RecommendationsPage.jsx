import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import TechIcon from '../components/TechIcon';
import { apiRequest } from '../services/api';
import './RecommendationsPage.css';

const CATEGORY_LABELS = {
  technology: 'Programming & Technology',
  academic: 'Academic Subjects',
  languages: 'Languages',
  art: 'Art & Drawing',
  music: 'Music & Instruments',
  sports: 'Sports & Fitness',
  hobbies: 'Hobbies',
  professional: 'Professional & Personal Development',
  other: 'Other',
};

function formatScore(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return '0.00';
  }
  return numeric.toFixed(2);
}

export default function RecommendationsPage() {
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [generating, setGenerating] = useState(false);
  const [actingById, setActingById] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [actionError, setActionError] = useState('');

  const latestRequestIdRef = useRef(0);

  const fetchRecommendations = useCallback(async () => {
    const requestId = ++latestRequestIdRef.current;
    setLoading(true);
    setError('');

    try {
      const data = await apiRequest('/recommendations/');
      if (requestId === latestRequestIdRef.current) {
        setRecommendations(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      if (requestId === latestRequestIdRef.current) {
        setError(err.message || 'Unable to load recommendations.');
      }
    } finally {
      if (requestId === latestRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations]);

  async function handleGenerateMore() {
    if (generating) {
      return;
    }

    setGenerating(true);
    setActionError('');
    setFeedback(null);

    try {
      const data = await apiRequest('/recommendations/generate/', {
        method: 'POST',
        body: JSON.stringify({ limit: 5 }),
      });

      const newlyGenerated = Array.isArray(data?.recommendations)
        ? data.recommendations
        : [];

      if (newlyGenerated.length > 0) {
        setRecommendations((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          const uniqueNew = newlyGenerated.filter(
            (item) => item && !existingIds.has(item.id)
          );
          return [...prev, ...uniqueNew].sort(
            (a, b) => (Number(b.relevance_score) || 0) - (Number(a.relevance_score) || 0)
          );
        });
      }

      setFeedback({
        text:
          data?.message ||
          (newlyGenerated.length > 0
            ? `Generated ${newlyGenerated.length} new recommendation(s).`
            : 'No new eligible recommendations are available right now.'),
        showLearningLink: false,
      });
    } catch (err) {
      setActionError(err.message || 'Unable to generate more recommendations.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleAccept(rec) {
    if (actingById[rec.id]) {
      return;
    }

    setActingById((prev) => ({ ...prev, [rec.id]: 'accept' }));
    setActionError('');
    setFeedback(null);

    try {
      const data = await apiRequest(`/recommendations/${rec.id}/accept/`, {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const createdTitle =
        data?.learning_item?.title || rec.recommended_title;

      setRecommendations((prev) => prev.filter((item) => item.id !== rec.id));
      setFeedback({
        text: `Added "${createdTitle}" to your learning titles. It is now available in My Learning.`,
        showLearningLink: true,
      });
    } catch (err) {
      setActionError(err.message || 'Unable to accept recommendation.');
    } finally {
      setActingById((prev) => {
        const next = { ...prev };
        delete next[rec.id];
        return next;
      });
    }
  }

  async function handleDismiss(rec) {
    if (actingById[rec.id]) {
      return;
    }

    setActingById((prev) => ({ ...prev, [rec.id]: 'dismiss' }));
    setActionError('');
    setFeedback(null);

    try {
      await apiRequest(`/recommendations/${rec.id}/dismiss/`, {
        method: 'POST',
        body: JSON.stringify({}),
      });

      setRecommendations((prev) => prev.filter((item) => item.id !== rec.id));
      setFeedback({
        text: `Dismissed "${rec.recommended_title}".`,
        showLearningLink: false,
      });
    } catch (err) {
      setActionError(err.message || 'Unable to dismiss recommendation.');
    } finally {
      setActingById((prev) => {
        const next = { ...prev };
        delete next[rec.id];
        return next;
      });
    }
  }

  return (
    <div className="recommendations-page">
      <section className="card recommendations-header">
        <div>
          <h1>AI Recommendations</h1>
          <p>
            Discover new learning areas tailored to your interests and learning
            activity.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleGenerateMore}
          disabled={generating || loading}
        >
          {generating ? 'Generating...' : 'Generate More'}
        </button>
      </section>

      {feedback && (
        <div
          role="status"
          className="recommendations-banner recommendations-banner-success"
        >
          <span>{feedback.text}</span>
          {feedback.showLearningLink && (
            <Link to="/learning" className="recommendations-banner-link">
              Go to My Learning
            </Link>
          )}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="recommendations-banner recommendations-banner-error"
        >
          <span>{actionError}</span>
        </div>
      )}

      {loading ? (
        <section
          className="card recommendations-state-card"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <p>Loading recommendations...</p>
        </section>
      ) : error ? (
        <section className="card recommendations-state-card" role="alert">
          <p style={{ color: '#FCA5A5', marginBottom: '1rem' }}>{error}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={fetchRecommendations}
          >
            Retry
          </button>
        </section>
      ) : recommendations.length === 0 ? (
        <section className="card recommendations-state-card">
          <p style={{ marginBottom: '1rem' }}>
            You have no pending recommendations right now.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleGenerateMore}
            disabled={generating}
          >
            {generating ? 'Generating...' : 'Generate Recommendations'}
          </button>
        </section>
      ) : (
        <section
          className="recommendations-grid"
          aria-label="Pending learning recommendations"
        >
          {recommendations.map((rec) => {
            const categoryLabel =
              CATEGORY_LABELS[rec.category] || rec.category || 'Other';
            const activeAction = actingById[rec.id];
            const isBusy = Boolean(activeAction) || generating;

            return (
              <article key={rec.id} className="card recommendation-card">
                <div className="recommendation-card-top">
                  <div className="recommendation-title-row">
                    <div className="recommendation-heading-group">
                      <TechIcon
                        title={rec.recommended_title}
                        category={rec.category}
                        size="md"
                      />
                      <h2 className="recommendation-title">
                        {rec.recommended_title}
                      </h2>
                    </div>
                    <span className="badge">{categoryLabel}</span>
                  </div>
                  <p className="recommendation-explanation">
                    {rec.explanation?.trim()
                      ? rec.explanation
                      : 'Suggested learning area based on your profile and activity.'}
                  </p>
                </div>

                <div className="recommendation-card-footer">
                  <span className="recommendation-score">
                    Score: {formatScore(rec.relevance_score)} / 1.00
                  </span>

                  <div className="recommendation-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '0.4rem 0.8rem', fontSize: '0.82rem' }}
                      onClick={() => handleAccept(rec)}
                      disabled={isBusy}
                      aria-busy={activeAction === 'accept'}
                      aria-label={`Accept ${rec.recommended_title}`}
                    >
                      {activeAction === 'accept' ? 'Accepting...' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0.4rem 0.8rem', fontSize: '0.82rem' }}
                      onClick={() => handleDismiss(rec)}
                      disabled={isBusy}
                      aria-busy={activeAction === 'dismiss'}
                      aria-label={`Dismiss ${rec.recommended_title}`}
                    >
                      {activeAction === 'dismiss' ? 'Dismissing...' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
