import { useEffect, useMemo, useState } from 'react'
import { SAMPLE_RESUMES } from '../data/fallbackData.js'
import { api, getAuthToken, setAuthToken } from '../services/api.js'
import {
  analyzeResumeAgainstJob,
  buildExecutiveBrief,
  computeCohortRanks,
  getHireSignalClass,
} from '../utils/atsEngine.js'
import {
  generateBlueprintDraft,
  INTERVIEW_STAGES,
  SUBJECT_CATALOG,
} from '../utils/aiGateway.js'
import { CompetencyRadar } from './Charts.jsx'
import { Icons } from './Icons.jsx'

const DEMO_ACCOUNTS = import.meta.env.DEV
  ? [
      {
        id: 'demo-poly-hr',
        label: 'Dr. V. K. Patil',
        subtitle: 'Govt Polytechnic · HR',
        user_id: 'USR-HR-01',
        name: 'Dr. V. K. Patil (Principal & Head HR)',
        email: 'principal@govtpoly.ac.in',
        password: 'AdminPassword@2026',
        role: 'hr_recruiter',
        tenant_id: 'govt_polytechnic',
      },
      {
        id: 'demo-apex-hr',
        label: 'Vikram Mehta',
        subtitle: 'Apex Systems · HR Lead',
        user_id: 'USR-HR-02',
        name: 'Vikram Mehta (Talent Acquisition Lead)',
        email: 'hr@apexsystems.com',
        password: 'ApexLead@2026',
        role: 'hr_recruiter',
        tenant_id: 'apex_systems',
      },
      {
        id: 'demo-cand-sarah',
        label: 'Sarah Jones',
        subtitle: 'Candidate · Govt Poly',
        user_id: 'USR-CAND-01',
        name: 'Sarah Jones',
        email: 'sarah.jones@example.com',
        password: 'Password@123',
        role: 'candidate',
        tenant_id: 'govt_polytechnic',
      },
      {
        id: 'demo-global-admin',
        label: 'Atharva Teli',
        subtitle: 'Global System Admin · Multi-Tenant',
        user_id: 'USR-ADMIN-01',
        name: 'Atharva Teli (System & Database Admin)',
        email: 'atharva.teli4711@gmail.com',
        password: 'SuperAdmin@2026',
        role: 'admin',
        tenant_id: 'govt_polytechnic',
      },
    ]
  : []

const STATUS_ACTIONS = [
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'evaluated', label: 'Evaluated' },
  { value: 'hired', label: 'Hired' },
  { value: 'rejected', label: 'Rejected' },
]

function formatStatusLabel(status = '') {
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function getTenantLabel(tenantId) {
  return tenantId === 'apex_systems'
    ? 'Apex Software Systems'
    : 'Government Polytechnic Institute (PCET)'
}

function getDefaultAuthority(tenantId) {
  return tenantId === 'apex_systems'
    ? 'Talent Acquisition Director, Apex Software Systems'
    : 'Office of the Principal, Government Polytechnic Institute'
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'TP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function getAtsTierClass(score) {
  if (score >= 75) return 'high'
  if (score >= 50) return 'medium'
  return 'low'
}

function ModalShell({ onClose, title, subtitle, size = 'md', busy = false, children, footer }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [busy, onClose])

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose?.()
        }
      }}
    >
      <div className={`modal-card modal-card--${size}`}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
          >
            <Icons.X size={16} />
          </button>
        </div>

        {children}

        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  )
}

function PostJobModalContent({ onClose, onSubmit, defaultTenant }) {
  const [title, setTitle] = useState('')
  const [department, setDepartment] = useState('')
  const [tenantId, setTenantId] = useState(defaultTenant || 'govt_polytechnic')
  const [description, setDescription] = useState('')
  const [skillsText, setSkillsText] = useState('')
  const [minExperienceYears, setMinExperienceYears] = useState('1')
  const [vacancies, setVacancies] = useState('1')
  const [salaryRange, setSalaryRange] = useState('')
  const [difficultyLevel, setDifficultyLevel] = useState('intermediate')
  const [sourceMode, setSourceMode] = useState('hybrid')
  const [strictness, setStrictness] = useState('balanced')
  const [passCutoffPct, setPassCutoffPct] = useState('85')
  const [subjectsText, setSubjectsText] = useState('')
  const [autoDraftBlueprint, setAutoDraftBlueprint] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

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

  const toggleSubjectTag = (subj) => {
    const current = subjectsText.split(',').map((s) => s.trim()).filter(Boolean)
    const exists = current.some((s) => s.toLowerCase() === subj.toLowerCase())
    const next = exists
      ? current.filter((s) => s.toLowerCase() !== subj.toLowerCase())
      : [...current, subj]
    setSubjectsText(next.join(', '))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!title.trim() || !department.trim() || !description.trim()) {
      setError('Please fill in Job Title, Department, and Role Description.')
      return
    }
    if (parsedSkills.length === 0) {
      setError('Add at least one required skill (comma-separated).')
      return
    }

    const prefix = tenantId === 'apex_systems' ? 'APEX' : 'POLY'
    const chosenSubjects = subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name, weight: 25 }))
    const blueprint = autoDraftBlueprint
      ? generateBlueprintDraft({
          title: title.trim(),
          department: department.trim(),
          required_skills: parsedSkills,
          subjects: chosenSubjects,
          difficulty_level: difficultyLevel,
          source_mode: sourceMode,
          strictness,
          pass_cutoff_pct: Number(passCutoffPct) || 85,
          min_integrity_pct: 80,
        })
      : {
          difficulty_level: difficultyLevel,
          source_mode: sourceMode,
          strictness,
          pass_cutoff_pct: Math.max(40, Math.min(98, Number(passCutoffPct) || 85)),
          min_integrity_pct: 80,
          subjects: chosenSubjects,
          question_bank: [],
        }

    const payload = {
      opening_id: `JOB-${prefix}-${String(Date.now()).slice(-4)}`,
      title: title.trim(),
      department: department.trim(),
      tenant_id: tenantId,
      description: description.trim(),
      required_skills: parsedSkills,
      min_experience_years: Math.max(0, Number(minExperienceYears) || 0),
      vacancies: Math.max(1, Number(vacancies) || 1),
      salary_range: salaryRange.trim() || 'Competitive CTC',
      status: 'active',
      interview_blueprint: blueprint,
    }

    try {
      setSubmitting(true)
      setError('')
      await onSubmit?.(payload)
      onClose?.()
    } catch (err) {
      setError(err?.message || 'Unable to publish job opening.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalShell
      onClose={onClose}
      title="Post New Job Opening"
      subtitle="Publish a role to the multi-tenant recruitment board with live ATS skill matching."
      size="md"
      busy={submitting}
      footer={
        <>
          <button type="button" className="secondary-action-btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" form="post-job-form" className="primary-action-btn" disabled={submitting}>
            <Icons.Plus size={15} />
            <span>{submitting ? 'Publishing...' : 'Publish Job Opening'}</span>
          </button>
        </>
      }
    >
      <form id="post-job-form" className="modal-body" onSubmit={handleSubmit}>
        {error && <div className="form-error">{error}</div>}

        <div className="form-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="pj-title">Job Title *</label>
            <input
              id="pj-title"
              className="form-input"
              type="text"
              placeholder="e.g., Full-Stack MERN Engineer"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="pj-dept">Department *</label>
            <input
              id="pj-dept"
              className="form-input"
              type="text"
              placeholder="e.g., Information Technology"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="pj-tenant">Organization / Tenant</label>
            <select
              id="pj-tenant"
              className="form-select"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
            >
              <option value="govt_polytechnic">Government Polytechnic (PCET)</option>
              <option value="apex_systems">Apex Software Systems</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="pj-salary">Compensation / Pay Band</label>
            <input
              id="pj-salary"
              className="form-input"
              type="text"
              placeholder="e.g., ₹8,00,000 - ₹14,00,000 CTC"
              value={salaryRange}
              onChange={(e) => setSalaryRange(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="pj-exp">Min. Experience (Years)</label>
            <input
              id="pj-exp"
              className="form-input"
              type="number"
              min="0"
              max="30"
              value={minExperienceYears}
              onChange={(e) => setMinExperienceYears(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="pj-vacancies">Vacancies</label>
            <input
              id="pj-vacancies"
              className="form-input"
              type="number"
              min="1"
              max="100"
              value={vacancies}
              onChange={(e) => setVacancies(e.target.value)}
            />
          </div>

          <div className="form-field form-field--full">
            <label className="form-label" htmlFor="pj-skills">
              <span>Required Skills (comma-separated) *</span>
              <span className="form-hint">{parsedSkills.length} tags</span>
            </label>
            <input
              id="pj-skills"
              className="form-input"
              type="text"
              placeholder="React, Node.js, Express, MongoDB, Docker"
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
            <label className="form-label" htmlFor="pj-desc">Role Description *</label>
            <textarea
              id="pj-desc"
              className="form-textarea"
              placeholder="Describe core responsibilities, tech stack expectations, and instructional or engineering scope..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="form-field form-field--full blueprint-inline-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <span className="form-label" style={{ marginBottom: 0 }}>
                <Icons.Sparkles size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                Interview Criteria, Difficulty & Question Baseline
              </span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoDraftBlueprint}
                  onChange={(e) => setAutoDraftBlueprint(e.target.checked)}
                />
                <span>Auto-generate editable Stage 1–4 Questions & Model Answers</span>
              </label>
            </div>

            <div className="form-grid" style={{ gap: 10 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="pj-diff">Difficulty Level</label>
                <select id="pj-diff" className="form-select" value={difficultyLevel} onChange={(e) => setDifficultyLevel(e.target.value)}>
                  <option value="foundation">Foundation (Junior / Entry)</option>
                  <option value="intermediate">Intermediate (Standard)</option>
                  <option value="senior_hard">Senior-Hard (Architecture & Scale)</option>
                  <option value="adaptive_ladder">Adaptive Ladder (Dynamic)</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="pj-mode">Question Mode</label>
                <select id="pj-mode" className="form-select" value={sourceMode} onChange={(e) => setSourceMode(e.target.value)}>
                  <option value="hybrid">Hybrid Mix (Baseline Bank + Adaptive)</option>
                  <option value="custom_bank">Custom Question Bank Only</option>
                  <option value="auto">Auto-Generated from Role & Subjects</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="pj-strict">Engine Strictness</label>
                <select id="pj-strict" className="form-select" value={strictness} onChange={(e) => setStrictness(e.target.value)}>
                  <option value="lenient">Lenient (+3% Concept Buffer)</option>
                  <option value="balanced">Balanced (Enterprise Standard)</option>
                  <option value="strict">Strict (-4% High Rigor)</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="pj-cutoff">Auto-Shortlist Cutoff (%)</label>
                <input
                  id="pj-cutoff"
                  className="form-input"
                  type="number"
                  min="40"
                  max="98"
                  value={passCutoffPct}
                  onChange={(e) => setPassCutoffPct(e.target.value)}
                />
              </div>
              <div className="form-field form-field--full">
                <label className="form-label" htmlFor="pj-subjects">Target Subjects / Evaluation Topics</label>
                <input
                  id="pj-subjects"
                  className="form-input"
                  type="text"
                  placeholder="e.g., Database Management (DBMS), Data Structures, Pedagogy"
                  value={subjectsText}
                  onChange={(e) => setSubjectsText(e.target.value)}
                />
                <div className="tag-list" style={{ marginTop: 6 }}>
                  {SUBJECT_CATALOG.slice(0, 6).map((subj) => {
                    const active = subjectsText.toLowerCase().includes(subj.toLowerCase())
                    return (
                      <button
                        key={subj}
                        type="button"
                        className={`filter-pill ${active ? 'active' : ''}`}
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        onClick={() => toggleSubjectTag(subj)}
                      >
                        {active ? '✓ ' : '+ '}
                        {subj}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </ModalShell>
  )
}

/**
 * Modal for Institution / HR users to publish a new job opening.
 */
export function PostJobModal({ isOpen, onClose, onSubmit, defaultTenant = 'govt_polytechnic' }) {
  if (!isOpen) return null
  return (
    <PostJobModalContent
      key={defaultTenant || 'govt_polytechnic'}
      onClose={onClose}
      onSubmit={onSubmit}
      defaultTenant={defaultTenant}
    />
  )
}

function ApplyJobModalContent({ onClose, job, onSubmit, onScoreResume }) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [resumeText, setResumeText] = useState('')
  const [challengeQuestion, setChallengeQuestion] = useState('')
  const [challengeToken, setChallengeToken] = useState('')
  const [challengeAnswer, setChallengeAnswer] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const hasJwtSession = Boolean(getAuthToken())

  useEffect(() => {
    if (hasJwtSession) return undefined
    let active = true
    api.getChallenge()
      .then((res) => {
        if (!active || !res?.data) return
        setChallengeQuestion(res.data.question || '')
        setChallengeToken(res.data.challengeToken || '')
      })
      .catch(() => {})
    return () => { active = false }
  }, [hasJwtSession])

  const liveAnalysis = useMemo(() => {
    if (typeof onScoreResume === 'function') {
      return onScoreResume(resumeText, job)
    }
    return analyzeResumeAgainstJob(resumeText, job || {})
  }, [resumeText, job, onScoreResume])

  const atsScore = Math.max(0, Math.min(100, Number(liveAnalysis?.atsScore) || 0))
  const matchedSkills = Array.isArray(liveAnalysis?.matchedSkills) ? liveAnalysis.matchedSkills : []
  const missingSkills = Array.isArray(liveAnalysis?.missingSkills) ? liveAnalysis.missingSkills : []

  const handleLoadSample = (sampleId) => {
    const preset = SAMPLE_RESUMES.find((item) => item.id === sampleId)
    if (!preset) return
    setResumeText(preset.text)
    if (!fullName.trim()) {
      setFullName(preset.candidateName)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!fullName.trim() || !email.trim() || !phone.trim()) {
      setError('Please enter your full name, email address, and phone number.')
      return
    }
    if (!resumeText.trim()) {
      setError('Please paste your resume text or load a benchmark sample for ATS scoring.')
      return
    }
    if (!hasJwtSession && challengeToken && !challengeAnswer.trim()) {
      setError('Please solve the human verification question before submitting.')
      return
    }

    const payload = {
      candidate_id: `CAND-${String(Date.now()).slice(-4)}`,
      opening_id: job?.opening_id,
      tenant_id: job?.tenant_id || 'govt_polytechnic',
      full_name: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      resumeText: resumeText.trim(),
      resume_text: resumeText.trim(),
      extracted_skills: matchedSkills,
      matched_skills: matchedSkills,
      missing_skills: missingSkills,
      ats_score: atsScore,
      status: 'applied',
      ...(!hasJwtSession && challengeToken
        ? {
            challengeToken,
            challengeAnswer: challengeAnswer.trim(),
            honeypot,
          }
        : {}),
    }

    try {
      setSubmitting(true)
      setError('')
      await onSubmit?.(payload, { isPublicApply: !hasJwtSession && Boolean(challengeToken) })
      onClose?.()
    } catch (err) {
      setError(err?.message || 'Failed to submit application.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalShell
      onClose={onClose}
      title={job ? `Apply: ${job.title}` : 'Submit Application'}
      subtitle={
        job
          ? `${getTenantLabel(job.tenant_id)} · ${job.department || 'General'} · ${job.salary_range || 'Competitive'}`
          : 'Complete your profile and run live ATS evaluation before submitting.'
      }
      size="lg"
      busy={submitting}
      footer={
        <>
          <button type="button" className="secondary-action-btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" form="apply-job-form" className="primary-action-btn" disabled={submitting}>
            <Icons.Send size={15} />
            <span>{submitting ? 'Submitting...' : `Submit Application (${atsScore}% ATS)`}</span>
          </button>
        </>
      }
    >
      <form id="apply-job-form" className="modal-body" onSubmit={handleSubmit}>
        {error && <div className="form-error">{error}</div>}

        <div className="form-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="aj-name">Full Name *</label>
            <input
              id="aj-name"
              className="form-input"
              type="text"
              placeholder="e.g., Sarah Jones"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="aj-email">Email Address *</label>
            <input
              id="aj-email"
              className="form-input"
              type="email"
              placeholder="sarah.jones@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="form-field form-field--full">
            <label className="form-label" htmlFor="aj-phone">Phone Number *</label>
            <input
              id="aj-phone"
              className="form-input"
              type="tel"
              placeholder="+91 98234 56781"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="form-field form-field--full">
            <div className="form-label">
              <label htmlFor="aj-resume">Resume Content (Live ATS Analysis) *</label>
              <div className="filter-pills-group">
                {SAMPLE_RESUMES.slice(0, 2).map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    className="filter-pill"
                    onClick={() => handleLoadSample(sample.id)}
                  >
                    <Icons.Sparkles size={12} />
                    <span>{sample.tier === 'high' ? 'High-Match Sample' : 'Median Sample'}</span>
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="aj-resume"
              className="form-textarea"
              style={{ minHeight: '140px' }}
              placeholder="Paste your resume text (Experience, Skills, Education, Quantified Results)..."
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
            />
          </div>

          {!hasJwtSession && challengeQuestion && (
            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="aj-challenge">
                {challengeQuestion}
              </label>
              <input
                id="aj-challenge"
                className="form-input"
                type="text"
                inputMode="numeric"
                placeholder="Enter verification sum"
                value={challengeAnswer}
                onChange={(e) => setChallengeAnswer(e.target.value)}
              />
              <input
                type="text"
                tabIndex={-1}
                aria-hidden="true"
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
              />
            </div>
          )}
        </div>

        <div className="ats-gauge-card">
          <div className="ats-gauge-header">
            <div>
              <div className="card-title">Live ATS Compatibility Preview</div>
              <div className="form-hint">
                Skill Match: {liveAnalysis?.skillMatchPct ?? 0}% · Quantification: {liveAnalysis?.quantificationScore ?? 0}% · Format: {liveAnalysis?.formatScore ?? 0}%
              </div>
            </div>
            <div className="ats-score-value">{atsScore}%</div>
          </div>

          <div className="ats-progress-track">
            <div
              className={`ats-progress-fill ${getAtsTierClass(atsScore)}`}
              style={{ width: `${atsScore}%` }}
            />
          </div>

          {(matchedSkills.length > 0 || missingSkills.length > 0) && (
            <div className="tag-list">
              {matchedSkills.map((skill) => (
                <span key={`m-${skill}`} className="tag-matched">
                  <Icons.Check size={12} />
                  {skill}
                </span>
              ))}
              {missingSkills.map((skill) => (
                <span key={`x-${skill}`} className="tag-missing">
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>
      </form>
    </ModalShell>
  )
}

/**
 * Candidate Job Application modal with live ATS resume scoring and skill-gap preview.
 */
export function ApplyJobModal({ isOpen, onClose, job, onSubmit, onScoreResume }) {
  if (!isOpen) return null
  return (
    <ApplyJobModalContent
      key={job?.opening_id || 'apply'}
      onClose={onClose}
      job={job}
      onSubmit={onSubmit}
      onScoreResume={onScoreResume}
    />
  )
}

function CandidateDossierContent({
  onClose,
  candidate,
  candidates = [],
  evaluation,
  letter,
  session,
  job,
  onStatusChange,
  onIssueLetter,
}) {
  const tenantId = candidate?.tenant_id || job?.tenant_id || 'govt_polytechnic'
  const [activeTab, setActiveTab] = useState('overview')
  const [statusBusy, setStatusBusy] = useState(false)
  const [letterBusy, setLetterBusy] = useState(false)
  const [letterError, setLetterError] = useState('')
  const [sealVerification, setSealVerification] = useState(null)
  const [sealChecking, setSealChecking] = useState(false)

  const handleVerifySeal = async () => {
    if (!letter?.letter_id || sealChecking) return
    try {
      setSealChecking(true)
      const res = await api.verifyLetterSeal(letter.letter_id)
      setSealVerification(res)
    } catch (err) {
      setSealVerification({ verified: false, reason: err?.message || 'Unable to verify signature online' })
    } finally {
      setSealChecking(false)
    }
  }

  const [letterType, setLetterType] = useState(
    tenantId === 'govt_polytechnic' ? 'appointment_order' : 'offer_letter'
  )
  const [designation, setDesignation] = useState(job?.title || '')
  const [department, setDepartment] = useState(job?.department || '')
  const [compensationDetails, setCompensationDetails] = useState(job?.salary_range || '')
  const [joiningDate, setJoiningDate] = useState('01-Nov-2026')
  const [issuedBy, setIssuedBy] = useState(getDefaultAuthority(tenantId))

  const requiredSkills = useMemo(
    () => (Array.isArray(job?.required_skills) ? job.required_skills : []),
    [job]
  )
  const candidateSkills = useMemo(
    () => (Array.isArray(candidate?.extracted_skills) ? candidate.extracted_skills : []),
    [candidate]
  )

  const skillComparison = useMemo(() => {
    const candLower = new Set(candidateSkills.map((s) => s.trim().toLowerCase()))
    const reqLower = new Set(requiredSkills.map((s) => s.trim().toLowerCase()))
    const matched = requiredSkills.filter((s) => candLower.has(s.trim().toLowerCase()))
    const missing = requiredSkills.filter((s) => !candLower.has(s.trim().toLowerCase()))
    const extra = candidateSkills.filter((s) => !reqLower.has(s.trim().toLowerCase()))
    return { matched, missing, extra }
  }, [requiredSkills, candidateSkills])

  const radarMetrics = useMemo(
    () => ({
      technical_score: evaluation?.technical_score ?? 0,
      problem_solving_score: evaluation?.problem_solving_score ?? evaluation?.composite_score ?? 0,
      communication_score: evaluation?.communication_score ?? 0,
      confidence_score: evaluation?.confidence_score ?? Math.round((Number(evaluation?.acoustic_metrics?.speech_confidence) || 0.9) * 100),
      gesture_score: evaluation?.gesture_score ?? session?.gesture_stability_pct ?? 90,
      integrity_score: evaluation?.integrity_score ?? 100,
    }),
    [evaluation, session]
  )

  const cohortRanks = useMemo(
    () =>
      computeCohortRanks(
        Array.isArray(candidates) ? candidates : [],
        candidate?.opening_id || 'all'
      ),
    [candidates, candidate?.opening_id]
  )

  const executiveBrief = useMemo(
    () =>
      buildExecutiveBrief({
        candidate,
        job,
        evaluation,
        session,
        cohortRank: candidate?.candidate_id ? cohortRanks[candidate.candidate_id] : null,
      }),
    [candidate, job, evaluation, session, cohortRanks]
  )

  const handleStatusClick = async (nextStatus) => {
    if (!candidate?.candidate_id || statusBusy || candidate.status === nextStatus) return
    try {
      setStatusBusy(true)
      await onStatusChange?.(candidate.candidate_id, nextStatus)
    } finally {
      setStatusBusy(false)
    }
  }

  const handleIssueSubmit = async (e) => {
    e.preventDefault()
    if (!designation.trim() || !department.trim() || !compensationDetails.trim() || !joiningDate.trim()) {
      setLetterError('Please complete designation, department, compensation, and joining date.')
      return
    }
    const prefix = tenantId === 'apex_systems' ? 'APEX' : 'POLY'
    const payload = {
      letter_id: `LTR-${prefix}-2026-${String(Date.now()).slice(-3)}`,
      candidate_id: candidate?.candidate_id,
      tenant_id: tenantId,
      letter_type: letterType,
      candidate_name: candidate?.full_name || 'Candidate',
      designation: designation.trim(),
      department: department.trim(),
      compensation_details: compensationDetails.trim(),
      joining_date: joiningDate.trim(),
      is_sealed: true,
      issued_by: issuedBy.trim() || getDefaultAuthority(tenantId),
    }
    try {
      setLetterBusy(true)
      setLetterError('')
      await onIssueLetter?.(payload)
    } catch (err) {
      setLetterError(err?.message || 'Unable to issue official letter.')
    } finally {
      setLetterBusy(false)
    }
  }

  if (!candidate) {
    return (
      <ModalShell onClose={onClose} title="Candidate Dossier" size="md">
        <div className="modal-body">
          <div className="empty-state-box">Select a candidate to inspect their dossier.</div>
        </div>
      </ModalShell>
    )
  }

  const atsScore = Math.round(Number(candidate.ats_score) || 0)
  const flags = evaluation?.proctoring_flags || {}
  const acoustic = evaluation?.acoustic_metrics || {}
  const star = evaluation?.star_breakdown || {}

  return (
    <ModalShell
      onClose={onClose}
      title={candidate.full_name}
      subtitle={`${candidate.candidate_id || 'Candidate'} · ${job?.title || candidate.opening_id || 'Applied Role'} · ${getTenantLabel(candidate.tenant_id)}`}
      size="xl"
      busy={statusBusy || letterBusy}
      footer={
        <>
          {((activeTab === 'letter' && letter) || activeTab === 'executive') && (
            <button
              type="button"
              className="secondary-action-btn no-print"
              onClick={() => window.print()}
            >
              <Icons.Download size={15} />
              <span>Print / Save PDF</span>
            </button>
          )}
          <button type="button" className="primary-action-btn no-print" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="modal-tabs no-print">
        <button
          type="button"
          className={`modal-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <Icons.FileText size={15} />
          <span>ATS & Skills</span>
        </button>
        <button
          type="button"
          className={`modal-tab-btn ${activeTab === 'evaluation' ? 'active' : ''}`}
          onClick={() => setActiveTab('evaluation')}
        >
          <Icons.Shield size={15} />
          <span>AI Evaluation & Radar</span>
        </button>
        <button
          type="button"
          className={`modal-tab-btn ${activeTab === 'executive' ? 'active' : ''}`}
          onClick={() => setActiveTab('executive')}
        >
          <Icons.BarChart size={15} />
          <span>Executive Report</span>
        </button>
        <button
          type="button"
          className={`modal-tab-btn ${activeTab === 'letter' ? 'active' : ''}`}
          onClick={() => setActiveTab('letter')}
        >
          <Icons.Award size={15} />
          <span>Official Letter</span>
        </button>
      </div>

      <div className="modal-body">
        <div className="dossier-hero-card no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="avatar-circle" style={{ width: 42, height: 42, fontSize: 14 }}>
              {getInitials(candidate.full_name)}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="c-name" style={{ fontSize: 14 }}>{candidate.full_name}</span>
                <span className={`status-badge ${candidate.status || 'applied'}`}>
                  {formatStatusLabel(candidate.status || 'applied')}
                </span>
                <span className="match-score-badge">{atsScore}% ATS</span>
                {executiveBrief && (
                  <>
                    <span className={`hire-signal-badge ${getHireSignalClass(executiveBrief.hireSignal)}`}>
                      {executiveBrief.hireSignal}
                    </span>
                    <span className="skill-tag">
                      {executiveBrief.cohort.topLabel} · #{executiveBrief.cohort.rank}/{executiveBrief.cohort.cohortSize}
                    </span>
                  </>
                )}
              </div>
              <div className="c-role">
                {candidate.email} · {candidate.phone}
                {candidate.interview_token ? ` · Token: ${candidate.interview_token}` : ''}
              </div>
            </div>
          </div>

          <div className="status-actions-row">
            {STATUS_ACTIONS.map((action) => (
              <button
                key={action.value}
                type="button"
                className={`status-action-pill ${action.value} ${candidate.status === action.value ? 'active' : ''}`}
                disabled={statusBusy}
                onClick={() => handleStatusClick(action.value)}
              >
                {candidate.status === action.value && <Icons.Check size={12} />}
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        </div>

        {activeTab === 'overview' && (
          <>
            <div className="ats-gauge-card">
              <div className="ats-gauge-header">
                <div>
                  <div className="card-title">ATS Resume Alignment Score</div>
                  <div className="form-hint">
                    Evaluated against {job?.title || candidate.opening_id} requirements
                  </div>
                </div>
                <div className="ats-score-value">{atsScore}%</div>
              </div>
              <div className="ats-progress-track">
                <div
                  className={`ats-progress-fill ${getAtsTierClass(atsScore)}`}
                  style={{ width: `${atsScore}%` }}
                />
              </div>
            </div>

            <div className="dossier-grid-2">
              <div className="star-card">
                <span className="star-card-label">Matched & Verified Skills</span>
                {skillComparison.matched.length > 0 || skillComparison.extra.length > 0 ? (
                  <div className="tag-list" style={{ marginTop: 6 }}>
                    {skillComparison.matched.map((skill) => (
                      <span key={`matched-${skill}`} className="tag-matched">
                        <Icons.Check size={12} />
                        {skill}
                      </span>
                    ))}
                    {skillComparison.extra.map((skill) => (
                      <span key={`extra-${skill}`} className="tag-matched">
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="star-card-text">No extracted skills recorded on this profile yet.</p>
                )}
              </div>

              <div className="star-card">
                <span className="star-card-label">Skill Gaps vs. Job Spec</span>
                {skillComparison.missing.length > 0 ? (
                  <div className="tag-list" style={{ marginTop: 6 }}>
                    {skillComparison.missing.map((skill) => (
                      <span key={`missing-${skill}`} className="tag-missing">
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="star-card-text">
                    100% coverage of all listed required skills for this position.
                  </p>
                )}
              </div>
            </div>
          </>
        )}

        {activeTab === 'evaluation' && (
          <>
            {evaluation ? (
              <>
                <div className="dossier-grid-2">
                  <CompetencyRadar metrics={radarMetrics} />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="ats-gauge-card">
                      <div className="ats-gauge-header">
                        <div>
                          <div className="card-title">Composite AI Verdict</div>
                          <div className="form-hint">
                            {evaluation.verdict}
                            {evaluation.baseline_coverage_avg !== null && evaluation.baseline_coverage_avg !== undefined
                              ? ` · Baseline Coverage: ${evaluation.baseline_coverage_avg}%`
                              : ''}
                          </div>
                        </div>
                        <div className="ats-score-value">
                          {Math.round(Number(evaluation.composite_score) || 0)}%
                        </div>
                      </div>
                    </div>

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
                        <span className="telemetry-label">Confidence / Gaze</span>
                        <span className="telemetry-value">
                          {evaluation.confidence_score ?? Math.round((Number(acoustic.speech_confidence) || 0.9) * 100)}%
                        </span>
                      </div>
                    </div>

                    <div className="telemetry-grid">
                      <div className="telemetry-card">
                        <span className="telemetry-label">Hand Gestures</span>
                        <span className="telemetry-value">{evaluation.gesture_score ?? session?.gesture_stability_pct ?? 90}%</span>
                      </div>
                      <div className="telemetry-card">
                        <span className="telemetry-label">Tab / Blur / FS</span>
                        <span className="telemetry-value">
                          {(flags.tab_switches ?? 0) + (flags.window_blurs ?? 0) + (flags.fullscreen_exits ?? 0)}
                        </span>
                      </div>
                      <div className="telemetry-card">
                        <span className="telemetry-label">Multi-Face / Copy</span>
                        <span className="telemetry-value">
                          {(flags.multiple_faces_detected ?? 0) + (flags.copy_paste_attempts ?? 0)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {Array.isArray(evaluation.red_flags) && evaluation.red_flags.length > 0 && (
                  <div className="form-error">
                    <strong>Proctoring & Quality Flags:</strong> {evaluation.red_flags.join(' · ')}
                  </div>
                )}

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

                {Array.isArray(evaluation.question_evaluations) && evaluation.question_evaluations.length > 0 && (
                  <div className="content-card" style={{ gap: 10 }}>
                    <div className="card-header-row" style={{ marginBottom: 0 }}>
                      <span className="card-title">Annotated Per-Question Transcript ({evaluation.question_evaluations.length})</span>
                    </div>
                    {evaluation.question_evaluations.map((qe, idx) => (
                      <div key={idx} className="transcript-entry">
                        <div className="transcript-speaker" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                          <span>
                            {qe.stage || `Turn ${idx + 1}`} · Score {qe.composite_score}%
                            {qe.baseline_coverage_pct !== null && qe.baseline_coverage_pct !== undefined
                              ? ` · Baseline Match ${qe.baseline_coverage_pct}%`
                              : ''}
                          </span>
                          <span className="form-hint">{qe.wpm || 130} WPM · {qe.filler_count ?? 0} fillers</span>
                        </div>
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>{qe.question}</div>
                        <div style={{ marginBottom: 4 }}>{qe.answer}</div>
                        {(Array.isArray(qe.matched_concepts) && qe.matched_concepts.length > 0) ||
                        (Array.isArray(qe.missed_concepts) && qe.missed_concepts.length > 0) ? (
                          <div className="tag-list" style={{ marginTop: 6, marginBottom: 4 }}>
                            {(qe.matched_concepts || []).map((c) => (
                              <span key={`mc-${idx}-${c}`} className="tag-matched">✓ {c}</span>
                            ))}
                            {(qe.missed_concepts || []).map((c) => (
                              <span key={`ms-${idx}-${c}`} className="tag-missing">Missed: {c}</span>
                            ))}
                          </div>
                        ) : null}
                        {qe.model_answer_excerpt && (
                          <div className="form-hint" style={{ marginTop: 4 }}>
                            <strong>HR Baseline Reference:</strong> {qe.model_answer_excerpt}
                          </div>
                        )}
                        {qe.feedback && <div className="form-hint">AI Feedback: {qe.feedback}</div>}
                      </div>
                    ))}
                  </div>
                )}

                {Array.isArray(session?.violation_timeline) && session.violation_timeline.length > 0 && (
                  <div className="content-card" style={{ gap: 10 }}>
                    <div className="card-header-row" style={{ marginBottom: 0 }}>
                      <span className="card-title">Session Violation Audit ({session.violation_timeline.length})</span>
                    </div>
                    {session.violation_timeline.map((v, idx) => (
                      <div key={idx} className="test-case-row failed">
                        <div>
                          <strong>{String(v.type || 'alert').replace(/_/g, ' ').toUpperCase()}</strong>
                          <div style={{ fontSize: 12 }}>{v.detail}</div>
                        </div>
                        {v.snapshot_data && (
                          <img
                            src={v.snapshot_data}
                            alt="Violation snapshot"
                            loading="lazy"
                            decoding="async"
                            style={{ width: 64, height: 36, borderRadius: 6, objectFit: 'cover' }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="empty-state-box">
                <Icons.Mic size={24} />
                <strong>No AI Interview Evaluation Recorded Yet</strong>
                <span>
                  Once the candidate completes the live AI Interview Room, STAR rubric scores, acoustic metrics, and the 5-axis radar appear here.
                </span>
              </div>
            )}
          </>
        )}

        {activeTab === 'letter' && (
          <>
            {letter ? (
              <div className="letter-sheet">
                <div className="letter-header">
                  <div>
                    <div className="letter-org-name">{getTenantLabel(letter.tenant_id)}</div>
                    <span className="letter-doc-type">
                      {letter.letter_type === 'appointment_order'
                        ? 'Official Appointment Order'
                        : 'Official Offer of Employment'}
                    </span>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 12, color: '#475569' }}>
                    <div><strong>Ref:</strong> {letter.letter_id}</div>
                    <div><strong>Joining Date:</strong> {letter.joining_date}</div>
                  </div>
                </div>

                <div className="letter-meta-grid">
                  <div><strong>Candidate:</strong> {letter.candidate_name}</div>
                  <div><strong>Designation:</strong> {letter.designation}</div>
                  <div><strong>Department:</strong> {letter.department}</div>
                  <div><strong>Compensation:</strong> {letter.compensation_details}</div>
                </div>

                <div className="letter-body">
                  <p>Dear <strong>{letter.candidate_name}</strong>,</p>
                  <p>
                    Following your technical screening and AI-assisted competency assessment, we are pleased to issue this{' '}
                    {letter.letter_type === 'appointment_order' ? 'Appointment Order' : 'Offer Letter'} for the position of{' '}
                    <strong>{letter.designation}</strong> in the <strong>{letter.department}</strong> at{' '}
                    <strong>{getTenantLabel(letter.tenant_id)}</strong>.
                  </p>
                  <p>
                    Your compensation package is confirmed at <strong>{letter.compensation_details}</strong>, with your onboarding date scheduled for{' '}
                    <strong>{letter.joining_date}</strong>.
                  </p>
                </div>

                <div className="letter-footer">
                  <div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Authorized Signatory</div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e1b4b', marginTop: 4 }}>
                      {letter.issued_by}
                    </div>
                  </div>
                  {letter.is_sealed !== false ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      <div className="letter-seal">
                        <span>TalentPulse</span>
                        <span>Verified</span>
                        <span>Sealed</span>
                      </div>
                      <button
                        type="button"
                        className="secondary-action-btn no-print"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        disabled={sealChecking}
                        onClick={handleVerifySeal}
                      >
                        <Icons.Shield size={13} />
                        <span>{sealChecking ? 'Verifying...' : 'Verify Crypto Seal'}</span>
                      </button>
                      {sealVerification && (
                        <span
                          className={`status-badge ${sealVerification.verified ? 'active' : 'rejected'}`}
                          style={{ fontSize: 11 }}
                        >
                          {sealVerification.verified
                            ? `HMAC-SHA256 Verified · ${String(sealVerification.seal_hash || '').slice(0, 12)}...`
                            : sealVerification.reason || 'Seal Verification Failed'}
                        </span>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="primary-action-btn no-print"
                      disabled={letterBusy}
                      onClick={() =>
                        onIssueLetter?.({
                          ...letter,
                          is_sealed: true,
                          issued_by: getDefaultAuthority(letter.tenant_id),
                        })
                      }
                    >
                      <Icons.Award size={15} />
                      <span>{letterBusy ? 'Sealing...' : 'Seal & Finalize Letter'}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form className="form-grid" onSubmit={handleIssueSubmit}>
                {letterError && <div className="form-error form-field--full">{letterError}</div>}

                <div className="form-field">
                  <label className="form-label" htmlFor="ltr-type">Document Type</label>
                  <select
                    id="ltr-type"
                    className="form-select"
                    value={letterType}
                    onChange={(e) => setLetterType(e.target.value)}
                  >
                    <option value="appointment_order">Appointment Order (Academic)</option>
                    <option value="offer_letter">Offer Letter (Corporate)</option>
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ltr-joining">Joining Date *</label>
                  <input
                    id="ltr-joining"
                    className="form-input"
                    type="text"
                    placeholder="01-Nov-2026"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ltr-desig">Designation *</label>
                  <input
                    id="ltr-desig"
                    className="form-input"
                    type="text"
                    placeholder="e.g., Lecturer in IT"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="ltr-dept">Department *</label>
                  <input
                    id="ltr-dept"
                    className="form-input"
                    type="text"
                    placeholder="e.g., Information Technology"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  />
                </div>

                <div className="form-field form-field--full">
                  <label className="form-label" htmlFor="ltr-comp">Compensation Details *</label>
                  <input
                    id="ltr-comp"
                    className="form-input"
                    type="text"
                    placeholder="e.g., Fixed CTC ₹12,00,000 per annum"
                    value={compensationDetails}
                    onChange={(e) => setCompensationDetails(e.target.value)}
                  />
                </div>

                <div className="form-field form-field--full">
                  <label className="form-label" htmlFor="ltr-issuer">Issuing Authority</label>
                  <input
                    id="ltr-issuer"
                    className="form-input"
                    type="text"
                    value={issuedBy}
                    onChange={(e) => setIssuedBy(e.target.value)}
                  />
                </div>

                <div className="form-field form-field--full" style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                  <button type="submit" className="primary-action-btn" disabled={letterBusy}>
                    <Icons.Award size={15} />
                    <span>{letterBusy ? 'Sealing Document...' : 'Issue Official Letter'}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {activeTab === 'executive' && executiveBrief && (
          <div className="executive-report-sheet">
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">Executive Recruiter Intelligence Brief</h3>
                <p className="form-hint">
                  {candidate.full_name} · {job?.title || candidate.opening_id} · Cohort {executiveBrief.cohort.topLabel} (Rank #{executiveBrief.cohort.rank} of {executiveBrief.cohort.cohortSize})
                </p>
              </div>
              <span className={`hire-signal-badge ${getHireSignalClass(executiveBrief.hireSignal)}`}>
                {executiveBrief.hireSignal}
              </span>
            </div>

            <div className="framework-pillars-grid">
              <div className="framework-pillar-card">
                <span className="telemetry-label">Google XYZ Impact</span>
                <span className="telemetry-value">{executiveBrief.frameworkScores.googleXyz}%</span>
              </div>
              <div className="framework-pillar-card">
                <span className="telemetry-label">Amazon STAR Depth</span>
                <span className="telemetry-value">{executiveBrief.frameworkScores.amazonStar}%</span>
              </div>
              <div className="framework-pillar-card">
                <span className="telemetry-label">Role Skill Matrix</span>
                <span className="telemetry-value">{executiveBrief.frameworkScores.skillMatrix}%</span>
              </div>
              <div className="framework-pillar-card">
                <span className="telemetry-label">Format Rigor</span>
                <span className="telemetry-value">{executiveBrief.frameworkScores.formatRigor}%</span>
              </div>
            </div>

            {(candidate.cv_summary?.education || candidate.cv_summary?.experience_years !== undefined) && (
              <div className="star-card">
                <span className="star-card-label">Parsed Background Metadata</span>
                <p className="star-card-text">
                  {candidate.cv_summary?.experience_years !== undefined
                    ? `Experience: ~${candidate.cv_summary.experience_years} yr(s)`
                    : ''}
                  {candidate.cv_summary?.experience_years !== undefined && candidate.cv_summary?.education
                    ? ' · '
                    : ''}
                  {candidate.cv_summary?.education ? `Education: ${candidate.cv_summary.education}` : ''}
                </p>
              </div>
            )}

            <div className="dossier-grid-2">
              <div className="star-card">
                <span className="star-card-label" style={{ color: 'var(--green-text)' }}>
                  Verified Strengths
                </span>
                <ul style={{ paddingLeft: 18, margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.55 }}>
                  {executiveBrief.strengths.map((item) => (
                    <li key={item} style={{ marginBottom: 4 }}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="star-card">
                <span className="star-card-label" style={{ color: 'var(--amber-text)' }}>
                  Risk Flags & Watchouts
                </span>
                <ul style={{ paddingLeft: 18, margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.55 }}>
                  {executiveBrief.risks.map((item) => (
                    <li key={item} style={{ marginBottom: 4 }}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="star-card">
              <span className="star-card-label">CV-Gap Targeted Interview Probes</span>
              <ol style={{ paddingLeft: 18, margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.55 }}>
                {executiveBrief.probeQuestions.map((q) => (
                  <li key={q} style={{ marginBottom: 6 }}>{q}</li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  )
}

/**
 * Full candidate intelligence dossier: ATS skill breakdown, 5-axis CompetencyRadar,
 * STAR rubric, acoustic & proctoring telemetry, status actions, and Official Sealed Letter.
 */
export function CandidateDossierModal({
  isOpen,
  onClose,
  candidate,
  candidates = [],
  evaluation,
  letter,
  session,
  job,
  onStatusChange,
  onIssueLetter,
}) {
  if (!isOpen) return null
  return (
    <CandidateDossierContent
      key={candidate?.candidate_id || 'empty-dossier'}
      onClose={onClose}
      candidate={candidate}
      candidates={candidates}
      evaluation={evaluation}
      letter={letter}
      session={session}
      job={job}
      onStatusChange={onStatusChange}
      onIssueLetter={onIssueLetter}
    />
  )
}

function AuthModalContent({ onClose, currentUser, onLoginSuccess, onLogout }) {
  const [authMode, setAuthMode] = useState('login') // 'login' | 'register'
  const [regName, setRegName] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [tenantId, setTenantId] = useState('govt_polytechnic')
  const [challengeQuestion, setChallengeQuestion] = useState('')
  const [challengeToken, setChallengeToken] = useState('')
  const [challengeAnswer, setChallengeAnswer] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (authMode !== 'register') return undefined
    let active = true
    api.getChallenge()
      .then((res) => {
        if (!active || !res?.data) return
        setChallengeQuestion(res.data.question || '')
        setChallengeToken(res.data.challengeToken || '')
      })
      .catch(() => {})
    return () => { active = false }
  }, [authMode])

  const performLogin = async (loginEmail, loginPassword, loginTenant = '') => {
    setError('')

    const cleanEmail = String(loginEmail || '').trim().toLowerCase()
    if (!cleanEmail || !loginPassword) {
      setError('Please enter both email and password.')
      return
    }

    const payload = {
      email: cleanEmail,
      password: loginPassword,
      ...(loginTenant ? { tenant_id: loginTenant } : {}),
    }

    try {
      setLoading(true)
      const res = await api.login(payload)
      const user = res?.user || res
      if (res?.token) setAuthToken(res.token)
      onLoginSuccess?.(user, res)
      onClose?.()
    } catch (err) {
      const isNetworkOrServerDown =
        err?.status === 0 || err?.status === 404 || (err?.status >= 500 && err?.status < 600)
      const matchedDemo = DEMO_ACCOUNTS.find(
        (acc) => acc.email.toLowerCase() === cleanEmail && acc.password === loginPassword
      )

      if (isNetworkOrServerDown && matchedDemo) {
        const offlineUser = {
          user_id: matchedDemo.user_id,
          name: matchedDemo.name,
          email: matchedDemo.email,
          role: matchedDemo.role,
          tenant_id: matchedDemo.tenant_id,
          offlineFallback: true,
        }
        setAuthToken('')
        onLoginSuccess?.(offlineUser, { success: true, user: offlineUser, fallback: true })
        onClose?.()
        return
      }

      setError(err?.message || 'Sign in failed. Verify your credentials and try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleFormSubmit = async (e) => {
    e.preventDefault()
    if (authMode === 'register') {
      setError('')
      if (!regName.trim() || !email.trim() || password.length < 8) {
        setError('Provide Full Name, Email, and Password (min 8 characters).')
        return
      }
      if (challengeToken && !challengeAnswer.trim()) {
        setError('Solve the human verification math question before creating your account.')
        return
      }
      try {
        setLoading(true)
        const res = await api.register({
          name: regName.trim(),
          email: email.trim().toLowerCase(),
          password,
          phone: regPhone.trim(),
          tenant_id: tenantId || 'govt_polytechnic',
          challengeToken,
          challengeAnswer: challengeAnswer.trim(),
          honeypot,
        })
        if (res?.token) setAuthToken(res.token)
        const user = res?.user || res
        onLoginSuccess?.(user, res)
        onClose?.()
      } catch (err) {
        setError(err?.message || 'Account registration failed.')
      } finally {
        setLoading(false)
      }
      return
    }
    await performLogin(email, password, '')
  }

  const handleDemoClick = async (account) => {
    setAuthMode('login')
    setEmail(account.email)
    setPassword(account.password)
    setTenantId(account.tenant_id)
    await performLogin(account.email, account.password, account.tenant_id)
  }

  return (
    <ModalShell
      onClose={onClose}
      title={currentUser ? 'Workspace Session & Security' : 'Sign In or Register — TalentPulse AI'}
      subtitle="Cryptographically authenticated sessions across Government Polytechnic & Apex Systems."
      size="md"
      busy={loading}
      footer={
        <>
          {currentUser && (
            <button
              type="button"
              className="danger-action-btn"
              onClick={() => {
                onLogout?.()
                onClose?.()
              }}
              disabled={loading}
            >
              Sign Out
            </button>
          )}
          <button type="button" className="secondary-action-btn" onClick={onClose} disabled={loading}>
            Close
          </button>
          {!currentUser && (
            <button type="submit" form="auth-signin-form" className="primary-action-btn" disabled={loading}>
              <Icons.LogIn size={15} />
              <span>
                {loading
                  ? authMode === 'register'
                    ? 'Creating Account...'
                    : 'Signing In...'
                  : authMode === 'register'
                  ? 'Create Candidate Account'
                  : 'Sign In'}
              </span>
            </button>
          )}
        </>
      }
    >
      <div className="modal-body">
        {currentUser && (
          <div className="dossier-hero-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="avatar-circle">{getInitials(currentUser.name)}</div>
              <div>
                <div className="c-name">{currentUser.name}</div>
                <div className="c-role">
                  {currentUser.email} · {formatStatusLabel(currentUser.role)} · {getTenantLabel(currentUser.tenant_id)}
                </div>
              </div>
            </div>
            <span className="status-badge active">JWT Verified</span>
          </div>
        )}

        {DEMO_ACCOUNTS.length > 0 && (
          <div>
            <div className="form-label" style={{ marginBottom: 8 }}>
              <span>1-Click Demo Workspaces</span>
              <span className="form-hint">Instant Role & Tenant Access</span>
            </div>
            <div className="demo-creds-grid">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  className="demo-cred-btn"
                  disabled={loading}
                  onClick={() => handleDemoClick(acc)}
                >
                  <span className="demo-cred-name">{acc.label}</span>
                  <span className="demo-cred-meta">{acc.subtitle}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {!currentUser && (
          <div className="filter-pills-group">
            <button
              type="button"
              className={`filter-pill ${authMode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setAuthMode('login')
                setError('')
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`filter-pill ${authMode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setAuthMode('register')
                setError('')
              }}
            >
              Register (Candidate)
            </button>
          </div>
        )}

        <form id="auth-signin-form" className="form-grid" onSubmit={handleFormSubmit}>
          {error && <div className="form-error form-field--full">{error}</div>}

          {authMode === 'register' && (
            <>
              <div className="form-field">
                <label className="form-label" htmlFor="auth-reg-name">Full Name *</label>
                <input
                  id="auth-reg-name"
                  className="form-input"
                  type="text"
                  placeholder="e.g., Rohan Deshmukh"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="auth-reg-phone">Phone (Optional)</label>
                <input
                  id="auth-reg-phone"
                  className="form-input"
                  type="tel"
                  placeholder="+91 98234 56781"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className="form-input"
              type="email"
              placeholder="name@organization.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              className="form-input"
              type="password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {authMode === 'register' && (
            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="auth-tenant">Organization *</label>
              <select
                id="auth-tenant"
                className="form-select"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
              >
                <option value="govt_polytechnic">Government Polytechnic Institute (PCET)</option>
                <option value="apex_systems">Apex Software Systems</option>
              </select>
            </div>
          )}

          {authMode === 'register' && challengeQuestion && (
            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="auth-reg-challenge">{challengeQuestion}</label>
              <input
                id="auth-reg-challenge"
                className="form-input"
                type="text"
                inputMode="numeric"
                placeholder="Enter sum to verify human registration"
                value={challengeAnswer}
                onChange={(e) => setChallengeAnswer(e.target.value)}
              />
              <input
                type="text"
                tabIndex={-1}
                aria-hidden="true"
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
              />
            </div>
          )}
        </form>
      </div>
    </ModalShell>
  )
}

/**
 * Cryptographic Authentication & Demo Workspace Modal.
 */
export function AuthModal({ isOpen, onClose, currentUser, onLoginSuccess, onLogout }) {
  if (!isOpen) return null
  return (
    <AuthModalContent
      key={currentUser?.user_id || 'anon'}
      onClose={onClose}
      currentUser={currentUser}
      onLoginSuccess={onLoginSuccess}
      onLogout={onLogout}
    />
  )
}

function InterviewBlueprintModalContent({ opening, onClose, onSave }) {
  const initialBp = opening?.interview_blueprint || {}
  const [difficultyLevel, setDifficultyLevel] = useState(initialBp.difficulty_level || 'intermediate')
  const [sourceMode, setSourceMode] = useState(initialBp.source_mode || 'hybrid')
  const [strictness, setStrictness] = useState(initialBp.strictness || 'balanced')
  const [passCutoffPct, setPassCutoffPct] = useState(String(initialBp.pass_cutoff_pct ?? 85))
  const [minIntegrityPct, setMinIntegrityPct] = useState(String(initialBp.min_integrity_pct ?? 80))
  const [subjects, setSubjects] = useState(() =>
    Array.isArray(initialBp.subjects) && initialBp.subjects.length > 0
      ? initialBp.subjects
      : (Array.isArray(opening?.required_skills) ? opening.required_skills.slice(0, 4) : []).map((name, idx) => ({
          name,
          weight: idx === 0 ? 35 : idx === 1 ? 30 : idx === 2 ? 20 : 15,
        }))
  )
  const [customSubject, setCustomSubject] = useState('')
  const [questionBank, setQuestionBank] = useState(() =>
    Array.isArray(initialBp.question_bank) ? initialBp.question_bank : []
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const addSubject = (nameInput) => {
    const clean = String(nameInput || '').trim()
    if (!clean) return
    setSubjects((prev) => {
      if (prev.some((s) => s.name.toLowerCase() === clean.toLowerCase())) return prev
      return [...prev, { name: clean, weight: 25 }]
    })
    setCustomSubject('')
  }

  const removeSubject = (name) => {
    setSubjects((prev) => prev.filter((s) => s.name !== name))
  }

  const updateSubjectWeight = (name, weight) => {
    setSubjects((prev) =>
      prev.map((s) => (s.name === name ? { ...s, weight: Math.max(1, Math.min(100, Number(weight) || 25)) } : s))
    )
  }

  const handleAutoDraft = () => {
    const generated = generateBlueprintDraft({
      title: opening?.title || 'Role Candidate',
      department: opening?.department || 'Engineering',
      required_skills: opening?.required_skills || [],
      subjects,
      difficulty_level: difficultyLevel,
      source_mode: sourceMode,
      strictness,
      pass_cutoff_pct: Number(passCutoffPct) || 85,
      min_integrity_pct: Number(minIntegrityPct) || 80,
    })
    if (subjects.length === 0) setSubjects(generated.subjects)
    setQuestionBank(generated.question_bank)
    setError('')
  }

  const handleAddQuestion = () => {
    setQuestionBank((prev) => [
      ...prev,
      {
        question_id: `Q-${Date.now().toString().slice(-4)}-${prev.length + 1}`,
        stage: Math.min(4, (prev.length % 4) + 1),
        subject: subjects[0]?.name || opening?.required_skills?.[0] || 'Core Topic',
        difficulty: difficultyLevel,
        question: '',
        model_answer: '',
        must_hit_concepts: [],
        red_flag_pitfalls: [],
        weight: 25,
      },
    ])
  }

  const updateQuestionField = (idx, key, val) => {
    setQuestionBank((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item))
    )
  }

  const removeQuestion = (idx) => {
    setQuestionBank((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSaveSubmit = async (e) => {
    e.preventDefault()
    const validQuestions = questionBank.filter((q) => String(q.question || '').trim().length >= 6)
    if (sourceMode === 'custom_bank' && validQuestions.length === 0) {
      setError('Add or auto-generate at least one question before selecting "Custom Bank Only".')
      return
    }

    const payload = {
      difficulty_level: difficultyLevel,
      source_mode: sourceMode,
      strictness,
      pass_cutoff_pct: Math.max(40, Math.min(98, Number(passCutoffPct) || 85)),
      min_integrity_pct: Math.max(40, Math.min(100, Number(minIntegrityPct) || 80)),
      subjects: subjects.map((s) => ({
        name: s.name,
        weight: Math.max(1, Math.min(100, Number(s.weight) || 25)),
      })),
      question_bank: validQuestions.map((q, idx) => ({
        question_id: q.question_id || `QST-${idx + 1}`,
        stage: Math.max(1, Math.min(4, Number(q.stage) || 2)),
        subject: String(q.subject || 'General').trim(),
        difficulty: q.difficulty || difficultyLevel,
        question: String(q.question || '').trim(),
        model_answer: String(q.model_answer || '').trim(),
        must_hit_concepts: Array.isArray(q.must_hit_concepts)
          ? q.must_hit_concepts
          : String(q.must_hit_concepts || '').split(',').map((s) => s.trim()).filter(Boolean),
        red_flag_pitfalls: Array.isArray(q.red_flag_pitfalls)
          ? q.red_flag_pitfalls
          : String(q.red_flag_pitfalls || '').split(',').map((s) => s.trim()).filter(Boolean),
        weight: Math.max(5, Math.min(100, Number(q.weight) || 25)),
      })),
    }

    try {
      setSaving(true)
      setError('')
      await onSave?.(opening.opening_id, payload)
      onClose?.()
    } catch (err) {
      setError(err?.message || 'Unable to save interview blueprint.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell
      onClose={onClose}
      title={`Interview Blueprint & Question Baselines — ${opening?.title || ''}`}
      subtitle={`${opening?.opening_id || ''} · Configure difficulty, target subjects, rubric strictness & protected model answers`}
      size="lg"
      busy={saving}
      footer={
        <>
          <button type="button" className="secondary-action-btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="blueprint-form" className="primary-action-btn" disabled={saving}>
            <Icons.Check size={15} />
            <span>{saving ? 'Saving to Atlas...' : 'Save Blueprint & Baselines'}</span>
          </button>
        </>
      }
    >
      <form id="blueprint-form" className="modal-body" onSubmit={handleSaveSubmit} style={{ gap: 16 }}>
        {error && <div className="form-error">{error}</div>}

        <div className="form-grid" style={{ gap: 12 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="bp-diff">Difficulty Level</label>
            <select id="bp-diff" className="form-select" value={difficultyLevel} onChange={(e) => setDifficultyLevel(e.target.value)}>
              <option value="foundation">Foundation (Entry / Basics)</option>
              <option value="intermediate">Intermediate (Standard Panel)</option>
              <option value="senior_hard">Senior-Hard (Architecture & Edge Cases)</option>
              <option value="adaptive_ladder">Adaptive Ladder (Progressive)</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="bp-src">Question Delivery Mode</label>
            <select id="bp-src" className="form-select" value={sourceMode} onChange={(e) => setSourceMode(e.target.value)}>
              <option value="hybrid">Hybrid (Custom Bank + Adaptive Follow-Ups)</option>
              <option value="custom_bank">Custom Question Bank Only</option>
              <option value="auto">Auto-Generated from Subjects & Skills</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="bp-strict">Grading Strictness</label>
            <select id="bp-strict" className="form-select" value={strictness} onChange={(e) => setStrictness(e.target.value)}>
              <option value="lenient">Lenient (+3% Concept Tolerance)</option>
              <option value="balanced">Balanced (Standard Model Coverage)</option>
              <option value="strict">Strict (-4% High Rigor)</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="bp-cut">Pass Cutoff % / Min Integrity %</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="bp-cut"
                className="form-input"
                type="number"
                min="40"
                max="98"
                title="Pass Cutoff %"
                value={passCutoffPct}
                onChange={(e) => setPassCutoffPct(e.target.value)}
              />
              <input
                className="form-input"
                type="number"
                min="40"
                max="100"
                title="Min Integrity %"
                value={minIntegrityPct}
                onChange={(e) => setMinIntegrityPct(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Subjects & Weights */}
        <div className="blueprint-inline-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <span className="form-label" style={{ marginBottom: 0 }}>Subjects & Topic Weights ({subjects.length})</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="form-input"
                style={{ padding: '5px 10px', fontSize: 12, width: 190 }}
                type="text"
                placeholder="Add custom subject..."
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addSubject(customSubject)
                  }
                }}
              />
              <button type="button" className="secondary-action-btn" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => addSubject(customSubject)}>
                + Add
              </button>
            </div>
          </div>

          <div className="tag-list" style={{ marginBottom: 8 }}>
            {SUBJECT_CATALOG.map((cat) => {
              const selected = subjects.some((s) => s.name.toLowerCase() === cat.toLowerCase())
              return (
                <button
                  key={cat}
                  type="button"
                  className={`filter-pill ${selected ? 'active' : ''}`}
                  style={{ padding: '4px 9px', fontSize: 11.5 }}
                  onClick={() => (selected ? removeSubject(subjects.find((s) => s.name.toLowerCase() === cat.toLowerCase()).name) : addSubject(cat))}
                >
                  {selected ? '✓ ' : '+ '}
                  {cat}
                </button>
              )
            })}
          </div>

          {subjects.length > 0 && (
            <div className="blueprint-subjects-grid">
              {subjects.map((sub) => (
                <div key={sub.name} className="blueprint-subject-chip">
                  <span style={{ fontWeight: 600, fontSize: 12 }}>{sub.name}</span>
                  <input
                    type="number"
                    min="5"
                    max="100"
                    className="form-input"
                    style={{ width: 58, padding: '3px 6px', fontSize: 11.5 }}
                    value={sub.weight}
                    onChange={(e) => updateSubjectWeight(sub.name, e.target.value)}
                    title="Weight %"
                  />
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>%</span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 22, height: 22 }}
                    onClick={() => removeSubject(sub.name)}
                    aria-label={`Remove ${sub.name}`}
                  >
                    <Icons.X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Questions & Model Answers */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="card-title">Framed Questions & Model Answer Baselines ({questionBank.length})</div>
            <div className="form-hint">
              Model answers & must-hit concepts stay protected on the server during interviews and power hybrid AI grading + Stage 4 probes.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="secondary-action-btn" onClick={handleAutoDraft}>
              <Icons.Sparkles size={14} />
              <span>Auto-Generate Draft Questions & Model Answers</span>
            </button>
            <button type="button" className="primary-action-btn" onClick={handleAddQuestion}>
              <Icons.Plus size={14} />
              <span>Add Custom Question</span>
            </button>
          </div>
        </div>

        {questionBank.length === 0 ? (
          <div className="empty-state-box">
            <Icons.FileText size={22} />
            <strong>No Custom Questions Defined Yet</strong>
            <span>Click "Auto-Generate Draft Questions & Model Answers" to populate Stage 1–4 questions tailored to your selected difficulty and subjects, or add one manually.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {questionBank.map((q, idx) => (
              <div key={q.question_id || idx} className="blueprint-q-card">
                <div className="blueprint-q-header">
                  <strong>Question #{idx + 1}</strong>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <select
                      className="form-select"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                      value={q.stage || 2}
                      onChange={(e) => updateQuestionField(idx, 'stage', Number(e.target.value))}
                    >
                      {INTERVIEW_STAGES.map((st) => (
                        <option key={st.step} value={st.step}>{st.step}. {st.label}</option>
                      ))}
                    </select>
                    <input
                      className="form-input"
                      style={{ width: 150, padding: '4px 8px', fontSize: 12 }}
                      placeholder="Subject"
                      value={q.subject || ''}
                      onChange={(e) => updateQuestionField(idx, 'subject', e.target.value)}
                    />
                    <select
                      className="form-select"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                      value={q.difficulty || difficultyLevel}
                      onChange={(e) => updateQuestionField(idx, 'difficulty', e.target.value)}
                    >
                      <option value="foundation">Foundation</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="senior_hard">Senior-Hard</option>
                      <option value="adaptive_ladder">Adaptive</option>
                    </select>
                    <button
                      type="button"
                      className="secondary-action-btn"
                      style={{ padding: '4px 8px', fontSize: 11.5 }}
                      onClick={() => removeQuestion(idx)}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label" style={{ fontSize: 12 }}>Interview Question Prompt *</label>
                  <textarea
                    className="form-textarea"
                    style={{ minHeight: 58, fontSize: 12.5 }}
                    placeholder="Enter question to be asked by TalentPulse AI Studio..."
                    value={q.question || ''}
                    onChange={(e) => updateQuestionField(idx, 'question', e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" style={{ fontSize: 12 }}>Model Answer / Expected Baseline (Protected Evaluation Benchmark)</label>
                  <textarea
                    className="form-textarea"
                    style={{ minHeight: 68, fontSize: 12.5 }}
                    placeholder="Describe the ideal model answer, architecture trade-offs, and metrics expected from a top candidate..."
                    value={q.model_answer || ''}
                    onChange={(e) => updateQuestionField(idx, 'model_answer', e.target.value)}
                  />
                </div>

                <div className="form-grid" style={{ gap: 10 }}>
                  <div className="form-field">
                    <label className="form-label" style={{ fontSize: 11.5 }}>Must-Hit Concepts (comma-separated)</label>
                    <input
                      className="form-input"
                      style={{ fontSize: 12 }}
                      placeholder="e.g., normalization, 3nf, index, explain"
                      value={Array.isArray(q.must_hit_concepts) ? q.must_hit_concepts.join(', ') : (q.must_hit_concepts || '')}
                      onChange={(e) => updateQuestionField(idx, 'must_hit_concepts', e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" style={{ fontSize: 11.5 }}>Red-Flag Pitfalls (comma-separated)</label>
                    <input
                      className="form-input"
                      style={{ fontSize: 12 }}
                      placeholder="e.g., ignore indexes, hardcode secret"
                      value={Array.isArray(q.red_flag_pitfalls) ? q.red_flag_pitfalls.join(', ') : (q.red_flag_pitfalls || '')}
                      onChange={(e) => updateQuestionField(idx, 'red_flag_pitfalls', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </form>
    </ModalShell>
  )
}

/**
 * HR & Institution Drawer/Modal for configuring Role Interview Criteria, Difficulty, Subjects & Model Answers.
 */
export function InterviewBlueprintModal({ isOpen, opening, onClose, onSave }) {
  if (!isOpen || !opening) return null
  return (
    <InterviewBlueprintModalContent
      key={opening.opening_id}
      opening={opening}
      onClose={onClose}
      onSave={onSave}
    />
  )
}
