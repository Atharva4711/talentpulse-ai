import { useMemo, useState } from 'react'
import { BarChart } from '../components/Charts.jsx'
import { Icons } from '../components/Icons.jsx'
import {
  AtsScannerPanel,
  InterviewStudioPanel,
  ReportsCenterPanel,
} from '../components/Modules.jsx'
import {
  buildActivityItems,
  buildJobLookup,
  buildLookupByCandidate,
  CANDIDATE_STATUS_OPTIONS,
  computeAverageAts,
  computeDonutSegments,
  formatShortDate,
  formatStatusLabel,
  getAvatarStyle,
  getInitials,
  getTenantShort,
  matchesSearch,
  OPENING_STATUS_OPTIONS,
  toArray,
} from './pageUtils.js'
import {
  ActivityFeedList,
  KpiCard,
  NotificationsView,
  SettingsView,
  StatusDonutCard,
  TenantBadge,
} from './ViewShared.jsx'

const TENANT_FILTERS = [
  { id: 'all', label: 'All Tenants' },
  { id: 'apex_systems', label: 'Apex Systems' },
  { id: 'govt_polytechnic', label: 'Govt Polytechnic' },
]

const DONUT_GROUPS = [
  {
    key: 'new',
    label: 'Applied & Screening',
    color: '#6366f1',
    match: (c) => c.status === 'applied' || c.status === 'screening',
  },
  {
    key: 'interview',
    label: 'Scheduled & Eval',
    color: '#06b6d4',
    match: (c) => c.status === 'interview_scheduled' || c.status === 'evaluated',
  },
  {
    key: 'shortlisted',
    label: 'Shortlisted',
    color: '#8b5cf6',
    match: (c) => c.status === 'shortlisted',
  },
  {
    key: 'hired',
    label: 'Hired',
    color: '#10b981',
    match: (c) => c.status === 'hired',
  },
  {
    key: 'rejected',
    label: 'Rejected',
    color: '#ef4444',
    match: (c) => c.status === 'rejected',
  },
]

const FUNNEL_STAGES = [
  { label: 'Applied', match: (c) => c.status === 'applied' || c.status === 'screening' },
  { label: 'Scheduled', match: (c) => c.status === 'interview_scheduled' },
  { label: 'Evaluated', match: (c) => c.status === 'evaluated' },
  { label: 'Shortlisted', match: (c) => c.status === 'shortlisted' },
  { label: 'Hired', match: (c) => c.status === 'hired' },
]

export function HRView({
  activeNav,
  setActiveNav,
  searchQuery = '',
  openings = [],
  candidates = [],
  evaluations = [],
  letters = [],
  sessions = [],
  notifications = [],
  tenantFilter = 'all',
  setTenantFilter,
  onOpenPostJob,
  onToggleOpeningStatus,
  onOpenBlueprint,
  onOpenDossier,
  onQuickStatusChange,
  onSaveApplication,
  onBulkSubmitCandidates,
  onSaveEvaluation,
  onSaveSession,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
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
  const [candStatusFilter, setCandStatusFilter] = useState('all')
  const [chartMode, setChartMode] = useState('funnel')
  const [busyId, setBusyId] = useState('')

  const safeOpenings = toArray(openings)
  const safeCandidates = toArray(candidates)
  const safeEvaluations = toArray(evaluations)
  const safeLetters = toArray(letters)

  const jobLookup = useMemo(() => buildJobLookup(safeOpenings), [safeOpenings])
  const evalLookup = useMemo(() => buildLookupByCandidate(safeEvaluations), [safeEvaluations])
  const letterLookup = useMemo(() => buildLookupByCandidate(safeLetters), [safeLetters])

  const tenantOpenings = useMemo(
    () => (tenantFilter === 'all' ? safeOpenings : safeOpenings.filter((o) => o.tenant_id === tenantFilter)),
    [safeOpenings, tenantFilter]
  )

  const tenantCandidates = useMemo(
    () => (tenantFilter === 'all' ? safeCandidates : safeCandidates.filter((c) => c.tenant_id === tenantFilter)),
    [safeCandidates, tenantFilter]
  )

  const tenantEvaluations = useMemo(
    () => (tenantFilter === 'all' ? safeEvaluations : safeEvaluations.filter((e) => e.tenant_id === tenantFilter)),
    [safeEvaluations, tenantFilter]
  )

  const tenantLetters = useMemo(
    () => (tenantFilter === 'all' ? safeLetters : safeLetters.filter((l) => l.tenant_id === tenantFilter)),
    [safeLetters, tenantFilter]
  )

  const filteredOpenings = useMemo(
    () =>
      tenantOpenings.filter((job) =>
        matchesSearch(
          searchQuery,
          job.opening_id,
          job.title,
          job.department,
          job.tenant_id,
          job.description,
          job.required_skills,
          job.salary_range,
          job.status
        )
      ),
    [tenantOpenings, searchQuery]
  )

  const filteredCandidates = useMemo(
    () =>
      tenantCandidates.filter((cand) => {
        const job = jobLookup.get(cand.opening_id)
        return matchesSearch(
          searchQuery,
          cand.candidate_id,
          cand.full_name,
          cand.email,
          cand.phone,
          cand.status,
          cand.interview_token,
          cand.tenant_id,
          cand.extracted_skills,
          job?.title,
          job?.department
        )
      }),
    [tenantCandidates, searchQuery, jobLookup]
  )

  const filteredEvaluations = useMemo(() => {
    const visibleCandIds = new Set(filteredCandidates.map((c) => c.candidate_id))
    return tenantEvaluations.filter((ev) => visibleCandIds.has(ev.candidate_id))
  }, [tenantEvaluations, filteredCandidates])

  const filteredLetters = useMemo(() => {
    const visibleCandIds = new Set(filteredCandidates.map((c) => c.candidate_id))
    return tenantLetters.filter((ltr) => visibleCandIds.has(ltr.candidate_id))
  }, [tenantLetters, filteredCandidates])

  const applicantCountByOpening = useMemo(() => {
    const counts = new Map()
    for (const cand of safeCandidates) {
      if (cand.opening_id) {
        counts.set(cand.opening_id, (counts.get(cand.opening_id) || 0) + 1)
      }
    }
    return counts
  }, [safeCandidates])

  const activeJobsCount = useMemo(
    () => filteredOpenings.filter((o) => o.status === 'active').length,
    [filteredOpenings]
  )

  const totalVacancies = useMemo(
    () =>
      filteredOpenings
        .filter((o) => o.status === 'active')
        .reduce((sum, o) => sum + (Number(o.vacancies) || 1), 0),
    [filteredOpenings]
  )

  const avgAts = useMemo(() => computeAverageAts(filteredCandidates), [filteredCandidates])

  const shortlistedHiredCount = useMemo(
    () =>
      filteredCandidates.filter((c) => c.status === 'shortlisted' || c.status === 'hired').length,
    [filteredCandidates]
  )

  const hiredCount = useMemo(
    () => filteredCandidates.filter((c) => c.status === 'hired').length,
    [filteredCandidates]
  )

  const statusDonut = useMemo(() => {
    const groupsToUse = filteredCandidates.some((c) => c.status === 'rejected')
      ? DONUT_GROUPS
      : DONUT_GROUPS.filter((g) => g.key !== 'rejected')
    return computeDonutSegments(filteredCandidates, groupsToUse)
  }, [filteredCandidates])

  const barChartConfig = useMemo(() => {
    if (chartMode === 'tenant') {
      const tenants = [
        { id: 'apex_systems', label: 'Apex Systems' },
        { id: 'govt_polytechnic', label: 'Govt Poly' },
      ]
      return {
        data: tenants.map((t) => ({
          label: t.label,
          openings: safeOpenings.filter((o) => o.tenant_id === t.id).length,
          candidates: safeCandidates.filter((c) => c.tenant_id === t.id).length,
          evaluated: safeEvaluations.filter((e) => e.tenant_id === t.id).length,
          letters: safeLetters.filter((l) => l.tenant_id === t.id).length,
        })),
        series: [
          { key: 'openings', label: 'Jobs', color: '#94a3b8' },
          { key: 'candidates', label: 'Candidates', color: '#6366f1' },
          { key: 'evaluated', label: 'Evaluated', color: '#06b6d4' },
          { key: 'letters', label: 'Letters', color: '#10b981' },
        ],
      }
    }

    if (tenantFilter === 'all') {
      return {
        data: FUNNEL_STAGES.map((stage) => ({
          label: stage.label,
          apex: filteredCandidates.filter((c) => c.tenant_id === 'apex_systems' && stage.match(c)).length,
          poly: filteredCandidates.filter((c) => c.tenant_id === 'govt_polytechnic' && stage.match(c)).length,
        })),
        series: [
          { key: 'apex', label: 'Apex Systems', color: '#6366f1' },
          { key: 'poly', label: 'Govt Polytechnic', color: '#06b6d4' },
        ],
      }
    }

    return {
      data: FUNNEL_STAGES.map((stage) => {
        const subset = filteredCandidates.filter((c) => stage.match(c))
        return {
          label: stage.label,
          total: subset.length,
          highAts: subset.filter((c) => (Number(c.ats_score) || 0) >= 85).length,
        }
      }),
      series: [
        { key: 'total', label: 'Candidates', color: '#6366f1' },
        { key: 'highAts', label: 'ATS ≥ 85%', color: '#10b981' },
      ],
    }
  }, [chartMode, tenantFilter, filteredCandidates, safeOpenings, safeCandidates, safeEvaluations, safeLetters])

  const interviewQueue = useMemo(() => {
    const priority = {
      interview_scheduled: 0,
      evaluated: 1,
      shortlisted: 2,
      hired: 3,
      screening: 4,
      applied: 5,
      rejected: 6,
    }
    return filteredCandidates
      .filter(
        (c) =>
          c.status === 'interview_scheduled' ||
          c.status === 'evaluated' ||
          c.status === 'shortlisted' ||
          Boolean(c.interview_token)
      )
      .slice()
      .sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9))
  }, [filteredCandidates])

  const activityItems = useMemo(
    () =>
      buildActivityItems({
        candidates: filteredCandidates,
        evaluations: filteredEvaluations,
        letters: filteredLetters,
        openings: filteredOpenings,
        jobLookup,
      }),
    [filteredCandidates, filteredEvaluations, filteredLetters, filteredOpenings, jobLookup]
  )

  const handleCandidateStatusChange = async (candidateId, nextStatus) => {
    if (!candidateId || !nextStatus || !onQuickStatusChange) return
    try {
      setBusyId(candidateId)
      await onQuickStatusChange(candidateId, nextStatus)
    } finally {
      setBusyId('')
    }
  }

  const handleOpeningStatusChange = async (openingId, nextStatus) => {
    if (!openingId || !nextStatus || !onToggleOpeningStatus) return
    try {
      setBusyId(openingId)
      await onToggleOpeningStatus(openingId, nextStatus)
    } finally {
      setBusyId('')
    }
  }

  const renderTenantPills = () => (
    <div className="filter-pills-group" role="group" aria-label="Tenant Filter">
      {TENANT_FILTERS.map((item) => {
        const count =
          item.id === 'all'
            ? safeCandidates.length
            : safeCandidates.filter((c) => c.tenant_id === item.id).length
        return (
          <button
            key={item.id}
            type="button"
            className={`filter-pill ${tenantFilter === item.id ? 'active' : ''}`}
            onClick={() => setTenantFilter?.(item.id)}
          >
            <span>{item.label}</span>
            <span className="filter-count-badge">{count}</span>
          </button>
        )
      })}
    </div>
  )

  if (activeNav === 'Jobs') {
    const visibleJobs =
      jobStatusFilter === 'all'
        ? filteredOpenings
        : filteredOpenings.filter((job) => job.status === jobStatusFilter)

    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <h1>Job Openings</h1>
            <p>Manage multi-tenant requisitions, skill requirements, and live hiring status.</p>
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
          {renderTenantPills()}
        </div>

        {visibleJobs.length === 0 ? (
          <div className="empty-state-box">
            <Icons.Briefcase size={24} />
            <strong>No Job Openings Match Current Filters</strong>
            <span>Adjust your status, tenant, or search filter, or publish a new role.</span>
          </div>
        ) : (
          <div className="dossier-grid-2">
            {visibleJobs.map((job) => {
              const applicantsCount = applicantCountByOpening.get(job.opening_id) || 0
              const skills = toArray(job.required_skills)
              return (
                <div key={job.opening_id} className="content-card" style={{ gap: 14 }}>
                  <div className="card-header-row" style={{ marginBottom: 0, alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="card-title">{job.title}</span>
                        <TenantBadge tenantId={job.tenant_id} />
                      </div>
                      <div className="c-role" style={{ marginTop: 3 }}>
                        {job.opening_id} · {job.department} · {job.min_experience_years ?? 0}+ yrs exp · Posted {formatShortDate(job.createdAt)}
                      </div>
                    </div>
                    <span className={`status-badge ${job.status || 'active'}`}>
                      {formatStatusLabel(job.status || 'active')}
                    </span>
                  </div>

                  <p className="star-card-text">{job.description}</p>

                  {skills.length > 0 && (
                    <div className="tag-list">
                      {skills.map((skill) => (
                        <span key={skill} className="skill-tag">
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="telemetry-grid">
                    <div className="telemetry-card">
                      <span className="telemetry-label">Vacancies</span>
                      <span className="telemetry-value">{job.vacancies || 1}</span>
                    </div>
                    <div className="telemetry-card">
                      <span className="telemetry-label">Applicants</span>
                      <span className="telemetry-value">{applicantsCount}</span>
                    </div>
                    <div className="telemetry-card">
                      <span className="telemetry-label">Compensation</span>
                      <span className="telemetry-value" style={{ fontSize: 12.5 }}>
                        {job.salary_range || 'Competitive'}
                      </span>
                    </div>
                  </div>

                  <div className="blueprint-role-pill-row">
                    <span>Difficulty: <strong>{(job.interview_blueprint?.difficulty_level || 'intermediate').replace('_', ' ')}</strong></span>
                    <span>Mode: <strong>{(job.interview_blueprint?.source_mode || 'hybrid').replace('_', ' ')}</strong></span>
                    <span>Cutoff: <strong>{job.interview_blueprint?.pass_cutoff_pct ?? 85}%</strong></span>
                    <span>Baselines: <strong>{job.interview_blueprint?.question_bank?.length || 0} Qs</strong></span>
                  </div>

                  <div className="card-header-row" style={{ marginBottom: 0, paddingTop: 4, flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="form-hint">Switch Status:</span>
                      <div className="status-actions-row">
                        {OPENING_STATUS_OPTIONS.map((st) => (
                          <button
                            key={st}
                            type="button"
                            className={`status-action-pill ${st} ${job.status === st ? 'active' : ''}`}
                            disabled={busyId === job.opening_id || job.status === st}
                            onClick={() => handleOpeningStatusChange(job.opening_id, st)}
                          >
                            {job.status === st && <Icons.Check size={12} />}
                            <span>{st}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="secondary-action-btn"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={() => onOpenBlueprint?.(job)}
                    >
                      <Icons.Sparkles size={13} />
                      <span>Blueprint & Questions</span>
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

  if (activeNav === 'Candidates') {
    const visibleCandidates =
      candStatusFilter === 'all'
        ? filteredCandidates
        : filteredCandidates.filter((c) => c.status === candStatusFilter)

    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <h1>Candidate Pipeline</h1>
            <p>Review ATS scores, update candidate stages, and inspect competency dossiers.</p>
          </div>
          <button
            type="button"
            className="primary-action-btn"
            onClick={() => setActiveNav?.('Resume Screening')}
          >
            <Icons.FileText size={15} />
            <span>Screen Resume</span>
          </button>
        </div>

        <div className="filter-bar">
          <div className="filter-pills-group">
            {['all', ...CANDIDATE_STATUS_OPTIONS].map((status) => {
              const count =
                status === 'all'
                  ? filteredCandidates.length
                  : filteredCandidates.filter((c) => c.status === status).length
              return (
                <button
                  key={status}
                  type="button"
                  className={`filter-pill ${candStatusFilter === status ? 'active' : ''}`}
                  onClick={() => setCandStatusFilter(status)}
                >
                  <span>{formatStatusLabel(status)}</span>
                  <span className="filter-count-badge">{count}</span>
                </button>
              )
            })}
          </div>
          {renderTenantPills()}
        </div>

        <div className="content-card">
          {visibleCandidates.length === 0 ? (
            <div className="empty-state-box">
              <Icons.Users size={24} />
              <strong>No Candidates Found</strong>
              <span>Try clearing your search or selecting another pipeline status.</span>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Role & Tenant</th>
                    <th>ATS Score</th>
                    <th>Status</th>
                    <th>Quick Stage</th>
                    <th>Intelligence</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCandidates.map((cand) => {
                    const job = jobLookup.get(cand.opening_id)
                    const hasEval = evalLookup.has(cand.candidate_id)
                    const hasLetter = letterLookup.has(cand.candidate_id)
                    const avatar = getAvatarStyle(cand.candidate_id || cand.full_name)
                    const ats = Math.round(Number(cand.ats_score) || 0)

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
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                            <TenantBadge tenantId={cand.tenant_id} />
                            {cand.interview_token && (
                              <span className="form-hint">Token: {cand.interview_token}</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="match-score-badge">{ats}%</span>
                        </td>
                        <td>
                          <span className={`status-badge ${cand.status || 'applied'}`}>
                            {formatStatusLabel(cand.status || 'applied')}
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <select
                            className="select-filter-sm"
                            aria-label={`Update status for ${cand.full_name}`}
                            value={cand.status || 'applied'}
                            disabled={busyId === cand.candidate_id}
                            onChange={(e) => handleCandidateStatusChange(cand.candidate_id, e.target.value)}
                          >
                            {CANDIDATE_STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st}>
                                {formatStatusLabel(st)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              className="secondary-action-btn"
                              style={{ padding: '6px 10px', fontSize: 12 }}
                              onClick={() => onOpenDossier?.(cand)}
                            >
                              <Icons.Eye size={13} />
                              <span>
                                {hasLetter
                                  ? 'Dossier & Letter'
                                  : hasEval
                                  ? 'Dossier & Radar'
                                  : 'View Dossier'}
                              </span>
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

  if (activeNav === 'Resume Screening') {
    return (
      <AtsScannerPanel
        openings={openings}
        onSubmitCandidate={onSaveApplication}
        onBulkSubmitCandidates={onBulkSubmitCandidates}
        showToast={showToast}
      />
    )
  }

  if (activeNav === 'AI Interviews') {
    return (
      <InterviewStudioPanel
        candidates={filteredCandidates}
        openings={openings}
        sessions={sessions}
        onSaveEvaluation={onSaveEvaluation}
        onSaveSession={onSaveSession}
        onRefreshData={onRefreshData}
        onOpenBlueprint={onOpenBlueprint}
        showToast={showToast}
      />
    )
  }

  if (activeNav === 'Reports') {
    return (
      <ReportsCenterPanel
        candidates={filteredCandidates}
        openings={openings}
        evaluations={tenantEvaluations}
        letters={tenantLetters}
        sessions={sessions}
        onOpenDossier={onOpenDossier}
        showToast={showToast}
      />
    )
  }

  if (activeNav === 'Calendar') {
    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <h1>Interview Schedule & Tokens</h1>
            <p>Active interview tokens, scheduled panels, and AI studio launch shortcuts.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {renderTenantPills()}
            <button
              type="button"
              className="primary-action-btn"
              onClick={() => setActiveNav?.('AI Interviews')}
            >
              <Icons.Mic size={15} />
              <span>Open Studio</span>
            </button>
          </div>
        </div>

        {interviewQueue.length === 0 ? (
          <div className="empty-state-box">
            <Icons.Calendar size={24} />
            <strong>No Scheduled Interviews Match Current Filter</strong>
            <span>Screen a candidate or switch tenant filters to see interview tokens.</span>
          </div>
        ) : (
          <div className="dossier-grid-2">
            {interviewQueue.map((cand) => {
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
                        {cand.interview_token || 'Pending Token'}
                      </span>
                    </div>
                    <div className="telemetry-card">
                      <span className="telemetry-label">ATS Match</span>
                      <span className="telemetry-value">
                        {Math.round(Number(cand.ats_score) || 0)}%
                      </span>
                    </div>
                    <div className="telemetry-card">
                      <span className="telemetry-label">AI Score</span>
                      <span className="telemetry-value">
                        {ev ? `${Math.round(Number(ev.composite_score) || 0)}%` : 'Pending'}
                      </span>
                    </div>
                  </div>

                  <div className="card-header-row" style={{ marginBottom: 0 }}>
                    <TenantBadge tenantId={cand.tenant_id} />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="secondary-action-btn"
                        style={{ padding: '7px 12px', fontSize: 12 }}
                        onClick={() => onOpenDossier?.(cand)}
                      >
                        <Icons.Eye size={14} />
                        <span>Dossier</span>
                      </button>
                      <button
                        type="button"
                        className="primary-action-btn"
                        style={{ padding: '7px 12px', fontSize: 12 }}
                        onClick={() => setActiveNav?.('AI Interviews')}
                      >
                        <Icons.Play size={13} />
                        <span>Open Studio</span>
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </>
    )
  }

  if (activeNav === 'Notifications') {
    return (
      <NotificationsView
        title="HR Notifications & Activity Feed"
        subtitle={`Live events for ${getTenantShort(tenantFilter)} across applications, AI evaluations, and sealed letters.`}
        items={activityItems}
        notifications={toArray(notifications).filter(
          (n) => tenantFilter === 'all' || n.tenant_id === tenantFilter || n.tenant_id === 'all'
        )}
        candidates={filteredCandidates}
        onOpenDossier={onOpenDossier}
        onRefreshData={onRefreshData}
        onMarkNotificationRead={onMarkNotificationRead}
        onMarkAllNotificationsRead={() => onMarkAllNotificationsRead?.(tenantFilter)}
      />
    )
  }

  if (activeNav === 'Settings') {
    return (
      <SettingsView
        title="HR Platform & Atlas Settings"
        subtitle="Control workspace theme, authentication session, and MongoDB Atlas live data sync."
        theme={theme}
        toggleTheme={toggleTheme}
        health={health}
        dataMode={dataMode}
        onRefreshData={onRefreshData}
        onOpenAuth={onOpenAuth}
        currentUser={currentUser}
        scopeBadge={<TenantBadge tenantId={tenantFilter === 'all' ? 'apex_systems' : tenantFilter} />}
      />
    )
  }

  // Default: 'Dashboard'
  return (
    <>
      <div className="content-header">
        <div className="page-titles">
          <h1>HR Command Center</h1>
          <p>
            Overview of {getTenantShort(tenantFilter)} hiring velocity, ATS readiness, and AI evaluations.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {renderTenantPills()}
          <button type="button" className="primary-action-btn" onClick={() => onOpenPostJob?.()}>
            <Icons.Plus size={15} />
            <span>Post New Job</span>
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard
          icon={Icons.Users}
          tone="purple"
          label="Total Candidates"
          value={filteredCandidates.length}
          trend={`${tenantCandidates.length} in scope`}
        />
        <KpiCard
          icon={Icons.Briefcase}
          tone="blue"
          label="Active Jobs"
          value={activeJobsCount}
          trend={`${totalVacancies} vacancies`}
        />
        <KpiCard
          icon={Icons.FileText}
          tone="pink"
          label="Avg ATS Score"
          value={`${avgAts}%`}
          trend={`${filteredEvaluations.length} evaluated`}
        />
        <KpiCard
          icon={Icons.Trophy}
          tone="amber"
          label="Shortlisted & Hired"
          value={shortlistedHiredCount}
          trend={`${hiredCount} hired · ${filteredLetters.length} letters`}
        />
      </div>

      <div className="grid-middle">
        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">
              {chartMode === 'tenant' ? 'Tenant Breakdown' : 'Pipeline Funnel'}
            </span>
            <select
              className="select-filter-sm"
              aria-label="Select analytics breakdown"
              value={chartMode}
              onChange={(e) => setChartMode(e.target.value)}
            >
              <option value="funnel">Pipeline Stages</option>
              <option value="tenant">Tenant Comparison</option>
            </select>
          </div>
          <BarChart data={barChartConfig.data} series={barChartConfig.series} height={155} />
        </div>

        <StatusDonutCard
          title="Candidates by Status"
          total={statusDonut.total}
          totalLabel="Total"
          segments={statusDonut.segments}
        />

        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Upcoming Interviews</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('Calendar')}
            >
              View All
            </button>
          </div>

          {interviewQueue.length === 0 ? (
            <div className="empty-state-box">
              <span>No upcoming interviews in the active filter.</span>
            </div>
          ) : (
            <div className="interviews-list">
              {interviewQueue.slice(0, 4).map((cand) => {
                const job = jobLookup.get(cand.opening_id)
                const avatar = getAvatarStyle(cand.candidate_id || cand.full_name)
                return (
                  <div
                    key={cand.candidate_id}
                    className="interview-item-row"
                    style={{ cursor: 'pointer' }}
                    onClick={() => onOpenDossier?.(cand)}
                  >
                    <div className="candidate-mini-info">
                      <div className="avatar-circle" style={avatar}>
                        {getInitials(cand.full_name)}
                      </div>
                      <div>
                        <div className="c-name">{cand.full_name}</div>
                        <div className="c-role">{job?.title || cand.opening_id}</div>
                      </div>
                    </div>
                    <div className="schedule-pill">
                      <span>{formatStatusLabel(cand.status)}</span>
                      <strong>{cand.interview_token || 'Token Ready'}</strong>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid-bottom">
        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Recent Applications</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('Candidates')}
            >
              View All
            </button>
          </div>

          {filteredCandidates.length === 0 ? (
            <div className="empty-state-box">
              <span>No candidate applications match the current search or tenant filter.</span>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Position</th>
                    <th>ATS Match</th>
                    <th>Status</th>
                    <th>Dossier</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCandidates.slice(0, 6).map((cand) => {
                    const job = jobLookup.get(cand.opening_id)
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
                              style={{ ...avatar, width: 30, height: 30, fontSize: 11 }}
                            >
                              {getInitials(cand.full_name)}
                            </div>
                            <div>
                              <div className="c-name">{cand.full_name}</div>
                              <div className="c-role">{getTenantShort(cand.tenant_id)}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ fontWeight: 600 }}>{job?.title || cand.opening_id}</td>
                        <td>
                          <span className="match-score-badge">
                            {Math.round(Number(cand.ats_score) || 0)}%
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <select
                            className="select-filter-sm"
                            aria-label={`Change status for ${cand.full_name}`}
                            value={cand.status || 'applied'}
                            disabled={busyId === cand.candidate_id}
                            onChange={(e) => handleCandidateStatusChange(cand.candidate_id, e.target.value)}
                          >
                            {CANDIDATE_STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st}>
                                {formatStatusLabel(st)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="secondary-action-btn"
                            style={{ padding: '5px 10px', fontSize: 12 }}
                            onClick={() => onOpenDossier?.(cand)}
                          >
                            Inspect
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

        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Recent Activity</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('Notifications')}
            >
              View All
            </button>
          </div>
          <ActivityFeedList
            items={activityItems.slice(0, 5)}
            candidates={filteredCandidates}
            onOpenDossier={onOpenDossier}
          />
        </div>
      </div>
    </>
  )
}
