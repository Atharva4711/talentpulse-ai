import { useMemo, useState } from 'react'
import { BarChart } from '../components/Charts.jsx'
import { Icons } from '../components/Icons.jsx'
import { ReportsCenterPanel } from '../components/Modules.jsx'
import { generateBlueprintDraft } from '../utils/aiGateway.js'
import {
  buildJobLookup,
  buildLookupByCandidate,
  CANDIDATE_STATUS_OPTIONS,
  computeAverageAts,
  computeDonutSegments,
  formatShortDate,
  formatStatusLabel,
  getAvatarStyle,
  getInitials,
  matchesSearch,
  OPENING_STATUS_OPTIONS,
  toArray,
} from './pageUtils.js'
import {
  KpiCard,
  SettingsView,
  StatusDonutCard,
  TenantBadge,
} from './ViewShared.jsx'

const TENANT_ID = 'govt_polytechnic'

const JOB_DONUT_GROUPS = [
  { key: 'active', label: 'Active', color: '#6366f1', match: (j) => j.status === 'active' },
  { key: 'closed', label: 'Closed', color: '#ef4444', match: (j) => j.status === 'closed' },
  { key: 'draft', label: 'Draft', color: '#94a3b8', match: (j) => j.status === 'draft' },
]

const QUICK_DECISION_ACTIONS = [
  { value: 'shortlisted', label: 'Shortlist' },
  { value: 'hired', label: 'Hire' },
  { value: 'rejected', label: 'Reject' },
]

function shortenTitle(title = '') {
  const words = String(title).trim().split(/\s+/).filter(Boolean)
  if (words.length <= 2) return title
  return `${words[0]} ${words[1]}`
}

export function InstitutionView({
  activeNav,
  setActiveNav,
  searchQuery = '',
  openings = [],
  candidates = [],
  evaluations = [],
  letters = [],
  onCreateOpening,
  onToggleOpeningStatus,
  onOpenPostJob,
  onOpenBlueprint,
  onOpenDossier,
  onQuickStatusChange,
  showToast,
  theme,
  toggleTheme,
  health,
  dataMode,
  onRefreshData,
  onOpenAuth,
  currentUser = null,
}) {
  const [jobStatusFilter, setJobStatusFilter] = useState('all')
  const [applicantOpeningFilter, setApplicantOpeningFilter] = useState('all')
  const [applicantStatusFilter, setApplicantStatusFilter] = useState('all')
  const [busyId, setBusyId] = useState('')

  // Inline 'Post Job' form state
  const [title, setTitle] = useState('')
  const [department, setDepartment] = useState('')
  const [salaryRange, setSalaryRange] = useState('')
  const [minExp, setMinExp] = useState('1')
  const [vacancies, setVacancies] = useState('1')
  const [initialStatus, setInitialStatus] = useState('active')
  const [skillsText, setSkillsText] = useState('')
  const [description, setDescription] = useState('')
  const [difficultyLevel, setDifficultyLevel] = useState('intermediate')
  const [subjectsText, setSubjectsText] = useState('')
  const [passCutoffPct, setPassCutoffPct] = useState('80')
  const [formError, setFormError] = useState('')
  const [submittingJob, setSubmittingJob] = useState(false)

  const instOpenings = useMemo(
    () => toArray(openings).filter((o) => o.tenant_id === TENANT_ID),
    [openings]
  )
  const instCandidates = useMemo(
    () => toArray(candidates).filter((c) => c.tenant_id === TENANT_ID),
    [candidates]
  )
  const instEvaluations = useMemo(
    () => toArray(evaluations).filter((e) => e.tenant_id === TENANT_ID),
    [evaluations]
  )
  const instLetters = useMemo(
    () => toArray(letters).filter((l) => l.tenant_id === TENANT_ID),
    [letters]
  )

  const jobLookup = useMemo(() => buildJobLookup(instOpenings), [instOpenings])
  const evalLookup = useMemo(() => buildLookupByCandidate(instEvaluations), [instEvaluations])
  const letterLookup = useMemo(() => buildLookupByCandidate(instLetters), [instLetters])

  const filteredOpenings = useMemo(
    () =>
      instOpenings.filter((job) =>
        matchesSearch(
          searchQuery,
          job.opening_id,
          job.title,
          job.department,
          job.description,
          job.required_skills,
          job.salary_range,
          job.status
        )
      ),
    [instOpenings, searchQuery]
  )

  const filteredCandidates = useMemo(
    () =>
      instCandidates.filter((cand) => {
        const job = jobLookup.get(cand.opening_id)
        return matchesSearch(
          searchQuery,
          cand.candidate_id,
          cand.full_name,
          cand.email,
          cand.phone,
          cand.status,
          cand.interview_token,
          cand.extracted_skills,
          job?.title,
          job?.department
        )
      }),
    [instCandidates, searchQuery, jobLookup]
  )

  const applicantCountByOpening = useMemo(() => {
    const counts = new Map()
    for (const c of instCandidates) {
      if (c.opening_id) {
        counts.set(c.opening_id, (counts.get(c.opening_id) || 0) + 1)
      }
    }
    return counts
  }, [instCandidates])

  const activeDrivesCount = useMemo(
    () => instOpenings.filter((o) => o.status === 'active').length,
    [instOpenings]
  )

  const totalVacancies = useMemo(
    () =>
      instOpenings
        .filter((o) => o.status === 'active')
        .reduce((sum, o) => sum + (Number(o.vacancies) || 1), 0),
    [instOpenings]
  )

  const selectedHiredCount = useMemo(
    () => instCandidates.filter((c) => c.status === 'shortlisted' || c.status === 'hired').length,
    [instCandidates]
  )

  const jobsDonut = useMemo(
    () => computeDonutSegments(instOpenings, JOB_DONUT_GROUPS),
    [instOpenings]
  )

  const barData = useMemo(
    () =>
      instOpenings.map((job) => {
        const apps = instCandidates.filter((c) => c.opening_id === job.opening_id)
        const shortlisted = apps.filter(
          (c) => c.status === 'shortlisted' || c.status === 'hired' || c.status === 'evaluated'
        ).length
        return {
          label: shortenTitle(job.title || job.opening_id),
          total: apps.length,
          shortlisted,
        }
      }),
    [instOpenings, instCandidates]
  )

  const parsedSkills = useMemo(
    () =>
      Array.from(
        new Set(
          skillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ),
    [skillsText]
  )

  const scheduledCandidates = useMemo(
    () =>
      filteredCandidates.filter(
        (c) =>
          c.status === 'interview_scheduled' ||
          c.status === 'evaluated' ||
          c.status === 'shortlisted' ||
          c.status === 'hired' ||
          Boolean(c.interview_token)
      ),
    [filteredCandidates]
  )

  const handleToggleOpening = async (openingId, nextStatus) => {
    if (!openingId || !nextStatus || !onToggleOpeningStatus) return
    try {
      setBusyId(openingId)
      await onToggleOpeningStatus(openingId, nextStatus)
    } finally {
      setBusyId('')
    }
  }

  const handleCandidateDecision = async (candidateId, nextStatus) => {
    if (!candidateId || !nextStatus || !onQuickStatusChange) return
    try {
      setBusyId(candidateId)
      await onQuickStatusChange(candidateId, nextStatus)
    } finally {
      setBusyId('')
    }
  }

  const handleInlineCreateSubmit = async (e) => {
    e.preventDefault()
    if (!title.trim() || !department.trim() || !description.trim()) {
      setFormError('Please provide Job Title, Department, and Role Description.')
      return
    }
    if (parsedSkills.length === 0) {
      setFormError('Enter at least one required skill (comma-separated).')
      return
    }

    const chosenSubjects = subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name, weight: 25 }))
    const blueprint = generateBlueprintDraft({
      title: title.trim(),
      department: department.trim(),
      required_skills: parsedSkills,
      subjects: chosenSubjects,
      difficulty_level: difficultyLevel,
      source_mode: 'hybrid',
      strictness: 'balanced',
      pass_cutoff_pct: Number(passCutoffPct) || 80,
      min_integrity_pct: 80,
    })

    const payload = {
      opening_id: `JOB-POLY-${String(Date.now()).slice(-4)}`,
      tenant_id: TENANT_ID,
      title: title.trim(),
      department: department.trim(),
      description: description.trim(),
      required_skills: parsedSkills,
      min_experience_years: Math.max(0, Number(minExp) || 0),
      vacancies: Math.max(1, Number(vacancies) || 1),
      salary_range: salaryRange.trim() || 'Pay Matrix Level 10 / Institutional Scale',
      status: initialStatus,
      interview_blueprint: blueprint,
    }

    try {
      setSubmittingJob(true)
      setFormError('')
      await onCreateOpening?.(payload)
      setTitle('')
      setDepartment('')
      setSalaryRange('')
      setMinExp('1')
      setVacancies('1')
      setInitialStatus('active')
      setSkillsText('')
      setDescription('')
      setActiveNav?.('Manage Jobs')
    } catch (err) {
      setFormError(err?.message || 'Unable to publish institutional opening.')
    } finally {
      setSubmittingJob(false)
    }
  }

  if (activeNav === 'Post Job') {
    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>Post Institutional Drive</h1>
              <TenantBadge tenantId={TENANT_ID} />
            </div>
            <p>Create a Government Polytechnic (PCET Pune) job opening directly in MongoDB Atlas.</p>
          </div>
          <button
            type="button"
            className="secondary-action-btn"
            onClick={() => setActiveNav?.('Manage Jobs')}
          >
            <Icons.Briefcase size={15} />
            <span>Manage Jobs</span>
          </button>
        </div>

        <div className="content-card">
          <form className="form-grid" onSubmit={handleInlineCreateSubmit}>
            {formError && <div className="form-error form-field--full">{formError}</div>}

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-title">Job Title *</label>
              <input
                id="inst-job-title"
                className="form-input"
                type="text"
                placeholder="e.g., Assistant Lecturer in Computer Engineering"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-dept">Department *</label>
              <input
                id="inst-job-dept"
                className="form-input"
                type="text"
                placeholder="e.g., Information Technology"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-salary">Pay Matrix / Compensation</label>
              <input
                id="inst-job-salary"
                className="form-input"
                type="text"
                placeholder="e.g., ₹56,100 - ₹1,77,500 (Level 10)"
                value={salaryRange}
                onChange={(e) => setSalaryRange(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-status">Initial Status</label>
              <select
                id="inst-job-status"
                className="form-select"
                value={initialStatus}
                onChange={(e) => setInitialStatus(e.target.value)}
              >
                <option value="active">Active (Published)</option>
                <option value="draft">Draft (Internal Review)</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-exp">Min. Experience (Years)</label>
              <input
                id="inst-job-exp"
                className="form-input"
                type="number"
                min="0"
                max="30"
                value={minExp}
                onChange={(e) => setMinExp(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-vac">Vacancies</label>
              <input
                id="inst-job-vac"
                className="form-input"
                type="number"
                min="1"
                max="100"
                value={vacancies}
                onChange={(e) => setVacancies(e.target.value)}
              />
            </div>

            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="inst-job-skills">
                <span>Required Skills (comma-separated) *</span>
                <span className="form-hint">{parsedSkills.length} skill(s)</span>
              </label>
              <input
                id="inst-job-skills"
                className="form-input"
                type="text"
                placeholder="Python, Database Management, Data Structures, Linux"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
              />
              {parsedSkills.length > 0 && (
                <div className="tag-list">
                  {parsedSkills.map((skill) => (
                    <span key={skill} className="tag-matched">
                      {skill}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="inst-job-desc">Role Description *</label>
              <textarea
                id="inst-job-desc"
                className="form-textarea"
                placeholder="Outline academic teaching responsibilities, laboratory management, or campus software engineering expectations..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-diff">Interview Difficulty Level</label>
              <select id="inst-job-diff" className="form-select" value={difficultyLevel} onChange={(e) => setDifficultyLevel(e.target.value)}>
                <option value="foundation">Foundation (Junior / Entry)</option>
                <option value="intermediate">Intermediate (Standard Faculty / Tech)</option>
                <option value="senior_hard">Senior-Hard (Architecture & Rigor)</option>
                <option value="adaptive_ladder">Adaptive Ladder (Dynamic)</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="inst-job-cut">Auto-Shortlist Cutoff %</label>
              <input
                id="inst-job-cut"
                className="form-input"
                type="number"
                min="40"
                max="98"
                value={passCutoffPct}
                onChange={(e) => setPassCutoffPct(e.target.value)}
              />
            </div>

            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="inst-job-sub">Subjects & Evaluation Topics (Auto-Generates Model Answers)</label>
              <input
                id="inst-job-sub"
                className="form-input"
                type="text"
                placeholder="e.g., Database Management (DBMS), Data Structures, Pedagogy & OBE"
                value={subjectsText}
                onChange={(e) => setSubjectsText(e.target.value)}
              />
            </div>

            <div className="form-field form-field--full" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="secondary-action-btn"
                onClick={() => setActiveNav?.('Dashboard')}
                disabled={submittingJob}
              >
                Cancel
              </button>
              <button type="submit" className="primary-action-btn" disabled={submittingJob}>
                <Icons.Plus size={15} />
                <span>{submittingJob ? 'Publishing Drive...' : 'Publish Institutional Opening'}</span>
              </button>
            </div>
          </form>
        </div>
      </>
    )
  }

  if (activeNav === 'Manage Jobs') {
    const visibleJobs =
      jobStatusFilter === 'all'
        ? filteredOpenings
        : filteredOpenings.filter((j) => j.status === jobStatusFilter)

    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>Manage Institutional Openings</h1>
              <TenantBadge tenantId={TENANT_ID} />
            </div>
            <p>Toggle active, closed, or draft states across PCET Pune / Government Polytechnic drives.</p>
          </div>
          <button type="button" className="primary-action-btn" onClick={() => onOpenPostJob?.()}>
            <Icons.Plus size={15} />
            <span>Post New Job</span>
          </button>
        </div>

        <div className="filter-bar">
          <div className="filter-pills-group">
            {['all', ...OPENING_STATUS_OPTIONS].map((status) => {
              const count =
                status === 'all'
                  ? filteredOpenings.length
                  : filteredOpenings.filter((j) => j.status === status).length
              return (
                <button
                  key={status}
                  type="button"
                  className={`filter-pill ${jobStatusFilter === status ? 'active' : ''}`}
                  onClick={() => setJobStatusFilter(status)}
                >
                  <span>{formatStatusLabel(status)}</span>
                  <span className="filter-count-badge">{count}</span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            className="secondary-action-btn"
            style={{ padding: '6px 12px', fontSize: 12 }}
            onClick={() => setActiveNav?.('Post Job')}
          >
            <Icons.Plus size={14} />
            <span>Inline Post Form</span>
          </button>
        </div>

        <div className="content-card">
          {visibleJobs.length === 0 ? (
            <div className="empty-state-box">
              <Icons.Briefcase size={24} />
              <strong>No Institutional Openings Found</strong>
              <span>Publish a new faculty or campus technical role to start collecting applications.</span>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Opening</th>
                    <th>Department & Skills</th>
                    <th>Vacancies</th>
                    <th>Applicants</th>
                    <th>Status</th>
                    <th>Toggle State</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleJobs.map((job) => {
                    const count = applicantCountByOpening.get(job.opening_id) || 0
                    return (
                      <tr key={job.opening_id}>
                        <td>
                          <div className="c-name">{job.title}</div>
                          <div className="c-role">
                            {job.opening_id} · {job.salary_range}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>{job.department}</div>
                          <div className="tag-list">
                            {toArray(job.required_skills)
                              .slice(0, 4)
                              .map((sk) => (
                                <span key={sk} className="skill-tag">
                                  {sk}
                                </span>
                              ))}
                          </div>
                        </td>
                        <td style={{ fontWeight: 700 }}>{job.vacancies || 1}</td>
                        <td>
                          <button
                            type="button"
                            className="card-action-link"
                            onClick={() => {
                              setApplicantOpeningFilter(job.opening_id)
                              setActiveNav?.('Applicants')
                            }}
                          >
                            {count} applicant(s)
                          </button>
                        </td>
                        <td>
                          <span className={`status-badge ${job.status || 'active'}`}>
                            {formatStatusLabel(job.status || 'active')}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div className="status-actions-row">
                              {OPENING_STATUS_OPTIONS.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  className={`status-action-pill ${st} ${job.status === st ? 'active' : ''}`}
                                  disabled={busyId === job.opening_id || job.status === st}
                                  onClick={() => handleToggleOpening(job.opening_id, st)}
                                >
                                  {job.status === st && <Icons.Check size={12} />}
                                  <span>{st}</span>
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              className="secondary-action-btn"
                              style={{ padding: '4px 10px', fontSize: 11.5, alignSelf: 'flex-start' }}
                              onClick={() => onOpenBlueprint?.(job)}
                            >
                              <Icons.Sparkles size={12} />
                              <span>Criteria & Baselines ({job.interview_blueprint?.question_bank?.length || 0} Qs)</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    )
  }

  if (activeNav === 'Applicants') {
    const visibleApplicants = filteredCandidates.filter((c) => {
      if (applicantOpeningFilter !== 'all' && c.opening_id !== applicantOpeningFilter) return false
      if (applicantStatusFilter !== 'all' && c.status !== applicantStatusFilter) return false
      return true
    })

    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>Institutional Applicants</h1>
              <TenantBadge tenantId={TENANT_ID} />
            </div>
            <p>Review ATS matches, shortlist or hire candidates, and issue official Appointment Orders.</p>
          </div>
          <button type="button" className="primary-action-btn" onClick={() => onOpenPostJob?.()}>
            <Icons.Plus size={15} />
            <span>Post New Job</span>
          </button>
        </div>

        <div className="filter-bar">
          <div className="filter-pills-group">
            {['all', ...CANDIDATE_STATUS_OPTIONS].map((status) => {
              const count = filteredCandidates.filter((c) => {
                if (applicantOpeningFilter !== 'all' && c.opening_id !== applicantOpeningFilter) {
                  return false
                }
                return status === 'all' ? true : c.status === status
              }).length
              return (
                <button
                  key={status}
                  type="button"
                  className={`filter-pill ${applicantStatusFilter === status ? 'active' : ''}`}
                  onClick={() => setApplicantStatusFilter(status)}
                >
                  <span>{formatStatusLabel(status)}</span>
                  <span className="filter-count-badge">{count}</span>
                </button>
              )
            })}
          </div>

          <select
            className="select-filter-sm"
            aria-label="Filter applicants by opening"
            value={applicantOpeningFilter}
            onChange={(e) => setApplicantOpeningFilter(e.target.value)}
          >
            <option value="all">All Institutional Jobs</option>
            {instOpenings.map((job) => (
              <option key={job.opening_id} value={job.opening_id}>
                {job.title}
              </option>
            ))}
          </select>
        </div>

        <div className="content-card">
          {visibleApplicants.length === 0 ? (
            <div className="empty-state-box">
              <Icons.Users size={24} />
              <strong>No Applicants Match Selected Filters</strong>
              <span>Clear the opening or status filter to view all institutional applicants.</span>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Applicant</th>
                    <th>Applied Drive</th>
                    <th>ATS Match</th>
                    <th>Status</th>
                    <th>Quick Decision</th>
                    <th>Dossier & Order</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleApplicants.map((cand) => {
                    const job = jobLookup.get(cand.opening_id)
                    const hasLetter = letterLookup.has(cand.candidate_id)
                    const avatar = getAvatarStyle(cand.candidate_id || cand.full_name)
                    return (
                      <tr
                        key={cand.candidate_id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onOpenDossier?.(cand)}
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div
                              className="avatar-circle"
                              style={{ ...avatar, width: 32, height: 32, fontSize: 11.5 }}
                            >
                              {getInitials(cand.full_name)}
                            </div>
                            <div>
                              <div className="c-name">{cand.full_name}</div>
                              <div className="c-role">
                                {cand.candidate_id} · {cand.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                            {job?.title || cand.opening_id}
                          </div>
                          <div className="c-role">{job?.department || 'Academic / Technical'}</div>
                        </td>
                        <td>
                          <span className="match-score-badge">
                            {Math.round(Number(cand.ats_score) || 0)}%
                          </span>
                        </td>
                        <td>
                          <span className={`status-badge ${cand.status || 'applied'}`}>
                            {formatStatusLabel(cand.status || 'applied')}
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="status-actions-row">
                            {QUICK_DECISION_ACTIONS.map((act) => (
                              <button
                                key={act.value}
                                type="button"
                                className={`status-action-pill ${act.value} ${cand.status === act.value ? 'active' : ''}`}
                                disabled={busyId === cand.candidate_id || cand.status === act.value}
                                onClick={() => handleCandidateDecision(cand.candidate_id, act.value)}
                              >
                                {act.label}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="primary-action-btn"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                            onClick={() => onOpenDossier?.(cand)}
                          >
                            <Icons.Award size={13} />
                            <span>{hasLetter ? 'View Order' : 'Dossier / Issue'}</span>
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    )
  }

  if (activeNav === 'Interview Schedule') {
    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>Campus Interview Schedule</h1>
              <TenantBadge tenantId={TENANT_ID} />
            </div>
            <p>Scheduled and evaluated Government Polytechnic candidates with active interview tokens.</p>
          </div>
          <button
            type="button"
            className="secondary-action-btn"
            onClick={() => setActiveNav?.('Applicants')}
          >
            <Icons.Users size={15} />
            <span>All Applicants</span>
          </button>
        </div>

        {scheduledCandidates.length === 0 ? (
          <div className="empty-state-box">
            <Icons.Calendar size={24} />
            <strong>No Scheduled Campus Interviews</strong>
            <span>Shortlist or schedule institutional applicants to view their interview tokens here.</span>
          </div>
        ) : (
          <div className="dossier-grid-2">
            {scheduledCandidates.map((cand) => {
              const job = jobLookup.get(cand.opening_id)
              const ev = evalLookup.get(cand.candidate_id)
              const avatar = getAvatarStyle(cand.candidate_id || cand.full_name)
              return (
                <div key={cand.candidate_id} className="content-card" style={{ gap: 14 }}>
                  <div className="card-header-row" style={{ marginBottom: 0 }}>
                    <div className="candidate-mini-info">
                      <div className="avatar-circle" style={avatar}>
                        {getInitials(cand.full_name)}
                      </div>
                      <div>
                        <div className="c-name">{cand.full_name}</div>
                        <div className="c-role">{job?.title || cand.opening_id}</div>
                      </div>
                    </div>
                    <span className={`status-badge ${cand.status || 'interview_scheduled'}`}>
                      {formatStatusLabel(cand.status || 'interview_scheduled')}
                    </span>
                  </div>

                  <div className="telemetry-grid">
                    <div className="telemetry-card">
                      <span className="telemetry-label">Interview Token</span>
                      <span className="telemetry-value" style={{ fontSize: 13 }}>
                        {cand.interview_token || 'Pending'}
                      </span>
                    </div>
                    <div className="telemetry-card">
                      <span className="telemetry-label">ATS Score</span>
                      <span className="telemetry-value">
                        {Math.round(Number(cand.ats_score) || 0)}%
                      </span>
                    </div>
                    <div className="telemetry-card">
                      <span className="telemetry-label">AI Evaluation</span>
                      <span className="telemetry-value">
                        {ev ? `${Math.round(Number(ev.composite_score) || 0)}%` : 'Pending'}
                      </span>
                    </div>
                  </div>

                  <div className="card-header-row" style={{ marginBottom: 0 }}>
                    <span className="form-hint">{cand.email}</span>
                    <button
                      type="button"
                      className="primary-action-btn"
                      style={{ padding: '7px 14px', fontSize: 12.5 }}
                      onClick={() => onOpenDossier?.(cand)}
                    >
                      <Icons.Eye size={14} />
                      <span>Open Dossier</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </>
    )
  }

  if (activeNav === 'Reports') {
    return (
      <ReportsCenterPanel
        candidates={instCandidates}
        openings={instOpenings}
        evaluations={instEvaluations}
        letters={instLetters}
        onOpenDossier={onOpenDossier}
        showToast={showToast}
      />
    )
  }

  if (activeNav === 'Institution Profile') {
    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>Institution Profile</h1>
              <TenantBadge tenantId={TENANT_ID} />
            </div>
            <p>Institutional tenant registry, signatory authority, and live recruitment drive metrics.</p>
          </div>
          <button type="button" className="primary-action-btn" onClick={() => setActiveNav?.('Post Job')}>
            <Icons.Plus size={15} />
            <span>Post New Drive</span>
          </button>
        </div>

        <div className="content-card" style={{ gap: 18 }}>
          <div className="dossier-hero-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="avatar-circle" style={{ width: 48, height: 48, fontSize: 15 }}>
                PC
              </div>
              <div>
                <div className="modal-title" style={{ fontSize: 17 }}>
                  Government Polytechnic Institute / PCET Pune
                </div>
                <div className="c-role">
                  Tenant ID: <strong>govt_polytechnic</strong> · Maharashtra State Technical Education Board
                </div>
              </div>
            </div>
            <span className={`status-badge ${dataMode === 'live' ? 'active' : 'screening'}`}>
              {dataMode === 'live' ? 'Atlas Verified Tenant' : 'Local Fallback Active'}
            </span>
          </div>

          <div className="kpi-grid">
            <KpiCard icon={Icons.Briefcase} tone="blue" label="Active Drives" value={activeDrivesCount} />
            <KpiCard icon={Icons.Users} tone="purple" label="Total Vacancies" value={totalVacancies} />
            <KpiCard
              icon={Icons.FileText}
              tone="cyan"
              label="Avg Candidate ATS"
              value={`${computeAverageAts(instCandidates)}%`}
            />
            <KpiCard
              icon={Icons.Award}
              tone="amber"
              label="Appointment Orders"
              value={instLetters.length}
            />
          </div>

          <div className="dossier-grid-2">
            <div className="star-card">
              <span className="star-card-label">Authorized Signatory & Seal</span>
              <p className="star-card-text">
                <strong>Office of the Principal, Government Polytechnic Institute</strong>
                <br />
                Lead Administrator: Dr. V. K. Patil (Principal & Head HR)
                <br />
                Contact: principal@govtpoly.ac.in
              </p>
            </div>
            <div className="star-card">
              <span className="star-card-label">Appointment Order Standard</span>
              <p className="star-card-text">
                Document Format: Official Appointment Order (Academic & Campus ERP)
                <br />
                Default Pay Matrix: Level 10 (₹56,100 – ₹1,77,500) & Consolidated Campus Scales
                <br />
                Evaluations Recorded: {instEvaluations.length}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="secondary-action-btn"
              onClick={() => setActiveNav?.('Reports')}
            >
              <Icons.BarChart size={15} />
              <span>View Drive Reports</span>
            </button>
            <button
              type="button"
              className="primary-action-btn"
              onClick={() => setActiveNav?.('Manage Jobs')}
            >
              <Icons.Briefcase size={15} />
              <span>Manage Drives</span>
            </button>
          </div>
        </div>
      </>
    )
  }

  if (activeNav === 'Settings') {
    return (
      <SettingsView
        title="Institution Workspace Settings"
        subtitle="Manage Government Polytechnic theme preferences, Atlas sync, and principal account session."
        theme={theme}
        toggleTheme={toggleTheme}
        health={health}
        dataMode={dataMode}
        onRefreshData={onRefreshData}
        onOpenAuth={onOpenAuth}
        currentUser={currentUser}
        scopeBadge={<TenantBadge tenantId={TENANT_ID} />}
      />
    )
  }

  // Default: 'Dashboard'
  return (
    <>
      <div className="content-header">
        <div className="page-titles">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1>Welcome, PCET Pune!</h1>
            <TenantBadge tenantId={TENANT_ID} />
          </div>
          <p>
            Government Polytechnic recruitment overview — track drives, screen faculty applicants, and issue Appointment Orders.
          </p>
        </div>

        <button type="button" className="primary-action-btn" onClick={() => onOpenPostJob?.()}>
          <Icons.Plus size={15} />
          <span>Post New Job</span>
        </button>
      </div>

      <div className="kpi-grid">
        <KpiCard
          icon={Icons.Briefcase}
          tone="blue"
          label="Total Jobs"
          value={instOpenings.length}
          trend={`${totalVacancies} vacancies`}
        />
        <KpiCard
          icon={Icons.Users}
          tone="purple"
          label="Total Applicants"
          value={instCandidates.length}
          trend={`${instEvaluations.length} evaluated`}
        />
        <KpiCard
          icon={Icons.FileText}
          tone="cyan"
          label="Active Drives"
          value={activeDrivesCount}
        />
        <KpiCard
          icon={Icons.Trophy}
          tone="amber"
          label="Selected / Hired"
          value={selectedHiredCount}
          trend={`${instLetters.length} orders`}
        />
      </div>

      <div className="grid-institution-middle">
        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Applicants Overview</span>
            <span className="form-hint">Per institutional opening</span>
          </div>
          <BarChart
            data={barData}
            series={[
              { key: 'total', label: 'Total Applicants', color: '#cbd5e1' },
              { key: 'shortlisted', label: 'Shortlisted / Eval / Hired', color: '#6366f1' },
            ]}
            height={155}
          />
        </div>

        <StatusDonutCard
          title="Jobs by Status"
          total={jobsDonut.total}
          totalLabel="Drives"
          segments={jobsDonut.segments}
        />
      </div>

      <div className="grid-institution-bottom">
        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Recent Job Postings</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('Manage Jobs')}
            >
              View All
            </button>
          </div>

          {filteredOpenings.length === 0 ? (
            <div className="empty-state-box">
              <span>No institutional openings match the current search.</span>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Job Title</th>
                    <th>Applicants</th>
                    <th>Status</th>
                    <th>Posted On</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOpenings.slice(0, 5).map((job) => (
                    <tr
                      key={job.opening_id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setApplicantOpeningFilter(job.opening_id)
                        setActiveNav?.('Applicants')
                      }}
                    >
                      <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>{job.title}</td>
                      <td style={{ fontWeight: 600 }}>
                        {applicantCountByOpening.get(job.opening_id) || 0}
                      </td>
                      <td>
                        <span className={`status-badge ${job.status || 'active'}`}>
                          {formatStatusLabel(job.status || 'active')}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {formatShortDate(job.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Recent Applicants</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('Applicants')}
            >
              View All
            </button>
          </div>

          {filteredCandidates.length === 0 ? (
            <div className="empty-state-box">
              <span>No institutional applicants match the current search.</span>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Job Title</th>
                    <th>ATS</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCandidates.slice(0, 5).map((cand) => {
                    const job = jobLookup.get(cand.opening_id)
                    return (
                      <tr
                        key={cand.candidate_id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onOpenDossier?.(cand)}
                      >
                        <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                          {cand.full_name}
                        </td>
                        <td style={{ fontWeight: 600 }}>{job?.title || cand.opening_id}</td>
                        <td>
                          <span className="match-score-badge">
                            {Math.round(Number(cand.ats_score) || 0)}%
                          </span>
                        </td>
                        <td>
                          <span className={`status-badge ${cand.status || 'applied'}`}>
                            {formatStatusLabel(cand.status || 'applied')}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
