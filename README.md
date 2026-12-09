# TalentPulse AI

**Enterprise Campus Recruitment & AI Interview Intelligence Platform**  
*(Final Year Diploma in Information Technology — Capstone Project)*

TalentPulse AI is a multi-tenant MERN recruitment platform supporting **HR Managers**, **Candidates**, and **Institutions (TPOs)** with role-based dashboards, MongoDB Atlas persistence, and AI-assisted screening & interview workflows.

---

## Repository Structure

```text
├── client/                  # React 19 + Vite 8 frontend SPA
│   ├── src/
│   │   ├── App.jsx          # Multi-role dashboards (HR, Candidate, Institution) + theme toggle
│   │   ├── index.css        # Design tokens (Light/Dark) and dashboard styles
│   │   └── main.jsx         # React entry point
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/                  # Node.js + Express + Mongoose backend API
│   ├── config/db.js         # MongoDB Atlas connection manager
│   ├── models/              # User, JobOpening, Candidate, Evaluation, OfficialLetter
│   ├── seeders/             # cleanAndSeedDB.js database reset & seeder
│   ├── .env.example
│   ├── package.json
│   └── server.js            # Express REST API server (port 5000)
├── .github/                 # CI workflows, PR template, CODEOWNERS
├── .githooks/               # Pre-push branch guard for main
└── scrum_project_tracker.xlsx
```

---

## Prerequisites

- **Node.js** v20.x or higher
- **npm** v10.x or higher
- **MongoDB Atlas** URI (or `.env` configured in `server/`)

---

## Quickstart (Local Development)

Run the backend and frontend in separate terminals:

### 1. Backend API (`server/`)

```bash
cd server
npm install

# Optional: configure custom environment variables
cp .env.example .env

# Optional: reset & seed MongoDB Atlas sample data
npm run seed

# Start backend server (http://localhost:5000)
npm run dev
```

### 2. Frontend App (`client/`)

```bash
cd client
npm install

# Start Vite dev server (http://localhost:5173)
npm run dev
```

### Build & Lint Verification

```bash
cd client
npm run lint
npm run build
```

---

## Implemented Backend API Routes (`server/server.js`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | API & MongoDB Atlas connection status |
| `POST` | `/api/auth/login` | User authentication (`email`, `password`, optional `tenant_id`) |
| `GET` | `/api/openings` | List job openings (filterable by `tenant_id`, `status`) |
| `POST` | `/api/openings` | Create a new job opening |
| `GET` | `/api/candidates` | List candidates sorted by `ats_score` |
| `POST` | `/api/candidates` | Create a candidate application |
| `PATCH` | `/api/candidates/:id/status` | Update candidate pipeline status |
| `GET` | `/api/evaluations/:candidateId` | Fetch candidate STAR evaluation & proctoring telemetry |
| `GET` | `/api/letters/:candidateId` | Fetch issued offer / appointment letter |

---

## Team & Git Workflow

| Branch | Purpose | Access |
| :--- | :--- | :--- |
| `main` | Stable production baseline | Protected (Project Leads: Atharva Teli & Viraj) |
| `develop` | Active integration branch | Target branch for all Pull Requests |
| `atharva/backend` | Backend & Database work | Atharva Teli (Lead) |
| `viraj/backend` | Backend & Architecture work | Viraj (Co-Lead) |
| `vivek/frontend` | Frontend UI & components | Vivek |
| `shaurya/frontend` | Frontend UI & components | Shaurya |

### Standard Contributor Workflow

```bash
# 1. Sync with the latest integration branch
git checkout develop
git pull origin develop

# 2. Switch to your assigned branch and merge develop
git checkout <your-name>/frontend   # or <your-name>/backend
git merge develop

# 3. Commit and push to your branch, then open a PR into develop
git push origin <your-name>/frontend
```
