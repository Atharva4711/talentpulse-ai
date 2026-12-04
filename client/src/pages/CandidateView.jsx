import { useMemo, useState } from 'react'
import { CompetencyRadar } from '../components/Charts.jsx'
import { Icons } from '../components/Icons.jsx'
import {
  AssessmentRunnerPanel,
  AtsScannerPanel,
  InterviewStudioPanel,
} from '../components/Modules.jsx'
import {
  buildActivityItems,
  buildJobLookup,
  buildLookupByCandidate,
  computeDonutSegments,
  formatShortDate,
  formatStatusLabel,
  getTenantLabel,
  matchesSearch,
  toArray,
} from './pageUtils.js'
import {
  KpiCard,
  NotificationsView,
  SettingsView,
  StatusDonutCard,
  TenantBadge,
} from './ViewShared.jsx'

const PIPELINE_GROUPS = [
  {
    key: 'applied',
    label: 'Applied',
    color: '#6366f1',
    match: (c) => c.status === 'applied' || c.status === 'screening',
  },
  {
    key: 'interview',
    label: 'In Review',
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
    label: 'Offered / Hired',
    color: '#10b981',
    match: (c) => c.status === 'hired',
  },
  {
    key: 'rejected',
    label: 'Not Selected',
    color: '#ef4444',
    match: (c) => c.status === 'rejected',
  },
]

function getAtsTier(score) {
  if (score >= 75) return 'high'
  if (score >= 50) return 'medium'
  return 'low'
}

export function CandidateView({
  activeNav,
  setActiveNav,
  searchQuery = '',
  openings = [],
  candidates = [],
  evaluations = [],
  letters = [],
  assessments = [],
  sessions = [],
  notifications = [],
  currentUser,
  onOpenApplyJob,
  onOpenDossier,
  onSaveApplication,
  onSaveEvaluation,
  onSaveAssessment,
  onSaveSession,
  onRefreshData,
  onMarkNotificationRead,
  showToast,
  theme,
  toggleTheme,
  dataMode,
  onOpenAuth,
}) {
  const [selectedCandidateId, setSelectedCandidateId] = useState('')
  const [jobTenantFilter, setJobTenantFilter] = useState('all')
  const [practiceTab, setPracticeTab] = useState('interview')

  const safeOpenings = toArray(openings)
  const safeCandidates = toArray(candidates)
  const safeEvaluations = toArray(evaluations)
  const safeLetters = toArray(letters)

  const jobLookup = useMemo(() => buildJobLookup(safeOpenings), [safeOpenings])
  const evalLookup = useMemo(() => buildLookupByCandidate(safeEvaluations), [safeEvaluations])
  const letterLookup = useMemo(() => buildLookupByCandidate(safeLetters), [safeLetters])

  const isSignedCandidate = currentUser?.role === 'candidate' && Boolean(currentUser?.email)

  const { activeCandidate, myApplications } = useMemo(() => {
    if (isSignedCandidate) {
      const targetEmail = currentUser.email.trim().toLowerCase()
      const matches = safeCandidates.filter(
        (c) => String(c.email || '').trim().toLowerCase() === targetEmail
      )
      return {
        activeCandidate: matches[0] || null,
        myApplications: matches,
      }
    }

    const explicitMatch = selectedCandidateId
      ? safeCandidates.find((c) => c.candidate_id === selectedCandidateId)
      : null
    const sarahMatch = safeCandidates.find(
      (c) => String(c.full_name || '').trim().toLowerCase() === 'sarah jones'
    )
    const chosen = explicitMatch || sarahMatch || safeCandidates[0] || null

    if (!chosen) {
      return { activeCandidate: null, myApplications: [] }
    }

    const chosenEmail = String(chosen.email || '').trim().toLowerCase()
    const grouped = chosenEmail
      ? safeCandidates.filter(
          (c) => String(c.email || '').trim().toLowerCase() === chosenEmail
        )
      : [chosen]

    return {
      activeCandidate: chosen,
      myApplications: grouped.length > 0 ? grouped : [chosen],
    }
  }, [isSignedCandidate, currentUser, safeCandidates, selectedCandidateId])

  const myAppIds = useMemo(
    () => new Set(myApplications.map((c) => c.candidate_id)),
    [myApplications]
  )
  const myOpeningIds = useMemo(
    () => new Set(myApplications.map((c) => c.opening_id)),
    [myApplications]
  )
  const myAppByCandId = useMemo(
    () => new Map(myApplications.map((c) => [c.candidate_id, c])),
    [myApplications]
  )

  const myEvaluations = useMemo(
    () => safeEvaluations.filter((ev) => myAppIds.has(ev.candidate_id)),
    [safeEvaluations, myAppIds]
  )

  const myLetters = useMemo(
    () => safeLetters.filter((ltr) => myAppIds.has(ltr.candidate_id)),
    [safeLetters, myAppIds]
  )

  const activeJobs = useMemo(
    () => safeOpenings.filter((o) => o.status === 'active'),
    [safeOpenings]
  )

  const searchedJobs = useMemo(
    () =>
      activeJobs.filter((job) => {
        if (jobTenantFilter !== 'all' && job.tenant_id !== jobTenantFilter) return false
        return matchesSearch(
          searchQuery,
          job.opening_id,
          job.title,
          job.department,
          job.tenant_id,
          job.description,
          job.required_skills,
          job.salary_range
        )
      }),
    [activeJobs, jobTenantFilter, searchQuery]
  )

  const searchedApplications = useMemo(
    () =>
      myApplications.filter((app) => {
        const job = jobLookup.get(app.opening_id)
        return matchesSearch(
          searchQuery,
          app.candidate_id,
          app.full_name,
          app.status,
          app.interview_token,
          app.extracted_skills,
          app.tenant_id,
          job?.title,
          job?.department
        )
      }),
    [myApplications, searchQuery, jobLookup]
  )

  const studioCandidates = useMemo(() => {
    if (!activeCandidate) return safeCandidates
    return [
      ...myApplications,
      ...safeCandidates.filter((c) => !myAppIds.has(c.candidate_id)),
    ]
  }, [activeCandidate, myApplications, safeCandidates, myAppIds])

  const pipelineDonut = useMemo(() => {
    const groups = myApplications.some((c) => c.status === 'rejected')
      ? PIPELINE_GROUPS
      : PIPELINE_GROUPS.filter((g) => g.key !== 'rejected')
    return computeDonutSegments(myApplications, groups)
  }, [myApplications])

  const upcomingInterviews = useMemo(
    () =>
      myApplications.filter(
        (c) =>
          c.status === 'interview_scheduled' ||
          c.status === 'shortlisted' ||
          c.status === 'evaluated' ||
          Boolean(c.interview_token)
      ),
    [myApplications]
  )

  const recommendedJobs = useMemo(() => {
    const unapplied = searchedJobs.filter((job) => !myOpeningIds.has(job.opening_id))
    return (unapplied.length > 0 ? unapplied : searchedJobs).slice(0, 3)
  }, [searchedJobs, myOpeningIds])

  const candidateAlerts = useMemo(
    () =>
      buildActivityItems({
        candidates: myApplications,
        evaluations: myEvaluations,
        letters: myLetters,
        openings: [],
        jobLookup,
      }),
    [myApplications, myEvaluations, myLetters, jobLookup]
  )

  const displayName = activeCandidate?.full_name || currentUser?.name || 'Candidate'
  const cleanName = String(displayName).replace(/^(?:Dr\.?|Prof\.?|Mr\.?|Ms\.?)\s+/i, '').trim()
  const firstName = cleanName.split(/\s+/)[0] || 'Candidate'
  const shortlistedCount = myApplications.filter(
    (c) => c.status === 'shortlisted' || c.status === 'hired'
  ).length

  const renderProfileBadge = () => {
    if (isSignedCandidate) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="status-badge active" style={{ textTransform: 'none' }}>Signed in: {currentUser.email}</span>
          <button
            type="button"
            className="primary-action-btn"
            onClick={() => setActiveNav?.('Find Jobs')}
          >
            <Icons.Briefcase size={15} />
            <span>Find Jobs</span>
          </button>
        </div>
      )
    }

    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {safeCandidates.length > 0 && (
          <div className="date-picker-dropdown" style={{ padding: '5px 10px' }}>
            <span className="form-hint" style={{ fontWeight: 700 }}>Demo Profile:</span>
            <select
              className="select-filter-sm"
              aria-label="Switch demo candidate profile"
              value={activeCandidate?.candidate_id || ''}
              onChange={(e) => setSelectedCandidateId(e.target.value)}
            >
              {safeCandidates.map((cand) => (
                <option key={cand.candidate_id} value={cand.candidate_id}>
                  {cand.full_name} ({cand.candidate_id})
                </option>
              ))}
            </select>
          </div>
        )}
        <button
          type="button"
          className="primary-action-btn"
          onClick={() => setActiveNav?.('Find Jobs')}
        >
          <Icons.Briefcase size={15} />
          <span>Find Jobs</span>
        </button>
      </div>
    )
  }

  if (activeNav === 'Find Jobs') {
    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <h1>Explore Open Positions</h1>
            <p>Browse active institutional and corporate drives with live ATS compatibility scoring.</p>
          </div>
          {renderProfileBadge()}
        </div>

        <div className="filter-bar">
          <div className="filter-pills-group">
            {[
              { id: 'all', label: 'All Organizations' },
              { id: 'apex_systems', label: 'Apex Systems' },
              { id: 'govt_polytechnic', label: 'Govt Polytechnic' },
            ].map((t) => {
              const count =
                t.id === 'all'
                  ? activeJobs.length
                  : activeJobs.filter((j) => j.tenant_id === t.id).length
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`filter-pill ${jobTenantFilter === t.id ? 'active' : ''}`}
                  onClick={() => setJobTenantFilter(t.id)}
                >
                  <span>{t.label}</span>
                  <span className="filter-count-badge">{count}</span>
                </button>
              )
            })}
          </div>
          <span className="form-hint">{searchedJobs.length} active role(s) available</span>
        </div>

        {searchedJobs.length === 0 ? (
          <div className="empty-state-box">
            <Icons.Briefcase size={24} />
            <strong>No Active Positions Found</strong>
            <span>Try clearing your search query or switching organization filters.</span>
          </div>
        ) : (
          <div className="dossier-grid-2">
            {searchedJobs.map((job) => {
              const alreadyApplied = myOpeningIds.has(job.opening_id)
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
                        {job.department} · {job.min_experience_years ?? 0}+ yrs · {job.vacancies || 1} vacancy
                      </div>
                    </div>
                    {alreadyApplied ? (
                      <span className="status-badge shortlisted">Applied</span>
                    ) : (
                      <span className="status-badge active">Open</span>
                    )}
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

                  <div className="card-header-row" style={{ marginBottom: 0, marginTop: 'auto', paddingTop: 4 }}>
                    <span className="c-name" style={{ fontSize: 12.5 }}>
                      {job.salary_range || 'Competitive CTC'}
                    </span>
                    <button
                      type="button"
                      className="primary-action-btn"
                      onClick={() => onOpenApplyJob?.(job)}
                    >
                      <Icons.Send size={14} />
                      <span>{alreadyApplied ? 'Apply Again' : 'Apply Now'}</span>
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

  if (activeNav === 'My Applications') {
    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <h1>My Applications</h1>
            <p>
              Tracking {myApplications.length} application(s) for <strong>{displayName}</strong>.
            </p>
          </div>
          {renderProfileBadge()}
        </div>

        {searchedApplications.length === 0 ? (
          <div className="empty-state-box">
            <Icons.FileText size={24} />
            <strong>No Applications Recorded Yet</strong>
            <span>Browse active jobs and submit your resume with live ATS scoring.</span>
            <button
              type="button"
              className="primary-action-btn"
              onClick={() => setActiveNav?.('Find Jobs')}
            >
              Browse Open Jobs
            </button>
          </div>
        ) : (
          <div className="dossier-grid-2">
            {searchedApplications.map((app) => {
              const job = jobLookup.get(app.opening_id)
              const ev = evalLookup.get(app.candidate_id)
              const ltr = letterLookup.get(app.candidate_id)
              const ats = Math.round(Number(app.ats_score) || 0)
              const skills = toArray(app.extracted_skills)

              return (
                <div key={app.candidate_id} className="content-card" style={{ gap: 14 }}>
                  <div className="card-header-row" style={{ marginBottom: 0, alignItems: 'flex-start', gap: 10 }}>
                    <div>
                      <div className="card-title">{job?.title || app.opening_id}</div>
                      <div className="c-role" style={{ marginTop: 3 }}>
                        {getTenantLabel(app.tenant_id)} · {app.candidate_id} · Applied {formatShortDate(app.createdAt)}
                      </div>
                    </div>
                    <span className={`status-badge ${app.status || 'applied'}`}>
                      {formatStatusLabel(app.status || 'applied')}
                    </span>
                  </div>

                  <div className="ats-gauge-card" style={{ padding: 12 }}>
                    <div className="ats-gauge-header">
                      <span className="form-label">ATS Resume Match</span>
                      <span className="match-score-badge">{ats}%</span>
                    </div>
                    <div className="ats-progress-track">
                      <div
                        className={`ats-progress-fill ${getAtsTier(ats)}`}
                        style={{ width: `${ats}%` }}
                      />
                    </div>
                  </div>

                  {skills.length > 0 && (
                    <div className="tag-list">
                      {skills.map((skill) => (
                        <span key={skill} className="tag-matched">
                          <Icons.Check size={11} />
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="card-header-row" style={{ marginBottom: 0, flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {app.interview_token && (
                        <span className="skill-tag">Token: {app.interview_token}</span>
                      )}
                      {ev && (
                        <span className="status-badge evaluated">
                          AI Score: {Math.round(Number(ev.composite_score) || 0)}%
                        </span>
                      )}
                      {ltr && <span className="status-badge hired">Sealed Letter Issued</span>}
                    </div>
                    <button
                      type="button"
                      className="primary-action-btn"
                      style={{ padding: '7px 14px', fontSize: 12.5 }}
                      onClick={() => onOpenDossier?.(app)}
                    >
                      <Icons.Eye size={14} />
                      <span>{ltr ? 'View Radar & Letter' : 'View Dossier & Radar'}</span>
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

  if (activeNav === 'Mock Interview') {
    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <h1>AI Interview & Assessment Lab</h1>
            <p>Practice live proctored AI interviews or solve timed JavaScript coding & CS assessments.</p>
          </div>
          <div className="filter-pills-group" role="tablist" aria-label="Practice studio mode">
            <button
              type="button"
              role="tab"
              aria-selected={practiceTab === 'interview'}
              className={`filter-pill ${practiceTab === 'interview' ? 'active' : ''}`}
              onClick={() => setPracticeTab('interview')}
            >
              <Icons.Mic size={14} />
              <span>AI Interview Studio</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={practiceTab === 'assessment'}
              className={`filter-pill ${practiceTab === 'assessment' ? 'active' : ''}`}
              onClick={() => setPracticeTab('assessment')}
            >
              <Icons.Code size={14} />
              <span>Coding & CS Quiz Lab</span>
            </button>
          </div>
        </div>

        {practiceTab === 'interview' ? (
          <InterviewStudioPanel
            candidates={studioCandidates}
            openings={openings}
            sessions={toArray(sessions).filter(
              (s) => !activeCandidate || s.candidate_id === activeCandidate.candidate_id
            )}
            currentCandidateId={activeCandidate?.candidate_id || ''}
            onSaveEvaluation={onSaveEvaluation}
            onSaveSession={onSaveSession}
            onRefreshData={onRefreshData}
            showToast={showToast}
          />
        ) : (
          <AssessmentRunnerPanel
            candidates={studioCandidates}
            assessments={toArray(assessments).filter(
              (a) => !activeCandidate || a.candidate_id === activeCandidate.candidate_id
            )}
            currentCandidateId={activeCandidate?.candidate_id || ''}
            onSaveEvaluation={onSaveEvaluation}
            onSaveAssessment={onSaveAssessment}
            showToast={showToast}
          />
        )}
      </>
    )
  }

  if (activeNav === 'My Resume') {
    return (
      <AtsScannerPanel
        openings={openings}
        onSubmitCandidate={onSaveApplication}
        showToast={showToast}
        defaultCandidateName={activeCandidate?.full_name || currentUser?.name || ''}
      />
    )
  }

  if (activeNav === 'Interview History') {
    const visibleEvaluations = myEvaluations.filter((ev) => {
      const job = jobLookup.get(ev.opening_id)
      return matchesSearch(
        searchQuery,
        ev.evaluation_id,
        ev.verdict,
        job?.title,
        ev.tenant_id
      )
    })

    return (
      <>
        <div className="content-header">
          <div className="page-titles">
            <h1>Interview History & Competency Reports</h1>
            <p>Review 5-axis competency radars, STAR breakdown rubrics, acoustic metrics, and sealed letters.</p>
          </div>
          {renderProfileBadge()}
        </div>

        {myLetters.length > 0 && (
          <div className="content-card" style={{ gap: 12 }}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <span className="card-title">Issued Official Letters ({myLetters.length})</span>
              <span className="status-badge hired">Verified & Sealed</span>
            </div>
            <div className="dossier-grid-2">
              {myLetters.map((ltr) => {
                const matchedApp = myAppByCandId.get(ltr.candidate_id)
                return (
                  <div key={ltr.letter_id} className="upcoming-join-card">
                    <div>
                      <div className="c-name">
                        {ltr.letter_type === 'appointment_order'
                          ? 'Appointment Order'
                          : 'Offer Letter'}{' '}
                        · {ltr.designation}
                      </div>
                      <div className="c-role">
                        {ltr.letter_id} · {ltr.compensation_details} · Joining {ltr.joining_date}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-join"
                      disabled={!matchedApp}
                      onClick={() => matchedApp && onOpenDossier?.(matchedApp)}
                    >
                      Open Letter
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {visibleEvaluations.length === 0 ? (
          <div className="empty-state-box">
            <Icons.Mic size={24} />
            <strong>No Completed AI Evaluations Yet</strong>
            <span>Complete a session in the Mock Interview Studio to generate your 5-axis Competency Radar.</span>
            <button
              type="button"
              className="primary-action-btn"
              onClick={() => setActiveNav?.('Mock Interview')}
            >
              <Icons.Play size={14} />
              <span>Launch Mock Interview</span>
            </button>
          </div>
        ) : (
          visibleEvaluations.map((ev) => {
            const matchedApp = myAppByCandId.get(ev.candidate_id)
            const matchedLetter = letterLookup.get(ev.candidate_id)
            const job = jobLookup.get(ev.opening_id)
            const acoustic = ev.acoustic_metrics || {}
            const star = ev.star_breakdown || {}
            const flags = ev.proctoring_flags || {}

            const radarMetrics = {
              atsMatch: matchedApp?.ats_score ?? ev.composite_score ?? 0,
              techDepth: ev.technical_score ?? 0,
              communication: ev.communication_score ?? 0,
              integrity: ev.integrity_score ?? 100,
              starRigor: ev.problem_solving_score ?? ev.composite_score ?? 0,
            }

            return (
              <div key={ev.evaluation_id} className="content-card" style={{ gap: 16 }}>
                <div className="card-header-row" style={{ marginBottom: 0, flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="card-title">{job?.title || ev.opening_id}</span>
                      <TenantBadge tenantId={ev.tenant_id} />
                      <span className="status-badge evaluated">
                        Composite {Math.round(Number(ev.composite_score) || 0)}%
                      </span>
                    </div>
                    <div className="c-role" style={{ marginTop: 3 }}>
                      {ev.evaluation_id} · Evaluated {formatShortDate(ev.createdAt)} · {ev.verdict}
                    </div>
                  </div>

                  {matchedApp && (
                    <button
                      type="button"
                      className="primary-action-btn"
                      onClick={() => onOpenDossier?.(matchedApp)}
                    >
                      <Icons.Award size={15} />
                      <span>{matchedLetter ? 'View Dossier & Sealed Letter' : 'Open Full Dossier'}</span>
                    </button>
                  )}
                </div>

                <div className="dossier-grid-2">
                  <CompetencyRadar metrics={radarMetrics} />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="telemetry-grid">
                      <div className="telemetry-card">
                        <span className="telemetry-label">Speech Pace</span>
                        <span className="telemetry-value">{acoustic.average_wpm ?? 135} WPM</span>
                      </div>
                      <div className="telemetry-card">
                        <span className="telemetry-label">Filler Words</span>
                        <span className="telemetry-value">{acoustic.filler_words_count ?? 0}</span>
                      </div>
                      <div className="telemetry-card">
                        <span className="telemetry-label">Confidence</span>
                        <span className="telemetry-value">
                          {Math.round((Number(acoustic.speech_confidence) || 0.9) * 100)}%
                        </span>
                      </div>
                    </div>

                    <div className="telemetry-grid">
                      <div className="telemetry-card">
                        <span className="telemetry-label">Integrity</span>
                        <span className="telemetry-value">{ev.integrity_score ?? 100}%</span>
                      </div>
                      <div className="telemetry-card">
                        <span className="telemetry-label">Tab Switches</span>
                        <span className="telemetry-value">{flags.tab_switches ?? 0}</span>
                      </div>
                      <div className="telemetry-card">
                        <span className="telemetry-label">Gaze Alerts</span>
                        <span className="telemetry-value">{flags.gaze_deviations ?? 0}</span>
                      </div>
                    </div>

                    <div className="star-grid">
                      <div className="star-card">
                        <span className="star-card-label">S · Situation</span>
                        <p className="star-card-text">{star.situation || '—'}</p>
                      </div>
                      <div className="star-card">
                        <span className="star-card-label">T · Task</span>
                        <p className="star-card-text">{star.task || '—'}</p>
                      </div>
                      <div className="star-card">
                        <span className="star-card-label">A · Action</span>
                        <p className="star-card-text">{star.action || '—'}</p>
                      </div>
                      <div className="star-card">
                        <span className="star-card-label">R · Result</span>
                        <p className="star-card-text">{star.result || '—'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </>
    )
  }

  if (activeNav === 'Notifications') {
    return (
      <NotificationsView
        title="Candidate Notifications"
        subtitle={`Status updates, interview tokens, and official letter alerts for ${displayName}.`}
        items={candidateAlerts}
        notifications={toArray(notifications).filter(
          (n) => !activeCandidate || !n.candidate_id || n.candidate_id === activeCandidate.candidate_id
        )}
        candidates={myApplications}
        onOpenDossier={onOpenDossier}
        onMarkNotificationRead={onMarkNotificationRead}
      />
    )
  }

  if (activeNav === 'Settings') {
    return (
      <SettingsView
        title="Candidate Account & Preferences"
        subtitle="Manage display theme, candidate session credentials, and TalentPulse security status."
        theme={theme}
        toggleTheme={toggleTheme}
        dataMode={dataMode}
        onOpenAuth={onOpenAuth}
        currentUser={currentUser}
        scopeBadge={
          activeCandidate ? (
            <span className="status-badge shortlisted">Profile: {activeCandidate.full_name}</span>
          ) : null
        }
      />
    )
  }

  // Default: 'Dashboard'
  return (
    <>
      <div className="content-header">
        <div className="page-titles">
          <h1>Welcome back, {firstName}!</h1>
          <p>Track your applications, launch AI mock interviews, and inspect sealed offers.</p>
        </div>
        {renderProfileBadge()}
      </div>

      <div className="kpi-grid">
        <KpiCard
          icon={Icons.FileText}
          tone="purple"
          label="My Applications"
          value={myApplications.length}
          trend={activeCandidate ? `${Math.round(Number(activeCandidate.ats_score) || 0)}% ATS` : undefined}
        />
        <KpiCard
          icon={Icons.Users}
          tone="green"
          label="Shortlisted / Hired"
          value={shortlistedCount}
        />
        <KpiCard
          icon={Icons.Mic}
          tone="blue"
          label="Evaluated"
          value={myEvaluations.length}
          trend={
            myEvaluations[0]
              ? `${Math.round(Number(myEvaluations[0].composite_score) || 0)}% score`
              : undefined
          }
        />
        <KpiCard
          icon={Icons.Award}
          tone="amber"
          label="Official Letters"
          value={myLetters.length}
          trend={myLetters.length > 0 ? 'Sealed & Ready' : undefined}
        />
      </div>

      <div className="grid-candidate-middle">
        <StatusDonutCard
          title="Application Pipeline"
          total={pipelineDonut.total}
          totalLabel="Total"
          segments={pipelineDonut.segments}
        />

        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">My Recent Applications</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('My Applications')}
            >
              View All
            </button>
          </div>

          {searchedApplications.length === 0 ? (
            <div className="empty-state-box">
              <span>No applications match your current profile or search filter.</span>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Job Title</th>
                    <th>Organization</th>
                    <th>ATS Match</th>
                    <th>Status</th>
                    <th>Applied On</th>
                  </tr>
                </thead>
                <tbody>
                  {searchedApplications.slice(0, 5).map((app) => {
                    const job = jobLookup.get(app.opening_id)
                    return (
                      <tr
                        key={app.candidate_id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onOpenDossier?.(app)}
                      >
                        <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                          {job?.title || app.opening_id}
                        </td>
                        <td>
                          <TenantBadge tenantId={app.tenant_id} />
                        </td>
                        <td>
                          <span className="match-score-badge">
                            {Math.round(Number(app.ats_score) || 0)}%
                          </span>
                        </td>
                        <td>
                          <span className={`status-badge ${app.status || 'applied'}`}>
                            {formatStatusLabel(app.status || 'applied')}
                          </span>
                        </td>
                        <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                          {formatShortDate(app.createdAt)}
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

      <div className="grid-bottom">
        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Upcoming Interviews</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('Interview History')}
            >
              History
            </button>
          </div>

          {upcomingInterviews.length === 0 ? (
            <div className="empty-state-box">
              <span>No scheduled interviews yet — sharpen your skills in the AI Mock Studio.</span>
              <button
                type="button"
                className="btn-join"
                onClick={() => setActiveNav?.('Mock Interview')}
              >
                Practice Now
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {upcomingInterviews.slice(0, 3).map((app) => {
                const job = jobLookup.get(app.opening_id)
                return (
                  <div key={app.candidate_id} className="upcoming-join-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div className="kpi-icon-box kpi-icon-box--purple" style={{ width: 40, height: 40 }}>
                        <Icons.Mic size={18} />
                      </div>
                      <div>
                        <div className="c-name">{job?.title || app.opening_id}</div>
                        <div className="c-role">
                          {getTenantLabel(app.tenant_id)} · Token: {app.interview_token || 'TP-READY'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-join"
                      onClick={() => setActiveNav?.('Mock Interview')}
                    >
                      Join
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">Recommended Jobs</span>
            <button
              type="button"
              className="card-action-link"
              onClick={() => setActiveNav?.('Find Jobs')}
            >
              View All
            </button>
          </div>

          {recommendedJobs.length === 0 ? (
            <div className="empty-state-box">
              <span>No matching open jobs found.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recommendedJobs.map((job) => (
                <div key={job.opening_id} className="recommended-job-card">
                  <div style={{ minWidth: 0 }}>
                    <div className="c-name">{job.title}</div>
                    <div className="c-role" style={{ marginBottom: 6 }}>
                      {job.department} · {job.salary_range}
                    </div>
                    <div className="tag-list">
                      {toArray(job.required_skills)
                        .slice(0, 3)
                        .map((skill) => (
                          <span key={skill} className="skill-tag">
                            {skill}
                          </span>
                        ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-join"
                    onClick={() => onOpenApplyJob?.(job)}
                  >
                    Apply
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
