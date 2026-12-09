import { useEffect, useRef } from 'react'

const STATE_PALETTES = {
  idle: {
    rings: ['#818cf8', '#a855f7', '#6366f1', '#38bdf8', '#c084fc'],
    core: 'rgba(139, 92, 246, 0.35)',
    dot: 'rgba(167, 139, 250, 0.65)',
    speed: 0.008,
    dotSpeed: 0.35,
  },
  speaking: {
    rings: ['#f472b6', '#e879f9', '#a855f7', '#60a5fa', '#ffffff'],
    core: 'rgba(232, 121, 249, 0.55)',
    dot: 'rgba(244, 114, 182, 0.8)',
    speed: 0.022,
    dotSpeed: 0.75,
  },
  listening: {
    rings: ['#22d3ee', '#34d399', '#60a5fa', '#818cf8', '#a5f3fc'],
    core: 'rgba(34, 211, 238, 0.48)',
    dot: 'rgba(52, 211, 153, 0.78)',
    speed: 0.015,
    dotSpeed: 0.55,
  },
  thinking: {
    rings: ['#c084fc', '#38bdf8', '#f472b6', '#818cf8', '#f0abfc'],
    core: 'rgba(168, 85, 247, 0.5)',
    dot: 'rgba(129, 140, 248, 0.85)',
    speed: 0.03,
    dotSpeed: 1.05,
  },
}

function createParticles(count, width, height) {
  return Array.from({ length: count }, (_, idx) => {
    const angle = (idx / count) * Math.PI * 2 + Math.random() * 0.5
    const dist = 0.18 + Math.random() * 0.78
    return {
      x: width / 2 + Math.cos(angle) * (width * 0.45 * dist),
      y: height / 2 + Math.sin(angle) * (height * 0.45 * dist),
      vx: (Math.random() - 0.5) * 0.6,
      vy: (Math.random() - 0.5) * 0.6,
      r: 1.2 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
    }
  })
}

/**
 * 60 FPS HTML5 Canvas rendering a futuristic rotating 3D neon ribbon sphere
 * and reactive moving background particle dots synced to AI state and audio energy.
 *
 * @param {{ state?: 'idle'|'speaking'|'listening'|'thinking', audioLevel?: number }} props
 */
export function AiOrbStage({ state = 'idle', audioLevel = 25 }) {
  const canvasRef = useRef(null)
  const stateRef = useRef(state)
  const audioRef = useRef(audioLevel)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    audioRef.current = audioLevel
  }, [audioLevel])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    let animId = 0
    let tick = 0
    let particles = []

    const resize = () => {
      const parent = canvas.parentElement
      const w = parent ? parent.clientWidth : window.innerWidth
      const h = parent ? parent.clientHeight : window.innerHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(320, Math.floor(w * dpr))
      canvas.height = Math.max(320, Math.floor(h * dpr))
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      particles = createParticles(78, w, h)
    }

    resize()
    window.addEventListener('resize', resize)

    const renderFrame = () => {
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      const cx = w / 2
      const cy = h * 0.44

      const curState = stateRef.current
      const palette = STATE_PALETTES[curState] || STATE_PALETTES.idle
      const energy = Math.max(0, Math.min(1, (audioRef.current || 20) / 100))

      tick += palette.speed * (1 + energy * 0.85)

      ctx.clearRect(0, 0, w, h)

      // 1. Moving Background Particle Dots & Subtle Network Lines
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i]
        p.phase += 0.02

        const dx = p.x - cx
        const dy = p.y - cy
        const dist = Math.hypot(dx, dy) || 1

        if (curState === 'listening') {
          p.x -= (dx / dist) * (0.25 + energy * 0.6)
          p.y -= (dy / dist) * (0.25 + energy * 0.6)
        } else if (curState === 'speaking') {
          p.x += (dx / dist) * (0.18 + energy * 0.5)
          p.y += (dy / dist) * (0.18 + energy * 0.5)
        }

        p.x += p.vx * palette.dotSpeed + Math.cos(p.phase) * 0.18
        p.y += p.vy * palette.dotSpeed + Math.sin(p.phase) * 0.18

        if (p.x < -10) p.x = w + 10
        if (p.x > w + 10) p.x = -10
        if (p.y < -10) p.y = h + 10
        if (p.y > h + 10) p.y = -10
        if (dist < 40 && curState === 'listening') {
          const resetAngle = Math.random() * Math.PI * 2
          p.x = cx + Math.cos(resetAngle) * (Math.min(w, h) * 0.45)
          p.y = cy + Math.sin(resetAngle) * (Math.min(w, h) * 0.45)
        }

        const alpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(p.phase))
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r + (curState === 'speaking' ? energy * 1.1 : 0), 0, Math.PI * 2)
        ctx.fillStyle = palette.dot
        ctx.globalAlpha = alpha
        ctx.fill()

        // Connect close dots gently for cosmic depth
        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j]
          const gap = Math.hypot(p.x - q.x, p.y - q.y)
          if (gap < 92) {
            ctx.beginPath()
            ctx.moveTo(p.x, p.y)
            ctx.lineTo(q.x, q.y)
            ctx.strokeStyle = palette.dot
            ctx.globalAlpha = (1 - gap / 92) * 0.14
            ctx.lineWidth = 0.8
            ctx.stroke()
          }
        }
      }
      ctx.globalAlpha = 1

      // 2. Ambient Outer Aura around Orb
      const baseRadius = Math.min(w, h) * 0.17
      const pulseRadius =
        baseRadius *
        (1 +
          Math.sin(tick * 2.2) * (curState === 'idle' ? 0.03 : 0.06) +
          (curState === 'speaking' || curState === 'listening' ? energy * 0.14 : 0))

      const glowGrad = ctx.createRadialGradient(
        cx,
        cy,
        pulseRadius * 0.25,
        cx,
        cy,
        pulseRadius * 2.3
      )
      glowGrad.addColorStop(0, palette.core)
      glowGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.16)')
      glowGrad.addColorStop(1, 'rgba(6, 7, 20, 0)')
      ctx.fillStyle = glowGrad
      ctx.beginPath()
      ctx.arc(cx, cy, pulseRadius * 2.3, 0, Math.PI * 2)
      ctx.fill()

      // 3. 3D Rotating Neon Ribbon Sphere (TalentPulse proprietary holographic orb rings)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'

      const ringCount = 8
      for (let rIdx = 0; rIdx < ringCount; rIdx += 1) {
        const tilt = (rIdx / ringCount) * Math.PI + tick * (rIdx % 2 === 0 ? 0.65 : -0.5)
        const spin = tick * (1.1 + rIdx * 0.12)
        const color = palette.rings[rIdx % palette.rings.length]

        ctx.beginPath()
        const segments = 72
        for (let s = 0; s <= segments; s += 1) {
          const theta = (s / segments) * Math.PI * 2
          const wobble =
            curState === 'speaking' || curState === 'listening'
              ? 1 + Math.sin(theta * 4 + tick * 6) * (0.04 + energy * 0.07)
              : 1 + Math.sin(theta * 3 + tick * 2) * 0.02

          const rad = pulseRadius * wobble
          // 3D sphere ring point
          const x3 = rad * Math.cos(theta)
          const y3 = rad * Math.sin(theta) * Math.cos(tilt)
          const z3 = rad * Math.sin(theta) * Math.sin(tilt)

          // Rotate around Y axis
          const rx = x3 * Math.cos(spin) - z3 * Math.sin(spin)
          const rz = x3 * Math.sin(spin) + z3 * Math.cos(spin)
          const perspective = 1 + rz / (pulseRadius * 5.5)

          const px = cx + rx * perspective
          const py = cy + y3 * perspective
          if (s === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }

        ctx.strokeStyle = color
        ctx.lineWidth = rIdx % 2 === 0 ? 3.2 + energy * 2.2 : 2.1 + energy * 1.4
        ctx.shadowColor = color
        ctx.shadowBlur = 18 + energy * 14
        ctx.stroke()
      }

      // Inner bright core highlight
      const innerGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, pulseRadius * 0.65)
      innerGrad.addColorStop(0, 'rgba(255, 255, 255, 0.5)')
      innerGrad.addColorStop(0.5, palette.core)
      innerGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = innerGrad
      ctx.beginPath()
      ctx.arc(cx, cy, pulseRadius * 0.65, 0, Math.PI * 2)
      ctx.fill()

      ctx.restore()

      animId = window.requestAnimationFrame(renderFrame)
    }

    animId = window.requestAnimationFrame(renderFrame)
    return () => {
      window.removeEventListener('resize', resize)
      window.cancelAnimationFrame(animId)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="ai-orb-canvas"
      aria-label="TalentPulse AI HR Animated Orb"
    />
  )
}
