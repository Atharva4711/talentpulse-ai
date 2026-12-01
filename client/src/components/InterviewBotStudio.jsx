import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icons } from './Icons.jsx'
import {
  buildAdaptiveQuestion,
  evaluateInterviewResponse,
  hasGeminiApiKey,
  INTERVIEW_STAGES,
} from '../utils/aiGateway.js'
import {
  analyzeVideoFrame,
  captureViolationSnapshot,
  initVisionDetectors,
  simulateFallbackVisionTick,
} from '../utils/visionEngine.js'

const FILLER_WORDS_REGEX = /\b(um+|uh+|like|basically|actually|you know|sort of|kind of)\b/gi
const AUDIO_BASELINES = [22, 34, 28, 42, 30, 36, 26]

function countFillers(text) {
  return (String(text || '').match(FILLER_WORDS_REGEX) || []).length
}

function formatTimer(totalSec) {
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function getTenantShort(tenantId) {
  return tenantId === 'apex_systems' ? 'Apex Systems' : 'Govt Polytechnic'
}

/**
 * Flagship Multimodal AI HR Interview Studio:
 * - Adaptive 4-stage HR + Technical conversational flow
 * - MediaPipe FaceLandmarker (multi-face, absence, gaze) & HandLandmarker (gesture composure)
 * - Strict anti-cheat proctoring (tab switch, window blur, fullscreen exit, copy/paste lock)
 * - Annotated transcript + Violation timeline with snapshots + Auto-cutoff Atlas save
 */
export function InterviewBotStudio({
  candidates = [],
  openings = [],
  sessions = [],
  currentCandidateId = '',
  onSaveEvaluation,
  onSaveSession,
  onRefreshData,
  showToast,
}) {
  const safeCandidates = useMemo(() => (Array.isArray(candidates) ? candidates : []), [candidates])
  const safeOpenings = useMemo(() => (Array.isArray(openings) ? openings : []), [openings])
  const safeSessions = useMemo(() => (Array.isArray(sessions) ? sessions : []), [sessions])

  const [candidatePick, setCandidatePick] = useState({ base: currentCandidateId, id: '' })
  const selectedCandidate = useMemo(() => {
    if (safeCandidates.length === 0) return null
    const id = candidatePick.base === currentCandidateId ? candidatePick.id : ''
    return (
      safeCandidates.find((c) => c.candidate_id === id) ||
      safeCandidates.find((c) => c.candidate_id === currentCandidateId) ||
      safeCandidates[0]
    )
  }, [safeCandidates, candidatePick, currentCandidateId])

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

  // Session & 4-stage interview state
  const [stage, setStage] = useState(1)
  const [sessionActive, setSessionActive] = useState(false)
  const [sessionSeconds, setSessionSeconds] = useState(0)
  const [answerSeconds, setAnswerSeconds] = useState(0)
  const [autoSpeak, setAutoSpeak] = useState(false)
  const [dictating, setDictating] = useState(false)
  const [evaluating, setEvaluating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [answerText, setAnswerText] = useState('')
  const [chatLog, setChatLog] = useState([])
  const [turnEvals, setTurnEvals] = useState([])
  const [customPrompt, setCustomPrompt] = useState('')
  const [cutoffBanner, setCutoffBanner] = useState(null)

  // Vision & proctoring telemetry state
  const [visionMode, setVisionMode] = useState('idle') // 'idle' | 'mediapipe-live' | 'simulated-hud'
  const [mediaStream, setMediaStream] = useState(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [visionMetrics, setVisionMetrics] = useState({
    faceCount: 1,
    handCount: 0,
    gazeFocusPct: 95,
    gestureScore: 93,
    gestureLabel: 'Steady Posture',
    confidenceScore: 94,
  })
  const [audioLevels, setAudioLevels] = useState(AUDIO_BASELINES)
  const [flags, setFlags] = useState({
    tab_switches: 0,
    window_blurs: 0,
    fullscreen_exits: 0,
    copy_paste_attempts: 0,
    gaze_deviations: 0,
    multiple_faces_detected: 0,
    face_absent_seconds: 0,
  })
  const [violations, setViolations] = useState([])

  const stageWrapRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const detectorsRef = useRef(null)
  const recognitionRef = useRef(null)
  const audioCleanupRef = useRef(null)
  const lastViolationAtRef = useRef({})
  const snapshotCountRef = useRef(0)
  const visionMetricsRef = useRef(visionMetrics)
  useEffect(() => {
    visionMetricsRef.current = visionMetrics
  }, [visionMetrics])

  const geminiLive = hasGeminiApiKey()
  const activeStageMeta = INTERVIEW_STAGES.find((s) => s.step === stage) || INTERVIEW_STAGES[0]

  const currentQuestion = useMemo(() => {
    if (customPrompt) return customPrompt
    const lastAnswer = [...turnEvals].reverse()[0]?.answer || ''
    const asked = chatLog.filter((m) => m.speaker === 'ai').map((m) => m.text)
    return buildAdaptiveQuestion({ stage, job: selectedJob, lastAnswer, history: asked })
  }, [customPrompt, stage, selectedJob, turnEvals, chatLog])

  const logViolation = useCallback(
    (type, severity, detail, flagKey) => {
      const now = Date.now()
      if (now - (lastViolationAtRef.current[type] || 0) < 2500) return
      lastViolationAtRef.current[type] = now

      if (flagKey) {
        setFlags((prev) => ({ ...prev, [flagKey]: (prev[flagKey] || 0) + 1 }))
      }

      let snapshot = null
      if (snapshotCountRef.current < 5) {
        snapshot = captureViolationSnapshot(videoRef.current)
        if (snapshot) snapshotCountRef.current += 1
      }

      setViolations((prev) =>
        [
          {
            id: `${type}-${now}`,
            type,
            severity,
            detail,
            snapshot_data: snapshot,
            timestamp: new Date().toISOString(),
          },
          ...prev,
        ].slice(0, 15)
      )
    },
    []
  )

  const speakText = useCallback((text) => {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return
      window.speechSynthesis.cancel()
      const utt = new SpeechSynthesisUtterance(text)
      utt.rate = 1.02
      utt.pitch = 1.0
      window.speechSynthesis.speak(utt)
    } catch {
      // Ignore speech synthesis errors on restricted hosts
    }
  }, [])

  const stopMedia = useCallback(() => {
    if (audioCleanupRef.current) {
      audioCleanupRef.current()
      audioCleanupRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setMediaStream(null)
  }, [])

  const stopDictation = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null
    }
    setDictating(false)
  }, [])

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = mediaStream || null
    }
  }, [mediaStream])

  useEffect(() => {
    return () => {
      stopMedia()
      stopDictation()
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // Ignore
        }
      }
    }
  }, [stopMedia, stopDictation])

  // Session & answer timers
  useEffect(() => {
    if (!sessionActive) return undefined
    const timer = window.setInterval(() => {
      setSessionSeconds((s) => s + 1)
      setAnswerSeconds((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [sessionActive])

  // Strict browser proctoring listeners when session is active
  useEffect(() => {
    if (!sessionActive) return undefined

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        logViolation('tab_switch', 'high', 'Switched browser tab during proctored interview', 'tab_switches')
        showToast?.('Proctoring alert: tab switch logged.', 'warning')
      }
    }
    const onBlur = () => {
      logViolation('window_blur', 'medium', 'Window focus lost during interview', 'window_blurs')
    }
    const onFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement)
      setIsFullscreen((wasFs) => {
        if (wasFs && !activeFs) {
          logViolation('fullscreen_exit', 'high', 'Exited fullscreen proctored mode', 'fullscreen_exits')
          showToast?.('Proctoring alert: exited fullscreen mode.', 'warning')
        }
        return activeFs
      })
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
    }
  }, [sessionActive, logViolation, showToast])

  // Real-time MediaPipe or simulated Edge Vision loop
  useEffect(() => {
    if (visionMode === 'idle') return undefined

    const timer = window.setInterval(() => {
      if (visionMode === 'mediapipe-live' && detectorsRef.current && videoRef.current) {
        const res = analyzeVideoFrame(
          detectorsRef.current,
          videoRef.current,
          performance.now(),
          visionMetricsRef.current
        )
        if (res) {
          setVisionMetrics(res)
          if (res.faceCount > 1) {
            logViolation(
              'multi_face',
              'high',
              `${res.faceCount} faces detected in camera frame`,
              'multiple_faces_detected'
            )
          } else if (res.faceCount === 0) {
            logViolation(
              'face_absent',
              'medium',
              'Candidate face missing from frame',
              'face_absent_seconds'
            )
          } else if (res.gazeFocusPct < 68) {
            logViolation('gaze_away', 'low', `Sustained gaze drift (${res.gazeFocusPct}%)`, 'gaze_deviations')
          }
          return
        }
      }

      setVisionMetrics((prev) => simulateFallbackVisionTick(prev, flags.tab_switches))
    }, 350)

    return () => window.clearInterval(timer)
  }, [visionMode, flags.tab_switches, logViolation])

  const startSessionAndVision = async () => {
    setSessionActive(true)
    setCutoffBanner(null)
    if (chatLog.length === 0) {
      setChatLog([{ id: `q-init-${Date.now()}`, speaker: 'ai', stage: activeStageMeta.label, text: currentQuestion }])
      if (autoSpeak) speakText(currentQuestion)
    }

    if (visionMode !== 'idle') {
      stopMedia()
      setVisionMode('idle')
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setVisionMode('simulated-hud')
      showToast?.('Camera API unavailable — running Simulated Edge Vision HUD.', 'warning')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      streamRef.current = stream
      setMediaStream(stream)

      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx()
          const source = ctx.createMediaStreamSource(stream)
          const analyser = ctx.createAnalyser()
          analyser.fftSize = 32
          source.connect(analyser)
          const bins = new Uint8Array(analyser.frequencyBinCount)
          const anim = window.setInterval(() => {
            analyser.getByteFrequencyData(bins)
            setAudioLevels(
              AUDIO_BASELINES.map((b, i) =>
                Math.min(100, Math.max(12, Math.round(((bins[i] || b) / 255) * 100)))
              )
            )
          }, 180)
          audioCleanupRef.current = () => {
            window.clearInterval(anim)
            ctx.close().catch(() => {})
          }
        } catch {
          // Ignore AudioContext restriction
        }
      }

      const loaded = await initVisionDetectors()
      detectorsRef.current = loaded
      setVisionMode(loaded ? 'mediapipe-live' : 'simulated-hud')
      showToast?.(
        loaded
          ? 'MediaPipe Face & Hand Landmarker active!'
          : 'Camera live (MediaPipe WASM offline — using local vision telemetry).',
        'success'
      )
    } catch {
      setVisionMode('simulated-hud')
      showToast?.('Camera permission declined — running Simulated Edge Vision HUD.', 'warning')
    }
  }

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && stageWrapRef.current?.requestFullscreen) {
        await stageWrapRef.current.requestFullscreen()
        setIsFullscreen(true)
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen()
        setIsFullscreen(false)
      }
    } catch {
      showToast?.('Fullscreen blocked by browser policy.', 'warning')
    }
  }

  const toggleDictation = () => {
    if (dictating) {
      stopDictation()
      return
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) {
      showToast?.('Browser speech dictation unavailable — type your answer directly.', 'warning')
      return
    }
    try {
      const rec = new SpeechRec()
      rec.continuous = true
      rec.interimResults = false
      rec.lang = 'en-US'
      rec.onresult = (ev) => {
        let added = ''
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          if (ev.results[i].isFinal) added += `${ev.results[i][0].transcript} `
        }
        if (added.trim()) setAnswerText((prev) => `${prev} ${added.trim()}`.trim())
      }
      rec.onend = () => setDictating(false)
      rec.onerror = () => setDictating(false)
      recognitionRef.current = rec
      rec.start()
      setDictating(true)
    } catch {
      showToast?.('Could not start voice dictation.', 'warning')
    }
  }

  const handleBlockedClipboard = (e, label) => {
    e.preventDefault()
    if (!sessionActive) return
    logViolation('copy_paste', 'medium', `Blocked ${label} attempt inside interview`, 'copy_paste_attempts')
    showToast?.(`Proctoring blocked ${label} inside interview room.`, 'warning')
  }

  const integrityScore = useMemo(() => {
    const penalty =
      flags.tab_switches * 10 +
      flags.window_blurs * 4 +
      flags.fullscreen_exits * 10 +
      flags.copy_paste_attempts * 6 +
      flags.multiple_faces_detected * 14 +
      flags.gaze_deviations * 3 +
      flags.face_absent_seconds * 4
    return Math.max(25, Math.min(100, 100 - penalty))
  }, [flags])

  const handleSubmitAnswer = async () => {
    const cleaned = answerText.trim()
    if (!cleaned) {
      showToast?.('Speak or type an answer before submitting.', 'warning')
      return
    }
    if (!sessionActive) setSessionActive(true)

    const words = cleaned.split(/\s+/).filter(Boolean).length
    const dur = Math.max(10, answerSeconds || 15)
    const wpm = Math.min(210, Math.max(70, Math.round((words / dur) * 60)))
    const fillers = countFillers(cleaned)

    setEvaluating(true)
    try {
      const ev = await evaluateInterviewResponse({
        question: currentQuestion,
        answerText: cleaned,
        durationSec: dur,
        wpm,
        fillerCount: fillers,
        proctoringFlags: flags,
        roleTitle: selectedJob?.title || '',
      })

      const nextTurn = {
        stage: activeStageMeta.label,
        question: currentQuestion,
        answer: cleaned,
        technicalScore: ev.technicalScore,
        communicationScore: ev.communicationScore,
        problemSolvingScore: ev.problemSolvingScore,
        compositeScore: ev.compositeScore,
        starBreakdown: ev.starBreakdown,
        redFlags: ev.redFlags || [],
        verdict: ev.verdict,
        feedback: ev.feedback,
        wpm,
        fillerCount: fillers,
      }

      const nextStage = Math.min(4, stage + 1)
      const nextQ =
        stage < 4
          ? buildAdaptiveQuestion({
              stage: nextStage,
              job: selectedJob,
              lastAnswer: cleaned,
              history: [...chatLog.map((c) => c.text), currentQuestion],
            })
          : ''

      setTurnEvals((prev) => [...prev, nextTurn])
      setChatLog((prev) => {
        const base =
          prev.length === 0
            ? [{ id: `q-0`, speaker: 'ai', stage: activeStageMeta.label, text: currentQuestion }]
            : prev
        const appended = [
          ...base,
          {
            id: `a-${Date.now()}`,
            speaker: 'candidate',
            text: cleaned,
            meta: `${wpm} WPM · ${fillers} filler(s) · Turn Score ${ev.compositeScore}%`,
          },
          {
            id: `fb-${Date.now() + 1}`,
            speaker: 'coach',
            text: ev.feedback,
            score: ev.compositeScore,
          },
        ]
        if (nextQ) {
          const nextMeta = INTERVIEW_STAGES.find((s) => s.step === nextStage) || activeStageMeta
          appended.push({
            id: `q-next-${Date.now() + 2}`,
            speaker: 'ai',
            stage: nextMeta.label,
            text: nextQ,
          })
        }
        return appended
      })

      if (stage < 4) {
        setStage(nextStage)
        setCustomPrompt(ev.source === 'gemini' && ev.nextQuestion ? ev.nextQuestion : '')
        if (autoSpeak && nextQ) speakText(nextQ)
      }
      setAnswerText('')
      setAnswerSeconds(0)
      showToast?.(`Stage ${stage} scored (${ev.compositeScore}%).`, 'success')
    } finally {
      setEvaluating(false)
    }
  }

  const handleFinishAndSave = async () => {
    if (!selectedCandidate) {
      showToast?.('Select a candidate first.', 'warning')
      return
    }
    if (turnEvals.length === 0) {
      showToast?.('Complete at least one interview turn first.', 'warning')
      return
    }

    const avg = (key) =>
      Math.round((turnEvals.reduce((sum, t) => sum + (Number(t[key]) || 0), 0) / turnEvals.length) * 10) / 10

    const avgWpm = Math.round(turnEvals.reduce((s, t) => s + t.wpm, 0) / turnEvals.length)
    const totalFillers = turnEvals.reduce((s, t) => s + t.fillerCount, 0)
    const technicalScore = avg('technicalScore')
    const communicationScore = avg('communicationScore')
    const starScore = avg('problemSolvingScore')
    const gestureScore = visionMetrics.gestureScore
    const confidenceScore = visionMetrics.confidenceScore
    const gazeScore = visionMetrics.gazeFocusPct

    const compositeScore = Math.round(
      (technicalScore * 0.3 +
        starScore * 0.25 +
        communicationScore * 0.2 +
        confidenceScore * 0.1 +
        gestureScore * 0.05 +
        integrityScore * 0.1) *
        10
    ) / 10

    const combinedRedFlags = Array.from(
      new Set([
        ...turnEvals.flatMap((t) => t.redFlags || []),
        ...violations.slice(0, 5).map((v) => v.detail),
      ])
    )
    const lastTurn = turnEvals[turnEvals.length - 1]
    const passedCutoff = compositeScore >= 85 && integrityScore >= 80
    const verdict = passedCutoff
      ? 'Strong Hire — Auto-Shortlisted & Letter Pre-Drafted'
      : compositeScore >= 72
        ? 'Shortlist for Final Panel Review'
        : 'Needs Technical / Behavioral Reinforcement'

    const evalPayload = {
      candidate_id: selectedCandidate.candidate_id,
      opening_id: selectedJob?.opening_id || selectedCandidate.opening_id || 'JOB-APEX-01',
      tenant_id: selectedCandidate.tenant_id || selectedJob?.tenant_id || 'govt_polytechnic',
      composite_score: compositeScore,
      technical_score: technicalScore,
      communication_score: communicationScore,
      problem_solving_score: starScore,
      integrity_score: integrityScore,
      gesture_score: gestureScore,
      confidence_score: confidenceScore,
      gaze_score: gazeScore,
      cutoff_qualified: passedCutoff,
      proctoring_flags: flags,
      red_flags: combinedRedFlags,
      question_evaluations: turnEvals.map((t) => ({
        stage: t.stage,
        question: t.question,
        answer: t.answer,
        technical_score: t.technicalScore,
        communication_score: t.communicationScore,
        star_score: t.problemSolvingScore,
        composite_score: t.compositeScore,
        wpm: t.wpm,
        filler_count: t.fillerCount,
        feedback: t.feedback,
      })),
      star_breakdown: lastTurn.starBreakdown,
      acoustic_metrics: {
        average_wpm: avgWpm,
        filler_words_count: totalFillers,
        speech_confidence: Number((confidenceScore / 100).toFixed(2)),
      },
      verdict,
    }

    const sessionPayload = {
      candidate_id: selectedCandidate.candidate_id,
      opening_id: selectedJob?.opening_id || selectedCandidate.opening_id || 'JOB-APEX-01',
      tenant_id: selectedCandidate.tenant_id || selectedJob?.tenant_id || 'govt_polytechnic',
      interview_token: selectedCandidate.interview_token || null,
      mode: 'ai_live',
      status: 'completed',
      current_stage: stage,
      stage_label: activeStageMeta.label,
      vision_engine: visionMode === 'idle' ? 'simulated-hud' : visionMode,
      ai_source: geminiLive ? 'gemini' : 'local-heuristic',
      transcript: chatLog
        .filter((c) => c.speaker === 'ai' || c.speaker === 'candidate')
        .map((c) => ({
          speaker: c.speaker === 'ai' ? 'ai' : 'candidate',
          text: c.text,
          wpm: c.speaker === 'ai' ? 0 : avgWpm,
          filler_count: c.speaker === 'ai' ? 0 : totalFillers,
          score: c.speaker === 'ai' ? null : compositeScore,
        })),
      gaze_focus_pct: gazeScore,
      gesture_stability_pct: gestureScore,
      confidence_index: confidenceScore,
      average_wpm: avgWpm,
      total_fillers: totalFillers,
      tab_switches: flags.tab_switches,
      violation_timeline: violations.map((v) => ({
        type: v.type,
        severity: v.severity,
        detail: v.detail,
        snapshot_data: v.snapshot_data || null,
        timestamp: v.timestamp,
      })),
    }

    setSaving(true)
    try {
      await onSaveEvaluation?.(evalPayload)
      await onSaveSession?.(sessionPayload)
      setSessionActive(false)
      if (passedCutoff) {
        setCutoffBanner({
          candidate: selectedCandidate.full_name,
          score: compositeScore,
          integrity: integrityScore,
        })
        await onRefreshData?.({ silent: true })
      }
      showToast?.(
        passedCutoff
          ? `Cutoff passed (${compositeScore}%)! Auto-shortlisted & letter pre-drafted.`
          : `Interview saved to Atlas (${compositeScore}%).`,
        'success'
      )
    } catch (err) {
      showToast?.(err?.message || 'Unable to save interview evaluation.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div ref={stageWrapRef} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Controls Bar */}
      <div className="filter-bar">
        <div className="filter-pills-group">
          <select
            aria-label="Select candidate"
            className="select-filter-sm"
            value={selectedCandidate?.candidate_id || ''}
            onChange={(e) => setCandidatePick({ base: currentCandidateId, id: e.target.value })}
          >
            {safeCandidates.map((c) => (
              <option key={c.candidate_id} value={c.candidate_id}>
                {c.full_name} ({c.candidate_id})
              </option>
            ))}
          </select>

          <select
            aria-label="Select role"
            className="select-filter-sm"
            value={selectedJob?.opening_id || ''}
            onChange={(e) =>
              setOpeningPick({ candId: selectedCandidate?.candidate_id || '', id: e.target.value })
            }
          >
            {safeOpenings.map((job) => (
              <option key={job.opening_id} value={job.opening_id}>
                {job.title} ({getTenantShort(job.tenant_id)})
              </option>
            ))}
          </select>

          <span className={`status-badge ${geminiLive ? 'active' : 'interview_scheduled'}`}>
            <Icons.Sparkles size={13} />
            <span>{geminiLive ? 'Gemini Live' : 'OmniRoute Local'}</span>
          </span>
        </div>

        <div className="filter-pills-group">
          <button type="button" className="secondary-action-btn" onClick={toggleFullscreen}>
            <Icons.Eye size={14} />
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Proctored Fullscreen'}</span>
          </button>
          <button
            type="button"
            className={visionMode === 'idle' ? 'primary-action-btn' : 'danger-action-btn'}
            onClick={startSessionAndVision}
          >
            <Icons.Video size={14} />
            <span>{visionMode === 'idle' ? 'Start AI Interview & Vision' : 'Stop Camera'}</span>
          </button>
          <button
            type="button"
            className="primary-action-btn"
            disabled={saving || turnEvals.length === 0}
            onClick={handleFinishAndSave}
          >
            <Icons.Award size={14} />
            <span>{saving ? 'Saving...' : 'Finish & Save Dossier'}</span>
          </button>
        </div>
      </div>

      {/* 4-Stage Stepper */}
      <div className="filter-bar">
        <div className="filter-pills-group">
          {INTERVIEW_STAGES.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`filter-pill ${stage === s.step ? 'active' : ''}`}
              onClick={() => {
                setStage(s.step)
                setCustomPrompt('')
              }}
            >
              <span>{s.step}. {s.label}</span>
            </button>
          ))}
        </div>
        <span className="form-hint">{activeStageMeta.focus}</span>
      </div>

      {cutoffBanner && (
        <div className="ats-gauge-card" style={{ borderColor: 'var(--green)' }}>
          <div className="ats-gauge-header">
            <div>
              <div className="card-title" style={{ color: 'var(--green-text)' }}>
                Cutoff Passed — Auto-Shortlisted & Official Letter Pre-Drafted!
              </div>
              <div className="form-hint">
                {cutoffBanner.candidate} scored {cutoffBanner.score}% composite ({cutoffBanner.integrity}% integrity). HR can review & seal the draft letter in Dossier.
              </div>
            </div>
            <span className="status-badge hired">Ready for Seal</span>
          </div>
        </div>
      )}

      {/* Main Split Stage: Webcam Vision + Proctoring Audit | AI HR Chat Bot */}
      <div className="interview-hud-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="webcam-stage">
            {mediaStream ? (
              <video ref={videoRef} className="webcam-video" autoPlay muted playsInline />
            ) : (
              <div style={{ textAlign: 'center', color: '#cbd5e1', padding: 24 }}>
                <Icons.Video size={34} />
                <div style={{ fontWeight: 700, marginTop: 8 }}>
                  {visionMode === 'idle'
                    ? 'Click "Start AI Interview & Vision" to activate MediaPipe HUD'
                    : 'Simulated Edge Vision HUD Active'}
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                  Tracks Eye Contact, Hand Gestures, Multi-Face Cheating & Tab Locks
                </div>
              </div>
            )}

            <div className="hud-overlay">
              <div className="hud-row">
                <span className="hud-pill">
                  <span className="hud-rec-dot" />
                  <span>
                    {visionMode === 'mediapipe-live'
                      ? 'MediaPipe Live'
                      : visionMode === 'simulated-hud'
                        ? 'Simulated HUD'
                        : 'Standby'}{' '}
                    · {formatTimer(sessionSeconds)}
                  </span>
                </span>
                <span className="hud-pill">
                  Faces: {visionMetrics.faceCount} · {visionMetrics.gestureLabel}
                </span>
              </div>

              <div className="hud-row">
                <span className="hud-pill">Gaze {visionMetrics.gazeFocusPct}%</span>
                <span className="hud-pill">Gestures {visionMetrics.gestureScore}%</span>
                <span className="hud-pill">Confidence {visionMetrics.confidenceScore}%</span>
                <span className="hud-pill">Integrity {integrityScore}%</span>
              </div>
            </div>
          </div>

          {/* 6-Metric Live Bar */}
          <div className="telemetry-grid">
            <div className="telemetry-card">
              <span className="telemetry-label">Gaze / Eye Contact</span>
              <span className="telemetry-value">{visionMetrics.gazeFocusPct}%</span>
            </div>
            <div className="telemetry-card">
              <span className="telemetry-label">Hand Gesture Stability</span>
              <span className="telemetry-value">{visionMetrics.gestureScore}%</span>
            </div>
            <div className="telemetry-card">
              <span className="telemetry-label">Integrity ({violations.length} alerts)</span>
              <span className="telemetry-value">{integrityScore}%</span>
            </div>
          </div>

          {/* Violation Timeline */}
          <div className="content-card" style={{ gap: 10 }}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <span className="card-title">Anti-Cheat Proctoring Timeline ({violations.length})</span>
              <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 18 }}>
                {audioLevels.map((lvl, idx) => (
                  <span
                    key={idx}
                    style={{
                      width: 4,
                      height: `${Math.max(20, lvl)}%`,
                      background: 'var(--primary)',
                      borderRadius: 4,
                    }}
                  />
                ))}
              </div>
            </div>
            {violations.length === 0 ? (
              <div className="form-hint">
                Zero violations flagged — tab switches, window blurs, multi-face, and copy/paste locks active.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 165, overflowY: 'auto' }}>
                {violations.map((v) => (
                  <div key={v.id} className="test-case-row failed" style={{ padding: '8px 10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <strong>{v.type.replace(/_/g, ' ').toUpperCase()}</strong>
                      <span style={{ fontSize: 11.5 }}>{v.detail}</span>
                    </div>
                    {v.snapshot_data && (
                      <img
                        src={v.snapshot_data}
                        alt="Violation capture"
                        style={{ width: 56, height: 32, borderRadius: 6, objectFit: 'cover' }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Conversational AI HR Bot + Voice Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="content-card" style={{ gap: 12 }}>
            <div className="card-header-row" style={{ marginBottom: 0 }}>
              <div>
                <span className="card-title">AI HR Interviewer · Stage {stage}/4</span>
                <div className="form-hint">{activeStageMeta.label}</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={`filter-pill ${autoSpeak ? 'active' : ''}`}
                  onClick={() => setAutoSpeak((p) => !p)}
                >
                  Auto-Speak {autoSpeak ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  className="secondary-action-btn"
                  style={{ padding: '6px 10px', fontSize: 12 }}
                  onClick={() => speakText(currentQuestion)}
                >
                  <Icons.Play size={13} />
                  <span>Read</span>
                </button>
              </div>
            </div>

            <div className="star-card" style={{ borderLeft: '3px solid var(--primary)' }}>
              <span className="star-card-label">Current Prompt</span>
              <p className="star-card-text" style={{ fontWeight: 600 }}>{currentQuestion}</p>
            </div>

            <div className="transcript-box">
              {chatLog.length === 0 ? (
                <div className="form-hint">
                  Answer below by voice or typing. Copy/paste is locked during active interview sessions.
                </div>
              ) : (
                chatLog.map((entry) => (
                  <div key={entry.id} className="transcript-entry">
                    <div className="transcript-speaker" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>
                        {entry.speaker === 'ai'
                          ? `AI HR (${entry.stage || 'Prompt'})`
                          : entry.speaker === 'coach'
                            ? `AI Evaluator · ${entry.score}%`
                            : selectedCandidate?.full_name || 'Candidate'}
                      </span>
                      {entry.meta && <span className="form-hint">{entry.meta}</span>}
                    </div>
                    <div>{entry.text}</div>
                  </div>
                ))
              )}
            </div>

            <textarea
              className="form-textarea"
              placeholder="Speak via Mic or type your structured STAR answer here..."
              value={answerText}
              onChange={(e) => {
                if (!sessionActive) setSessionActive(true)
                setAnswerText(e.target.value)
              }}
              onCopy={(e) => handleBlockedClipboard(e, 'copy')}
              onPaste={(e) => handleBlockedClipboard(e, 'paste')}
              onCut={(e) => handleBlockedClipboard(e, 'cut')}
              onContextMenu={(e) => handleBlockedClipboard(e, 'context menu')}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={dictating ? 'danger-action-btn' : 'secondary-action-btn'}
                onClick={toggleDictation}
              >
                <Icons.Mic size={14} />
                <span>{dictating ? 'Stop Mic Dictation' : 'Voice Answer (Mic)'}</span>
              </button>

              <button
                type="button"
                className="primary-action-btn"
                disabled={evaluating}
                onClick={handleSubmitAnswer}
              >
                <Icons.Send size={14} />
                <span>{evaluating ? 'Evaluating Turn...' : 'Submit Answer & Next Stage'}</span>
              </button>
            </div>
          </div>

          {safeSessions.length > 0 && (
            <div className="content-card" style={{ gap: 8 }}>
              <div className="card-header-row" style={{ marginBottom: 0 }}>
                <span className="card-title">Saved Atlas Sessions ({safeSessions.length})</span>
                <span className="form-hint">interviewsessions</span>
              </div>
              {safeSessions.slice(0, 2).map((s) => (
                <div key={s.session_id} className="transcript-entry">
                  <div className="transcript-speaker">
                    {s.session_id} · {s.candidate_id} · Gaze {s.gaze_focus_pct}% · Gestures {s.gesture_stability_pct ?? 92}%
                  </div>
                  <div className="form-hint">
                    {s.transcript?.length || 0} turns · {s.violation_timeline?.length || 0} violation(s) · {s.status}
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
