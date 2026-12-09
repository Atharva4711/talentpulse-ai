import { useId } from 'react'

/**
 * Interactive SVG Donut Chart using immutable segment reduction and CSS theme tokens.
 */
export function DonutChart({ segments = [], totalText = '0', totalLabel = 'Total' }) {
  const size = 120
  const strokeWidth = 14
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius

  const computedSegments = segments.reduce((acc, seg) => {
    const pct = Math.max(0, Math.min(100, Number(seg.pct) || 0))
    const startPct = acc.length > 0 ? acc[acc.length - 1].endPct : 0
    const dash = (pct / 100) * circumference
    const gap = circumference - dash
    const offset = circumference * 0.25 - (startPct / 100) * circumference
    return [...acc, { ...seg, pct, dash, gap, offset, endPct: startPct + pct }]
  }, [])

  return (
    <div className="donut-svg-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--donut-track)"
          strokeWidth={strokeWidth}
        />
        {computedSegments
          .filter((seg) => seg.pct > 0)
          .map((seg, idx) => (
            <circle
              key={seg.label || idx}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={strokeWidth}
              strokeDasharray={`${seg.dash} ${seg.gap}`}
              strokeDashoffset={seg.offset}
              strokeLinecap="round"
              style={{ transition: 'all 0.6s ease' }}
            >
              {seg.label && <title>{`${seg.label}: ${seg.pct}%`}</title>}
            </circle>
          ))}
      </svg>
      <div className="donut-center-text">
        <div className="donut-center-val">{totalText}</div>
        <div className="donut-center-lbl">{totalLabel}</div>
      </div>
    </div>
  )
}

/**
 * Responsive multi-series bar chart for HR and Institution analytics views.
 */
export function BarChart({ data = [], series = [], height = 150 }) {
  const safeSeries = Array.isArray(series) ? series : []
  const safeData = Array.isArray(data) ? data : []
  const clusterHeight = Math.max(72, height - 30)

  const maxVal = safeData.reduce((peak, row) => {
    const rowMax = safeSeries.reduce((m, s) => {
      const val = Number(row?.[s.key]) || 0
      return val > m ? val : m
    }, 0)
    return rowMax > peak ? rowMax : peak
  }, 1)

  if (safeData.length === 0 || safeSeries.length === 0) {
    return (
      <div className="empty-state-box">
        <span>No trend data available for the selected range.</span>
      </div>
    )
  }

  return (
    <div className="barchart-container">
      <div className="barchart-bars-wrap" style={{ height: `${height}px` }}>
        {safeData.map((row, idx) => {
          const groupLabel = row.label ?? row.m ?? row.name ?? `#${idx + 1}`
          return (
            <div key={`${groupLabel}-${idx}`} className="bar-month-group">
              <div className="bars-cluster" style={{ height: `${clusterHeight}px` }}>
                {safeSeries.map((s) => {
                  const val = Math.max(0, Number(row?.[s.key]) || 0)
                  const barHeight = val === 0 ? 3 : Math.max(6, Math.round((val / maxVal) * clusterHeight))
                  return (
                    <div
                      key={s.key}
                      className="bar-pill"
                      style={{
                        height: `${barHeight}px`,
                        background: s.color || 'var(--primary)',
                      }}
                      title={`${s.label || s.key}: ${val}`}
                    />
                  )
                })}
              </div>
              <span className="bar-label">{groupLabel}</span>
            </div>
          )
        })}
      </div>

      <div className="chart-legend-row">
        {safeSeries.map((s) => (
          <div key={s.key} className="legend-item">
            <div className="legend-dot" style={{ background: s.color || 'var(--primary)' }} />
            <span>{s.label || s.key}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

const RADAR_AXES = [
  { label: 'Technical', keys: ['technical_score', 'techDepth', 'tech_depth', 'technical'] },
  { label: 'STAR Rigor', keys: ['starRigor', 'star_rigor', 'problem_solving_score', 'problemSolving', 'star'] },
  { label: 'Communication', keys: ['communication', 'communication_score'] },
  { label: 'Confidence', keys: ['confidence', 'confidence_score', 'ats_score', 'atsMatch'] },
  { label: 'Gestures', keys: ['gestures', 'gesture_score', 'gesture_stability_pct'] },
  { label: 'Integrity', keys: ['integrity', 'integrity_score'] },
]

function resolveAxisScore(metrics, axisConfig, index) {
  if (Array.isArray(metrics)) {
    const item = metrics[index]
    const raw = typeof item === 'number' ? item : item?.value ?? item?.score ?? 0
    return Math.max(0, Math.min(100, Math.round(Number(raw) || 0)))
  }
  if (metrics && typeof metrics === 'object') {
    for (const key of axisConfig.keys) {
      if (metrics[key] !== undefined && metrics[key] !== null) {
        return Math.max(0, Math.min(100, Math.round(Number(metrics[key]) || 0)))
      }
    }
  }
  return 0
}

/**
 * 6-axis SVG Competency Radar plotting Technical, STAR Rigor, Communication, Confidence, Gestures, and Integrity.
 */
export function CompetencyRadar({ metrics }) {
  const gradientId = useId()
  const cx = 165
  const cy = 136
  const maxRadius = 76
  const rings = [20, 40, 60, 80, 100]
  const axisList = Array.isArray(metrics) && metrics.length >= 5 ? metrics.map((_, i) => RADAR_AXES[i] || { label: `Axis ${i + 1}`, keys: [] }) : RADAR_AXES

  const axes = axisList.map((axisConfig, i) => {
    const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / axisList.length
    const score = resolveAxisScore(metrics, axisConfig, i)
    const r = (score / 100) * maxRadius
    const vx = cx + r * Math.cos(angle)
    const vy = cy + r * Math.sin(angle)
    const ox = cx + maxRadius * Math.cos(angle)
    const oy = cy + maxRadius * Math.sin(angle)

    const labelRadius = maxRadius + 24
    const lx = cx + labelRadius * Math.cos(angle)
    const ly = cy + labelRadius * Math.sin(angle)

    const cosA = Math.cos(angle)
    const textAnchor = Math.abs(cosA) < 0.2 ? 'middle' : cosA > 0 ? 'start' : 'end'

    const label = Array.isArray(metrics) && metrics[i]?.label ? metrics[i].label : axisConfig.label

    return { label, score, vx, vy, ox, oy, lx, ly, textAnchor }
  })

  const polygonPoints = axes.map((a) => `${a.vx.toFixed(1)},${a.vy.toFixed(1)}`).join(' ')

  return (
    <div className="radar-container">
      <svg className="radar-svg" viewBox="0 0 330 268" role="img" aria-label="6-Axis Competency Radar">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--cyan-accent)" stopOpacity="0.18" />
          </linearGradient>
        </defs>

        {rings.map((ringPct) => {
          const r = (ringPct / 100) * maxRadius
          const ringPts = axisList.map((_, i) => {
            const angle = (-Math.PI / 2) + (i * 2 * Math.PI) / axisList.length
            return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`
          }).join(' ')
          return <polygon key={ringPct} points={ringPts} className="radar-grid-line" />
        })}

        {axes.map((axis) => (
          <line
            key={axis.label}
            x1={cx}
            y1={cy}
            x2={axis.ox}
            y2={axis.oy}
            className="radar-axis-line"
          />
        ))}

        <polygon
          points={polygonPoints}
          className="radar-polygon"
          style={{ fill: `url(#${gradientId})` }}
        />

        {axes.map((axis) => (
          <g key={axis.label}>
            <circle cx={axis.vx} cy={axis.vy} r={4} className="radar-vertex">
              <title>{`${axis.label}: ${axis.score}/100`}</title>
            </circle>
            <text
              x={axis.lx}
              y={axis.ly - 4}
              textAnchor={axis.textAnchor}
              dominantBaseline="middle"
              className="radar-axis-label"
            >
              {axis.label}
            </text>
            <text
              x={axis.lx}
              y={axis.ly + 10}
              textAnchor={axis.textAnchor}
              dominantBaseline="middle"
              className="radar-axis-value"
            >
              {`${axis.score}%`}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}
