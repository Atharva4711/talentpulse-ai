import { useState } from 'react'
import { DonutChart } from '../components/Charts.jsx'
import { Icons } from '../components/Icons.jsx'
import { api } from '../services/api.js'
import { formatStatusLabel, getTenantLabel, toArray } from './pageUtils.js'

const TONE_MAP = {
  purple: { background: 'var(--purple-bg)', color: 'var(--purple-text)' },
  blue: { background: 'var(--blue-bg)', color: 'var(--blue-text)' },
  green: { background: 'var(--green-bg)', color: 'var(--green-text)' },
  amber: { background: 'var(--amber-bg)', color: 'var(--amber-text)' },
  cyan: { background: 'var(--cyan-bg)', color: 'var(--cyan-text)' },
  pink: { background: 'var(--pink-bg)', color: 'var(--pink-text)' },
}

export function KpiCard({ icon: IconComp, tone = 'purple', label, value, trend }) {
  return (
    <div className="kpi-card">
      <div className={`kpi-icon-box kpi-icon-box--${tone}`}>
        {IconComp && <IconComp size={22} />}
      </div>
      <div className="kpi-info">
        <span className="kpi-label">{label}</span>
        <div className="kpi-value-row">
          <span className="kpi-value">{value}</span>
          {trend && <span className="kpi-trend">{trend}</span>}
        </div>
      </div>
    </div>
  )
}

export function StatusDonutCard({ title, total, totalLabel, segments, action }) {
  return (
    <div className="content-card">
      <div className="card-header-row">
        <span className="card-title">{title}</span>
        {action}
      </div>

      <div className="donut-container">
        <DonutChart
          segments={segments}
          totalText={String(total)}
          totalLabel={totalLabel}
        />

        <div className="donut-legend-col">
          {segments.map((seg) => (
            <div key={seg.label} className="donut-legend-row">
              <div className="donut-lbl-part">
                <div className="legend-dot" style={{ background: seg.color }} />
                <span>{seg.label}</span>
              </div>
              <div className="donut-count-part">
                {seg.count} ({seg.pct}%)
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function TenantBadge({ tenantId }) {
  const isApex = tenantId === 'apex_systems'
  return (
    <span
      className="skill-tag"
      style={{
        background: isApex ? 'var(--purple-bg)' : 'var(--cyan-bg)',
        color: isApex ? 'var(--purple-text)' : 'var(--cyan-text)',
        marginRight: 0,
      }}
    >
      {isApex ? 'Apex Systems' : 'Govt Polytechnic'}
    </span>
  )
}

export function ActivityFeedList({ items, candidates = [], onOpenDossier, emptyMessage }) {
  const list = toArray(items)
  if (list.length === 0) {
    return (
      <div className="empty-state-box">
        <Icons.Bell size={22} />
        <span>{emptyMessage || 'No recent activity recorded yet.'}</span>
      </div>
    )
  }

  const candMap = new Map(toArray(candidates).map((c) => [c.candidate_id, c]))

  return (
    <div className="activity-feed-list">
      {list.map((item) => {
        const IconComp = Icons[item.icon] || Icons.Bell
        const toneStyle = TONE_MAP[item.tone] || TONE_MAP.blue
        const linkedCand = item.candidateId ? candMap.get(item.candidateId) : null
        return (
          <div
            key={item.id}
            className="activity-feed-item"
            style={linkedCand && onOpenDossier ? { cursor: 'pointer' } : undefined}
            onClick={() => {
              if (linkedCand && onOpenDossier) onOpenDossier(linkedCand)
            }}
          >
            <div className="activity-icon" style={toneStyle}>
              <IconComp size={16} />
            </div>
            <div className="activity-details">
              <div className="activity-title">{item.title}</div>
              <div className="activity-desc">{item.desc}</div>
            </div>
            <div className="activity-time">{item.time}</div>
          </div>
        )
      })}
    </div>
  )
}

export function NotificationsView({
  title = 'Notifications & Live Audit Feed',
  subtitle = 'Real-time updates across applications, evaluations, and official letters.',
  items = [],
  notifications = [],
  candidates = [],
  onOpenDossier,
  onRefreshData,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) {
  const persistedList = toArray(notifications)
  const candMap = new Map(toArray(candidates).map((c) => [c.candidate_id, c]))
  const unreadCount = persistedList.filter((n) => !n.is_read).length

  return (
    <>
      <div className="content-header">
        <div className="page-titles">
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {onMarkAllNotificationsRead && unreadCount > 0 && (
            <button
              type="button"
              className="secondary-action-btn"
              onClick={onMarkAllNotificationsRead}
            >
              <Icons.Check size={15} />
              <span>Mark All Read ({unreadCount})</span>
            </button>
          )}
          {onRefreshData && (
            <button type="button" className="secondary-action-btn" onClick={onRefreshData}>
              <Icons.RefreshCw size={15} />
              <span>Refresh Live Data</span>
            </button>
          )}
        </div>
      </div>

      {persistedList.length > 0 && (
        <div className="content-card">
          <div className="card-header-row">
            <span className="card-title">
              Persisted Atlas Notifications ({persistedList.length})
            </span>
            <span className="status-badge screening">{unreadCount} unread</span>
          </div>
          <div className="activity-feed-list">
            {persistedList.map((ntf) => {
              const linkedCand = ntf.candidate_id ? candMap.get(ntf.candidate_id) : null
              return (
                <div
                  key={ntf.notification_id}
                  className="activity-feed-item"
                  style={{ opacity: ntf.is_read ? 0.72 : 1 }}
                >
                  <div
                    className="activity-icon"
                    style={ntf.is_read ? TONE_MAP.cyan : TONE_MAP.purple}
                  >
                    <Icons.Bell size={16} />
                  </div>
                  <div
                    className="activity-details"
                    style={linkedCand && onOpenDossier ? { cursor: 'pointer' } : undefined}
                    onClick={() => {
                      if (linkedCand && onOpenDossier) onOpenDossier(linkedCand)
                    }}
                  >
                    <div className="activity-title">
                      {ntf.title}{' '}
                      {!ntf.is_read && (
                        <span className="status-badge active" style={{ marginLeft: 6 }}>
                          New
                        </span>
                      )}
                    </div>
                    <div className="activity-desc">{ntf.message}</div>
                  </div>
                  {!ntf.is_read && onMarkNotificationRead ? (
                    <button
                      type="button"
                      className="secondary-action-btn"
                      style={{ padding: '5px 10px', fontSize: 11.5 }}
                      onClick={() => onMarkNotificationRead(ntf.notification_id)}
                    >
                      Mark Read
                    </button>
                  ) : (
                    <span className="activity-time">Read</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="content-card">
        <div className="card-header-row">
          <span className="card-title">Live Activity Stream ({toArray(items).length})</span>
          <span className="form-hint">Click any candidate alert to open their full dossier</span>
        </div>
        <ActivityFeedList
          items={items}
          candidates={candidates}
          onOpenDossier={onOpenDossier}
          emptyMessage="You are all caught up — no notifications match the current filter."
        />
      </div>
    </>
  )
}

export function SettingsView({
  title = 'Workspace & System Settings',
  subtitle = 'Configure visual theme, account session, and MongoDB Atlas connectivity.',
  theme,
  toggleTheme,
  health,
  dataMode,
  onRefreshData,
  onOpenAuth,
  currentUser,
  scopeBadge,
}) {
  const isLive = dataMode === 'live'
  const dbInfo = health?.database || {}
  const secInfo = health?.security || {}
  const isPriv = currentUser && ['hr_recruiter', 'admin'].includes(currentUser.role)
  const [auditLogs, setAuditLogs] = useState([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditError, setAuditError] = useState('')

  const handleLoadAuditLogs = async () => {
    try {
      setAuditLoading(true)
      setAuditError('')
      const rows = await api.getAuditLogs()
      setAuditLogs(Array.isArray(rows) ? rows : [])
    } catch (err) {
      setAuditError(err?.message || 'Unable to fetch audit log (sign in as HR/Admin).')
    } finally {
      setAuditLoading(false)
    }
  }

  return (
    <>
      <div className="content-header">
        <div className="page-titles">
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {scopeBadge}
      </div>

      <div className="dossier-grid-2">
        <div className="content-card" style={{ gap: 16 }}>
          <div className="card-header-row" style={{ marginBottom: 0 }}>
            <span className="card-title">Appearance & Interface</span>
            <span className="status-badge shortlisted">{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
          </div>
          <p className="c-role" style={{ fontSize: 13 }}>
            Switch between high-contrast daylight mode and obsidian dark mode across all analytics and studio views.
          </p>
          <div>
            <button type="button" className="primary-action-btn" onClick={toggleTheme}>
              {theme === 'dark' ? <Icons.Sun size={15} /> : <Icons.Moon size={15} />}
              <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
            </button>
          </div>
        </div>

        <div className="content-card" style={{ gap: 16 }}>
          <div className="card-header-row" style={{ marginBottom: 0 }}>
            <span className="card-title">Authentication & AI Gateway</span>
            <span className={`status-badge ${currentUser ? 'active' : 'draft'}`}>
              {currentUser ? formatStatusLabel(currentUser.role || 'Signed In') : 'Demo Session'}
            </span>
          </div>
          <div className="c-role" style={{ fontSize: 13 }}>
            {currentUser ? (
              <>
                Signed in as <strong>{currentUser.name}</strong> ({currentUser.email}) ·{' '}
                {getTenantLabel(currentUser.tenant_id)}
              </>
            ) : (
              'Sign in with institutional or corporate credentials, switch 1-click demo accounts, or configure your Gemini API key.'
            )}
          </div>
          <div>
            <button type="button" className="secondary-action-btn" onClick={onOpenAuth}>
              <Icons.LogIn size={15} />
              <span>{currentUser ? 'Manage Account & Gemini Key' : 'Sign In / Switch Account'}</span>
            </button>
          </div>
        </div>

        <div className="content-card" style={{ gap: 16, gridColumn: '1 / -1' }}>
          <div className="card-header-row" style={{ marginBottom: 0 }}>
            <span className="card-title">MongoDB Atlas & API Health</span>
            <span className={`status-badge ${isLive ? 'active' : 'screening'}`}>
              {isLive ? 'Live Atlas Connected' : 'Local Fallback Mode'}
            </span>
          </div>

          <div className="telemetry-grid">
            <div className="telemetry-card">
              <span className="telemetry-label">Data Engine</span>
              <span className="telemetry-value">{isLive ? 'MERN + Atlas Live' : 'Offline Fallback'}</span>
            </div>
            <div className="telemetry-card">
              <span className="telemetry-label">Cluster / Host</span>
              <span className="telemetry-value" style={{ fontSize: 13.5 }}>
                {dbInfo.cluster || dbInfo.host || (isLive ? 'Cluster0 (Atlas)' : 'browser-memory')}
              </span>
            </div>
            <div className="telemetry-card">
              <span className="telemetry-label">Database State</span>
              <span className="telemetry-value" style={{ fontSize: 13.5 }}>
                {formatStatusLabel(dbInfo.status || health?.status || (isLive ? 'connected' : 'fallback'))}
              </span>
            </div>
          </div>

          {onRefreshData && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="primary-action-btn" onClick={onRefreshData}>
                <Icons.RefreshCw size={15} />
                <span>Sync & Refresh Atlas Data</span>
              </button>
            </div>
          )}
        </div>

        <div className="content-card" style={{ gap: 14, gridColumn: '1 / -1' }}>
          <div className="card-header-row" style={{ marginBottom: 0 }}>
            <div>
              <span className="card-title">Enterprise Security & Immutable Audit Trail</span>
              <p className="form-hint">
                HMAC-SHA256 JWT · Tenant Row-Level Security (RLS) · Anti-IDOR · Server-Side Re-Scoring · Tamper-Proof Crypto Seals
              </p>
            </div>
            <span className="status-badge active">
              {secInfo.crypto_seal || 'HMAC-SHA256-TPv1'}
            </span>
          </div>

          {isPriv ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="form-hint">
                  Inspect recent RBAC checks, IDOR blocks, tampered-score overrides, and cryptographically sealed letters.
                </span>
                <button
                  type="button"
                  className="secondary-action-btn"
                  disabled={auditLoading}
                  onClick={handleLoadAuditLogs}
                >
                  <Icons.Shield size={14} />
                  <span>{auditLoading ? 'Loading Audit Log...' : 'Load Security Audit Trail'}</span>
                </button>
              </div>
              {auditError && <div className="form-error">{auditError}</div>}
              {auditLogs.length > 0 && (
                <div className="data-table-wrap">
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Action</th>
                        <th>Actor</th>
                        <th>Resource</th>
                        <th>Severity</th>
                        <th>Tenant</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.slice(0, 12).map((log) => (
                        <tr key={log.audit_id}>
                          <td><strong>{log.action}</strong></td>
                          <td>{log.actor_email || log.actor_id} ({log.actor_role})</td>
                          <td>{log.resource_type}: {log.resource_id}</td>
                          <td>
                            <span className={`status-badge ${log.severity === 'critical' ? 'rejected' : log.severity === 'warn' ? 'screening' : 'active'}`}>
                              {log.severity}
                            </span>
                          </td>
                          <td>{log.tenant_id}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className="c-role" style={{ fontSize: 12.5 }}>
              Sign in as an authorized HR Lead or System Administrator to view tenant Audit Logs.
            </p>
          )}
        </div>
      </div>
    </>
  )
}
