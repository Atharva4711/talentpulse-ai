import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icons } from './components/Icons.jsx'
import {
  ApplyJobModal,
  AuthModal,
  CandidateDossierModal,
  InterviewBlueprintModal,
  PostJobModal,
} from './components/Modals.jsx'
import { CandidateView } from './pages/CandidateView.jsx'
import { HRView } from './pages/HRView.jsx'
import { InstitutionView } from './pages/InstitutionView.jsx'
import { api, getAuthToken, loadPlatformData, setAuthToken } from './services/api.js'
import { analyzeResumeAgainstJob } from './utils/atsEngine.js'

const NAV_CONFIG = {
  hr: [
    { name: 'Dashboard', icon: 'Dashboard' },
    { name: 'Jobs', icon: 'Briefcase' },
    { name: 'Candidates', icon: 'Users' },
    { name: 'Resume Screening', icon: 'FileText' },
    { name: 'AI Interviews', icon: 'Mic' },
    { name: 'Reports', icon: 'BarChart' },
    { name: 'Calendar', icon: 'Calendar' },
    { name: 'Notifications', icon: 'Bell', showCount: true },
    { name: 'Settings', icon: 'Settings' },
  ],
  candidate: [
    { name: 'Dashboard', icon: 'Dashboard' },
    { name: 'Find Jobs', icon: 'Briefcase' },
    { name: 'My Applications', icon: 'FileText' },
    { name: 'Mock Interview', icon: 'Mic' },
    { name: 'My Resume', icon: 'FileText' },
    { name: 'Interview History', icon: 'Calendar' },
    { name: 'Notifications', icon: 'Bell' },
    { name: 'Settings', icon: 'Settings' },
  ],
  institution: [
    { name: 'Dashboard', icon: 'Dashboard' },
    { name: 'Post Job', icon: 'Plus' },
    { name: 'Manage Jobs', icon: 'Briefcase' },
    { name: 'Applicants', icon: 'Users' },
    { name: 'Interview Schedule', icon: 'Calendar' },
    { name: 'Reports', icon: 'BarChart' },
    { name: 'Institution Profile', icon: 'Users' },
    { name: 'Settings', icon: 'Settings' },
  ],
}

const DEFAULT_PROFILE_BY_ROLE = {
  hr: { initials: 'VA', name: 'Viraj Asawle', roleLabel: 'HR Manager', bg: '#ede9fe', fg: '#7c3aed' },
  candidate: { initials: 'SJ', name: 'Sarah Jones', roleLabel: 'Candidate', bg: '#e0e7ff', fg: '#4f46e5' },
  institution: { initials: 'PC', name: 'PCET Pune', roleLabel: 'Institution', bg: '#dbeafe', fg: '#1e40af' },
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'TP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function upsertByKey(list, item, key) {
  const idx = list.findIndex((entry) => entry[key] === item[key])
  if (idx === -1) return [item, ...list]
  return list.map((entry, i) => (i === idx ? { ...entry, ...item } : entry))
}

export default function App() {
  const [role, setRole] = useState('hr')
  const [activeNav, setActiveNav] = useState('Dashboard')
  const [searchQuery, setSearchQuery] = useState('')
  const [tenantFilter, setTenantFilter] = useState('all')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const [theme, setTheme] = useState(() => localStorage.getItem('tp_theme') || 'light')
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const raw = localStorage.getItem('tp_user')
      if (!raw || !getAuthToken()) {
        localStorage.removeItem('tp_user')
        return null
      }
      return JSON.parse(raw)
    } catch {
      return null
    }
  })

  // Platform Data State (MongoDB Atlas via /api or resilient offline fallback)
  const [dataMode, setDataMode] = useState('loading')
  const [health, setHealth] = useState(null)
  const [openings, setOpenings] = useState([])
  const [candidates, setCandidates] = useState([])
  const [evaluations, setEvaluations] = useState([])
  const [letters, setLetters] = useState([])
  const [assessments, setAssessments] = useState([])
  const [sessions, setSessions] = useState([])
  const [notifications, setNotifications] = useState([])

  // Modals & Toast State
  const [postJobOpen, setPostJobOpen] = useState(false)
  const [blueprintOpening, setBlueprintOpening] = useState(null)
  const [applyJobTarget, setApplyJobTarget] = useState(null)
  const [dossierCandidateId, setDossierCandidateId] = useState('')
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const toastTimerRef = useRef(null)

  const showToast = useCallback((message, variant = 'success') => {
    setToast({ message, variant })
    clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3200)
  }, [])

  useEffect(() => {
    return () => clearTimeout(toastTimerRef.current)
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('tp_theme', theme)
  }, [theme])

  const refreshData = useCallback(
    async ({ silent = false } = {}) => {
      const payload = await loadPlatformData()
      if (payload.authRequired) {
        setCurrentUser(null)
      }
      setDataMode(payload.mode)
      setHealth(payload.health)
      setOpenings(payload.openings)
      setCandidates(payload.candidates)
      setEvaluations(payload.evaluations)
      setLetters(payload.letters)
      setAssessments(payload.assessments || [])
      setSessions(payload.sessions || [])
      setNotifications(payload.notifications || [])
      if (!silent) {
        showToast(
          payload.mode === 'live'
            ? 'Synced live data from MongoDB Atlas'
            : 'Using offline demo dataset (server unreachable)',
          payload.mode === 'live' ? 'success' : 'warning'
        )
      }
    },
    [showToast]
  )

  useEffect(() => {
    let active = true
    loadPlatformData().then((payload) => {
      if (!active) return
      if (payload.authRequired) {
        setCurrentUser(null)
      }
      setDataMode(payload.mode)
      setHealth(payload.health)
      setOpenings(payload.openings)
      setCandidates(payload.candidates)
      setEvaluations(payload.evaluations)
      setLetters(payload.letters)
      setAssessments(payload.assessments || [])
      setSessions(payload.sessions || [])
      setNotifications(payload.notifications || [])
    })
    return () => {
      active = false
    }
  }, [])

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    setTheme(nextTheme)
    showToast(`Switched to ${nextTheme === 'dark' ? 'Dark 🌙' : 'Light ☀️'} mode`)
  }

  const switchRole = (nextRole) => {
    setRole(nextRole)
    setActiveNav('Dashboard')
    setMobileMenuOpen(false)
  }

  // Live CRUD Handlers (with resilient local fallback if server is offline)
  const handleCreateOpening = async (payload) => {
    try {
      const created = await api.createOpening(payload)
      setOpenings((prev) => [created, ...prev])
      showToast(`Published "${created.title}" to MongoDB Atlas`)
      return created
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        const localOpening = {
          ...payload,
          opening_id: payload.opening_id || `JOB-${Date.now().toString().slice(-5)}`,
          createdAt: new Date().toISOString(),
        }
        setOpenings((prev) => [localOpening, ...prev])
        showToast(`Created "${localOpening.title}" in local demo mode`, 'warning')
        return localOpening
      }
      showToast(err.message || 'Failed to create job opening', 'error')
      throw err
    }
  }

  const handleToggleOpeningStatus = async (openingId, nextStatus) => {
    const prevOpenings = openings
    setOpenings((prev) =>
      prev.map((o) => (o.opening_id === openingId ? { ...o, status: nextStatus } : o))
    )
    try {
      const updated = await api.updateOpening(openingId, { status: nextStatus })
      setOpenings((prev) => prev.map((o) => (o.opening_id === openingId ? updated : o)))
      showToast(`Job ${openingId} marked as ${nextStatus}`)
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        showToast(`Job ${openingId} updated locally (${nextStatus})`, 'warning')
        return
      }
      setOpenings(prevOpenings)
      showToast(err.message || 'Failed to update job status', 'error')
    }
  }

  const handleSaveBlueprint = async (openingId, blueprint) => {
    const prevOpenings = openings
    setOpenings((prev) =>
      prev.map((o) => (o.opening_id === openingId ? { ...o, interview_blueprint: blueprint } : o))
    )
    try {
      const updated = await api.updateOpeningBlueprint(openingId, blueprint)
      setOpenings((prev) => prev.map((o) => (o.opening_id === openingId ? updated : o)))
      showToast(`Saved interview blueprint & baselines for ${updated.title}`)
      return updated
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        showToast(`Updated blueprint locally in demo mode`, 'warning')
        return { opening_id: openingId, interview_blueprint: blueprint }
      }
      setOpenings(prevOpenings)
      showToast(err.message || 'Failed to save interview blueprint', 'error')
      throw err
    }
  }

  const handleSaveApplication = async (payload, options = {}) => {
    try {
      const created = options?.isPublicApply
        ? await api.submitPublicApplication(payload)
        : await api.createCandidate(payload)
      setCandidates((prev) => [created, ...prev])
      showToast(`Application submitted for ${created.full_name} (Verified ATS ${created.ats_score}%)`)
      return created
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        const localCandidate = {
          ...payload,
          candidate_id: payload.candidate_id || `CAND-${Date.now().toString().slice(-5)}`,
          interview_token: `TP-${Date.now().toString().slice(-4)}`,
          createdAt: new Date().toISOString(),
        }
        setCandidates((prev) => [localCandidate, ...prev])
        showToast(`Application saved locally (${localCandidate.ats_score}% ATS)`, 'warning')
        return localCandidate
      }
      showToast(err.message || 'Failed to submit application', 'error')
      throw err
    }
  }

  const handleBulkSaveApplications = async (candidatesList = []) => {
    if (!Array.isArray(candidatesList) || candidatesList.length === 0) return []
    try {
      const created = await api.createCandidatesBulk(candidatesList)
      const createdList = Array.isArray(created) ? created : []
      setCandidates((prev) => [...createdList, ...prev])
      showToast(`Ingested ${createdList.length} ranked candidate(s) into TalentPulse pipeline`)
      return createdList
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        const localBatch = candidatesList.map((item, idx) => ({
          ...item,
          candidate_id:
            item.candidate_id ||
            `CAND-${Date.now().toString().slice(-4)}${idx}`,
          interview_token:
            item.interview_token ||
            `TP-${Date.now().toString().slice(-3)}${idx}`,
          createdAt: new Date().toISOString(),
        }))
        setCandidates((prev) => [...localBatch, ...prev])
        showToast(`Ingested ${localBatch.length} batch candidate(s) locally`, 'warning')
        return localBatch
      }
      showToast(err.message || 'Failed to ingest batch applications', 'error')
      throw err
    }
  }

  const handleQuickStatusChange = async (candidateId, nextStatus) => {
    const prevCandidates = candidates
    setCandidates((prev) =>
      prev.map((c) => (c.candidate_id === candidateId ? { ...c, status: nextStatus } : c))
    )
    try {
      const updated = await api.updateCandidateStatus(candidateId, nextStatus)
      setCandidates((prev) =>
        prev.map((c) => (c.candidate_id === candidateId ? updated : c))
      )
      showToast(`Updated ${updated.full_name} → ${nextStatus}`)
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        showToast(`Candidate ${candidateId} updated locally → ${nextStatus}`, 'warning')
        return
      }
      setCandidates(prevCandidates)
      showToast(err.message || 'Failed to update candidate status', 'error')
    }
  }

  const handleSaveEvaluation = async (payload) => {
    try {
      const saved = await api.saveEvaluation(payload)
      setEvaluations((prev) => upsertByKey(prev, saved, 'candidate_id'))
      setCandidates((prev) =>
        prev.map((c) => {
          if (c.candidate_id !== saved.candidate_id) return c
          if (['applied', 'screening', 'interview_scheduled'].includes(c.status)) {
            return { ...c, status: 'evaluated' }
          }
          return c
        })
      )
      showToast(`Evaluation saved to Atlas (Composite ${saved.composite_score}%)`)
      return saved
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        const localEval = {
          ...payload,
          evaluation_id: payload.evaluation_id || `EVAL-${Date.now().toString().slice(-5)}`,
          createdAt: new Date().toISOString(),
        }
        setEvaluations((prev) => upsertByKey(prev, localEval, 'candidate_id'))
        showToast(`Evaluation saved locally (${localEval.composite_score}%)`, 'warning')
        return localEval
      }
      showToast(err.message || 'Failed to save evaluation', 'error')
      throw err
    }
  }

  const handleIssueLetter = async (payload) => {
    try {
      const issued = await api.issueLetter(payload)
      setLetters((prev) => upsertByKey(prev, issued, 'candidate_id'))
      setCandidates((prev) =>
        prev.map((c) => (c.candidate_id === issued.candidate_id ? { ...c, status: 'hired' } : c))
      )
      showToast(`Sealed official letter issued (${issued.letter_id})`)
      return issued
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        const localLetter = {
          ...payload,
          letter_id: payload.letter_id || `LTR-${Date.now().toString().slice(-6)}`,
          is_sealed: true,
          createdAt: new Date().toISOString(),
        }
        setLetters((prev) => upsertByKey(prev, localLetter, 'candidate_id'))
        setCandidates((prev) =>
          prev.map((c) =>
            c.candidate_id === localLetter.candidate_id ? { ...c, status: 'hired' } : c
          )
        )
        showToast(`Issued letter locally (${localLetter.letter_id})`, 'warning')
        return localLetter
      }
      showToast(err.message || 'Failed to issue letter', 'error')
      throw err
    }
  }

  const handleSaveAssessment = async (payload) => {
    try {
      const saved = await api.saveAssessment(payload)
      setAssessments((prev) => [saved, ...prev])
      return saved
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        const localSub = {
          ...payload,
          submission_id: `SUB-${Date.now().toString().slice(-6)}`,
          createdAt: new Date().toISOString(),
        }
        setAssessments((prev) => [localSub, ...prev])
        return localSub
      }
      throw err
    }
  }

  const handleSaveSession = async (payload) => {
    try {
      const saved = await api.saveSession(payload)
      setSessions((prev) => [saved, ...prev])
      return saved
    } catch (err) {
      if (dataMode === 'fallback' || err?.status === 0) {
        const localSes = {
          ...payload,
          session_id: `SES-${Date.now().toString().slice(-6)}`,
          createdAt: new Date().toISOString(),
        }
        setSessions((prev) => [localSes, ...prev])
        return localSes
      }
      throw err
    }
  }

  const handleMarkNotificationRead = async (notificationId) => {
    const prevNotifications = notifications
    setNotifications((prev) =>
      prev.map((n) => (n.notification_id === notificationId ? { ...n, is_read: true } : n))
    )
    try {
      await api.markNotificationRead(notificationId)
    } catch (err) {
      if (err?.status >= 400) {
        setNotifications(prevNotifications)
        showToast(err.message || 'Failed to update notification', 'error')
      }
    }
  }

  const handleMarkAllNotificationsRead = async (scopeTenant = 'all') => {
    const prevNotifications = notifications
    setNotifications((prev) =>
      prev.map((n) =>
        scopeTenant === 'all' || n.tenant_id === scopeTenant || n.tenant_id === 'all'
          ? { ...n, is_read: true }
          : n
      )
    )
    try {
      await api.markAllNotificationsRead(scopeTenant)
      showToast('Marked notifications as read')
    } catch (err) {
      if (err?.status >= 400) {
        setNotifications(prevNotifications)
        showToast(err.message || 'Failed to mark notifications as read', 'error')
        return
      }
      showToast('Updated notification states locally', 'warning')
    }
  }

  const handleLoginSuccess = async (user, res) => {
    if (res?.token) {
      setAuthToken(res.token)
    }
    setCurrentUser(user)
    localStorage.setItem('tp_user', JSON.stringify(user))
    if (user?.role === 'candidate') {
      switchRole('candidate')
    } else if (user?.role === 'hr_recruiter' && user?.tenant_id === 'govt_polytechnic') {
      switchRole('institution')
    } else {
      switchRole('hr')
    }
    showToast(`Signed in as ${user.name}`)
    await refreshData({ silent: true })
  }

  const handleLogout = async () => {
    setAuthToken('')
    setCurrentUser(null)
    localStorage.removeItem('tp_user')
    setCandidates([])
    setEvaluations([])
    setLetters([])
    setAssessments([])
    setSessions([])
    setNotifications([])
    switchRole('candidate')
    showToast('Signed out — admin views hidden')
    await refreshData({ silent: true })
  }

  const dossierCandidate = useMemo(
    () => candidates.find((c) => c.candidate_id === dossierCandidateId) || null,
    [candidates, dossierCandidateId]
  )
  const dossierEvaluation = useMemo(
    () =>
      dossierCandidate
        ? evaluations.find((e) => e.candidate_id === dossierCandidate.candidate_id) || null
        : null,
    [evaluations, dossierCandidate]
  )
  const dossierLetter = useMemo(
    () =>
      dossierCandidate
        ? letters.find((l) => l.candidate_id === dossierCandidate.candidate_id) || null
        : null,
    [letters, dossierCandidate]
  )
  const dossierSession = useMemo(
    () =>
      dossierCandidate
        ? sessions.find((s) => s.candidate_id === dossierCandidate.candidate_id) || null
        : null,
    [sessions, dossierCandidate]
  )
  const dossierJob = useMemo(
    () =>
      dossierCandidate
        ? openings.find((o) => o.opening_id === dossierCandidate.opening_id) || null
        : null,
    [openings, dossierCandidate]
  )

  // Hide HR/Admin views cleanly unless authenticated as HR, Interviewer, or Admin (or true offline demo)
  const hasAuthenticatedStaff = Boolean(
    currentUser &&
      ['hr_recruiter', 'admin', 'interviewer'].includes(currentUser.role) &&
      (dataMode === 'fallback' || Boolean(getAuthToken()))
  )
  const effectiveRole =
    dataMode === 'fallback' && !currentUser
      ? role
      : hasAuthenticatedStaff
      ? role
      : 'candidate'

  const navItems = NAV_CONFIG[effectiveRole] || NAV_CONFIG.candidate
  const activeProfile = useMemo(() => {
    const fallback = DEFAULT_PROFILE_BY_ROLE[effectiveRole]
    if (currentUser && ((effectiveRole === 'candidate' && currentUser.role === 'candidate') || (effectiveRole !== 'candidate' && currentUser.role !== 'candidate'))) {
      return {
        initials: getInitials(currentUser.name),
        name: currentUser.name,
        roleLabel: currentUser.role === 'candidate' ? 'Candidate' : currentUser.role === 'admin' ? 'System Admin' : currentUser.tenant_id === 'govt_polytechnic' ? 'TPO / Lead' : 'HR Lead',
        bg: fallback.bg,
        fg: fallback.fg,
      }
    }
    if (dataMode !== 'fallback' && !currentUser) {
      return {
        initials: 'TP',
        name: 'Guest Preview',
        roleLabel: 'Sign In',
        bg: '#e2e8f0',
        fg: '#334155',
      }
    }
    return fallback
  }, [effectiveRole, currentUser, dataMode])

  const unreadPersisted = notifications.filter((n) => !n.is_read).length
  const unreadAlertsCount = notifications.length > 0 ? unreadPersisted : candidates.length + evaluations.length

  return (
    <div className="app-container">
      {/* Bottom-right non-intrusive toast */}
      {toast && (
        <div className={`toast-banner ${toast.variant}`} role="status" aria-live="polite">
          <span>⚡</span>
          <span>{toast.message}</span>
        </div>
      )}

      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside className={`sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="brand-header">
          <div className="brand-logo-icon">TP</div>
          <div className="brand-text">
            TalentPulse <span>AI</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const IconComponent = Icons[item.icon] || Icons.Dashboard
            const isActive = activeNav === item.name
            return (
              <button
                key={item.name}
                type="button"
                className={`nav-item ${isActive ? 'active' : ''}`}
                onClick={() => {
                  setActiveNav(item.name)
                  setMobileMenuOpen(false)
                }}
              >
                <IconComponent />
                <span>{item.name}</span>
                {item.showCount && unreadAlertsCount > 0 && (
                  <span className="nav-badge">{unreadAlertsCount}</span>
                )}
              </button>
            )
          })}
        </nav>

        <div style={{ marginTop: 'auto', padding: '12px', borderTop: '1px solid var(--border-light)' }}>
          <button
            type="button"
            className="secondary-action-btn"
            style={{ width: '100%', justifyContent: 'space-between', fontSize: 12, padding: '8px 12px' }}
            onClick={() => refreshData()}
            title="Sync with MongoDB Atlas API"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: dataMode === 'live' ? '#10b981' : '#f59e0b',
                }}
              />
              {dataMode === 'live' ? 'Atlas Live' : dataMode === 'loading' ? 'Connecting...' : 'Offline Demo'}
            </span>
            <Icons.RefreshCw size={13} />
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="main-wrapper">
        <header className="topbar">
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
          >
            <Icons.Menu size={19} />
          </button>

          <div className="search-box">
            <span style={{ color: 'var(--text-light)', display: 'inline-flex' }}>
              <Icons.Search size={16} />
            </span>
            <input
              type="text"
              placeholder={
                effectiveRole === 'hr'
                  ? 'Search candidates, jobs, or skills...'
                  : effectiveRole === 'candidate'
                  ? 'Search jobs, departments, or skills...'
                  : 'Search drives or applicants...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="topbar-actions">
            {(hasAuthenticatedStaff || (dataMode === 'fallback' && !currentUser)) ? (
              <div className="role-switcher-pill">
                <button
                  type="button"
                  className={`role-tab-btn ${effectiveRole === 'hr' ? 'active' : ''}`}
                  onClick={() => switchRole('hr')}
                >
                  👔 HR Manager
                </button>
                <button
                  type="button"
                  className={`role-tab-btn ${effectiveRole === 'candidate' ? 'active' : ''}`}
                  onClick={() => switchRole('candidate')}
                >
                  🎓 Candidate
                </button>
                <button
                  type="button"
                  className={`role-tab-btn ${effectiveRole === 'institution' ? 'active' : ''}`}
                  onClick={() => switchRole('institution')}
                >
                  🏛️ Institution
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="secondary-action-btn"
                style={{ fontSize: 12.5, padding: '7px 12px' }}
                onClick={() => setAuthModalOpen(true)}
              >
                <Icons.LogIn size={14} />
                <span>
                  {currentUser
                    ? import.meta.env.DEV ? 'Workspace & Demo Roles' : 'Account & Session'
                    : import.meta.env.DEV ? 'Sign In / 1-Click Demo Roles' : 'Sign In / Register'}
                </span>
              </button>
            )}

            <button
              type="button"
              className="theme-toggle-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Icons.Sun size={17} /> : <Icons.Moon size={17} />}
              <span className="theme-mode-label">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setActiveNav('Notifications')}
              title="Notifications"
            >
              <Icons.Bell size={18} />
              {unreadAlertsCount > 0 && <div className="badge-dot" />}
            </button>

            <div
              className="user-profile-badge"
              onClick={() => setAuthModalOpen(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setAuthModalOpen(true)
              }}
              title="Sign in or manage session"
            >
              <div
                className="avatar-circle"
                style={{ background: activeProfile.bg, color: activeProfile.fg }}
              >
                {activeProfile.initials}
              </div>
              <div className="user-info">
                <div className="user-name">{activeProfile.name}</div>
                <div className="user-role">{activeProfile.roleLabel}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="dashboard-content">
          {dataMode === 'live' && !currentUser && (
            <div className="blind-mode-banner" style={{ marginBottom: 16 }}>
              <span>
                <strong>Enterprise Security Active:</strong> API routes enforce JWT authentication and Tenant Row-Level Security (RLS). Browse public openings below or click <strong>{import.meta.env.DEV ? 'Sign In / 1-Click Demo Roles' : 'Sign In / Register'}</strong> to access HR, Institution, Admin, or Candidate portals.
              </span>
              <button
                type="button"
                className="primary-action-btn"
                style={{ padding: '7px 14px', fontSize: 12.5 }}
                onClick={() => setAuthModalOpen(true)}
              >
                <Icons.LogIn size={14} />
                <span>{import.meta.env.DEV ? 'Sign In / Demo Roles' : 'Sign In'}</span>
              </button>
            </div>
          )}

          {effectiveRole === 'hr' && (
            <HRView
              activeNav={activeNav}
              setActiveNav={setActiveNav}
              searchQuery={searchQuery}
              openings={openings}
              candidates={candidates}
              evaluations={evaluations}
              letters={letters}
              sessions={sessions}
              notifications={notifications}
              tenantFilter={tenantFilter}
              setTenantFilter={setTenantFilter}
              onOpenPostJob={() => setPostJobOpen(true)}
              onToggleOpeningStatus={handleToggleOpeningStatus}
              onOpenBlueprint={(job) => setBlueprintOpening(job)}
              onOpenDossier={(cand) => setDossierCandidateId(cand.candidate_id)}
              onQuickStatusChange={handleQuickStatusChange}
              onSaveApplication={handleSaveApplication}
              onBulkSubmitCandidates={handleBulkSaveApplications}
              onSaveEvaluation={handleSaveEvaluation}
              onSaveSession={handleSaveSession}
              onMarkNotificationRead={handleMarkNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              showToast={showToast}
              theme={theme}
              toggleTheme={toggleTheme}
              health={health}
              dataMode={dataMode}
              onRefreshData={() => refreshData()}
              onOpenAuth={() => setAuthModalOpen(true)}
              currentUser={currentUser}
            />
          )}

          {effectiveRole === 'candidate' && (
            <CandidateView
              activeNav={activeNav}
              setActiveNav={setActiveNav}
              searchQuery={searchQuery}
              openings={openings}
              candidates={candidates}
              evaluations={evaluations}
              letters={letters}
              assessments={assessments}
              sessions={sessions}
              notifications={notifications}
              currentUser={currentUser}
              onOpenApplyJob={(job) => setApplyJobTarget(job)}
              onOpenDossier={(cand) => setDossierCandidateId(cand.candidate_id)}
              onSaveApplication={handleSaveApplication}
              onSaveEvaluation={handleSaveEvaluation}
              onSaveAssessment={handleSaveAssessment}
              onSaveSession={handleSaveSession}
              onRefreshData={() => refreshData({ silent: true })}
              onMarkNotificationRead={handleMarkNotificationRead}
              showToast={showToast}
              theme={theme}
              toggleTheme={toggleTheme}
              dataMode={dataMode}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {effectiveRole === 'institution' && (
            <InstitutionView
              activeNav={activeNav}
              setActiveNav={setActiveNav}
              searchQuery={searchQuery}
              openings={openings}
              candidates={candidates}
              evaluations={evaluations}
              letters={letters}
              onCreateOpening={handleCreateOpening}
              onToggleOpeningStatus={handleToggleOpeningStatus}
              onOpenPostJob={() => setPostJobOpen(true)}
              onOpenBlueprint={(job) => setBlueprintOpening(job)}
              onOpenDossier={(cand) => setDossierCandidateId(cand.candidate_id)}
              onQuickStatusChange={handleQuickStatusChange}
              showToast={showToast}
              theme={theme}
              toggleTheme={toggleTheme}
              health={health}
              dataMode={dataMode}
              onRefreshData={() => refreshData()}
              onOpenAuth={() => setAuthModalOpen(true)}
              currentUser={currentUser}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <PostJobModal
        isOpen={postJobOpen}
        onClose={() => setPostJobOpen(false)}
        onSubmit={handleCreateOpening}
        defaultTenant={
          effectiveRole === 'institution'
            ? 'govt_polytechnic'
            : tenantFilter === 'apex_systems'
            ? 'apex_systems'
            : 'govt_polytechnic'
        }
      />

      <ApplyJobModal
        isOpen={Boolean(applyJobTarget)}
        onClose={() => setApplyJobTarget(null)}
        job={applyJobTarget}
        onScoreResume={analyzeResumeAgainstJob}
        onSubmit={handleSaveApplication}
      />

      <CandidateDossierModal
        isOpen={Boolean(dossierCandidate)}
        onClose={() => setDossierCandidateId('')}
        candidate={dossierCandidate}
        candidates={candidates}
        evaluation={dossierEvaluation}
        letter={dossierLetter}
        session={dossierSession}
        job={dossierJob}
        onStatusChange={handleQuickStatusChange}
        onIssueLetter={handleIssueLetter}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        currentUser={currentUser}
        onLoginSuccess={handleLoginSuccess}
        onLogout={handleLogout}
      />

      <InterviewBlueprintModal
        isOpen={Boolean(blueprintOpening)}
        opening={blueprintOpening}
        onClose={() => setBlueprintOpening(null)}
        onSave={handleSaveBlueprint}
      />
    </div>
  )
}
