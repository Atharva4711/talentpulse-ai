/**
 * TalentPulse AI — Unified REST API Client & Live/Fallback Hydrator
 * Matches backend endpoints in `server/server.js` with resilient fallback to `fallbackData.js`.
 */

import {
  FALLBACK_ASSESSMENTS,
  FALLBACK_CANDIDATES,
  FALLBACK_EVALUATIONS,
  FALLBACK_HEALTH,
  FALLBACK_LETTERS,
  FALLBACK_NOTIFICATIONS,
  FALLBACK_OPENINGS,
  FALLBACK_SESSIONS
} from '../data/fallbackData.js';

const BASE_URL = '/api';
const DEFAULT_TIMEOUT_MS = 5000;
const AUTH_TOKEN_KEY = 'tp_auth_token';
const PUBLIC_OPENINGS_CACHE_PREFIX = 'tp_pub_openings:';
const PUBLIC_OPENINGS_TTL_MS = 60_000;
const publicOpeningsMemoryCache = new Map();

export function invalidatePublicOpeningsCache() {
  publicOpeningsMemoryCache.clear();
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const keysToRemove = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(PUBLIC_OPENINGS_CACHE_PREFIX)) keysToRemove.push(key);
    }
    for (const key of keysToRemove) window.sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function readPublicOpeningsCache(cacheKey) {
  const now = Date.now();
  const mem = publicOpeningsMemoryCache.get(cacheKey);
  if (mem && now < mem.expiresAt && Array.isArray(mem.data)) {
    return mem.data;
  }
  if (mem) publicOpeningsMemoryCache.delete(cacheKey);

  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && now < parsed.expiresAt && Array.isArray(parsed.data)) {
      publicOpeningsMemoryCache.set(cacheKey, parsed);
      return parsed.data;
    }
    window.sessionStorage.removeItem(cacheKey);
  } catch {
    // ignore malformed cache entries
  }
  return null;
}

function writePublicOpeningsCache(cacheKey, data) {
  if (!Array.isArray(data)) return;
  const entry = { data, expiresAt: Date.now() + PUBLIC_OPENINGS_TTL_MS };
  publicOpeningsMemoryCache.set(cacheKey, entry);
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(cacheKey, JSON.stringify(entry));
    }
  } catch {
    // ignore quota errors
  }
}

export function getAuthToken() {
  try {
    return (typeof window !== 'undefined' && window.localStorage?.getItem(AUTH_TOKEN_KEY)) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token = '') {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clean = typeof token === 'string' ? token.trim() : '';
    if (!clean) {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
      invalidatePublicOpeningsCache();
    } else {
      window.localStorage.setItem(AUTH_TOKEN_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function buildQuery(filters = {}) {
  if (!filters || typeof filters !== 'object') return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function unwrapData(payload) {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload.data;
  }
  return payload;
}

function unwrapArray(payload) {
  const data = unwrapData(payload);
  return Array.isArray(data) ? data : [];
}

async function request(path, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const authToken = getAuthToken();

  const headers = {
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(options.headers || {})
  };

  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal
    });

    const contentType = response.headers.get('content-type') || '';
    const rawText = await response.text();
    let parsed = null;

    if (rawText) {
      if (!contentType.includes('application/json') && rawText.trimStart().startsWith('<')) {
        throw new ApiError('Received non-JSON HTML response from /api endpoint', response.status || 502);
      }
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new ApiError('Invalid JSON response from API server', response.status || 502);
      }
    }

    if (!response.ok) {
      if (response.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
        setAuthToken('');
      }
      const msg = parsed?.error || parsed?.message || `HTTP ${response.status} error`;
      throw new ApiError(msg, response.status, parsed);
    }

    return parsed;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError(`Request timed out after ${timeoutMs}ms`, 408);
    }
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(err?.message || 'Network request failed', 0);
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  /** Health & MongoDB status */
  getHealth() {
    return request('/health');
  },

  /** Auth & Security Challenges */
  getChallenge() {
    return request('/auth/challenge');
  },

  login(payload) {
    return request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  register(payload) {
    return request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  getAuditLogs(filters = {}) {
    return request(`/audit-logs${buildQuery(filters)}`).then(unwrapArray);
  },

  verifyLetterSeal(letterId) {
    return request(`/verify/letter/${encodeURIComponent(letterId)}`).then(unwrapData);
  },

  validateUploadMagicBytes(payload) {
    return request('/resumes/validate-upload', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  /** Job Openings */
  async getPublicOpenings(filters = {}, { bypassCache = false } = {}) {
    const qs = buildQuery(filters);
    const cacheKey = `${PUBLIC_OPENINGS_CACHE_PREFIX}${qs || 'all'}`;
    if (!bypassCache) {
      const cached = readPublicOpeningsCache(cacheKey);
      if (cached) return cached;
    }
    const res = await request(`/openings/public${qs}`);
    const data = unwrapArray(res);
    writePublicOpeningsCache(cacheKey, data);
    return data;
  },

  async getOpenings(filters = {}) {
    const res = await request(`/openings${buildQuery(filters)}`);
    return unwrapArray(res);
  },

  async createOpening(payload) {
    const res = await request('/openings', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    invalidatePublicOpeningsCache();
    return unwrapData(res);
  },

  async updateOpening(id, payload) {
    const res = await request(`/openings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    invalidatePublicOpeningsCache();
    return unwrapData(res);
  },

  async updateOpeningBlueprint(id, blueprint) {
    const res = await request(`/openings/${encodeURIComponent(id)}/blueprint`, {
      method: 'PATCH',
      body: JSON.stringify({ interview_blueprint: blueprint })
    });
    invalidatePublicOpeningsCache();
    return unwrapData(res);
  },

  /** Candidates */
  async getCandidates(filters = {}) {
    const res = await request(`/candidates${buildQuery(filters)}`);
    return unwrapArray(res);
  },

  async createCandidate(payload) {
    const res = await request('/candidates', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  async submitPublicApplication(payload) {
    const res = await request('/candidates/apply', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  async createCandidatesBulk(candidates = []) {
    try {
      const res = await request('/candidates/bulk', {
        method: 'POST',
        body: JSON.stringify({ candidates })
      });
      return unwrapArray(res);
    } catch (err) {
      // Graceful fallback when running against pre-bulk backend server revisions
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        const created = [];
        for (const item of candidates) {
          const saved = await api.createCandidate(item);
          created.push(saved);
        }
        return created;
      }
      throw err;
    }
  },

  async getCandidateReport(candidateId) {
    const res = await request(`/reports/candidate/${encodeURIComponent(candidateId)}`);
    return unwrapData(res);
  },

  async updateCandidateStatus(id, status) {
    const res = await request(`/candidates/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    return unwrapData(res);
  },

  /** Evaluations */
  async getEvaluations(filters = {}) {
    const res = await request(`/evaluations${buildQuery(filters)}`);
    return unwrapArray(res);
  },

  async getEvaluationByCandidate(candidateId) {
    const res = await request(`/evaluations/${encodeURIComponent(candidateId)}`);
    return unwrapData(res);
  },

  async scoreInterviewTurn(payload) {
    const res = await request('/evaluations/score-turn', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  async saveEvaluation(payload) {
    const res = await request('/evaluations', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  /** Official Letters */
  async getLetters(filters = {}) {
    const res = await request(`/letters${buildQuery(filters)}`);
    return unwrapArray(res);
  },

  async getLetterByCandidate(candidateId) {
    const res = await request(`/letters/${encodeURIComponent(candidateId)}`);
    return unwrapData(res);
  },

  async issueLetter(payload) {
    const res = await request('/letters', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  /** Assessment Submissions */
  async getAssessments(filters = {}) {
    const res = await request(`/assessments${buildQuery(filters)}`);
    return unwrapArray(res);
  },

  async saveAssessment(payload) {
    const res = await request('/assessments', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  /** Interview Sessions */
  async getSessions(filters = {}) {
    const res = await request(`/sessions${buildQuery(filters)}`);
    return unwrapArray(res);
  },

  async saveSession(payload) {
    const res = await request('/sessions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  async updateSession(id, payload) {
    const res = await request(`/sessions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    return unwrapData(res);
  },

  /** Notifications */
  async getNotifications(filters = {}) {
    const res = await request(`/notifications${buildQuery(filters)}`);
    return unwrapArray(res);
  },

  async markNotificationRead(id) {
    const res = await request(`/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH'
    });
    return unwrapData(res);
  },

  async markAllNotificationsRead(tenantId = 'all') {
    const res = await request('/notifications/mark-all-read', {
      method: 'POST',
      body: JSON.stringify({ tenant_id: tenantId })
    });
    return res;
  }
};

async function hydratePerCandidate(candidates, fetcher) {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  const settled = await Promise.allSettled(
    candidates.map((cand) => fetcher(cand.candidate_id))
  );
  return settled
    .filter((entry) => entry.status === 'fulfilled' && entry.value)
    .map((entry) => entry.value);
}

/**
 * Fetches health, openings, candidates, evaluations, and letters in parallel.
 * Falls back cleanly to `fallbackData.js` if the backend API is unreachable.
 *
 * @returns {Promise<{
 *   mode: 'live' | 'fallback',
 *   health: object,
 *   openings: Array,
 *   candidates: Array,
 *   evaluations: Array,
 *   letters: Array
 * }>}
 */
export async function loadPlatformData() {
  const [healthRes, publicOpeningsRes] = await Promise.allSettled([
    api.getHealth(),
    api.getPublicOpenings()
  ]);

  const liveHealthValid =
    healthRes.status === 'fulfilled' &&
    Boolean(healthRes.value && typeof healthRes.value === 'object' && healthRes.value.status);

  if (!liveHealthValid && publicOpeningsRes.status !== 'fulfilled') {
    return {
      mode: 'fallback',
      authRequired: false,
      health: FALLBACK_HEALTH,
      openings: FALLBACK_OPENINGS,
      candidates: FALLBACK_CANDIDATES,
      evaluations: FALLBACK_EVALUATIONS,
      letters: FALLBACK_LETTERS,
      assessments: FALLBACK_ASSESSMENTS,
      sessions: FALLBACK_SESSIONS,
      notifications: FALLBACK_NOTIFICATIONS
    };
  }

  const publicOpenings =
    publicOpeningsRes.status === 'fulfilled' ? publicOpeningsRes.value : [];

  // Enforce strict Auth-on-every-private-route: never fetch/leak protected rows without a valid JWT
  if (!getAuthToken()) {
    return {
      mode: 'live',
      authRequired: true,
      health: liveHealthValid ? healthRes.value : FALLBACK_HEALTH,
      openings: publicOpenings,
      candidates: [],
      evaluations: [],
      letters: [],
      assessments: [],
      sessions: [],
      notifications: []
    };
  }

  const [
    openingsRes,
    candidatesRes,
    evaluationsRes,
    lettersRes,
    assessmentsRes,
    sessionsRes,
    notificationsRes
  ] = await Promise.allSettled([
    api.getOpenings(),
    api.getCandidates(),
    api.getEvaluations(),
    api.getLetters(),
    api.getAssessments(),
    api.getSessions(),
    api.getNotifications()
  ]);

  const authExpired =
    [openingsRes, candidatesRes].some(
      (r) => r.status === 'rejected' && r.reason?.status === 401
    );

  if (authExpired) {
    setAuthToken('');
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('tp_user');
    }
    return {
      mode: 'live',
      authRequired: true,
      health: liveHealthValid ? healthRes.value : FALLBACK_HEALTH,
      openings: publicOpenings,
      candidates: [],
      evaluations: [],
      letters: [],
      assessments: [],
      sessions: [],
      notifications: []
    };
  }

  const candidates =
    candidatesRes.status === 'fulfilled' ? candidatesRes.value : [];

  const isLegacyMissingRoute = (result) =>
    result.status === 'rejected' &&
    result.reason instanceof ApiError &&
    (result.reason.status === 404 || result.reason.status === 405);

  const evaluations =
    evaluationsRes.status === 'fulfilled'
      ? evaluationsRes.value
      : isLegacyMissingRoute(evaluationsRes)
        ? await hydratePerCandidate(candidates, api.getEvaluationByCandidate)
        : [];

  const letters =
    lettersRes.status === 'fulfilled'
      ? lettersRes.value
      : isLegacyMissingRoute(lettersRes)
        ? await hydratePerCandidate(candidates, api.getLetterByCandidate)
        : [];

  return {
    mode: 'live',
    authRequired: false,
    health: liveHealthValid ? healthRes.value : FALLBACK_HEALTH,
    openings: openingsRes.status === 'fulfilled' ? openingsRes.value : publicOpenings,
    candidates,
    evaluations,
    letters,
    assessments:
      assessmentsRes.status === 'fulfilled' ? assessmentsRes.value : [],
    sessions: sessionsRes.status === 'fulfilled' ? sessionsRes.value : [],
    notifications:
      notificationsRes.status === 'fulfilled' ? notificationsRes.value : []
  };
}
