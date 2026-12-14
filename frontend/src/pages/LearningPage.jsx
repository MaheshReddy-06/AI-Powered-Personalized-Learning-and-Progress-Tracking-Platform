import { useCallback, useEffect, useRef, useState } from 'react';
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

const EMPTY_FORM = {
  title: '',
  category: 'technology',
  description: '',
};

const EMPTY_TOPIC_FORM = {
  title: '',
  description: '',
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

export default function LearningPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
  const latestRequestIdRef = useRef(0);

  const [expandedIds, setExpandedIds] = useState({});
  const [topicsLoadingIds, setTopicsLoadingIds] = useState({});
  const [topicsErrorByItem, setTopicsErrorByItem] = useState({});
  const [topicFormItemId, setTopicFormItemId] = useState(null);
  const [editingTopic, setEditingTopic] = useState(null);
  const [topicFormData, setTopicFormData] = useState(EMPTY_TOPIC_FORM);
  const [topicFormError, setTopicFormError] = useState('');
  const [topicSubmitting, setTopicSubmitting] = useState(false);
  const [deletingTopicId, setDeletingTopicId] = useState(null);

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
        setItems(Array.isArray(data) ? data : []);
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

  useEffect(() => {
    fetchLearningItems();
  }, [fetchLearningItems]);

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
      await fetchLearningItems();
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
      await fetchTopicsForItem(itemId);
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
    } catch (err) {
      setTopicsErrorByItem((prev) => ({
        ...prev,
        [itemId]: err.message || 'Unable to delete topic.',
      }));
    } finally {
      setDeletingTopicId(null);
    }
  }

  const hasActiveFilters = Boolean(selectedCategory || debouncedSearch);

  return (
    <div className="learning-page">
      <div role="status" aria-live="polite" style={srOnlyStyle}>
        {statusAnnouncement}
      </div>

      <section className="card learning-header">
        <div>
          <h1>My Learning</h1>
          <p>Create and organize your personal learning titles.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={openCreateForm}
        >
          Add Learning Title
        </button>
      </section>

      {formOpen && (
        <section
          className="card learning-form-card"
          aria-labelledby="learning-form-heading"
        >
          <div className="learning-form-header">
            <h2 id="learning-form-heading">
              {editingItem ? 'Edit Learning Title' : 'New Learning Title'}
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
                  placeholder="e.g., Python, Guitar, Drawing"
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

            <div className="learning-field" style={{ marginTop: '1rem' }}>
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

            <div className="learning-form-actions" style={{ marginTop: '1rem' }}>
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

      <section className="card learning-filters" aria-label="Filter learning titles">
        <input
          type="search"
          aria-label="Search learning titles"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search learning titles..."
          className="learning-input learning-search-input"
        />

        <select
          aria-label="Filter by category"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="learning-select learning-category-select"
        >
          <option value="">All Categories</option>
          {CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={clearFilters}
          >
            Clear Filters
          </button>
        )}
      </section>

      {loading ? (
        <section
          className="card learning-state-card"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <p>Loading learning titles...</p>
        </section>
      ) : error ? (
        <section className="card learning-state-card" role="alert">
          <p style={{ color: '#FCA5A5', marginBottom: '1rem' }}>{error}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={fetchLearningItems}
          >
            Retry
          </button>
        </section>
      ) : items.length === 0 ? (
        <section className="card learning-state-card">
          {hasActiveFilters ? (
            <>
              <p style={{ marginBottom: '1rem' }}>
                No learning titles match your current search or category filter.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={clearFilters}
              >
                Clear Filters
              </button>
            </>
          ) : (
            <>
              <p style={{ marginBottom: '1rem' }}>
                You haven&apos;t created any learning titles yet.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={openCreateForm}
              >
                Create Your First Learning Title
              </button>
            </>
          )}
        </section>
      ) : (
        <section className="learning-grid" aria-label="Learning titles">
          {items.map((item) => {
            const topics = Array.isArray(item.topics) ? item.topics : [];
            const topicCount = topics.length;
            const categoryLabel =
              CATEGORY_LABELS[item.category] || item.category || 'Other';
            const isExpanded = Boolean(expandedIds[item.id]);
            const isTopicsLoading = Boolean(topicsLoadingIds[item.id]);
            const topicsError = topicsErrorByItem[item.id] || '';
            const isTopicFormOpen = topicFormItemId === item.id;

            return (
              <article key={item.id} className="card learning-card">
                <div className="learning-card-top">
                  <div className="learning-card-title-row">
                    <div className="learning-card-heading-group">
                      <TechIcon
                        title={item.title}
                        category={item.category}
                        size="md"
                      />
                      <h2 className="learning-card-title">{item.title}</h2>
                    </div>
                    <span className="badge">{categoryLabel}</span>
                  </div>
                  <p className="learning-card-description">
                    {item.description?.trim()
                      ? item.description
                      : 'No description provided.'}
                  </p>
                </div>

                <div className="learning-card-footer">
                  <span className="learning-topic-count">
                    {topicCount} {topicCount === 1 ? 'topic' : 'topics'}
                  </span>

                  <div className="learning-card-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleTopics(item.id)}
                      aria-expanded={isExpanded}
                      aria-controls={`topics-section-${item.id}`}
                      aria-label={
                        isExpanded
                          ? `Hide topics for ${item.title}`
                          : `Show topics for ${item.title}`
                      }
                    >
                      {isExpanded ? 'Hide Topics' : 'Topics'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openEditForm(item)}
                      aria-label={`Edit ${item.title}`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger-outline"
                      onClick={() => handleDelete(item)}
                      disabled={deletingId === item.id}
                      aria-label={`Delete ${item.title}`}
                    >
                      {deletingId === item.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div
                    id={`topics-section-${item.id}`}
                    className="topics-section"
                    aria-label={`Topics for ${item.title}`}
                  >
                    <div className="topics-section-header">
                      <span className="topics-section-title">Topics</span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => openAddTopicForm(item.id)}
                        disabled={topicSubmitting}
                      >
                        Add Topic
                      </button>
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
                            {editingTopic ? 'Edit Topic Title *' : 'Topic Title *'}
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
                            className="btn btn-secondary btn-sm"
                            onClick={closeTopicForm}
                            disabled={topicSubmitting}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="btn btn-primary btn-sm"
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
                      <ul className="topics-list">
                        {topics.map((topic) => (
                          <li key={topic.id} className="topic-item">
                            <div className="topic-item-info">
                              <span className="topic-item-title">{topic.title}</span>
                              {topic.description?.trim() && (
                                <span className="topic-item-description">
                                  {topic.description}
                                </span>
                              )}
                            </div>
                            <div className="topic-item-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openEditTopicForm(item.id, topic)}
                                disabled={topicSubmitting}
                                aria-label={`Edit topic ${topic.title}`}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger-outline"
                                onClick={() => handleDeleteTopic(item.id, topic)}
                                disabled={deletingTopicId === topic.id}
                                aria-label={`Delete topic ${topic.title}`}
                              >
                                {deletingTopicId === topic.id
                                  ? 'Deleting...'
                                  : 'Delete'}
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
