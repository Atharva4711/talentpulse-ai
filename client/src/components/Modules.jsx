import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CODING_CHALLENGES,
  CS_QUIZ_BANK,
  SAMPLE_RESUMES,
} from '../data/fallbackData.js'
import {
  analyzeResumeAgainstJob,
  buildExecutiveBrief,
  computeCohortRanks,
  getHireSignalClass,
  rewriteBulletsWithAi,
} from '../utils/atsEngine.js'
import { runCodingChallenge } from '../utils/codeRunner.js'
import { extractCandidateProfile, parseResumeFile } from '../utils/resumeParser.js'
import { CompetencyRadar } from './Charts.jsx'
import { Icons } from './Icons.jsx'
import { InterviewBotStudio } from './InterviewBotStudio.jsx'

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

function computeIntegrityScore(tabSwitches = 0, gazeDeviations = 0) {
  return Math.max(40, 100 - tabSwitches * 10 - gazeDeviations * 2)
}

function formatTestValue(value) {
  if (value === undefined) return 'undefined'
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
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
  onBulkSubmitCandidates,
  showToast,
  defaultCandidateName = '',
}) {
  const safeOpenings = useMemo(() => (Array.isArray(openings) ? openings : []), [openings])
  const [selectedOpeningId, setSelectedOpeningId] = useState(
    () => safeOpenings[0]?.opening_id || ''
  )
  const [scannerMode, setScannerMode] = useState('single') // 'single' | 'batch'
  const [analysisView, setAnalysisView] = useState('overview') // 'overview' | 'rewriter'
  const [resumeText, setResumeText] = useState('')
  const [activeSampleId, setActiveSampleId] = useState('')
  const [parsedFileInfo, setParsedFileInfo] = useState('')
  const [parsingFile, setParsingFile] = useState(false)
  const [nameEdit, setNameEdit] = useState({ base: defaultCandidateName, value: null })
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [education, setEducation] = useState('')
  const [experienceYears, setExperienceYears] = useState('')
  const [aiBulletOverrides, setAiBulletOverrides] = useState(null)
  const [rewritingAi, setRewritingAi] = useState(false)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Multi-CV Batch & Blind Screening State
  const [batchItems, setBatchItems] = useState([])
  const [blindMode, setBlindMode] = useState(false)
  const [batchParsing, setBatchParsing] = useState(false)
  const [batchIngesting, setBatchIngesting] = useState(false)

  const fileInputRef = useRef(null)
  const batchInputRef = useRef(null)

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

  const displayedBullets = useMemo(
    () => (Array.isArray(aiBulletOverrides) ? aiBulletOverrides : analysis.bulletAudit || []),
    [aiBulletOverrides, analysis.bulletAudit]
  )

  const applyExtractedProfile = (text, fileName = '', presetName = '') => {
    const profile = extractCandidateProfile(text, fileName)
    const nextName = presetName || profile.full_name
    if (nextName && (!fullName.trim() || !defaultCandidateName)) {
      setNameEdit({ base: defaultCandidateName, value: nextName })
    }
    if (profile.email) setEmail(profile.email)
    if (profile.phone) setPhone(profile.phone)
    if (profile.education) setEducation(profile.education)
    if (profile.experience_years !== null && profile.experience_years !== undefined) {
      setExperienceYears(String(profile.experience_years))
    }
  }

  const handleLoadSample = (sample) => {
    setResumeText(sample.text)
    setActiveSampleId(sample.id)
    setParsedFileInfo(`Benchmark Preset · ${sample.text.split(/\s+/).filter(Boolean).length} words`)
    setAiBulletOverrides(null)
    setFormError('')

    if (
      sample.targetOpeningId &&
      safeOpenings.some((job) => job.opening_id === sample.targetOpeningId)
    ) {
      setSelectedOpeningId(sample.targetOpeningId)
    }

    applyExtractedProfile(sample.text, '', sample.candidateName || '')
    showToast?.(`Loaded ${sample.label}`, 'info')
  }

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (file.size > 6 * 1024 * 1024) {
      showToast?.('Resume file exceeds 6 MB limit.', 'warning')
      return
    }

    try {
      setParsingFile(true)
      const parsed = await parseResumeFile(file)
      setResumeText(parsed.text)
      setActiveSampleId('')
      setAiBulletOverrides(null)
      setFormError('')
      setParsedFileInfo(
        `${parsed.fileName} (${parsed.fileType.toUpperCase()}${parsed.pageCount ? ` · ${parsed.pageCount}p` : ''} · ${parsed.wordCount} words)`
      )
      applyExtractedProfile(parsed.text, parsed.fileName)
      showToast?.(`Parsed ${parsed.fileName} (${parsed.wordCount} words)`, 'success')
    } catch (err) {
      showToast?.(err?.message || 'Unable to read the selected file.', 'error')
    } finally {
      setParsingFile(false)
    }
  }

  const handleAiRewriteBullets = async () => {
    if (!resumeText.trim()) {
      showToast?.('Load or paste a resume first to rewrite bullets.', 'warning')
      return
    }
    try {
      setRewritingAi(true)
      const enhanced = await rewriteBulletsWithAi(resumeText, selectedJob || {})
      setAiBulletOverrides(enhanced)
      const aiCount = enhanced.filter((b) => b.aiEnhanced).length
      showToast?.(
        aiCount > 0
          ? `Upgraded ${aiCount} weak bullet(s) via TalentPulse XYZ Engine`
          : 'All extracted bullets already meet strong XYZ impact criteria',
        'success'
      )
    } finally {
      setRewritingAi(false)
    }
  }

  const handleCopyBullet = async (text) => {
    try {
      await navigator.clipboard?.writeText(text)
      showToast?.('Copied Google XYZ bullet to clipboard', 'info')
    } catch {
      showToast?.('Clipboard unavailable in this browser context', 'warning')
    }
  }

  const buildCandidateSubmissionPayload = ({
    name,
    mail,
    tel,
    edu,
    expYrs,
    rawText,
    evalAnalysis,
  }) => {
    const expNum = Number.isFinite(Number(expYrs)) && expYrs !== '' ? Number(expYrs) : 0
    return {
      opening_id: selectedJob.opening_id,
      tenant_id: selectedJob.tenant_id || 'govt_polytechnic',
      full_name: name,
      email: mail,
      phone: tel,
      extracted_skills: evalAnalysis.matchedSkills,
      ats_score: evalAnalysis.atsScore,
      hire_signal: evalAnalysis.hireSignal,
      framework_scores: {
        google_xyz: evalAnalysis.frameworkScores?.googleXyz ?? 0,
        amazon_star: evalAnalysis.frameworkScores?.amazonStar ?? 0,
        skill_matrix: evalAnalysis.frameworkScores?.skillMatrix ?? 0,
        format_rigor: evalAnalysis.frameworkScores?.formatRigor ?? 0,
      },
      cv_summary: {
        experience_years: expNum,
        education: edu || '',
        xyz_bullets_count: evalAnalysis.strongBulletCount ?? 0,
        weak_bullets_count: evalAnalysis.weakBulletCount ?? 0,
        custom_probe_questions: evalAnalysis.probeQuestions || [],
      },
      resume_text: String(rawText || '').slice(0, 6000),
      status: 'applied',
    }
  }

  const handleSubmitApplication = async (event) => {
    event.preventDefault()
    if (!selectedJob) {
      setFormError('Select a target job opening before submitting.')
      return
    }
    if (!resumeText.trim()) {
      setFormError('Paste resume text, upload a .pdf/.docx/.txt/.md file, or load a preset.')
      return
    }

    const profile = extractCandidateProfile(resumeText)
    const resolvedName = fullName.trim() || defaultCandidateName.trim() || profile.full_name
    const resolvedEmail = email.trim() || profile.email
    const resolvedPhone = phone.trim() || profile.phone

    if (!resolvedName || !resolvedEmail || !resolvedPhone) {
      setFormError('Provide Full Name, Email, and Phone (10+ digits) to submit the application.')
      return
    }

    const payload = buildCandidateSubmissionPayload({
      name: resolvedName,
      mail: resolvedEmail,
      tel: resolvedPhone,
      edu: education.trim() || profile.education,
      expYrs: experienceYears !== '' ? experienceYears : (profile.experience_years ?? 0),
      rawText: resumeText,
      evalAnalysis: analysis,
    })

    try {
      setSubmitting(true)
      setFormError('')
      await onSubmitCandidate?.(payload)
      setResumeText('')
      setActiveSampleId('')
      setParsedFileInfo('')
      setAiBulletOverrides(null)
      setNameEdit({ base: defaultCandidateName, value: null })
      setEmail('')
      setPhone('')
      setEducation('')
      setExperienceYears('')
      showToast?.(
        `Application submitted for ${resolvedName} (${analysis.atsScore}% · ${analysis.hireSignal})`,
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

  // Batch Multi-CV Handlers
  const handleBatchFilesSelected = async (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (files.length === 0) return

    setBatchParsing(true)
    const nextEntries = []
    let failures = 0

    for (const file of files.slice(0, 15)) {
      try {
        const parsed = await parseResumeFile(file)
        nextEntries.push({
          id: `BATCH-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: parsed.fileName,
          text: parsed.text,
          profile: parsed.profile,
          wordCount: parsed.wordCount,
        })
      } catch {
        failures += 1
      }
    }

    if (nextEntries.length > 0) {
      setBatchItems((prev) => [...nextEntries, ...prev])
      showToast?.(
        `Parsed ${nextEntries.length} CV(s)${failures > 0 ? ` (${failures} skipped)` : ''}`,
        'success'
      )
    } else {
      showToast?.('No valid PDF, DOCX, or TXT resumes were parsed in that selection.', 'warning')
    }
    setBatchParsing(false)
  }

  const handleLoadSampleBatch = () => {
    const sampleBatch = SAMPLE_RESUMES.map((sample, idx) => ({
      id: `SAMPLE-BATCH-${sample.id}-${idx}`,
      fileName: `${(sample.candidateName || sample.label).replace(/\s+/g, '_')}.txt`,
      text: sample.text,
      profile: {
        ...extractCandidateProfile(sample.text),
        full_name: sample.candidateName || extractCandidateProfile(sample.text).full_name,
      },
      wordCount: sample.text.split(/\s+/).filter(Boolean).length,
    }))
    setBatchItems(sampleBatch)
    showToast?.(`Loaded ${sampleBatch.length} benchmark CVs for batch ranking`, 'info')
  }

  const rankedBatchRows = useMemo(() => {
    const evaluated = batchItems.map((item, idx) => {
      const itemAnalysis = analyzeResumeAgainstJob(item.text, selectedJob || {})
      const displayName = item.profile?.full_name || `Candidate ${idx + 1}`
      return {
        ...item,
        displayName,
        analysis: itemAnalysis,
        ats_score: itemAnalysis.atsScore,
        candidate_id: item.id,
      }
    })
    evaluated.sort((a, b) => b.ats_score - a.ats_score)
    const ranks = computeCohortRanks(evaluated, 'all')
    return evaluated.map((row, idx) => ({
      ...row,
      rank: idx + 1,
      cohort: ranks[row.id] || { rank: idx + 1, cohortSize: evaluated.length, percentile: 100, topLabel: 'Top 1%' },
    }))
  }, [batchItems, selectedJob])

  const handleIngestBatch = async () => {
    if (!selectedJob || rankedBatchRows.length === 0) return
    const batchPayload = rankedBatchRows.map((row, idx) => {
      const safeEmail =
        row.profile?.email ||
        `applicant.${Date.now().toString().slice(-4)}.${idx + 1}@talentpulse.local`
      const safePhone = row.profile?.phone || `+91 98000 ${String(10000 + idx).slice(-5)}`
      return buildCandidateSubmissionPayload({
        name: row.displayName,
        mail: safeEmail,
        tel: safePhone,
        edu: row.profile?.education || '',
        expYrs: row.profile?.experience_years ?? 0,
        rawText: row.text,
        evalAnalysis: row.analysis,
      })
    })

    try {
      setBatchIngesting(true)
      if (onBulkSubmitCandidates) {
        await onBulkSubmitCandidates(batchPayload)
      } else if (onSubmitCandidate) {
        for (const item of batchPayload) {
          await onSubmitCandidate(item)
        }
      }
      setBatchItems([])
    } finally {
      setBatchIngesting(false)
    }
  }

  const enterprisePillars = [
    { label: 'Google XYZ', value: `${analysis.frameworkScores?.googleXyz ?? 0}%` },
    { label: 'Amazon STAR', value: `${analysis.frameworkScores?.amazonStar ?? 0}%` },
    { label: 'Skill Matrix', value: `${analysis.frameworkScores?.skillMatrix ?? 0}%` },
    { label: 'Format Rigor', value: `${analysis.frameworkScores?.formatRigor ?? 0}%` },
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
            <h2 className="card-title">Enterprise CV Intelligence & Screener</h2>
            <p className="form-hint">
              Hybrid evaluation powered by Google XYZ Impact, Amazon STAR Rigor, Role Skill Matrix, and real PDF/DOCX parsing.
            </p>
          </div>
          <div className="filter-pills-group">
            <button
              type="button"
              className={`filter-pill ${scannerMode === 'single' ? 'active' : ''}`}
              onClick={() => setScannerMode('single')}
            >
              <Icons.FileText size={13} />
              <span>Single CV Deep Scan</span>
            </button>
            <button
              type="button"
              className={`filter-pill ${scannerMode === 'batch' ? 'active' : ''}`}
              onClick={() => setScannerMode('batch')}
            >
              <Icons.Users size={13} />
              <span>Multi-CV Batch & Blind Ranker</span>
            </button>
          </div>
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

          {scannerMode === 'single' && (
            <div className="form-field form-field--full">
              <div className="form-label" style={{ flexWrap: 'wrap' }}>
                <label htmlFor="ats-resume-text">
                  Resume Content (Upload .pdf, .docx, .txt, .md or Paste Text)
                  {parsedFileInfo ? ` — ${parsedFileInfo}` : ''}
                </label>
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
                    disabled={parsingFile}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Icons.FileText size={13} />
                    <span>{parsingFile ? 'Parsing CV...' : 'Upload PDF / DOCX / TXT'}</span>
                  </button>
                  {resumeText && (
                    <button
                      type="button"
                      className="secondary-action-btn"
                      style={{ padding: '5px 11px', fontSize: 12 }}
                      onClick={() => {
                        setResumeText('')
                        setActiveSampleId('')
                        setParsedFileInfo('')
                        setAiBulletOverrides(null)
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
                accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                style={{ display: 'none' }}
                onChange={handleFileUpload}
              />

              <textarea
                id="ats-resume-text"
                className="form-textarea"
                style={{ minHeight: 175 }}
                placeholder="Drop or upload a .pdf / .docx resume above, click a benchmark preset, or paste full resume text..."
                value={resumeText}
                onChange={(e) => {
                  setResumeText(e.target.value)
                  setActiveSampleId('')
                  setAiBulletOverrides(null)
                }}
              />
            </div>
          )}
        </div>
      </div>

      {scannerMode === 'batch' ? (
        <div className="content-card" style={{ gap: 16 }}>
          <div className="card-header-row" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="card-title">Multi-CV Batch Auto-Ranker</h3>
              <p className="form-hint">
                Parse multiple PDF/DOCX/TXT CVs in one pass, rank by cohort percentile, and ingest shortlisted batches into Atlas.
              </p>
            </div>
            <div className="filter-pills-group">
              <button
                type="button"
                className={`filter-pill ${blindMode ? 'active' : ''}`}
                onClick={() => setBlindMode((prev) => !prev)}
              >
                <Icons.Shield size={13} />
                <span>{blindMode ? 'Blind Screening: ON' : 'Blind Screening: OFF'}</span>
              </button>
              <button
                type="button"
                className="secondary-action-btn"
                onClick={handleLoadSampleBatch}
              >
                <Icons.Sparkles size={14} />
                <span>Load 3 Benchmark Batch CVs</span>
              </button>
              <button
                type="button"
                className="primary-action-btn"
                disabled={batchParsing}
                onClick={() => batchInputRef.current?.click()}
              >
                <Icons.Plus size={15} />
                <span>{batchParsing ? 'Parsing Files...' : 'Upload Multi-CVs'}</span>
              </button>
            </div>
          </div>

          <input
            ref={batchInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
            style={{ display: 'none' }}
            onChange={handleBatchFilesSelected}
          />

          {blindMode && (
            <div className="blind-mode-banner">
              <span>
                <strong>Bias-Free Blind Screening Active:</strong> Candidate names, email addresses, phone numbers, and institutions are masked during ranking.
              </span>
              <span className="status-badge active">Unbiased Cohort View</span>
            </div>
          )}

          {rankedBatchRows.length === 0 ? (
            <div className="empty-state-box">
              <Icons.Users size={24} />
              <span>
                Select multiple .pdf/.docx/.txt resumes or click &quot;Load 3 Benchmark Batch CVs&quot; to rank applicants side-by-side.
              </span>
            </div>
          ) : (
            <>
              <div className="data-table-wrap">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Rank & Candidate</th>
                      <th>ATS / Percentile</th>
                      <th>Google XYZ / STAR</th>
                      <th>Hire Signal</th>
                      <th>Matched Stack</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankedBatchRows.map((row) => {
                      const shownName = blindMode
                        ? `Applicant #${row.rank}`
                        : row.displayName
                      const shownSub = blindMode
                        ? 'Identity masked (Blind mode)'
                        : `${row.fileName} · ${row.profile?.email || 'No email'}`
                      return (
                        <tr key={row.id}>
                          <td>
                            <div className="candidate-mini-info">
                              <div className="avatar-circle">#{row.rank}</div>
                              <div>
                                <div className="c-name">{shownName}</div>
                                <div className="c-role">{shownSub}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <strong>{row.ats_score}%</strong>{' '}
                            <span className="skill-tag">{row.cohort.topLabel}</span>
                          </td>
                          <td>
                            {row.analysis.frameworkScores?.googleXyz ?? 0}% XYZ ·{' '}
                            {row.analysis.frameworkScores?.amazonStar ?? 0}% STAR
                          </td>
                          <td>
                            <span
                              className={`hire-signal-badge ${getHireSignalClass(row.analysis.hireSignal)}`}
                            >
                              {row.analysis.hireSignal}
                            </span>
                          </td>
                          <td>
                            <div className="tag-list">
                              {row.analysis.matchedSkills.slice(0, 3).map((s) => (
                                <span key={s} className="tag-matched">
                                  {s}
                                </span>
                              ))}
                              {row.analysis.missingSkills.length > 0 && (
                                <span className="tag-missing">
                                  -{row.analysis.missingSkills.length} gap(s)
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="secondary-action-btn"
                              style={{ padding: '5px 10px', fontSize: 12 }}
                              onClick={() =>
                                setBatchItems((prev) => prev.filter((it) => it.id !== row.id))
                              }
                            >
                              <Icons.X size={13} />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="secondary-action-btn"
                  onClick={() => setBatchItems([])}
                >
                  Clear Batch
                </button>
                <button
                  type="button"
                  className="primary-action-btn"
                  disabled={batchIngesting || !selectedJob}
                  onClick={handleIngestBatch}
                >
                  <Icons.Send size={15} />
                  <span>
                    {batchIngesting
                      ? 'Ingesting Batch...'
                      : `Ingest ${rankedBatchRows.length} Ranked CVs to Atlas`}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="dossier-grid-2">
            <div className="content-card" style={{ gap: 14 }}>
              <div className="ats-gauge-card">
                <div className="ats-gauge-header">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="card-title">Enterprise ATS Compatibility</span>
                      <span className={`hire-signal-badge ${getHireSignalClass(analysis.hireSignal)}`}>
                        {analysis.hireSignal}
                      </span>
                    </div>
                    <div className="form-hint">
                      Weighted: 50% Skill Matrix · 25% Google XYZ Impact · 25% Format Rigor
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

                <div className="framework-pillars-grid">
                  {enterprisePillars.map((item) => (
                    <div key={item.label} className="framework-pillar-card">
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

              <div className="star-card">
                <span className="star-card-label">Auto-Generated CV-Gap Interview Probes</span>
                <ol style={{ paddingLeft: 18, margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.55 }}>
                  {(analysis.probeQuestions || []).map((q) => (
                    <li key={q} style={{ marginBottom: 5 }}>
                      {q}
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="content-card" style={{ gap: 14 }}>
              <div className="card-header-row" style={{ marginBottom: 0 }}>
                <div className="filter-pills-group">
                  <button
                    type="button"
                    className={`filter-pill ${analysisView === 'overview' ? 'active' : ''}`}
                    onClick={() => setAnalysisView('overview')}
                  >
                    <Icons.Shield size={12} />
                    <span>STAR & Risk Audit</span>
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${analysisView === 'rewriter' ? 'active' : ''}`}
                    onClick={() => setAnalysisView('rewriter')}
                  >
                    <Icons.Sparkles size={12} />
                    <span>AI Bullet-to-XYZ Rewriter ({displayedBullets.length})</span>
                  </button>
                </div>
              </div>

              {analysisView === 'overview' ? (
                <>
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
                </>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="card-header-row" style={{ marginBottom: 0 }}>
                    <div>
                      <span className="star-card-label">Google XYZ Impact Bullet Upgrades</span>
                      <p className="form-hint">
                        Formula: Accomplished [X outcome] as measured by [Y metric], by doing [Z action].
                      </p>
                    </div>
                    <button
                      type="button"
                      className="secondary-action-btn"
                      style={{ padding: '6px 11px', fontSize: 12 }}
                      disabled={rewritingAi || !resumeText.trim()}
                      onClick={handleAiRewriteBullets}
                    >
                      <Icons.Sparkles size={13} />
                      <span>{rewritingAi ? 'Optimizing...' : 'Enhance with TalentPulse AI'}</span>
                    </button>
                  </div>

                  {displayedBullets.length === 0 ? (
                    <div className="empty-state-box">
                      <span>Paste or upload a resume containing bullet points to generate Google XYZ rewrites.</span>
                    </div>
                  ) : (
                    <div className="bullet-rewrite-list">
                      {displayedBullets.map((item, idx) => (
                        <div key={`${item.original.slice(0, 24)}-${idx}`} className="bullet-rewrite-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <span
                              className={`status-badge ${
                                item.status === 'strong-xyz'
                                  ? 'active'
                                  : item.status === 'partial'
                                  ? 'shortlisted'
                                  : 'applied'
                              }`}
                            >
                              {item.status === 'strong-xyz'
                                ? 'Strong XYZ'
                                : item.aiEnhanced
                                ? 'TalentPulse XYZ Rewrite'
                                : 'XYZ Suggested Upgrade'}
                            </span>
                            <button
                              type="button"
                              className="secondary-action-btn"
                              style={{ padding: '4px 9px', fontSize: 11.5 }}
                              onClick={() => handleCopyBullet(item.rewritten)}
                            >
                              Copy XYZ
                            </button>
                          </div>
                          {item.status !== 'strong-xyz' && (
                            <div className="bullet-before">{item.original}</div>
                          )}
                          <div className="bullet-after">{item.rewritten}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <form className="content-card" style={{ gap: 14 }} onSubmit={handleSubmitApplication}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">Submit Scored Application to Pipeline</h3>
                <p className="form-hint">
                  Auto-extracted contact profile, parsed education/experience, framework scores ({analysis.atsScore}%), and hire signal ({analysis.hireSignal}).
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
              <div className="form-field">
                <label className="form-label" htmlFor="ats-cand-edu">Parsed Education</label>
                <input
                  id="ats-cand-edu"
                  className="form-input"
                  type="text"
                  placeholder="e.g., B.Tech Computer Engineering"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="ats-cand-exp">Experience (Years)</label>
                <input
                  id="ats-cand-exp"
                  className="form-input"
                  type="number"
                  min="0"
                  max="45"
                  placeholder="e.g., 3"
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                />
              </div>
            </div>
          </form>
        </>
      )}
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
export function InterviewStudioPanel(props) {
  return <InterviewBotStudio {...props} />
}

/**
 * Module 4: Reports Center featuring a 6-axis CompetencyRadar selector,
 * RFC-4180 CSV placement export, sealed letter registry, and clickable leaderboard.
 */
export function ReportsCenterPanel({
  candidates = [],
  openings = [],
  evaluations = [],
  letters = [],
  sessions = [],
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
  const safeSessions = useMemo(() => (Array.isArray(sessions) ? sessions : []), [sessions])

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

  const sessionByCandidateId = useMemo(() => {
    const map = new Map()
    for (const ses of safeSessions) {
      if (ses?.candidate_id && !map.has(ses.candidate_id)) {
        map.set(ses.candidate_id, ses)
      }
    }
    return map
  }, [safeSessions])

  const cohortRanks = useMemo(
    () => computeCohortRanks(safeCandidates, 'all'),
    [safeCandidates]
  )

  const leaderboardRows = useMemo(() => {
    return safeCandidates
      .map((cand) => {
        const evaluation = evalByCandidateId.get(cand.candidate_id) || null
        const opening = openingById.get(cand.opening_id) || null
        const letter = letterByCandidateId.get(cand.candidate_id) || null
        const session = sessionByCandidateId.get(cand.candidate_id) || null
        const cohort = cohortRanks[cand.candidate_id] || null
        const executive = buildExecutiveBrief({
          candidate: cand,
          job: opening,
          evaluation,
          session,
          cohortRank: cohort,
        })
        const rankScore = evaluation
          ? Number(evaluation.composite_score) || 0
          : (Number(cand.ats_score) || 0) * 0.5
        return { cand, evaluation, opening, letter, session, cohort, executive, rankScore }
      })
      .sort((a, b) => b.rankScore - a.rankScore)
  }, [safeCandidates, evalByCandidateId, openingById, letterByCandidateId, sessionByCandidateId, cohortRanks])

  const [selectedCandidateId, setSelectedCandidateId] = useState('')
  const [blindMode, setBlindMode] = useState(false)

  const selectedIndex = useMemo(() => {
    if (leaderboardRows.length === 0) return -1
    const idx = leaderboardRows.findIndex((r) => r.cand.candidate_id === selectedCandidateId)
    if (idx !== -1) return idx
    const evalIdx = leaderboardRows.findIndex((r) => r.evaluation)
    return evalIdx !== -1 ? evalIdx : 0
  }, [leaderboardRows, selectedCandidateId])

  const selectedRow = selectedIndex >= 0 ? leaderboardRows[selectedIndex] : null

  const getDisplayName = (cand, index) =>
    blindMode ? `Applicant #${index + 1}` : cand.full_name

  const getDisplaySub = (cand) =>
    blindMode ? 'Identity masked (Blind Screening)' : `${cand.candidate_id} · ${cand.email}`

  const radarMetrics = useMemo(() => {
    if (!selectedRow) return {}
    const { cand, evaluation, session } = selectedRow
    return {
      ats_score: cand.ats_score ?? 0,
      technical_score: evaluation?.technical_score ?? 0,
      communication_score: evaluation?.communication_score ?? 0,
      confidence_score:
        evaluation?.confidence_score ??
        (evaluation
          ? Math.round((Number(evaluation?.acoustic_metrics?.speech_confidence) || 0.9) * 100)
          : 0),
      gesture_score:
        evaluation?.gesture_score ??
        session?.gesture_stability_pct ??
        (evaluation ? 90 : 0),
      integrity_score: evaluation?.integrity_score ?? (evaluation ? 100 : 0),
      problem_solving_score:
        evaluation?.problem_solving_score ?? evaluation?.composite_score ?? 0,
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
      'hire_signal',
      'cohort_percentile',
      'composite_score',
      'technical_score',
      'communication_score',
      'integrity_score',
      'status',
      'verdict',
    ]

    const dataLines = leaderboardRows.map(({ cand, evaluation, opening, executive }, idx) =>
      [
        cand.candidate_id || '',
        blindMode ? `Applicant #${idx + 1}` : cand.full_name || '',
        blindMode ? 'masked@blind-screen' : cand.email || '',
        cand.tenant_id || '',
        opening?.title || cand.opening_id || '',
        cand.ats_score ?? 0,
        executive?.hireSignal || 'Hire',
        executive?.cohort?.topLabel || '',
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
      <div className="kpi-grid no-print">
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

      <div className="filter-bar no-print">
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
              leaderboardRows.map(({ cand, evaluation }, idx) => (
                <option key={cand.candidate_id} value={cand.candidate_id}>
                  {getDisplayName(cand, idx)} —{' '}
                  {evaluation
                    ? `${evaluation.composite_score}% Composite`
                    : `${cand.ats_score ?? 0}% ATS`}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            className={`filter-pill ${blindMode ? 'active' : ''}`}
            onClick={() => setBlindMode((prev) => !prev)}
          >
            <Icons.Shield size={13} />
            <span>{blindMode ? 'Blind Screening: ON' : 'Blind Screening: OFF'}</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {selectedRow && (
            <>
              <button
                type="button"
                className="secondary-action-btn"
                onClick={() => window.print()}
              >
                <Icons.FileText size={15} />
                <span>Print Executive Report</span>
              </button>
              <button
                type="button"
                className="secondary-action-btn"
                onClick={() => onOpenDossier?.(selectedRow.cand)}
              >
                <Icons.Eye size={15} />
                <span>Open Candidate Dossier</span>
              </button>
            </>
          )}
          <button type="button" className="primary-action-btn" onClick={handleExportCsv}>
            <Icons.Download size={15} />
            <span>Export Placement CSV</span>
          </button>
        </div>
      </div>

      {blindMode && (
        <div className="blind-mode-banner no-print">
          <span>
            <strong>Bias-Free Blind Screening Enabled:</strong> Personal identifiers are masked across reports and CSV export so review focuses strictly on merit, framework scores, and cohort percentile.
          </span>
          <span className="status-badge active">Equal-Opportunity Audit</span>
        </div>
      )}

      {selectedRow ? (
        <div className="dossier-grid-2">
          <div className="content-card" style={{ gap: 12 }}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <div>
                <h3 className="card-title">
                  {getDisplayName(selectedRow.cand, selectedIndex)} · Competency Radar
                </h3>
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

          <div className="executive-report-sheet">
            <div className="ats-gauge-card">
              <div className="ats-gauge-header">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="card-title">Executive Recruiter Dossier</span>
                    {selectedRow.executive && (
                      <span
                        className={`hire-signal-badge ${getHireSignalClass(
                          selectedRow.executive.hireSignal
                        )}`}
                      >
                        {selectedRow.executive.hireSignal}
                      </span>
                    )}
                    {selectedRow.cohort && (
                      <span className="skill-tag">{selectedRow.cohort.topLabel} Cohort</span>
                    )}
                  </div>
                  <div className="form-hint">
                    {selectedRow.evaluation?.verdict || 'CV Enterprise Rubric · Awaiting live AI interview'}
                  </div>
                </div>
                <div className="ats-score-value">
                  {selectedRow.evaluation
                    ? `${Math.round(Number(selectedRow.evaluation.composite_score) || 0)}%`
                    : `${Math.round(Number(selectedRow.cand.ats_score) || 0)}%`}
                </div>
              </div>
            </div>

            {selectedRow.executive && (
              <div className="framework-pillars-grid">
                <div className="framework-pillar-card">
                  <span className="telemetry-label">Google XYZ</span>
                  <span className="telemetry-value">
                    {selectedRow.executive.frameworkScores.googleXyz}%
                  </span>
                </div>
                <div className="framework-pillar-card">
                  <span className="telemetry-label">Amazon STAR</span>
                  <span className="telemetry-value">
                    {selectedRow.executive.frameworkScores.amazonStar}%
                  </span>
                </div>
                <div className="framework-pillar-card">
                  <span className="telemetry-label">Skill Matrix</span>
                  <span className="telemetry-value">
                    {selectedRow.executive.frameworkScores.skillMatrix}%
                  </span>
                </div>
                <div className="framework-pillar-card">
                  <span className="telemetry-label">Integrity</span>
                  <span className="telemetry-value">
                    {selectedRow.evaluation ? `${selectedRow.evaluation.integrity_score}%` : '—'}
                  </span>
                </div>
              </div>
            )}

            {selectedRow.executive && (
              <div className="dossier-grid-2">
                <div className="star-card">
                  <span className="star-card-label" style={{ color: 'var(--green-text)' }}>
                    Key Strengths
                  </span>
                  <ul style={{ paddingLeft: 16, margin: '4px 0 0', fontSize: 12, lineHeight: 1.5 }}>
                    {selectedRow.executive.strengths.slice(0, 3).map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="star-card">
                  <span className="star-card-label" style={{ color: 'var(--amber-text)' }}>
                    Watchouts & Risks
                  </span>
                  <ul style={{ paddingLeft: 16, margin: '4px 0 0', fontSize: 12, lineHeight: 1.5 }}>
                    {selectedRow.executive.risks.slice(0, 3).map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="star-card">
              <span className="star-card-label">Sealed Letters & Appointments Registry</span>
              {safeLetters.length === 0 ? (
                <p className="star-card-text">No official letters issued yet.</p>
              ) : (
                <div className="test-case-list" style={{ marginTop: 4 }}>
                  {safeLetters.map((ltr, idx) => {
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
                          <strong>
                            {blindMode ? `Applicant #${idx + 1}` : ltr.candidate_name}
                          </strong>{' '}
                          · {ltr.designation}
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
              Click any candidate row to open their complete intelligence dossier and executive report.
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
                  <th>ATS / Percentile</th>
                  <th>Hire Signal</th>
                  <th>Composite</th>
                  <th>Status</th>
                  <th>Official Letter</th>
                </tr>
              </thead>
              <tbody>
                {leaderboardRows.map(({ cand, evaluation, opening, letter, cohort, executive }, idx) => (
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
                        <div className="avatar-circle">
                          {blindMode ? `#${idx + 1}` : getInitials(cand.full_name)}
                        </div>
                        <div>
                          <div className="c-name">{getDisplayName(cand, idx)}</div>
                          <div className="c-role">{getDisplaySub(cand)}</div>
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
                      </span>{' '}
                      {cohort && <span className="skill-tag">{cohort.topLabel}</span>}
                    </td>
                    <td>
                      {executive ? (
                        <span
                          className={`hire-signal-badge ${getHireSignalClass(executive.hireSignal)}`}
                        >
                          {executive.hireSignal}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <strong>
                        {evaluation ? `${evaluation.composite_score}%` : 'Pending'}
                      </strong>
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
