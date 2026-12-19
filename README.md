# Track&Learn

Track&Learn is a personalized learning and progress tracking web app for students. You can add anything you want to learn — coding, languages, music, art, fitness, or hobbies — break it into your own topics, track what you finish each day, and get AI-powered suggestions for new learning areas.

## 🚀 Live Demo

**Live Application:** https://track-learn-gamma.vercel.app/

### 🔑 Demo Credentials

| Field | Details |
|---|---|
| Username | tracklearn_demo |
| Password | MRLearn@08 |

### ✨ Explore the Application

- User Registration and Login
- Personalized Learning Goals
- Topic Management
- Daily Progress Tracking
- Interactive Learning Calendar
- Dashboard Progress Statistics
- AI-Powered Learning Recommendations
- User Profile Management

**Note:** These credentials are provided for demonstration purposes. Please do not change the password or delete the existing demo data.

## Features

- Student registration, login, JWT authentication, and profile management
- Create, edit, search, and filter personal learning titles by category
- Add, edit, delete, and reorder topics under each learning title
- Daily topic completion logging with notes and date-range history
- Monthly calendar view and dashboard progress statistics (streaks, daily goals, and per-subject progress)
- AI-powered learning-area recommendations (90 learning areas across 9 categories) you can accept or dismiss

## Tech Stack

- **Frontend:** React, Vite, CSS
- **Backend:** Python, Django, Django REST Framework, Simple JWT
- **Database:** PostgreSQL (Neon)
- **Deployment:** Vercel (Frontend), Render (Backend)
- **Recommendations:** Semantic similarity using Sentence Transformers (`sentence-transformers/all-MiniLM-L6-v2`) and Scikit-learn (`cosine_similarity`), combined with a deterministic rule-based fallback (`backend/apps/recommendations/services.py`) across 90 learning areas in 9 categories.

## Project Structure

```text
Track-Learn/
├── backend/
│   ├── config/                 # Django settings and root URLs
│   ├── apps/
│   │   ├── users/              # Auth and student profile APIs
│   │   ├── learning/           # Learning titles, topics, and reordering
│   │   ├── progress/           # Completions, calendar, and dashboard stats
│   │   └── recommendations/    # Semantic & rule-based recommendation engine
│   ├── manage.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/         # Navbar
│   │   ├── context/            # AuthContext
│   │   ├── pages/              # Dashboard, My Learning, Recommendations, Profile, Login, Register
│   │   ├── services/           # API client with JWT refresh
│   │   ├── styles/             # Graphite + Amber theme CSS
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── package.json
├── render.yaml
└── README.md
```

## Getting Started

### Prerequisites

- Python 3.12+
- PostgreSQL 14+ (installed and running locally; create the database and database user configured in `backend/.env` before running migrations)

### Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
```

Create `backend/.env` from `backend/.env.example` (see Environment Variables below), then run migrations and start the server:

```powershell
python manage.py migrate
python manage.py runserver
```

The API health check is available at `http://127.0.0.1:8000/api/health/`.

### Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

Vite runs at `http://localhost:5173`.

## Environment Variables

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`, then fill in your local values. Never commit `.env` files or real credentials.

- **`backend/.env`:** `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, `DB_NAME` (`tracklearn_db`), `DB_USER` (`tracklearn_user`), `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `CORS_ALLOWED_ORIGINS`, and optional `SEMANTIC_RECOMMENDATIONS_ENABLED` / `SENTENCE_TRANSFORMER_MODEL`.
- **`frontend/.env`:** `VITE_API_BASE_URL` (defaults to `http://127.0.0.1:8000/api`).

## API Overview

All API routes are mounted under `/api/` in `backend/config/urls.py` and use JWT Bearer authentication (except registration, login, token refresh, and `/api/health/`):

- **Auth & Users** (`backend/apps/users/urls.py`): Register, login, token refresh, logout (token blacklist), and profile retrieval/updates
- **Learning & Topics** (`backend/apps/learning/urls.py`): CRUD for learning titles and topics, category filtering, search, and topic reordering
- **Progress, Calendar & Dashboard** (`backend/apps/progress/urls.py`): Topic completion history, monthly calendar activity, and dashboard statistics
- **Recommendations** (`backend/apps/recommendations/urls.py`): List, generate, accept, and dismiss learning-area recommendations

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py test
```

## Project Status

- **Done:** Django + PostgreSQL backend with JWT authentication, all REST APIs (`users`, `learning`, `progress`, `recommendations`), semantic recommendations (Sentence Transformers + Scikit-learn with rule-based fallback across 90 learning areas in 9 categories), 60 passing backend automated tests, and all five React frontend pages (Dashboard, My Learning, Calendar, Recommendations, Profile) plus Login and Registration.
- **Planned:** Production deployment.
