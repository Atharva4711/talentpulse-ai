import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AiOrbStage } from './AiOrbStage.jsx'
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
 * Immersive Gemini-Live Style Multimodal AI HR Interview Studio:
 * - Pre-Interview Lobby inside Dashboard + Full-Viewport Immersive Stage
 * - 60 FPS Rotating 3D Neon Orb + Moving Reactive Particle Dots
 * - Hands-free Voice Loop (Auto TTS -> Auto Mic SpeechRecognition + Live Subtitles)
 * - MediaPipe Face & Hand Tracking (corner PiP Webcam HUD) + Strict Proctoring
 * - Collapsible Annotated Transcript & Violation Drawer + Auto-Cutoff Dossier Save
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

  // Immersive call & stage state
  const [inStudio, setInStudio] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [stage, setStage] = useState(1)
  const [sessionActive, setSessionActive] = useState(false)
  const [sessionSeconds, setSessionSeconds] = useState(0)
  const [answerSeconds, setAnswerSeconds] = useState(0)

  // Voice & AI Bot states
  const [voices, setVoices] = useState([])
  const [selectedVoiceName, setSelectedVoiceName] = useState('')
  const [handsFreeVoice, setHandsFreeVoice] = useState(true)
  const [botSpeaking, setBotSpeaking] = useState(false)
  const [dictating, setDictating] = useState(false)
  const [evaluating, setEvaluating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [answerText, setAnswerText] = useState('')
  const [interimSpeech, setInterimSpeech] = useState('')
  const [chatLog, setChatLog] = useState([])
  const [turnEvals, setTurnEvals] = useState([])
  const [customPrompt, setCustomPrompt] = useState('')
  const [cutoffBanner, setCutoffBanner] = useState(null)

  // Vision & proctoring telemetry state
  const [visionMode, setVisionMode] = useState('idle') // 'idle' | 'mediapipe-live' | 'simulated-hud'
  const [mediaStream, setMediaStream] = useState(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [audioEnergy, setAudioEnergy] = useState(25)
  const [visionMetrics, setVisionMetrics] = useState({
    faceCount: 1,
    handCount: 0,
    gazeFocusPct: 95,
    gestureScore: 93,
    gestureLabel: 'Steady Posture',
    confidenceScore: 94,
  })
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
  const handsFreeRef = useRef(handsFreeVoice)

  useEffect(() => {
    visionMetricsRef.current = visionMetrics
  }, [visionMetrics])

  useEffect(() => {
    handsFreeRef.current = handsFreeVoice
  }, [handsFreeVoice])

  const geminiLive = hasGeminiApiKey()
  const activeStageMeta = INTERVIEW_STAGES.find((s) => s.step === stage) || INTERVIEW_STAGES[0]

  const currentQuestion = useMemo(() => {
    if (customPrompt) return customPrompt
    const lastAnswer = [...turnEvals].reverse()[0]?.answer || ''
    const asked = chatLog.filter((m) => m.speaker === 'ai').map((m) => m.text)
    return buildAdaptiveQuestion({ stage, job: selectedJob, lastAnswer, history: asked })
  }, [customPrompt, stage, selectedJob, turnEvals, chatLog])

  const aiOrbState = evaluating
    ? 'thinking'
    : botSpeaking
      ? 'speaking'
      : dictating
        ? 'listening'
        : 'idle'

  // Populate natural system TTS voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'))
      setVoices(list)
      if (!selectedVoiceName && list.length > 0) {
        const preferred =
          list.find((v) => /natural|neural|aria|jenny|google us|samantha/i.test(v.name)) || list[0]
        setSelectedVoiceName(preferred.name)
      }
    }
    loadVoices()
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices)
    }
  }, [selectedVoiceName])

  const logViolation = useCallback((type, severity, detail, flagKey) => {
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
    setInterimSpeech('')
  }, [])

  const startDictation = useCallback(() => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) return false
    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop()
        } catch {
          // Ignore
        }
      }
      const rec = new SpeechRec()
      rec.continuous = true
      rec.interimResults = true
      rec.lang = 'en-US'
      rec.onresult = (ev) => {
        let finalAdded = ''
        let interim = ''
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const chunk = ev.results[i][0].transcript
          if (ev.results[i].isFinal) finalAdded += `${chunk} `
          else interim += chunk
        }
        if (finalAdded.trim()) {
          setAnswerText((prev) => `${prev} ${finalAdded.trim()}`.trim())
        }
        setInterimSpeech(interim.trim())
      }
      rec.onend = () => {
        setDictating(false)
        setInterimSpeech('')
      }
      rec.onerror = () => {
        setDictating(false)
        setInterimSpeech('')
      }
      recognitionRef.current = rec
      rec.start()
      setDictating(true)
      return true
    } catch {
      return false
    }
  }, [])

  const speakPrompt = useCallback(
    (text, autoListenAfter = true) => {
      if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return
      try {
        stopDictation()
        window.speechSynthesis.cancel()
        const utt = new SpeechSynthesisUtterance(text)
        const voiceObj = voices.find((v) => v.name === selectedVoiceName)
        if (voiceObj) utt.voice = voiceObj
        utt.rate = 1.02
        utt.pitch = 1.02
        utt.onstart = () => setBotSpeaking(true)
        utt.onend = () => {
          setBotSpeaking(false)
          if (autoListenAfter && handsFreeRef.current) {
            startDictation()
          }
        }
        utt.onerror = () => setBotSpeaking(false)
        window.speechSynthesis.speak(utt)
      } catch {
        setBotSpeaking(false)
      }
    },
    [voices, selectedVoiceName, stopDictation, startDictation]
  )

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

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = mediaStream || null
    }
  }, [mediaStream, inStudio])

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

  // Simulated reactive voice pulse when AI speaks
  useEffect(() => {
    if (!botSpeaking) return undefined
    const pulse = window.setInterval(() => {
      setAudioEnergy(Math.round(45 + Math.random() * 48))
    }, 120)
    return () => window.clearInterval(pulse)
  }, [botSpeaking])

  useEffect(() => {
    if (!sessionActive) return undefined
    const timer = window.setInterval(() => {
      setSessionSeconds((s) => s + 1)
      setAnswerSeconds((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [sessionActive])

  // Proctoring listeners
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

  // MediaPipe or Simulated Vision Frame Loop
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
            logViolation('multi_face', 'high', `${res.faceCount} faces detected in camera frame`, 'multiple_faces_detected')
          } else if (res.faceCount === 0) {
            logViolation('face_absent', 'medium', 'Candidate face missing from frame', 'face_absent_seconds')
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

  const activateCameraAndVision = async () => {
    if (visionMode !== 'idle') {
      stopMedia()
      setVisionMode('idle')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setVisionMode('simulated-hud')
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
            const avgBin = bins.reduce((a, b) => a + b, 0) / Math.max(1, bins.length)
            setAudioEnergy((prev) => (botSpeaking ? prev : Math.min(100, Math.max(18, Math.round((avgBin / 255) * 140)))))
          }, 140)
          audioCleanupRef.current = () => {
            window.clearInterval(anim)
            ctx.close().catch(() => {})
          }
        } catch {
          // Ignore AudioContext block
        }
      }

      const loaded = await initVisionDetectors()
      detectorsRef.current = loaded
      setVisionMode(loaded ? 'mediapipe-live' : 'simulated-hud')
    } catch {
      setVisionMode('simulated-hud')
      showToast?.('Camera unavailable — running Simulated Vision HUD.', 'warning')
    }
  }

  const launchImmersiveInterview = async () => {
    setInStudio(true)
    setSessionActive(true)
    setCutoffBanner(null)

    if (chatLog.length === 0) {
      setChatLog([{ id: `q-init-${Date.now()}`, speaker: 'ai', stage: activeStageMeta.label, text: currentQuestion }])
    }
    if (visionMode === 'idle') {
      await activateCameraAndVision()
    }
    if (handsFreeVoice) {
      speakPrompt(currentQuestion, true)
    }
  }

  const exitImmersiveStudio = () => {
    stopDictation()
    stopMedia()
    setVisionMode('idle')
    setBotSpeaking(false)
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore
      }
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {})
    }
    setInStudio(false)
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

  const toggleDictationManual = () => {
    if (dictating) {
      stopDictation()
      return
    }
    const ok = startDictation()
    if (!ok) {
      setComposerOpen(true)
      showToast?.('Voice mic unavailable in this browser — opened quick text box.', 'warning')
    }
  }

  const handleBlockedClipboard = (e, label) => {
    e.preventDefault()
    if (!sessionActive) return
    logViolation('copy_paste', 'medium', `Blocked ${label} attempt inside interview`, 'copy_paste_attempts')
    showToast?.(`Proctoring blocked ${label}.`, 'warning')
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
    const combined = `${answerText} ${interimSpeech}`.trim()
    if (!combined) {
      setComposerOpen(true)
      showToast?.('Speak into the mic or type your answer first.', 'warning')
      return
    }

    stopDictation()
    const words = combined.split(/\s+/).filter(Boolean).length
    const dur = Math.max(10, answerSeconds || 15)
    const wpm = Math.min(210, Math.max(70, Math.round((words / dur) * 60)))
    const fillers = countFillers(combined)

    setEvaluating(true)
    try {
      const ev = await evaluateInterviewResponse({
        question: currentQuestion,
        answerText: combined,
        durationSec: dur,
        wpm,
        fillerCount: fillers,
        proctoringFlags: flags,
        roleTitle: selectedJob?.title || '',
      })

      const nextTurn = {
        stage: activeStageMeta.label,
        question: currentQuestion,
        answer: combined,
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
              lastAnswer: combined,
              history: [...chatLog.map((c) => c.text), currentQuestion],
            })
          : ''

      setTurnEvals((prev) => [...prev, nextTurn])
      setChatLog((prev) => {
        const base =
          prev.length === 0
            ? [{ id: 'q-0', speaker: 'ai', stage: activeStageMeta.label, text: currentQuestion }]
            : prev
        const appended = [
          ...base,
          {
            id: `a-${Date.now()}`,
            speaker: 'candidate',
            text: combined,
            meta: `${wpm} WPM · ${fillers} filler(s) · Turn Score ${ev.compositeScore}%`,
          },
          { id: `fb-${Date.now() + 1}`, speaker: 'coach', text: ev.feedback, score: ev.compositeScore },
        ]
        if (nextQ) {
          const nextMeta = INTERVIEW_STAGES.find((s) => s.step === nextStage) || activeStageMeta
          appended.push({ id: `q-next-${Date.now() + 2}`, speaker: 'ai', stage: nextMeta.label, text: nextQ })
        }
        return appended
      })

      if (stage < 4) {
        setStage(nextStage)
        const resolvedNext = ev.source === 'gemini' && ev.nextQuestion ? ev.nextQuestion : ''
        setCustomPrompt(resolvedNext)
        if (handsFreeVoice) speakPrompt(resolvedNext || nextQ, true)
      } else if (handsFreeVoice) {
        speakPrompt('All four stages are complete. Click Finish and Save Dossier whenever you are ready.', false)
      }

      setAnswerText('')
      setInterimSpeech('')
      setAnswerSeconds(0)
      setComposerOpen(false)
      showToast?.(`Stage ${stage} scored (${ev.compositeScore}%).`, 'success')
    } finally {
      setEvaluating(false)
    }
  }

  const handleFinishAndSave = async () => {
    if (!selectedCandidate || turnEvals.length === 0) {
      showToast?.('Complete at least one answer turn first.', 'warning')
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
      new Set([...turnEvals.flatMap((t) => t.redFlags || []), ...violations.slice(0, 5).map((v) => v.detail)])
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
      setCutoffBanner({ candidate: selectedCandidate.full_name, score: compositeScore, integrity: integrityScore, passedCutoff })
      if (passedCutoff) await onRefreshData?.({ silent: true })
      exitImmersiveStudio()
      showToast?.(
        passedCutoff
          ? `Cutoff passed (${compositeScore}%)! Auto-shortlisted & letter pre-drafted.`
          : `Interview saved to Atlas (${compositeScore}%).`,
        'success'
      )
    } catch (err) {
      showToast?.(err?.message || 'Unable to save interview.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const liveSubtitleSpeaker = dictating
    ? `${selectedCandidate?.full_name || 'Candidate'} (Speaking Live)`
    : evaluating
      ? 'TalentPulse AI Evaluator'
      : `TalentPulse AI HR · Stage ${stage}/4 (${activeStageMeta.label})`

  const liveSubtitleText = dictating
    ? `${answerText} ${interimSpeech}`.trim() || 'Listening to your voice response...'
    : currentQuestion

  const statusText = evaluating
    ? 'Analyzing Answer & STAR Rigor...'
    : botSpeaking
      ? 'AI HR is Speaking...'
      : dictating
        ? 'Listening via Microphone...'
        : 'AI HR Ready — Speak or Type Response'

  // =========================================================================
  // PRE-CALL LOBBY (Dashboard View) vs IMMERSIVE FULL-SCREEN GEMINI LIVE STAGE
  // =========================================================================
  return (
    <>
      {!inStudio && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Hero Futuristic Orb Preview Card */}
          <div className="studio-lobby-hero">
            <AiOrbStage state="idle" audioLevel={24} />

            <div className="studio-lobby-overlay">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="hud-pill">
                    <Icons.Sparkles size={13} />
                    <span>{geminiLive ? 'Gemini Live OmniRoute' : 'OmniRoute AI HR Engine'}</span>
                  </span>
                  <span className="hud-pill">MediaPipe Face & Hand Tracking</span>
                </div>
                <span className="hud-pill">4-Stage Adaptive Interview</span>
              </div>

              <div style={{ maxWidth: 580, marginTop: 80 }}>
                <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.5px', marginBottom: 8 }}>
                  TalentPulse AI HR Studio
                </h1>
                <p style={{ fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.6 }}>
                  Launch an immersive Gemini-Live voice interview room with real-time 3D particle presence, MediaPipe eye-contact & hand-gesture tracking, multi-face anti-cheat proctoring, and instant 6-axis STAR evaluation.
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <select
                  aria-label="Select candidate"
                  className="select-filter-sm"
                  style={{ background: 'rgba(15,23,42,0.85)', color: '#f8fafc', borderColor: 'rgba(148,163,184,0.3)' }}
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
                  style={{ background: 'rgba(15,23,42,0.85)', color: '#f8fafc', borderColor: 'rgba(148,163,184,0.3)' }}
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

                {voices.length > 0 && (
                  <select
                    aria-label="Select AI voice"
                    className="select-filter-sm"
                    style={{ background: 'rgba(15,23,42,0.85)', color: '#f8fafc', borderColor: 'rgba(148,163,184,0.3)', maxWidth: 210 }}
                    value={selectedVoiceName}
                    onChange={(e) => setSelectedVoiceName(e.target.value)}
                  >
                    {voices.slice(0, 8).map((v) => (
                      <option key={v.name} value={v.name}>
                        Voice: {v.name.replace(/Microsoft |Google /g, '')}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  className="studio-dock-btn primary"
                  style={{ marginLeft: 'auto', padding: '11px 22px', fontSize: 13.5 }}
                  onClick={launchImmersiveInterview}
                >
                  <Icons.Video size={16} />
                  <span>Launch AI Interview Room</span>
                </button>
              </div>
            </div>
          </div>

          {cutoffBanner && (
            <div className="ats-gauge-card" style={{ borderColor: cutoffBanner.passedCutoff ? 'var(--green)' : 'var(--primary)' }}>
              <div className="ats-gauge-header">
                <div>
                  <div className="card-title">
                    {cutoffBanner.passedCutoff
                      ? 'Interview Completed — Cutoff Passed & Official Letter Pre-Drafted!'
                      : 'Interview Saved to MongoDB Atlas'}
                  </div>
                  <div className="form-hint">
                    {cutoffBanner.candidate} scored {cutoffBanner.score}% composite ({cutoffBanner.integrity}% integrity). Open Dossier to inspect 6-axis radar & transcript.
                  </div>
                </div>
                <span className={`status-badge ${cutoffBanner.passedCutoff ? 'hired' : 'evaluated'}`}>
                  {cutoffBanner.score}% Composite
                </span>
              </div>
            </div>
          )}

          {/* 4-Stage Roadmap & Saved Sessions */}
          <div className="dossier-grid-2">
            <div className="content-card" style={{ gap: 12 }}>
              <span className="card-title">4-Stage Adaptive Interview Blueprint</span>
              <div className="star-grid">
                {INTERVIEW_STAGES.map((s) => (
                  <div key={s.key} className="star-card">
                    <span className="star-card-label">Stage {s.step} · {s.label}</span>
                    <p className="star-card-text">{s.focus}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="content-card" style={{ gap: 12 }}>
              <div className="card-header-row" style={{ marginBottom: 0 }}>
                <span className="card-title">Recent Saved Atlas Sessions ({safeSessions.length})</span>
                <span className="form-hint">interviewsessions</span>
              </div>
              {safeSessions.length === 0 ? (
                <div className="empty-state-box">No interview sessions recorded yet.</div>
              ) : (
                safeSessions.slice(0, 3).map((ses) => (
                  <div key={ses.session_id} className="transcript-entry">
                    <div className="transcript-speaker">
                      {ses.session_id} · {ses.candidate_id} · Gaze {ses.gaze_focus_pct}% · Gestures {ses.gesture_stability_pct ?? 92}%
                    </div>
                    <div className="form-hint">
                      {ses.transcript?.length || 0} turns · {ses.violation_timeline?.length || 0} violation(s) · {ses.average_wpm} WPM
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN IMMERSIVE GEMINI LIVE STUDIO STAGE */}
      {inStudio && (
        <div ref={stageWrapRef} className="immersive-studio">
          <AiOrbStage state={aiOrbState} audioLevel={audioEnergy} />

          {/* Top Floating HUD */}
          <header className="studio-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="hud-pill">
                <span className="hud-rec-dot" />
                <span>{formatTimer(sessionSeconds)}</span>
              </span>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {selectedCandidate?.full_name || 'Candidate'} ·{' '}
                <span style={{ color: '#c084fc' }}>{selectedJob?.title || 'Role Assessment'}</span>
              </div>
            </div>

            <div className="studio-stage-pills">
              {INTERVIEW_STAGES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={`studio-stage-pill ${stage === s.step ? 'active' : ''}`}
                  onClick={() => {
                    setStage(s.step)
                    setCustomPrompt('')
                  }}
                >
                  {s.step}. {s.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="hud-pill">Integrity {integrityScore}%</span>
              <button
                type="button"
                className="studio-dock-btn"
                style={{ padding: '6px 12px' }}
                onClick={toggleFullscreen}
              >
                <Icons.Eye size={14} />
                <span>{isFullscreen ? 'Exit FS' : 'Fullscreen'}</span>
              </button>
              <button
                type="button"
                className="studio-dock-btn"
                style={{ padding: '6px 12px' }}
                onClick={() => setDrawerOpen((p) => !p)}
              >
                <Icons.FileText size={14} />
                <span>Transcript ({chatLog.length})</span>
              </button>
              <button
                type="button"
                className="studio-dock-btn danger"
                style={{ padding: '6px 12px' }}
                onClick={exitImmersiveStudio}
              >
                <Icons.X size={14} />
                <span>Exit</span>
              </button>
            </div>
          </header>

          {/* Center Orb + Live Subtitles */}
          <div className="studio-stage-center">
            <div className="studio-status-chip">
              <span className={`studio-status-dot ${aiOrbState}`} />
              <span>{statusText}</span>
            </div>

            <div className="studio-subtitles">
              <div className="studio-subtitle-speaker">{liveSubtitleSpeaker}</div>
              <div className="studio-subtitle-text">{liveSubtitleText}</div>
            </div>
          </div>

          {/* Corner PiP Candidate Webcam & MediaPipe HUD */}
          <aside className={`studio-pip-cam ${visionMetrics.faceCount !== 1 ? 'alert' : ''}`}>
            <div className="studio-pip-video-wrap">
              {mediaStream ? (
                <video ref={videoRef} className="webcam-video" autoPlay muted playsInline />
              ) : (
                <div style={{ textAlign: 'center', padding: 14, color: '#94a3b8', fontSize: 11.5 }}>
                  <Icons.Video size={22} />
                  <div style={{ marginTop: 4, fontWeight: 700, color: '#e2e8f0' }}>
                    {visionMode === 'idle' ? 'Camera Paused' : 'Simulated Vision HUD'}
                  </div>
                </div>
              )}
              <div className="hud-overlay" style={{ padding: 8 }}>
                <div className="hud-row">
                  <span className="hud-pill" style={{ fontSize: 10, padding: '3px 7px' }}>
                    {visionMode === 'mediapipe-live' ? 'MediaPipe' : 'HUD'}
                  </span>
                  <span className="hud-pill" style={{ fontSize: 10, padding: '3px 7px' }}>
                    Faces: {visionMetrics.faceCount}
                  </span>
                </div>
                <div className="hud-row">
                  <span className="hud-pill" style={{ fontSize: 10, padding: '3px 7px' }}>
                    {visionMetrics.gestureLabel}
                  </span>
                </div>
              </div>
            </div>
            <div className="studio-pip-meta">
              <div>
                <strong>{visionMetrics.gazeFocusPct}%</strong>
                <span>Gaze</span>
              </div>
              <div>
                <strong>{visionMetrics.gestureScore}%</strong>
                <span>Gestures</span>
              </div>
              <div>
                <strong>{visionMetrics.confidenceScore}%</strong>
                <span>Confidence</span>
              </div>
            </div>
          </aside>

          {/* Collapsible Transcript & Violation Audit Drawer */}
          {drawerOpen && (
            <aside className="studio-drawer">
              <div className="card-header-row" style={{ marginBottom: 0 }}>
                <span className="card-title" style={{ color: '#f8fafc' }}>
                  Live Transcript & Proctoring Log
                </span>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setDrawerOpen(false)}
                >
                  <Icons.X size={14} />
                </button>
              </div>

              <div className="transcript-box" style={{ flex: 1, maxHeight: 'none', background: 'rgba(15,23,42,0.75)', borderColor: 'rgba(148,163,184,0.2)' }}>
                {chatLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="transcript-entry"
                    style={{ background: 'rgba(30,41,59,0.72)', borderColor: 'rgba(148,163,184,0.16)', color: '#e2e8f0' }}
                  >
                    <div className="transcript-speaker" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>
                        {entry.speaker === 'ai'
                          ? `AI HR (${entry.stage || 'Prompt'})`
                          : entry.speaker === 'coach'
                            ? `AI Score · ${entry.score}%`
                            : selectedCandidate?.full_name || 'Candidate'}
                      </span>
                      {entry.meta && <span style={{ fontSize: 10, color: '#94a3b8' }}>{entry.meta}</span>}
                    </div>
                    <div>{entry.text}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#fca5a5' }}>
                  Violation Timeline ({violations.length})
                </div>
                {violations.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                    Clean session — tab switches, window blurs, multi-face & copy/paste guarded.
                  </div>
                ) : (
                  violations.map((v) => (
                    <div key={v.id} className="test-case-row failed" style={{ padding: '6px 10px', fontSize: 11.5 }}>
                      <span>{v.detail}</span>
                      {v.snapshot_data && (
                        <img
                          src={v.snapshot_data}
                          alt="Flagged snapshot"
                          style={{ width: 48, height: 27, borderRadius: 4, objectFit: 'cover' }}
                        />
                      )}
                    </div>
                  ))
                )}
              </div>
            </aside>
          )}

          {/* Optional Floating Text Composer (fallback or quick edit) */}
          {composerOpen && (
            <div className="studio-composer-float">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#c084fc' }}>
                  Answer Composer (Copy/Paste Locked)
                </span>
                <button
                  type="button"
                  className="studio-dock-btn"
                  style={{ padding: '4px 9px', fontSize: 11 }}
                  onClick={() => setComposerOpen(false)}
                >
                  Hide
                </button>
              </div>
              <textarea
                className="form-textarea"
                style={{ minHeight: 74, background: '#090d1c', color: '#f8fafc', borderColor: '#334155' }}
                placeholder="Type your STAR response or edit your spoken dictation..."
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                onCopy={(e) => handleBlockedClipboard(e, 'copy')}
                onPaste={(e) => handleBlockedClipboard(e, 'paste')}
                onCut={(e) => handleBlockedClipboard(e, 'cut')}
                onContextMenu={(e) => handleBlockedClipboard(e, 'context menu')}
              />
            </div>
          )}

          {/* Google Meet / Gemini Live Bottom Control Dock */}
          <div className="studio-dock">
            <button
              type="button"
              className={`studio-dock-btn ${handsFreeVoice ? 'active' : ''}`}
              onClick={() => setHandsFreeVoice((p) => !p)}
              title="Toggle auto voice readout & auto-listen loop"
            >
              <Icons.Sparkles size={14} />
              <span>Voice Loop: {handsFreeVoice ? 'Auto' : 'Manual'}</span>
            </button>

            <button
              type="button"
              className={`studio-dock-btn ${dictating ? 'danger' : ''}`}
              onClick={toggleDictationManual}
            >
              <Icons.Mic size={15} />
              <span>{dictating ? 'Stop Mic' : 'Speak (Mic)'}</span>
            </button>

            <button
              type="button"
              className={`studio-dock-btn ${mediaStream ? 'active' : ''}`}
              onClick={activateCameraAndVision}
            >
              <Icons.Video size={15} />
              <span>{mediaStream ? 'Camera On' : 'Camera'}</span>
            </button>

            <button
              type="button"
              className="studio-dock-btn"
              onClick={() => speakPrompt(currentQuestion, false)}
            >
              <Icons.Play size={14} />
              <span>Repeat Question</span>
            </button>

            <button
              type="button"
              className={`studio-dock-btn ${composerOpen ? 'active' : ''}`}
              onClick={() => setComposerOpen((p) => !p)}
            >
              <Icons.FileText size={14} />
              <span>Type Answer</span>
            </button>

            <button
              type="button"
              className="studio-dock-btn primary"
              disabled={evaluating}
              onClick={handleSubmitAnswer}
            >
              <Icons.Send size={14} />
              <span>{evaluating ? 'Scoring...' : stage < 4 ? 'Submit & Next Stage' : 'Submit Final Turn'}</span>
            </button>

            <button
              type="button"
              className="studio-dock-btn active"
              disabled={saving || turnEvals.length === 0}
              onClick={handleFinishAndSave}
            >
              <Icons.Award size={14} />
              <span>{saving ? 'Saving...' : 'Finish & Save Dossier'}</span>
            </button>
          </div>
        </div>
      )}
    </>
  )
}
