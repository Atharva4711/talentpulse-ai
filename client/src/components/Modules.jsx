import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CODING_CHALLENGES,
  CS_QUIZ_BANK,
  SAMPLE_RESUMES,
} from '../data/fallbackData.js'
import {
  evaluateInterviewResponse,
  getNextInterviewQuestion,
  hasGeminiApiKey,
} from '../utils/aiGateway.js'
import { analyzeResumeAgainstJob } from '../utils/atsEngine.js'
import { runCodingChallenge } from '../utils/codeRunner.js'
import { CompetencyRadar } from './Charts.jsx'
import { Icons } from './Icons.jsx'

const FILLER_REGEX = /\b(um+|uh+|like|basically|actually|you know|sort of|kind of)\b/gi
const EMAIL_EXTRACT_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
const PHONE_EXTRACT_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?){1,2}\d{4,6}/
const AUDIO_BAR_BASELINES = [28, 48, 70, 54, 82, 44, 66, 36]
const STAR_AXIS_CARDS = [
  { key: 'situation', label: 'S · Situation' },
  { key: 'task', label: 'T · Task' },
  { key: 'action', label: 'A · Action' },
  { key: 'result', label: 'R · Result' },
]

function getTenantLabel(tenantId) {
  return tenantId === 'apex_systems'
    ? 'Apex Software Systems'
    : 'Government Polytechnic Institute (PCET)'
}

function getTenantShortLabel(tenantId) {
  return tenantId === 'apex_systems' ? 'Apex Systems' : 'Govt Polytechnic'
}

function getAtsTierClass(score) {
  if (score >= 75) return 'high'
  if (score >= 50) return 'medium'
  return 'low'
}

function formatStatusLabel(status = '') {
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'TP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function formatDuration(totalSeconds = 0) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const mins = String(Math.floor(safe / 60)).padStart(2, '0')
  const secs = String(safe % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

function computeIntegrityScore(tabSwitches = 0, gazeDeviations = 0) {
  return Math.max(40, 100 - tabSwitches * 10 - gazeDeviations * 2)
}

function countWords(text = '') {
  const cleaned = String(text).trim()
  return cleaned ? cleaned.split(/\s+/).filter(Boolean).length : 0
}

function countFillers(text = '') {
  const matches = String(text).match(FILLER_REGEX)
  return matches ? matches.length : 0
}

function formatTestValue(value) {
  if (value === undefined) return 'undefined'
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function extractContactFromResume(text = '') {
  const emailMatch = String(text).match(EMAIL_EXTRACT_REGEX)
  const phoneMatch = String(text).match(PHONE_EXTRACT_REGEX)
  const phoneDigits = phoneMatch ? phoneMatch[0].replace(/[^\d]/g, '') : ''
  return {
    email: emailMatch ? emailMatch[0] : '',
    phone: phoneMatch && phoneDigits.length >= 10 ? phoneMatch[0].trim() : '',
  }
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function getSampleTierLabel(sample) {
  if (sample.tier === 'high') return 'High Match'
  if (sample.tier === 'median') return 'Median Match'
  return 'Flawed Match'
}

function resolveCandidateSelection(candidates, pick, currentCandidateId) {
  const activePickId = pick.base === currentCandidateId ? pick.id : ''
  return (
    candidates.find((c) => c.candidate_id === activePickId) ||
    candidates.find((c) => c.candidate_id === currentCandidateId) ||
    candidates[0] ||
    null
  )
}

/**
 * Shared proctoring hook listening to `visibilitychange` (and optionally `window.blur`)
 * with debouncing so simultaneous hidden + blur events count as one tab switch.
 */
function useTabSwitchProctor({ includeBlur = false, onViolation }) {
  const lastSwitchAtRef = useRef(0)
  const callbackRef = useRef(onViolation)

  useEffect(() => {
    callbackRef.current = onViolation
  }, [onViolation])

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return undefined

    const recordSwitch = () => {
      const now = Date.now()
      if (now - lastSwitchAtRef.current < 600) return
      lastSwitchAtRef.current = now
      callbackRef.current?.()
    }

    const handleVisibilityChange = () => {
      if (document.hidden) recordSwitch()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    if (includeBlur) window.addEventListener('blur', recordSwitch)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (includeBlur) window.removeEventListener('blur', recordSwitch)
    }
  }, [includeBlur])
}

/**
 * Module 1: Real-time ATS Resume Scanner with benchmark presets, file upload,
 * STAR signal extraction, skill gap tagging, and candidate application submission.
 */
export function AtsScannerPanel({
  openings = [],
  onSubmitCandidate,
  showToast,
  defaultCandidateName = '',
}) {
  const safeOpenings = useMemo(() => (Array.isArray(openings) ? openings : []), [openings])
  const [selectedOpeningId, setSelectedOpeningId] = useState(
    () => safeOpenings[0]?.opening_id || ''
  )
  const [resumeText, setResumeText] = useState('')
  const [activeSampleId, setActiveSampleId] = useState('')
  const [nameEdit, setNameEdit] = useState({ base: defaultCandidateName, value: null })
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef(null)

  const fullName =
    nameEdit.base === defaultCandidateName && nameEdit.value !== null
      ? nameEdit.value
      : defaultCandidateName

  const selectedJob = useMemo(
    () =>
      safeOpenings.find((job) => job.opening_id === selectedOpeningId) ||
      safeOpenings[0] ||
      null,
    [safeOpenings, selectedOpeningId]
  )

  const analysis = useMemo(
    () => analyzeResumeAgainstJob(resumeText, selectedJob || {}),
    [resumeText, selectedJob]
  )

  const handleLoadSample = (sample) => {
    setResumeText(sample.text)
    setActiveSampleId(sample.id)
    setFormError('')

    if (
      sample.targetOpeningId &&
      safeOpenings.some((job) => job.opening_id === sample.targetOpeningId)
    ) {
      setSelectedOpeningId(sample.targetOpeningId)
    }

    const extracted = extractContactFromResume(sample.text)
    if (!fullName.trim() && sample.candidateName) {
      setNameEdit({ base: defaultCandidateName, value: sample.candidateName })
    }
    if (extracted.email) setEmail(extracted.email)
    if (extracted.phone) setPhone(extracted.phone)

    showToast?.(`Loaded ${sample.label}`, 'info')
  }

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const lowerName = file.name.toLowerCase()
    if (!lowerName.endsWith('.txt') && !lowerName.endsWith('.md')) {
      showToast?.('Please upload a .txt or .md resume file.', 'warning')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast?.('Resume file exceeds 2 MB limit.', 'warning')
      return
    }

    try {
      const content = await file.text()
      if (!content.trim()) {
        showToast?.('The uploaded file is empty.', 'warning')
        return
      }
      setResumeText(content)
      setActiveSampleId('')
      setFormError('')

      const extracted = extractContactFromResume(content)
      if (extracted.email && !email.trim()) setEmail(extracted.email)
      if (extracted.phone && !phone.trim()) setPhone(extracted.phone)

      showToast?.(`Parsed ${file.name} (${countWords(content)} words)`, 'success')
    } catch {
      showToast?.('Unable to read the selected file.', 'error')
    }
  }

  const handleSubmitApplication = async (event) => {
    event.preventDefault()
    if (!selectedJob) {
      setFormError('Select a target job opening before submitting.')
      return
    }
    if (!resumeText.trim()) {
      setFormError('Paste resume text, upload a .txt/.md file, or load a benchmark preset.')
      return
    }

    const extracted = extractContactFromResume(resumeText)
    const resolvedName = fullName.trim() || defaultCandidateName.trim()
    const resolvedEmail = email.trim() || extracted.email
    const resolvedPhone = phone.trim() || extracted.phone

    if (!resolvedName || !resolvedEmail || !resolvedPhone) {
      setFormError('Provide Full Name, Email, and Phone (10+ digits) to submit the application.')
      return
    }

    const payload = {
      opening_id: selectedJob.opening_id,
      tenant_id: selectedJob.tenant_id || 'govt_polytechnic',
      full_name: resolvedName,
      email: resolvedEmail,
      phone: resolvedPhone,
      extracted_skills: analysis.matchedSkills,
      ats_score: analysis.atsScore,
      status: 'applied',
    }

    try {
      setSubmitting(true)
      setFormError('')
      await onSubmitCandidate?.(payload)
      setResumeText('')
      setActiveSampleId('')
      setNameEdit({ base: defaultCandidateName, value: null })
      setEmail('')
      setPhone('')
      showToast?.(
        `Application submitted for ${resolvedName} (${analysis.atsScore}% ATS Match)`,
        'success'
      )
    } catch (err) {
      const msg = err?.message || 'Unable to submit scored application.'
      setFormError(msg)
      showToast?.(msg, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const atsSubMetrics = [
    { label: 'Skill Match', value: `${analysis.skillMatchPct}%` },
    { label: 'Quantification', value: `${analysis.quantificationScore}%` },
    { label: 'Format Audit', value: `${analysis.formatScore}%` },
  ]

  const starSignalMetrics = [
    {
      label: 'Situation / Task',
      value: (analysis.starSignals?.situation ?? 0) + (analysis.starSignals?.task ?? 0),
    },
    { label: 'Action Verbs', value: analysis.starSignals?.action ?? 0 },
    { label: 'Result Signals', value: analysis.starSignals?.result ?? 0 },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="content-card" style={{ gap: 16 }}>
        <div className="card-header-row" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">ATS Resume Intelligence Scanner</h2>
            <p className="form-hint">
              Benchmark resume alignment against active multi-tenant roles with STAR signal extraction.
            </p>
          </div>
          <span className="status-badge active">Deterministic Engine</span>
        </div>

        <div className="form-grid">
          <div className="form-field form-field--full">
            <label className="form-label" htmlFor="ats-job-select">
              <span>Target Job Opening</span>
              {selectedJob && (
                <span className="form-hint">
                  {getTenantShortLabel(selectedJob.tenant_id)} · {selectedJob.department}
                </span>
              )}
            </label>
            <select
              id="ats-job-select"
              className="form-select"
              value={selectedJob?.opening_id || ''}
              onChange={(e) => setSelectedOpeningId(e.target.value)}
            >
              {safeOpenings.length === 0 ? (
                <option value="">No job openings loaded</option>
              ) : (
                safeOpenings.map((job) => (
                  <option key={job.opening_id} value={job.opening_id}>
                    {job.title} ({getTenantShortLabel(job.tenant_id)}) —{' '}
                    {(job.required_skills || []).join(', ')}
                  </option>
                ))
              )}
            </select>

            {selectedJob && (
              <div className="tag-list" style={{ marginTop: 6 }}>
                <span className="status-badge shortlisted">
                  {getTenantShortLabel(selectedJob.tenant_id)}
                </span>
                {(selectedJob.required_skills || []).map((skill) => (
                  <span key={skill} className="skill-tag">
                    {skill}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="form-field form-field--full">
            <div className="form-label" style={{ flexWrap: 'wrap' }}>
              <label htmlFor="ats-resume-text">Resume Content (Paste or Upload .txt / .md)</label>
              <div className="filter-pills-group">
                {SAMPLE_RESUMES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    className={`filter-pill ${activeSampleId === sample.id ? 'active' : ''}`}
                    onClick={() => handleLoadSample(sample)}
                  >
                    <Icons.Sparkles size={12} />
                    <span>{getSampleTierLabel(sample)}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="secondary-action-btn"
                  style={{ padding: '5px 11px', fontSize: 12 }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Icons.FileText size={13} />
                  <span>Upload .txt / .md</span>
                </button>
                {resumeText && (
                  <button
                    type="button"
                    className="secondary-action-btn"
                    style={{ padding: '5px 11px', fontSize: 12 }}
                    onClick={() => {
                      setResumeText('')
                      setActiveSampleId('')
                    }}
                  >
                    <Icons.X size={13} />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              style={{ display: 'none' }}
              onChange={handleFileUpload}
            />

            <textarea
              id="ats-resume-text"
              className="form-textarea"
              style={{ minHeight: 190 }}
              placeholder="Paste full resume text (Contact Header, Experience, Projects, Skills, Education) or click a benchmark preset above..."
              value={resumeText}
              onChange={(e) => {
                setResumeText(e.target.value)
                setActiveSampleId('')
              }}
            />
          </div>
        </div>
      </div>

      <div className="dossier-grid-2">
        <div className="content-card" style={{ gap: 14 }}>
          <div className="ats-gauge-card">
            <div className="ats-gauge-header">
              <div>
                <div className="card-title">Live ATS Compatibility Score</div>
                <div className="form-hint">
                  Weighted: 50% Skill Alignment · 25% Quantification · 25% Format
                </div>
              </div>
              <div className="ats-score-value">{analysis.atsScore}%</div>
            </div>

            <div className="ats-progress-track">
              <div
                className={`ats-progress-fill ${getAtsTierClass(analysis.atsScore)}`}
                style={{ width: `${analysis.atsScore}%` }}
              />
            </div>

            <div className="telemetry-grid">
              {atsSubMetrics.map((item) => (
                <div key={item.label} className="telemetry-card">
                  <span className="telemetry-label">{item.label}</span>
                  <span className="telemetry-value">{item.value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="star-card">
            <span className="star-card-label">
              Matched Skills ({analysis.matchedSkills.length})
            </span>
            {analysis.matchedSkills.length > 0 ? (
              <div className="tag-list" style={{ marginTop: 4 }}>
                {analysis.matchedSkills.map((skill) => (
                  <span key={`matched-${skill}`} className="tag-matched">
                    <Icons.Check size={12} />
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p className="star-card-text">No required skills matched yet.</p>
            )}
          </div>

          <div className="star-card">
            <span className="star-card-label">
              Missing Skills ({analysis.missingSkills.length})
            </span>
            {analysis.missingSkills.length > 0 ? (
              <div className="tag-list" style={{ marginTop: 4 }}>
                {analysis.missingSkills.map((skill) => (
                  <span key={`missing-${skill}`} className="tag-missing">
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p className="star-card-text">All required skills covered for this role.</p>
            )}
          </div>
        </div>

        <div className="content-card" style={{ gap: 14 }}>
          <div className="star-card">
            <span className="star-card-label">
              Detected STAR Metrics & Signals ({analysis.starSignals?.coveragePct ?? 0}% STAR Coverage)
            </span>
            {analysis.detectedMetrics.length > 0 ? (
              <div className="tag-list" style={{ marginTop: 4 }}>
                {analysis.detectedMetrics.map((metric) => (
                  <span key={metric} className="tag-matched">
                    {metric}
                  </span>
                ))}
              </div>
            ) : (
              <p className="star-card-text">
                No quantified outcomes (%, ms, latency, user counts) detected yet.
              </p>
            )}
            <div className="telemetry-grid" style={{ marginTop: 8 }}>
              {starSignalMetrics.map((item) => (
                <div key={item.label} className="telemetry-card">
                  <span className="telemetry-label">{item.label}</span>
                  <span className="telemetry-value">{item.value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="star-card">
            <span className="star-card-label">ATS Red Flags ({analysis.redFlags.length})</span>
            {analysis.redFlags.length > 0 ? (
              <ul style={{ paddingLeft: 18, margin: '4px 0 0', fontSize: 12.5, lineHeight: 1.55 }}>
                {analysis.redFlags.map((flag) => (
                  <li key={flag} style={{ color: 'var(--amber-text)', marginBottom: 4 }}>
                    {flag}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="star-card-text" style={{ color: 'var(--green-text)' }}>
                Zero structural or phrasing red flags detected.
              </p>
            )}
          </div>

          <div className="star-card">
            <span className="star-card-label">Actionable Recommendations</span>
            <ul style={{ paddingLeft: 18, margin: '4px 0 0', fontSize: 12.5, lineHeight: 1.55 }}>
              {analysis.recommendations.map((rec) => (
                <li key={rec} style={{ marginBottom: 4 }}>
                  {rec}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <form className="content-card" style={{ gap: 14 }} onSubmit={handleSubmitApplication}>
        <div className="card-header-row" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="card-title">Submit Scored Application to Pipeline</h3>
            <p className="form-hint">
              Persist candidate contact profile, extracted skills, and live ATS score ({analysis.atsScore}%).
            </p>
          </div>
          <button
            type="submit"
            className="primary-action-btn"
            disabled={submitting || !selectedJob}
          >
            <Icons.Send size={15} />
            <span>{submitting ? 'Submitting...' : 'Submit Scored Application'}</span>
          </button>
        </div>

        {formError && <div className="form-error">{formError}</div>}

        <div className="telemetry-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="ats-cand-name">Full Name</label>
            <input
              id="ats-cand-name"
              className="form-input"
              type="text"
              placeholder="e.g., Priya Sharma"
              value={fullName}
              onChange={(e) =>
                setNameEdit({ base: defaultCandidateName, value: e.target.value })
              }
            />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="ats-cand-email">Email Address</label>
            <input
              id="ats-cand-email"
              className="form-input"
              type="email"
              placeholder="priya.sharma@apex.internal"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="ats-cand-phone">Phone Number</label>
            <input
              id="ats-cand-phone"
              className="form-input"
              type="tel"
              placeholder="+91 98112 33445"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        </div>
      </form>
    </div>
  )
}

/**
 * Module 2: Technical Assessment Lab combining an isolated JavaScript Coding Sandbox
 * and Core CS Fundamentals Quiz with active tab-switch proctoring telemetry.
 */
export function AssessmentRunnerPanel({
  candidates = [],
  assessments = [],
  currentCandidateId = '',
  onSaveEvaluation,
  onSaveAssessment,
  showToast,
}) {
  const safeCandidates = useMemo(() => (Array.isArray(candidates) ? candidates : []), [candidates])
  const [candidatePick, setCandidatePick] = useState({
    base: currentCandidateId,
    id: '',
  })
  const [activeSubTab, setActiveSubTab] = useState('coding')
  const [selectedChallengeId, setSelectedChallengeId] = useState(
    () => CODING_CHALLENGES[0]?.id || ''
  )
  const [codeByChallenge, setCodeByChallenge] = useState(() =>
    CODING_CHALLENGES.reduce((acc, item) => ({ ...acc, [item.id]: item.starterCode }), {})
  )
  const [resultsByChallenge, setResultsByChallenge] = useState({})
  const [quizAnswers, setQuizAnswers] = useState({})
  const [tabSwitches, setTabSwitches] = useState(0)
  const [saving, setSaving] = useState(false)

  const selectedCandidate = useMemo(
    () => resolveCandidateSelection(safeCandidates, candidatePick, currentCandidateId),
    [safeCandidates, candidatePick, currentCandidateId]
  )

  useTabSwitchProctor({
    includeBlur: true,
    onViolation: () => setTabSwitches((prev) => prev + 1),
  })

  const selectedChallenge = useMemo(
    () =>
      CODING_CHALLENGES.find((item) => item.id === selectedChallengeId) ||
      CODING_CHALLENGES[0],
    [selectedChallengeId]
  )

  const currentCode = codeByChallenge[selectedChallenge.id] ?? selectedChallenge.starterCode
  const currentRun = resultsByChallenge[selectedChallenge.id] || null
  const integrityScore = computeIntegrityScore(tabSwitches)

  const quizStats = useMemo(() => {
    let answered = 0
    let correct = 0
    for (const q of CS_QUIZ_BANK) {
      if (quizAnswers[q.id] !== undefined) {
        answered += 1
        if (quizAnswers[q.id] === q.correctIndex) correct += 1
      }
    }
    const pct = CS_QUIZ_BANK.length > 0 ? Math.round((correct / CS_QUIZ_BANK.length) * 100) : 0
    return { answered, correct, total: CS_QUIZ_BANK.length, pct }
  }, [quizAnswers])

  const codingStats = useMemo(() => {
    const runs = Object.values(resultsByChallenge)
    if (runs.length === 0) return { attempted: 0, passed: 0, total: 0, pct: 0 }
    let passed = 0
    let total = 0
    for (const r of runs) {
      passed += r.passed
      total += r.total
    }
    const pct = total > 0 ? Math.round((passed / total) * 100) : 0
    return { attempted: runs.length, passed, total, pct }
  }, [resultsByChallenge])

  const handleRunTests = () => {
    const output = runCodingChallenge(selectedChallenge, currentCode)
    setResultsByChallenge((prev) => ({ ...prev, [selectedChallenge.id]: output }))
    if (output.compileError) {
      showToast?.(`Compilation failed: ${output.compileError}`, 'error')
    } else if (output.passed === output.total) {
      showToast?.(
        `All ${output.total} test cases passed in ${output.runtimeMs}ms!`,
        'success'
      )
    } else {
      showToast?.(
        `${output.passed}/${output.total} test cases passed (${output.runtimeMs}ms).`,
        'warning'
      )
    }
  }

  const handleResetCode = () => {
    setCodeByChallenge((prev) => ({
      ...prev,
      [selectedChallenge.id]: selectedChallenge.starterCode,
    }))
    setResultsByChallenge((prev) => {
      const next = { ...prev }
      delete next[selectedChallenge.id]
      return next
    })
    showToast?.(`Reset starter code for ${selectedChallenge.title}.`, 'info')
  }

  const handleCodeKeyDown = (event) => {
    if (event.key !== 'Tab') return
    event.preventDefault()
    const target = event.currentTarget
    const start = target.selectionStart
    const end = target.selectionEnd
    const updated = `${currentCode.slice(0, start)}  ${currentCode.slice(end)}`
    setCodeByChallenge((prev) => ({ ...prev, [selectedChallenge.id]: updated }))
    window.requestAnimationFrame(() => {
      target.selectionStart = start + 2
      target.selectionEnd = start + 2
    })
  }

  const handleSaveTelemetry = async () => {
    if (!selectedCandidate) {
      showToast?.('Select a candidate before saving assessment telemetry.', 'warning')
      return
    }
    if (codingStats.attempted === 0 && quizStats.answered === 0) {
      showToast?.('Run at least one coding challenge or answer CS quiz questions first.', 'warning')
      return
    }

    let technicalScore
    let problemSolvingScore
    if (codingStats.attempted > 0 && quizStats.answered > 0) {
      technicalScore = Math.round(codingStats.pct * 0.65 + quizStats.pct * 0.35)
      problemSolvingScore = Math.round(codingStats.pct * 0.75 + quizStats.pct * 0.25)
    } else if (codingStats.attempted > 0) {
      technicalScore = codingStats.pct
      problemSolvingScore = codingStats.pct
    } else {
      technicalScore = quizStats.pct
      problemSolvingScore = quizStats.pct
    }

    const communicationScore = Math.round(technicalScore * 0.6 + integrityScore * 0.4)
    const proctoringPenalty = Math.min(15, tabSwitches * 4)
    const compositeScore = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          technicalScore * 0.45 +
            problemSolvingScore * 0.35 +
            communicationScore * 0.2 -
            proctoringPenalty
        )
      )
    )

    const verdict =
      compositeScore >= 85 && tabSwitches === 0
        ? 'Strong Technical Pass — Verified Assessment Integrity'
        : compositeScore >= 70
          ? tabSwitches > 1
            ? 'Shortlist with Proctoring Review — Tab Switches Logged'
            : 'Technical Pass — Proceed to Live AI Interview'
          : 'Needs Improvement — Additional CS Screening Recommended'

    const payload = {
      candidate_id: selectedCandidate.candidate_id,
      opening_id: selectedCandidate.opening_id || 'JOB-APEX-01',
      tenant_id: selectedCandidate.tenant_id || 'govt_polytechnic',
      composite_score: compositeScore,
      technical_score: technicalScore,
      communication_score: communicationScore,
      problem_solving_score: problemSolvingScore,
      integrity_score: integrityScore,
      proctoring_flags: {
        tab_switches: tabSwitches,
        gaze_deviations: 0,
        multiple_faces_detected: 0,
      },
      star_breakdown: {
        situation: `Completed technical assessment for ${selectedCandidate.full_name}.`,
        task: `Coding Sandbox (${codingStats.attempted} challenge(s)) & Core CS Quiz (${quizStats.answered}/${quizStats.total} answered).`,
        action: `Passed ${codingStats.passed}/${codingStats.total || 0} algorithmic tests and ${quizStats.correct}/${quizStats.total} CS MCQs.`,
        result: `Achieved ${compositeScore}% composite score with ${integrityScore}% proctoring integrity.`,
      },
      acoustic_metrics: {
        average_wpm: 135,
        filler_words_count: 0,
        speech_confidence: Number((integrityScore / 100).toFixed(2)),
      },
      verdict,
    }

    try {
      setSaving(true)
      await onSaveEvaluation?.(payload)
      if (onSaveAssessment) {
        await onSaveAssessment({
          candidate_id: selectedCandidate.candidate_id,
          opening_id: selectedCandidate.opening_id || 'JOB-APEX-01',
          tenant_id: selectedCandidate.tenant_id || 'govt_polytechnic',
          challenge_id: selectedChallenge.id,
          challenge_title: selectedChallenge.title,
          language: 'javascript',
          code_submitted: currentCode,
          tests_passed: currentRun ? currentRun.passed : codingStats.passed,
          tests_total: currentRun ? currentRun.total : codingStats.total,
          runtime_ms: currentRun ? currentRun.runtimeMs : 0,
          cs_quiz_score: quizStats.pct,
          tab_switches: tabSwitches,
          integrity_score: integrityScore,
        })
      }
      showToast?.(
        `Saved assessment telemetry for ${selectedCandidate.full_name} (${compositeScore}%).`,
        'success'
      )
    } catch (err) {
      showToast?.(err?.message || 'Failed to save assessment telemetry.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="filter-bar">
        <div className="filter-pills-group">
          <button
            type="button"
            className={`filter-pill ${activeSubTab === 'coding' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('coding')}
          >
            <Icons.Code size={14} />
            <span>Algorithmic Code Runner</span>
            <span className="filter-count-badge">{CODING_CHALLENGES.length}</span>
          </button>
          <button
            type="button"
            className={`filter-pill ${activeSubTab === 'quiz' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('quiz')}
          >
            <Icons.Shield size={14} />
            <span>Core CS Fundamentals Quiz</span>
            <span className="filter-count-badge">
              {quizStats.correct}/{quizStats.total}
            </span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            className={`status-badge ${
              integrityScore >= 90 ? 'active' : integrityScore >= 70 ? 'screening' : 'rejected'
            }`}
          >
            <Icons.Shield size={13} />
            <span>
              Integrity: {integrityScore}% · Tab Switches: {tabSwitches}
            </span>
          </span>

          <select
            aria-label="Select candidate for assessment"
            className="select-filter-sm"
            value={selectedCandidate?.candidate_id || ''}
            onChange={(e) =>
              setCandidatePick({ base: currentCandidateId, id: e.target.value })
            }
          >
            {safeCandidates.length === 0 ? (
              <option value="">No candidates</option>
            ) : (
              safeCandidates.map((cand) => (
                <option key={cand.candidate_id} value={cand.candidate_id}>
                  {cand.full_name} ({cand.candidate_id})
                </option>
              ))
            )}
          </select>

          {onSaveEvaluation && (
            <button
              type="button"
              className="primary-action-btn"
              disabled={saving || !selectedCandidate}
              onClick={handleSaveTelemetry}
            >
              <Icons.Check size={14} />
              <span>{saving ? 'Saving...' : 'Save Assessment Telemetry'}</span>
            </button>
          )}
        </div>
      </div>

      {activeSubTab === 'coding' ? (
        <div className="code-runner-split">
          <div className="code-problem-pane">
            <div className="filter-pills-group">
              {CODING_CHALLENGES.map((challenge) => {
                const run = resultsByChallenge[challenge.id]
                return (
                  <button
                    key={challenge.id}
                    type="button"
                    className={`filter-pill ${
                      selectedChallenge.id === challenge.id ? 'active' : ''
                    }`}
                    onClick={() => setSelectedChallengeId(challenge.id)}
                  >
                    <span>{challenge.title}</span>
                    {run && (
                      <span className="filter-count-badge">
                        {run.passed}/{run.total}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">{selectedChallenge.title}</h3>
                <span className="form-hint">Target Function: {selectedChallenge.fnName}()</span>
              </div>
              <span
                className={`status-badge ${
                  selectedChallenge.difficulty === 'Easy' ? 'active' : 'screening'
                }`}
              >
                {selectedChallenge.difficulty}
              </span>
            </div>

            <p style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--text-body)' }}>
              {selectedChallenge.prompt}
            </p>

            <div className="star-card">
              <span className="star-card-label">
                Test Suite Preview ({selectedChallenge.tests.length} Cases)
              </span>
              <div className="test-case-list" style={{ marginTop: 6 }}>
                {selectedChallenge.tests.map((test, idx) => (
                  <div key={test.label || idx} className="test-case-row">
                    <span>{test.label}</span>
                    <span className="form-hint">Expected: {formatTestValue(test.expected)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="code-editor-pane">
            <div className="code-editor-toolbar">
              <div>
                <div className="card-title">Sandboxed JavaScript Editor</div>
                <div className="form-hint">
                  Isolated strict execution · Browser globals shadowed
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="secondary-action-btn" onClick={handleResetCode}>
                  <Icons.RefreshCw size={14} />
                  <span>Reset Code</span>
                </button>
                <button type="button" className="primary-action-btn" onClick={handleRunTests}>
                  <Icons.Play size={14} />
                  <span>Run Test Suite</span>
                </button>
              </div>
            </div>

            <textarea
              aria-label="JavaScript code editor"
              className="code-editor-area"
              spellCheck={false}
              value={currentCode}
              onChange={(e) =>
                setCodeByChallenge((prev) => ({
                  ...prev,
                  [selectedChallenge.id]: e.target.value,
                }))
              }
              onKeyDown={handleCodeKeyDown}
            />

            {currentRun ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="code-output-panel">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: currentRun.compileError ? 6 : 0,
                    }}
                  >
                    <strong>
                      Result: {currentRun.passed}/{currentRun.total} Test Cases Passed
                    </strong>
                    <span>Runtime: {currentRun.runtimeMs} ms</span>
                  </div>
                  {currentRun.compileError && (
                    <div style={{ color: '#f87171' }}>
                      Compile Error: {currentRun.compileError}
                    </div>
                  )}
                </div>

                <div className="test-case-list">
                  {currentRun.results.map((res, idx) => (
                    <div
                      key={res.label || idx}
                      className={`test-case-row ${res.passed ? 'passed' : 'failed'}`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {res.passed ? <Icons.Check size={14} /> : <Icons.X size={14} />}
                        <span>{res.label}</span>
                      </div>
                      <span style={{ fontSize: 11.5 }}>
                        {res.error
                          ? res.error
                          : `Got ${formatTestValue(res.actual)} (Expected ${formatTestValue(
                              res.expected
                            )})`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="empty-state-box" style={{ padding: 18 }}>
                <span>
                  Click <strong>Run Test Suite</strong> to execute your solution against all hidden & sample assertions.
                </span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="content-card" style={{ gap: 16 }}>
          <div className="card-header-row" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="card-title">Core CS Fundamentals Assessment (OS, DBMS, DSA, CN)</h3>
              <p className="form-hint">
                Instant grading with conceptual explanations · Score: {quizStats.correct}/
                {quizStats.total} ({quizStats.pct}%)
              </p>
            </div>
            {quizStats.answered > 0 && (
              <button
                type="button"
                className="secondary-action-btn"
                onClick={() => {
                  setQuizAnswers({})
                  showToast?.('Quiz responses cleared.', 'info')
                }}
              >
                <Icons.RefreshCw size={14} />
                <span>Reset Quiz</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {CS_QUIZ_BANK.map((item, qIdx) => {
              const selectedIdx = quizAnswers[item.id]
              const isAnswered = selectedIdx !== undefined
              const isCorrect = selectedIdx === item.correctIndex

              return (
                <div key={item.id} className="star-card" style={{ gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span className="star-card-label">
                      Q{qIdx + 1} · {item.topic}
                    </span>
                    {isAnswered && (
                      <span className={`status-badge ${isCorrect ? 'active' : 'rejected'}`}>
                        {isCorrect ? 'Correct' : 'Incorrect'}
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-main)' }}>
                    {item.question}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {item.options.map((opt, optIdx) => {
                      const chosen = selectedIdx === optIdx
                      const showRight = isAnswered && optIdx === item.correctIndex
                      const showWrong = isAnswered && chosen && !isCorrect
                      let rowClass = 'test-case-row'
                      if (showRight) rowClass = 'test-case-row passed'
                      else if (showWrong) rowClass = 'test-case-row failed'

                      return (
                        <label
                          key={opt}
                          className={rowClass}
                          style={{ cursor: 'pointer', justifyContent: 'flex-start' }}
                        >
                          <input
                            type="radio"
                            name={item.id}
                            checked={chosen}
                            onChange={() =>
                              setQuizAnswers((prev) => ({ ...prev, [item.id]: optIdx }))
                            }
                          />
                          <span>{opt}</span>
                        </label>
                      )
                    })}
                  </div>

                  {isAnswered && (
                    <div
                      className="form-hint"
                      style={{
                        paddingTop: 6,
                        borderTop: '1px dashed var(--border-subtle)',
                        color: 'var(--text-body)',
                      }}
                    >
                      <strong>Explanation:</strong> {item.explanation}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {toArraySafe(assessments).length > 0 && (
        <div className="content-card" style={{ gap: 10 }}>
          <div className="card-header-row" style={{ marginBottom: 0 }}>
            <span className="card-title">
              Saved Coding Submissions ({toArraySafe(assessments).length})
            </span>
            <span className="form-hint">Persisted in MongoDB Atlas `assessmentsubmissions`</span>
          </div>
          <div className="telemetry-grid">
            {toArraySafe(assessments)
              .slice(0, 3)
              .map((sub) => (
                <div key={sub.submission_id} className="telemetry-card">
                  <span className="telemetry-label">
                    {sub.candidate_id} · {sub.challenge_title}
                  </span>
                  <span className="telemetry-value" style={{ fontSize: 13 }}>
                    {sub.tests_passed}/{sub.tests_total} tests · CS {sub.cs_quiz_score}% ·{' '}
                    {sub.runtime_ms}ms
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Module 3: Live AI Interview Room & Proctoring HUD with camera/mic capture,
 * graceful simulated fallback, speech synthesis/dictation, and STAR evaluation.
 */
export function InterviewStudioPanel({
  candidates = [],
  openings = [],
  sessions = [],
  currentCandidateId = '',
  onSaveEvaluation,
  onSaveSession,
  showToast,
}) {
  const safeCandidates = useMemo(() => (Array.isArray(candidates) ? candidates : []), [candidates])
  const safeOpenings = useMemo(() => (Array.isArray(openings) ? openings : []), [openings])

  const [candidatePick, setCandidatePick] = useState({
    base: currentCandidateId,
    id: '',
  })

  const selectedCandidate = useMemo(
    () => resolveCandidateSelection(safeCandidates, candidatePick, currentCandidateId),
    [safeCandidates, candidatePick, currentCandidateId]
  )

  const [openingPick, setOpeningPick] = useState({ candId: '', id: '' })
  const activeOpeningId =
    openingPick.candId === (selectedCandidate?.candidate_id || '') ? openingPick.id : ''

  const selectedJob = useMemo(
    () =>
      safeOpenings.find((o) => o.opening_id === activeOpeningId) ||
      safeOpenings.find((o) => o.opening_id === selectedCandidate?.opening_id) ||
      safeOpenings[0] ||
      null,
    [safeOpenings, activeOpeningId, selectedCandidate]
  )

  const [sessionActive, setSessionActive] = useState(false)
  const [visionMode, setVisionMode] = useState('idle') // 'idle' | 'camera' | 'simulated'
  const [mediaStream, setMediaStream] = useState(null)
  const [sessionSeconds, setSessionSeconds] = useState(0)
  const [answerSeconds, setAnswerSeconds] = useState(0)
  const [tabSwitches, setTabSwitches] = useState(0)
  const [gazeFocusPct, setGazeFocusPct] = useState(98)
  const [gazeDeviations, setGazeDeviations] = useState(0)
  const [audioLevels, setAudioLevels] = useState(AUDIO_BAR_BASELINES)

  const [askedQuestions, setAskedQuestions] = useState([])
  const [geminiPromptOverride, setGeminiPromptOverride] = useState(null)
  const [answerText, setAnswerText] = useState('')
  const [dictating, setDictating] = useState(false)
  const [evaluating, setEvaluating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [transcript, setTranscript] = useState([])
  const [evaluationsHistory, setEvaluationsHistory] = useState([])
  const [latestEvaluation, setLatestEvaluation] = useState(null)

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const recognitionRef = useRef(null)
  const audioCleanupRef = useRef(null)

  const geminiLive = hasGeminiApiKey()
  const currentQuestion = useMemo(
    () =>
      geminiPromptOverride ||
      getNextInterviewQuestion(askedQuestions, selectedJob?.title || ''),
    [geminiPromptOverride, askedQuestions, selectedJob]
  )

  useTabSwitchProctor({
    includeBlur: false,
    onViolation: () => {
      setTabSwitches((prev) => prev + 1)
      setGazeDeviations((prev) => prev + 1)
      setGazeFocusPct((prev) => Math.max(55, prev - 6))
    },
  })

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = mediaStream || null
    }
  }, [mediaStream])

  const stopMediaResources = () => {
    if (audioCleanupRef.current) {
      audioCleanupRef.current()
      audioCleanupRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setMediaStream(null)
  }

  const stopDictation = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // Ignore already-stopped recognition instance
      }
      recognitionRef.current = null
    }
    setDictating(false)
  }

  useEffect(() => {
    return () => {
      if (audioCleanupRef.current) audioCleanupRef.current()
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop()
        } catch {
          // Ignore stop errors on unmount
        }
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  useEffect(() => {
    if (!sessionActive) return undefined
    const timer = window.setInterval(() => {
      setSessionSeconds((prev) => prev + 1)
      setAnswerSeconds((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [sessionActive])

  useEffect(() => {
    if (!sessionActive) return undefined
    const tick = window.setInterval(() => {
      setGazeFocusPct((prev) => {
        const delta = Math.round((Math.random() - 0.45) * 4)
        const baseFloor = Math.max(70, 92 - tabSwitches * 5)
        return Math.max(baseFloor, Math.min(99, prev + delta))
      })
      if (visionMode === 'simulated' || dictating) {
        setAudioLevels((prev) =>
          prev.map((_, idx) =>
            dictating
              ? Math.max(18, Math.min(96, 25 + Math.round(Math.random() * 65)))
              : Math.max(
                  15,
                  Math.min(
                    60,
                    AUDIO_BAR_BASELINES[idx] * 0.55 + Math.round(Math.random() * 14)
                  )
                )
          )
        )
      }
    }, 1200)
    return () => window.clearInterval(tick)
  }, [sessionActive, visionMode, dictating, tabSwitches])

  const attachAudioAnalyzer = (stream) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx || stream.getAudioTracks().length === 0) return
      const ctx = new AudioCtx()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 32
      source.connect(analyser)
      const dataArray = new Uint8Array(analyser.frequencyBinCount)
      let rafId = 0

      const sampleLevels = () => {
        analyser.getByteFrequencyData(dataArray)
        const nextBars = Array.from({ length: 8 }, (_, idx) => {
          const val = dataArray[idx % dataArray.length] || 0
          return Math.max(14, Math.min(98, Math.round((val / 255) * 100)))
        })
        setAudioLevels(nextBars)
        rafId = window.requestAnimationFrame(sampleLevels)
      }
      rafId = window.requestAnimationFrame(sampleLevels)

      audioCleanupRef.current = () => {
        window.cancelAnimationFrame(rafId)
        source.disconnect()
        ctx.close().catch(() => {})
      }
    } catch {
      // Fall back quietly if Web Audio initialization is restricted
    }
  }

  const handleToggleCameraMic = async () => {
    if (visionMode !== 'idle') {
      stopMediaResources()
      setVisionMode('idle')
      setSessionActive(false)
      showToast?.('Camera & Mic telemetry paused.', 'info')
      return
    }

    setSessionActive(true)

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVisionMode('simulated')
      showToast?.('Media devices unavailable — switched to Simulated Vision HUD Mode.', 'warning')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      streamRef.current = stream
      setMediaStream(stream)
      setVisionMode('camera')
      attachAudioAnalyzer(stream)
      showToast?.('Camera, Mic & Edge Vision HUD active.', 'success')
    } catch {
      setVisionMode('simulated')
      showToast?.(
        'Camera/Mic permission denied or unavailable — running in Simulated Vision HUD Mode.',
        'warning'
      )
    }
  }

  const handleSpeakQuestion = () => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof window.SpeechSynthesisUtterance !== 'function'
    ) {
      showToast?.('Speech synthesis is unavailable in this browser.', 'warning')
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new window.SpeechSynthesisUtterance(currentQuestion)
    utterance.rate = 1.0
    window.speechSynthesis.speak(utterance)
  }

  const handleToggleDictation = () => {
    if (dictating) {
      stopDictation()
      showToast?.('Voice dictation paused.', 'info')
      return
    }

    const SpeechRecognitionCtor =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)

    if (!SpeechRecognitionCtor) {
      showToast?.(
        'Speech recognition is unavailable here — type your response directly below.',
        'warning'
      )
      return
    }

    try {
      const recognition = new SpeechRecognitionCtor()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'en-US'

      const baseText = answerText.trim()
      recognition.onresult = (event) => {
        let finalized = ''
        let interim = ''
        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || ''
          if (event.results[i].isFinal) finalized += `${piece} `
          else interim += piece
        }
        const combined = [baseText, finalized.trim(), interim.trim()].filter(Boolean).join(' ')
        setAnswerText(combined)
      }
      recognition.onerror = () => {
        stopDictation()
        showToast?.('Voice dictation interrupted — continue typing in the text area.', 'warning')
      }
      recognition.onend = () => {
        setDictating(false)
        recognitionRef.current = null
      }

      recognition.start()
      recognitionRef.current = recognition
      setDictating(true)
      setSessionActive(true)
      showToast?.('Voice dictation active — speak clearly.', 'info')
    } catch {
      setDictating(false)
      showToast?.('Unable to start voice dictation — use text input below.', 'warning')
    }
  }

  const currentWords = countWords(answerText)
  const liveFillerCount = countFillers(answerText)
  const liveWpm =
    currentWords > 0
      ? Math.min(
          220,
          Math.max(65, Math.round((currentWords / Math.max(8, answerSeconds || 15)) * 60))
        )
      : latestEvaluation?.wpm || 0

  const totalFillers = useMemo(
    () =>
      evaluationsHistory.reduce((sum, item) => sum + (item.fillerCount || 0), 0) +
      liveFillerCount,
    [evaluationsHistory, liveFillerCount]
  )

  const averageWpm = useMemo(() => {
    if (evaluationsHistory.length === 0) return liveWpm || 135
    const sum = evaluationsHistory.reduce((acc, item) => acc + (item.wpm || 135), 0)
    return Math.round(sum / evaluationsHistory.length)
  }, [evaluationsHistory, liveWpm])

  const integrityScore = computeIntegrityScore(tabSwitches, gazeDeviations)

  const handleSubmitAnswer = async () => {
    const cleanedAnswer = answerText.trim()
    if (!cleanedAnswer) {
      showToast?.('Enter or dictate your interview response before evaluating.', 'warning')
      return
    }

    stopDictation()
    setSessionActive(true)
    const durationSec = Math.max(10, answerSeconds || 15)
    const wpm = Math.min(210, Math.max(70, Math.round((currentWords / durationSec) * 60)))
    const fillerCount = countFillers(cleanedAnswer)

    try {
      setEvaluating(true)
      const evalRes = await evaluateInterviewResponse({
        question: currentQuestion,
        answerText: cleanedAnswer,
        durationSec,
        wpm,
        fillerCount,
        proctoringFlags: {
          tab_switches: tabSwitches,
          gaze_deviations: gazeDeviations,
          multiple_faces_detected: 0,
        },
        roleTitle: selectedJob?.title || '',
      })

      const nextHistory = [...askedQuestions, currentQuestion]
      const alreadyAsked = new Set(nextHistory.map((q) => q.trim().toLowerCase()))
      const useGeminiNext =
        evalRes.source === 'gemini' &&
        evalRes.nextQuestion &&
        !alreadyAsked.has(evalRes.nextQuestion.trim().toLowerCase())

      const enrichedEval = { ...evalRes, wpm, fillerCount }
      setLatestEvaluation(enrichedEval)
      setEvaluationsHistory((prev) => [...prev, enrichedEval])
      setAskedQuestions(nextHistory)
      setGeminiPromptOverride(useGeminiNext ? evalRes.nextQuestion : null)
      setTranscript((prev) => [
        ...prev,
        {
          id: `q-${Date.now()}`,
          speaker: 'AI Interviewer',
          text: currentQuestion,
        },
        {
          id: `a-${Date.now() + 1}`,
          speaker: selectedCandidate?.full_name || 'Candidate',
          text: cleanedAnswer,
          meta: `${wpm} WPM · ${fillerCount} filler(s)`,
        },
        {
          id: `f-${Date.now() + 2}`,
          speaker:
            evalRes.source === 'gemini' ? 'Gemini AI Evaluator' : 'Local Heuristic Evaluator',
          text: `${evalRes.verdict} (${evalRes.compositeScore}%): ${evalRes.feedback}`,
        },
      ])

      setAnswerText('')
      setAnswerSeconds(0)
      showToast?.(
        `Evaluated response: ${evalRes.compositeScore}% (${
          evalRes.source === 'gemini' ? 'Gemini Live' : 'Local Heuristic'
        })`,
        'success'
      )
    } finally {
      setEvaluating(false)
    }
  }

  const handleSaveEvaluationToDossier = async () => {
    if (!selectedCandidate) {
      showToast?.('Select a candidate before saving evaluation.', 'warning')
      return
    }
    if (!latestEvaluation) {
      showToast?.('Evaluate at least one interview response first.', 'warning')
      return
    }

    const totalTurnCount = evaluationsHistory.length || 1
    const avg = (key) =>
      Math.round(
        (evaluationsHistory.reduce((sum, item) => sum + (Number(item[key]) || 0), 0) /
          totalTurnCount) *
          10
      ) / 10

    const technicalScore = avg('technicalScore')
    const communicationScore = avg('communicationScore')
    const problemSolvingScore = avg('problemSolvingScore')
    const compositeScore = avg('compositeScore')
    const speechConfidence = Number(
      Math.max(0.55, Math.min(0.98, 0.94 - totalFillers * 0.02 - tabSwitches * 0.04)).toFixed(2)
    )

    const payload = {
      candidate_id: selectedCandidate.candidate_id,
      opening_id: selectedJob?.opening_id || selectedCandidate.opening_id || 'JOB-APEX-01',
      tenant_id: selectedCandidate.tenant_id || selectedJob?.tenant_id || 'govt_polytechnic',
      composite_score: compositeScore,
      technical_score: technicalScore,
      communication_score: communicationScore,
      problem_solving_score: problemSolvingScore,
      integrity_score: integrityScore,
      proctoring_flags: {
        tab_switches: tabSwitches,
        gaze_deviations: gazeDeviations,
        multiple_faces_detected: 0,
      },
      star_breakdown: latestEvaluation.starBreakdown,
      acoustic_metrics: {
        average_wpm: averageWpm,
        filler_words_count: totalFillers,
        speech_confidence: speechConfidence,
      },
      verdict: latestEvaluation.verdict,
    }

    try {
      setSaving(true)
      await onSaveEvaluation?.(payload)
      if (onSaveSession) {
        const mappedTranscript = transcript
          .filter((entry) => entry.speaker === 'AI Interviewer' || entry.speaker !== 'Gemini AI Evaluator' && entry.speaker !== 'Local Heuristic Evaluator')
          .map((entry) => ({
            speaker: entry.speaker === 'AI Interviewer' ? 'ai' : 'candidate',
            text: entry.text,
            wpm: entry.speaker === 'AI Interviewer' ? 0 : averageWpm,
            filler_count: entry.speaker === 'AI Interviewer' ? 0 : totalFillers,
            score: entry.speaker === 'AI Interviewer' ? null : compositeScore,
          }))
        await onSaveSession({
          candidate_id: selectedCandidate.candidate_id,
          opening_id: selectedJob?.opening_id || selectedCandidate.opening_id || 'JOB-APEX-01',
          tenant_id: selectedCandidate.tenant_id || selectedJob?.tenant_id || 'govt_polytechnic',
          interview_token: selectedCandidate.interview_token || null,
          mode: 'ai_live',
          status: 'completed',
          ai_source: geminiLive ? 'gemini' : 'local-heuristic',
          transcript: mappedTranscript,
          gaze_focus_pct: gazeFocusPct,
          average_wpm: averageWpm,
          total_fillers: totalFillers,
          tab_switches: tabSwitches,
        })
      }
      showToast?.(
        `Saved AI Interview Evaluation for ${selectedCandidate.full_name} (${compositeScore}%).`,
        'success'
      )
    } catch (err) {
      showToast?.(err?.message || 'Unable to save interview evaluation.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="filter-bar">
        <div className="filter-pills-group">
          <select
            aria-label="Select candidate for interview"
            className="select-filter-sm"
            value={selectedCandidate?.candidate_id || ''}
            onChange={(e) =>
              setCandidatePick({ base: currentCandidateId, id: e.target.value })
            }
          >
            {safeCandidates.length === 0 ? (
              <option value="">No candidates available</option>
            ) : (
              safeCandidates.map((cand) => (
                <option key={cand.candidate_id} value={cand.candidate_id}>
                  {cand.full_name} ({cand.candidate_id})
                </option>
              ))
            )}
          </select>

          <select
            aria-label="Select job role for interview"
            className="select-filter-sm"
            value={selectedJob?.opening_id || ''}
            onChange={(e) =>
              setOpeningPick({
                candId: selectedCandidate?.candidate_id || '',
                id: e.target.value,
              })
            }
          >
            {safeOpenings.length === 0 ? (
              <option value="">General Technical Role</option>
            ) : (
              safeOpenings.map((job) => (
                <option key={job.opening_id} value={job.opening_id}>
                  {job.title} ({getTenantShortLabel(job.tenant_id)})
                </option>
              ))
            )}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className={`status-badge ${geminiLive ? 'active' : 'interview_scheduled'}`}>
            <Icons.Sparkles size={13} />
            <span>{geminiLive ? 'Gemini Live' : 'Local Heuristic'}</span>
          </span>

          <button
            type="button"
            className={visionMode === 'idle' ? 'primary-action-btn' : 'danger-action-btn'}
            onClick={handleToggleCameraMic}
          >
            <Icons.Video size={15} />
            <span>{visionMode === 'idle' ? 'Start Camera & Mic' : 'Stop Camera & Mic'}</span>
          </button>

          {onSaveEvaluation && (
            <button
              type="button"
              className="secondary-action-btn"
              disabled={saving || !latestEvaluation || !selectedCandidate}
              onClick={handleSaveEvaluationToDossier}
            >
              <Icons.Award size={15} />
              <span>{saving ? 'Saving...' : 'Save Evaluation to Candidate Dossier'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="interview-hud-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="webcam-stage">
            {mediaStream ? (
              <video
                ref={videoRef}
                className="webcam-video"
                autoPlay
                muted
                playsInline
              />
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                  color: '#e2e8f0',
                  textAlign: 'center',
                  padding: 24,
                }}
              >
                <div
                  className="avatar-circle"
                  style={{ width: 64, height: 64, fontSize: 20, background: '#312e81', color: '#e0e7ff' }}
                >
                  {getInitials(selectedCandidate?.full_name || 'Candidate')}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>
                  {visionMode === 'simulated'
                    ? 'Simulated Vision HUD Mode Active'
                    : 'Proctoring Stage Standby'}
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', maxWidth: 320 }}>
                  {visionMode === 'simulated'
                    ? 'Edge gaze, tab-switch telemetry, and acoustic analysis continue smoothly without hardware camera access.'
                    : 'Click "Start Camera & Mic" for live WebRTC capture or start answering below to begin.'}
                </div>
              </div>
            )}

            <div className="hud-overlay">
              <div className="hud-row">
                <span className="hud-pill">
                  <span className="hud-rec-dot" />
                  <span>{formatDuration(sessionSeconds)}</span>
                </span>
                <span className="hud-pill">
                  <Icons.Eye size={13} />
                  <span>Gaze Focus: {gazeFocusPct}%</span>
                </span>
                <span className="hud-pill">
                  <Icons.Shield size={13} />
                  <span>Tab Switches: {tabSwitches}</span>
                </span>
              </div>

              <div className="hud-row">
                <span className="hud-pill">
                  <span>WPM: {liveWpm || 0}</span>
                </span>
                <span className="hud-pill">
                  <span>Fillers: {totalFillers}</span>
                </span>
                <span className="hud-pill">
                  <span>{geminiLive ? 'Gemini Live' : 'Local Heuristic'}</span>
                  <div className="audio-meter-bars" aria-hidden="true">
                    {audioLevels.map((lvl, idx) => (
                      <span
                        key={idx}
                        className="audio-meter-bar"
                        style={{ height: `${Math.max(4, Math.round((lvl / 100) * 20))}px` }}
                      />
                    ))}
                  </div>
                </span>
              </div>
            </div>
          </div>

          <div className="content-card" style={{ gap: 12 }}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">Current Interview Prompt</h3>
                <span className="form-hint">
                  Role Context: {selectedJob?.title || 'Technical / Academic Candidate'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="secondary-action-btn"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={handleSpeakQuestion}
                >
                  <Icons.Play size={13} />
                  <span>Speak Question</span>
                </button>
                <button
                  type="button"
                  className={dictating ? 'danger-action-btn' : 'secondary-action-btn'}
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={handleToggleDictation}
                >
                  <Icons.Mic size={13} />
                  <span>{dictating ? 'Stop Dictation' : 'Voice Dictation'}</span>
                </button>
              </div>
            </div>

            <div className="star-card">
              <span className="star-card-label">Question {askedQuestions.length + 1}</span>
              <p style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-main)' }}>
                {currentQuestion}
              </p>
            </div>

            <textarea
              aria-label="Interview response input"
              className="form-textarea"
              style={{ minHeight: 120 }}
              placeholder="Type or dictate your STAR response (Situation, Task, Action, Result with quantified metrics)..."
              value={answerText}
              onChange={(e) => {
                if (!sessionActive) setSessionActive(true)
                setAnswerText(e.target.value)
              }}
            />

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <span className="form-hint">
                {currentWords} words · {liveFillerCount} filler(s) in draft · Integrity {integrityScore}%
              </span>
              <button
                type="button"
                className="primary-action-btn"
                disabled={evaluating || !answerText.trim()}
                onClick={handleSubmitAnswer}
              >
                <Icons.Send size={14} />
                <span>{evaluating ? 'Evaluating...' : 'Submit Answer & Evaluate'}</span>
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="content-card" style={{ gap: 12 }}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <h3 className="card-title">Live Transcript & Evaluator Feed</h3>
              <span className="form-hint">{evaluationsHistory.length} turn(s) scored</span>
            </div>

            <div className="transcript-box">
              {transcript.length === 0 ? (
                <div className="empty-state-box" style={{ padding: 20 }}>
                  <Icons.Mic size={22} />
                  <span>
                    Submit an answer to see your live transcript, acoustic pacing, and AI STAR evaluation.
                  </span>
                </div>
              ) : (
                transcript.map((entry) => (
                  <div key={entry.id} className="transcript-entry">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        alignItems: 'center',
                      }}
                    >
                      <span className="transcript-speaker">{entry.speaker}</span>
                      {entry.meta && <span className="form-hint">{entry.meta}</span>}
                    </div>
                    <div>{entry.text}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          {latestEvaluation && (
            <div className="content-card" style={{ gap: 14 }}>
              <div className="ats-gauge-card">
                <div className="ats-gauge-header">
                  <div>
                    <div className="card-title">Latest Turn STAR Verdict</div>
                    <div className="form-hint">{latestEvaluation.verdict}</div>
                  </div>
                  <div className="ats-score-value">{latestEvaluation.compositeScore}%</div>
                </div>
                <div className="telemetry-grid">
                  <div className="telemetry-card">
                    <span className="telemetry-label">Technical</span>
                    <span className="telemetry-value">{latestEvaluation.technicalScore}%</span>
                  </div>
                  <div className="telemetry-card">
                    <span className="telemetry-label">Communication</span>
                    <span className="telemetry-value">{latestEvaluation.communicationScore}%</span>
                  </div>
                  <div className="telemetry-card">
                    <span className="telemetry-label">STAR Problem Solving</span>
                    <span className="telemetry-value">{latestEvaluation.problemSolvingScore}%</span>
                  </div>
                </div>
              </div>

              <div className="star-grid">
                {STAR_AXIS_CARDS.map((axis) => (
                  <div key={axis.key} className="star-card">
                    <span className="star-card-label">{axis.label}</span>
                    <p className="star-card-text">
                      {latestEvaluation.starBreakdown?.[axis.key]}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {toArraySafe(sessions).length > 0 && (
            <div className="content-card" style={{ gap: 10 }}>
              <div className="card-header-row" style={{ marginBottom: 0 }}>
                <span className="card-title">
                  Saved Interview Sessions ({toArraySafe(sessions).length})
                </span>
                <span className="form-hint">Atlas `interviewsessions`</span>
              </div>
              {toArraySafe(sessions)
                .slice(0, 2)
                .map((ses) => (
                  <div key={ses.session_id} className="transcript-entry">
                    <div className="transcript-speaker">
                      {ses.session_id} · {ses.candidate_id} · {ses.average_wpm} WPM · Gaze{' '}
                      {ses.gaze_focus_pct}%
                    </div>
                    <div className="form-hint">
                      {ses.transcript?.length || 0} logged turn(s) · {ses.status}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Module 4: Reports Center featuring a 5-axis CompetencyRadar selector,
 * RFC-4180 CSV placement export, sealed letter registry, and clickable leaderboard.
 */
export function ReportsCenterPanel({
  candidates = [],
  openings = [],
  evaluations = [],
  letters = [],
  onOpenDossier,
  showToast,
}) {
  const safeCandidates = useMemo(() => (Array.isArray(candidates) ? candidates : []), [candidates])
  const safeOpenings = useMemo(() => (Array.isArray(openings) ? openings : []), [openings])
  const safeEvaluations = useMemo(
    () => (Array.isArray(evaluations) ? evaluations : []),
    [evaluations]
  )
  const safeLetters = useMemo(() => (Array.isArray(letters) ? letters : []), [letters])

  const openingById = useMemo(
    () => new Map(safeOpenings.map((job) => [job.opening_id, job])),
    [safeOpenings]
  )

  const evalByCandidateId = useMemo(() => {
    const map = new Map()
    for (const ev of safeEvaluations) {
      if (!ev?.candidate_id) continue
      const existing = map.get(ev.candidate_id)
      if (!existing) {
        map.set(ev.candidate_id, ev)
      } else {
        const prevTime = new Date(existing.createdAt || 0).getTime()
        const currTime = new Date(ev.createdAt || 0).getTime()
        if (currTime >= prevTime) map.set(ev.candidate_id, ev)
      }
    }
    return map
  }, [safeEvaluations])

  const letterByCandidateId = useMemo(() => {
    const map = new Map()
    for (const ltr of safeLetters) {
      if (ltr?.candidate_id && !map.has(ltr.candidate_id)) {
        map.set(ltr.candidate_id, ltr)
      }
    }
    return map
  }, [safeLetters])

  const leaderboardRows = useMemo(() => {
    return safeCandidates
      .map((cand) => {
        const evaluation = evalByCandidateId.get(cand.candidate_id) || null
        const opening = openingById.get(cand.opening_id) || null
        const letter = letterByCandidateId.get(cand.candidate_id) || null
        const rankScore = evaluation
          ? Number(evaluation.composite_score) || 0
          : (Number(cand.ats_score) || 0) * 0.5
        return { cand, evaluation, opening, letter, rankScore }
      })
      .sort((a, b) => b.rankScore - a.rankScore)
  }, [safeCandidates, evalByCandidateId, openingById, letterByCandidateId])

  const [selectedCandidateId, setSelectedCandidateId] = useState('')

  const selectedRow = useMemo(
    () =>
      leaderboardRows.find((r) => r.cand.candidate_id === selectedCandidateId) ||
      leaderboardRows.find((r) => r.evaluation) ||
      leaderboardRows[0] ||
      null,
    [leaderboardRows, selectedCandidateId]
  )

  const radarMetrics = useMemo(() => {
    if (!selectedRow) return {}
    const { cand, evaluation } = selectedRow
    return {
      ats_score: cand.ats_score ?? 0,
      technical_score: evaluation?.technical_score ?? 0,
      communication_score: evaluation?.communication_score ?? 0,
      integrity_score: evaluation?.integrity_score ?? (evaluation ? 100 : 0),
      problem_solving_score: evaluation?.problem_solving_score ?? 0,
    }
  }, [selectedRow])

  const avgComposite = useMemo(() => {
    const evaluated = leaderboardRows.filter((r) => r.evaluation)
    if (evaluated.length === 0) return 0
    const sum = evaluated.reduce(
      (acc, r) => acc + (Number(r.evaluation.composite_score) || 0),
      0
    )
    return Math.round((sum / evaluated.length) * 10) / 10
  }, [leaderboardRows])

  const sealedCount = useMemo(
    () => safeLetters.filter((l) => l.is_sealed !== false).length,
    [safeLetters]
  )

  const kpiCards = [
    {
      label: 'Total Candidates',
      value: safeCandidates.length,
      tone: 'purple',
      icon: <Icons.Users size={22} />,
    },
    {
      label: 'AI Evaluations',
      value: evalByCandidateId.size,
      tone: 'cyan',
      icon: <Icons.Shield size={22} />,
    },
    {
      label: 'Avg Composite Score',
      value: `${avgComposite}%`,
      tone: 'blue',
      icon: <Icons.Trophy size={22} />,
    },
    {
      label: 'Sealed Letters Issued',
      value: sealedCount,
      tone: 'green',
      icon: <Icons.Award size={22} />,
    },
  ]

  const handleExportCsv = () => {
    const headers = [
      'candidate_id',
      'full_name',
      'email',
      'tenant_id',
      'opening_title',
      'ats_score',
      'composite_score',
      'technical_score',
      'communication_score',
      'integrity_score',
      'status',
      'verdict',
    ]

    const dataLines = leaderboardRows.map(({ cand, evaluation, opening }) =>
      [
        cand.candidate_id || '',
        cand.full_name || '',
        cand.email || '',
        cand.tenant_id || '',
        opening?.title || cand.opening_id || '',
        cand.ats_score ?? 0,
        evaluation?.composite_score ?? '',
        evaluation?.technical_score ?? '',
        evaluation?.communication_score ?? '',
        evaluation?.integrity_score ?? '',
        cand.status || '',
        evaluation?.verdict || 'Pending Evaluation',
      ]
        .map(escapeCsvCell)
        .join(',')
    )

    const csvContent = [headers.join(','), ...dataLines].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'talentpulse_placement_report.csv'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    showToast?.(
      `Exported ${leaderboardRows.length} candidate record(s) to talentpulse_placement_report.csv`,
      'success'
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="kpi-grid">
        {kpiCards.map((card) => (
          <div key={card.label} className="kpi-card">
            <div className={`kpi-icon-box kpi-icon-box--${card.tone}`}>{card.icon}</div>
            <div className="kpi-info">
              <span className="kpi-label">{card.label}</span>
              <div className="kpi-value-row">
                <span className="kpi-value">{card.value}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="filter-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label className="form-label" htmlFor="reports-cand-select" style={{ margin: 0 }}>
            5-Axis Competency Inspection:
          </label>
          <select
            id="reports-cand-select"
            className="select-filter-sm"
            value={selectedRow?.cand.candidate_id || ''}
            onChange={(e) => setSelectedCandidateId(e.target.value)}
          >
            {leaderboardRows.length === 0 ? (
              <option value="">No candidates</option>
            ) : (
              leaderboardRows.map(({ cand, evaluation }) => (
                <option key={cand.candidate_id} value={cand.candidate_id}>
                  {cand.full_name} —{' '}
                  {evaluation
                    ? `${evaluation.composite_score}% Composite`
                    : `${cand.ats_score ?? 0}% ATS`}
                </option>
              ))
            )}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {selectedRow && (
            <button
              type="button"
              className="secondary-action-btn"
              onClick={() => onOpenDossier?.(selectedRow.cand)}
            >
              <Icons.Eye size={15} />
              <span>Open Candidate Dossier</span>
            </button>
          )}
          <button type="button" className="primary-action-btn" onClick={handleExportCsv}>
            <Icons.Download size={15} />
            <span>Export Placement CSV</span>
          </button>
        </div>
      </div>

      {selectedRow ? (
        <div className="dossier-grid-2">
          <div className="content-card" style={{ gap: 12 }}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">{selectedRow.cand.full_name} · Competency Radar</h3>
                <p className="form-hint">
                  {selectedRow.opening?.title || selectedRow.cand.opening_id} ·{' '}
                  {getTenantLabel(selectedRow.cand.tenant_id)}
                </p>
              </div>
              <span className={`status-badge ${selectedRow.cand.status || 'applied'}`}>
                {formatStatusLabel(selectedRow.cand.status || 'applied')}
              </span>
            </div>
            <CompetencyRadar metrics={radarMetrics} />
          </div>

          <div className="content-card" style={{ gap: 14 }}>
            <div className="ats-gauge-card">
              <div className="ats-gauge-header">
                <div>
                  <div className="card-title">Placement Readiness & Verdict</div>
                  <div className="form-hint">
                    {selectedRow.evaluation?.verdict || 'Awaiting live AI interview evaluation'}
                  </div>
                </div>
                <div className="ats-score-value">
                  {selectedRow.evaluation
                    ? `${Math.round(Number(selectedRow.evaluation.composite_score) || 0)}%`
                    : `${Math.round(Number(selectedRow.cand.ats_score) || 0)}%`}
                </div>
              </div>
            </div>

            <div className="telemetry-grid">
              <div className="telemetry-card">
                <span className="telemetry-label">ATS Score</span>
                <span className="telemetry-value">
                  {Math.round(Number(selectedRow.cand.ats_score) || 0)}%
                </span>
              </div>
              <div className="telemetry-card">
                <span className="telemetry-label">Technical</span>
                <span className="telemetry-value">
                  {selectedRow.evaluation ? `${selectedRow.evaluation.technical_score}%` : '—'}
                </span>
              </div>
              <div className="telemetry-card">
                <span className="telemetry-label">Integrity</span>
                <span className="telemetry-value">
                  {selectedRow.evaluation ? `${selectedRow.evaluation.integrity_score}%` : '—'}
                </span>
              </div>
            </div>

            <div className="star-card">
              <span className="star-card-label">Sealed Letters & Appointments Registry</span>
              {safeLetters.length === 0 ? (
                <p className="star-card-text">No official letters issued yet.</p>
              ) : (
                <div className="test-case-list" style={{ marginTop: 4 }}>
                  {safeLetters.map((ltr) => {
                    const matchedCand = safeCandidates.find(
                      (c) => c.candidate_id === ltr.candidate_id
                    )
                    return (
                      <div
                        key={ltr.letter_id}
                        className="test-case-row passed"
                        style={{ cursor: matchedCand ? 'pointer' : 'default' }}
                        onClick={() => matchedCand && onOpenDossier?.(matchedCand)}
                      >
                        <div>
                          <strong>{ltr.candidate_name}</strong> · {ltr.designation}
                        </div>
                        <span className="status-badge active">
                          {ltr.letter_type === 'appointment_order'
                            ? 'Appointment Order'
                            : 'Offer Letter'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="empty-state-box">
          <Icons.BarChart size={24} />
          <span>No candidate records available for placement reporting.</span>
        </div>
      )}

      <div className="content-card" style={{ gap: 14 }}>
        <div className="card-header-row" style={{ marginBottom: 0 }}>
          <div>
            <h3 className="card-title">Placement & Evaluation Leaderboard</h3>
            <p className="form-hint">
              Click any candidate row to open their complete intelligence dossier.
            </p>
          </div>
          <span className="form-hint">{leaderboardRows.length} Candidate(s)</span>
        </div>

        {leaderboardRows.length === 0 ? (
          <div className="empty-state-box">
            <span>No candidates found in this tenant scope.</span>
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Role & Tenant</th>
                  <th>ATS</th>
                  <th>Composite</th>
                  <th>Tech / Comm / Integrity</th>
                  <th>Status</th>
                  <th>Official Letter</th>
                </tr>
              </thead>
              <tbody>
                {leaderboardRows.map(({ cand, evaluation, opening, letter }) => (
                  <tr
                    key={cand.candidate_id}
                    style={{ cursor: 'pointer' }}
                    tabIndex={0}
                    onClick={() => onOpenDossier?.(cand)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onOpenDossier?.(cand)
                      }
                    }}
                  >
                    <td>
                      <div className="candidate-mini-info">
                        <div className="avatar-circle">{getInitials(cand.full_name)}</div>
                        <div>
                          <div className="c-name">{cand.full_name}</div>
                          <div className="c-role">
                            {cand.candidate_id} · {cand.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="c-name">{opening?.title || cand.opening_id}</div>
                      <div className="c-role">{getTenantShortLabel(cand.tenant_id)}</div>
                    </td>
                    <td>
                      <span className="match-score-badge">
                        {Math.round(Number(cand.ats_score) || 0)}%
                      </span>
                    </td>
                    <td>
                      <strong>
                        {evaluation ? `${evaluation.composite_score}%` : 'Pending'}
                      </strong>
                    </td>
                    <td>
                      {evaluation
                        ? `${evaluation.technical_score}% / ${evaluation.communication_score}% / ${evaluation.integrity_score}%`
                        : '—'}
                    </td>
                    <td>
                      <span className={`status-badge ${cand.status || 'applied'}`}>
                        {formatStatusLabel(cand.status || 'applied')}
                      </span>
                    </td>
                    <td>
                      {letter ? (
                        <span className="status-badge active">
                          {letter.is_sealed !== false ? 'Sealed' : 'Issued'} · {letter.letter_id}
                        </span>
                      ) : (
                        <span className="form-hint">Not Issued</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
