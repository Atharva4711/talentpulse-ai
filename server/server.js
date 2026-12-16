/**
 * TalentPulse AI — Hardened Express MERN Backend Server & REST API Gateway
 * Managed by Backend Leads: Atharva Teli & Viraj
 * Security Controls: Helmet headers, Locked CORS, Tiered Rate Limiting,
 * Bcrypt Password Hashing, HMAC-SHA256 JWT Auth, Tenant Row-Level Security (RLS),
 * Anti-IDOR Guards, NoSQLi/Prototype-Pollution/XSS Sanitization,
 * Magic-Byte Upload Verification, Server-Side Proprietary Score Verification,
 * Signed Webhooks, Signed Official Letters, Anti-Bot Challenge & Immutable Audit Log.
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const dotenv = require('dotenv');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const connectDB = require('./config/db');
const trustedIn = (values) => mongoose.trusted({ $in: values });

// Load environment variables before connecting DB
dotenv.config({ path: path.join(__dirname, '.env') });
connectDB();

const {
  getJwtSecret,
  signOfficialLetterPayload,
  verifyOfficialLetterSeal,
  signReportDigest,
  issueHumanChallenge,
  verifyHumanChallenge
} = require('./services/cryptoSeal');
const { createTTLCache } = require('./services/ttlCache');
const {
  analyzeResumeServer,
  verifyEvaluationScoresServer,
  normalizeBlueprintPayload,
  sanitizeBlueprintForCandidate,
  sanitizeEvaluationForCandidate,
  evaluateInterviewTurnServer
} = require('./services/proprietaryEngine');
const {
  sanitizeInputMiddleware,
  authenticateToken,
  requireRole,
  resolveTenantScope,
  enforceCandidateAccess,
  validateUploadMagicBytes,
  verifyWebhookMiddleware,
  logAuditEvent
} = require('./middleware/security');

const app = express();
const IS_PROD = process.env.NODE_ENV === 'production';

// Models
const User = require('./models/User');
const JobOpening = require('./models/JobOpening');
const Candidate = require('./models/Candidate');
const Evaluation = require('./models/Evaluation');
const OfficialLetter = require('./models/OfficialLetter');
const AssessmentSubmission = require('./models/AssessmentSubmission');
const InterviewSession = require('./models/InterviewSession');
const Notification = require('./models/Notification');
const AuditLog = require('./models/AuditLog');

// SECURITY MIDDLEWARE STACK
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  })
);

app.use((_req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=()');
  next();
});

const allowedOrigins = (
  process.env.CORS_ORIGINS || 'http://127.0.0.1:5173,http://localhost:5173'
)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin/server-to-server tools without Origin header in non-browser contexts
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('CORS policy blocked unauthorized origin'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-TalentPulse-Signature',
      'X-TalentPulse-Timestamp'
    ]
  })
);

// Optional HTTPS enforcement behind TLS reverse proxy in production
app.use((req, res, next) => {
  if (IS_PROD && req.headers['x-forwarded-proto'] === 'http') {
    return res.status(403).json({ error: 'HTTPS required in production' });
  }
  return next();
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Slow down API requests.' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again shortly.' }
});

const publicFormLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions from this IP. Please retry later.' }
});

app.use('/api', apiLimiter);
app.use(express.json({ limit: '4mb' }));
app.use(sanitizeInputMiddleware);

// Domain constants & helpers
const VALID_OPENING_STATUSES = ['active', 'closed', 'draft'];
const VALID_CANDIDATE_STATUSES = [
  'applied',
  'screening',
  'interview_scheduled',
  'evaluated',
  'shortlisted',
  'rejected',
  'hired'
];
const EVALUATION_ADVANCEABLE_STATUSES = ['applied', 'screening', 'interview_scheduled'];
const VALID_LETTER_TYPES = ['appointment_order', 'offer_letter'];
const KNOWN_TENANTS = ['govt_polytechnic', 'apex_systems'];

let lastGeneratedTimestamp = 0;
const nextUniqueTimestamp = () => {
  const now = Date.now();
  lastGeneratedTimestamp = now > lastGeneratedTimestamp ? now : lastGeneratedTimestamp + 1;
  return String(lastGeneratedTimestamp);
};

const trimString = (value) => (typeof value === 'string' ? value.trim() : '');

const stripImmutableFields = (source, extraKeys = []) => {
  const excluded = new Set([
    '_id',
    '__v',
    'createdAt',
    'updatedAt',
    'seal_hash',
    'seal_signature',
    'seal_algorithm',
    ...extraKeys
  ]);
  const sanitized = {};
  for (const [key, value] of Object.entries(source || {})) {
    if (!excluded.has(key)) sanitized[key] = value;
  }
  return sanitized;
};

const buildUpsertUpdate = (body, idField, prefix, digits, extraExcludes = []) => {
  const payload = stripImmutableFields(body, [idField, ...extraExcludes]);
  const providedId = trimString(body?.[idField]);
  const update = { $set: payload };
  if (providedId) {
    update.$set[idField] = providedId;
  } else {
    update.$setOnInsert = { [idField]: `${prefix}-${nextUniqueTimestamp().slice(-digits)}` };
  }
  return update;
};

const createCountMap = (keys) => keys.reduce((acc, key) => ({ ...acc, [key]: 0 }), {});

const signSessionJwt = (user) =>
  jwt.sign(
    {
      user_id: user.user_id,
      email: user.email,
      role: user.role,
      tenant_id: user.tenant_id,
      name: user.name
    },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '12h' }
  );

const responseCache = createTTLCache(200);
const PUBLIC_OPENINGS_TTL_MS = 60_000;
const PROTECTED_OPENINGS_TTL_MS = 30_000;
const STAFF_SUMMARY_TTL_MS = 15_000;

const invalidateSummary = () => {
  responseCache.invalidatePrefix('summary:');
};

const invalidateOpeningsAndSummary = () => {
  responseCache.invalidatePrefix('public:openings:');
  responseCache.invalidatePrefix('openings:');
  responseCache.invalidatePrefix('summary:');
};

const getActorCandidateIds = async (req) => {
  if (Array.isArray(req._actorCandidateIds)) return req._actorCandidateIds;
  const ownCands = await Candidate.find({
    tenant_id: req.user.tenant_id,
    email: String(req.user.email || '').toLowerCase()
  }).select('candidate_id').lean();
  req._actorCandidateIds = ownCands.map((c) => c.candidate_id);
  return req._actorCandidateIds;
};

const recordNotification = async ({
  tenant_id = 'all',
  target_role = 'hr_recruiter',
  candidate_id = null,
  title,
  message,
  category = 'system'
}) => {
  try {
    await Notification.create({
      notification_id: `NTF-${nextUniqueTimestamp().slice(-6)}`,
      tenant_id,
      target_role,
      candidate_id,
      title,
      message,
      category,
      is_read: false
    });
    invalidateSummary();
  } catch (err) {
    console.warn(`[Notification] Non-blocking insert skipped: ${err.message}`);
  }
};

const sendSafeError = (res, statusCode, err, fallbackMsg = 'Operation failed') => {
  if (IS_PROD && statusCode >= 500) {
    return res.status(500).json({
      error: 'Internal server error',
      request_id: crypto.randomBytes(6).toString('hex')
    });
  }
  return res.status(statusCode).json({ error: err?.message || fallbackMsg });
};

// 1. PUBLIC HEALTH, SECURITY METADATA & ANTI-BOT CHALLENGE
app.get('/api/health', (req, res) => {
  const stateMap = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };

  const dbPayload = IS_PROD
    ? { status: stateMap[mongoose.connection.readyState] }
    : {
        status: stateMap[mongoose.connection.readyState],
        name: mongoose.connection.name
      };

  res.json({
    status: 'healthy',
    platform: 'TalentPulse AI MERN Gateway',
    security: {
      jwt_auth: true,
      rls_enforced: true,
      server_rescoring: true,
      rate_limiting: true
    },
    database: dbPayload,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health/diagnostics', authenticateToken, requireRole('admin'), (_req, res) => {
  const stateMap = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
  res.json({
    status: 'healthy',
    security: {
      jwt_auth: true,
      rls_enforced: true,
      server_rescoring: true,
      crypto_seal: 'HMAC-SHA256-TPv1',
      rate_limiting: true,
      debug_mode: !IS_PROD
    },
    database: {
      status: stateMap[mongoose.connection.readyState],
      name: mongoose.connection.name,
      host: mongoose.connection.host,
      cluster: 'Cluster0 (Atlas Cloud)'
    },
    timestamp: new Date().toISOString()
  });
});

app.get('/api/auth/challenge', (_req, res) => {
  res.json({ success: true, data: issueHumanChallenge() });
});

app.get('/api/openings/public', async (req, res) => {
  try {
    const filter = { status: 'active' };
    const tenantReq = trimString(req.query.tenant_id);
    const tenantKey = tenantReq && KNOWN_TENANTS.includes(tenantReq) ? tenantReq : 'all';
    if (tenantKey !== 'all') {
      filter.tenant_id = tenantKey;
    }

    const cacheKey = `public:openings:${tenantKey}`;
    const cached = responseCache.get(cacheKey);
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    const openings = await JobOpening.find(filter)
      .select('opening_id tenant_id title department description required_skills min_experience_years vacancies salary_range status interview_blueprint createdAt')
      .sort({ createdAt: -1 })
      .lean();
    const sanitized = openings.map((o) => sanitizeBlueprintForCandidate(o));
    const payload = { success: true, count: sanitized.length, data: sanitized };
    responseCache.set(cacheKey, payload, PUBLIC_OPENINGS_TTL_MS);
    res.setHeader('X-Cache', 'MISS');
    res.json(payload);
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

// Public / Third-Party Cryptographic Seal Verifier (Tamper-Proof Official Letters)
app.get('/api/verify/letter/:letterId', async (req, res) => {
  try {
    const letter = await OfficialLetter.findOne({ letter_id: trimString(req.params.letterId) });
    if (!letter) return res.status(404).json({ error: 'Letter not found' });
    const verification = verifyOfficialLetterSeal(letter);
    res.json({
      success: true,
      data: {
        letter_id: letter.letter_id,
        candidate_name: letter.candidate_name,
        designation: letter.designation,
        department: letter.department,
        tenant_id: letter.tenant_id,
        is_sealed: letter.is_sealed,
        issued_by: letter.issued_by,
        seal_algorithm: verification.algorithm || letter.seal_algorithm,
        seal_hash: letter.seal_hash || '',
        verified: verification.verified,
        reason: verification.reason || 'Cryptographic HMAC-SHA256 seal verified'
      }
    });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

// Signed Inbound Webhook Receiver (Replay-Protected HMAC-SHA256 Verification)
app.post('/api/webhooks/assessment-event', verifyWebhookMiddleware, async (req, res) => {
  await logAuditEvent(req, {
    action: 'WEBHOOK_VERIFIED',
    resource_type: 'webhook',
    resource_id: trimString(req.body?.event_id) || 'evt',
    tenant_id: KNOWN_TENANTS.includes(req.body?.tenant_id) ? req.body.tenant_id : 'all',
    details: { event_type: trimString(req.body?.event_type) || 'unknown' }
  });
  res.json({ success: true, verified: true, received_at: new Date().toISOString() });
});

// 2. AUTHENTICATION ROUTES (Bcrypt + Signed JWT + Anti-Escalation)
app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      tenant_id,
      phone,
      challengeToken,
      challengeAnswer,
      honeypot
    } = req.body || {};

    const botCheck = verifyHumanChallenge({ challengeToken, challengeAnswer, honeypot });
    if (!botCheck.ok) {
      await logAuditEvent(req, {
        action: 'BOT_CHALLENGE_FAILED',
        resource_type: 'auth_register',
        severity: 'warn',
        details: { reason: botCheck.reason }
      });
      return res.status(400).json({ error: botCheck.reason });
    }

    const trimmedName = trimString(name);
    const normalizedEmail = trimString(email).toLowerCase();
    const trimmedTenant = trimString(tenant_id);

    if (!trimmedName || !normalizedEmail || !password || !KNOWN_TENANTS.includes(trimmedTenant)) {
      return res.status(400).json({
        error: 'Provide valid name, email, password (min 8 chars), and tenant_id'
      });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);

    // Strictly lock self-registration role to 'candidate' (prevent vertical privilege escalation)
    const user = await User.create({
      user_id: `USR-${nextUniqueTimestamp()}`,
      name: trimmedName,
      email: normalizedEmail,
      password: passwordHash,
      role: 'candidate',
      tenant_id: trimmedTenant,
      phone: trimString(phone)
    });

    const token = signSessionJwt(user);
    await logAuditEvent(req, {
      action: 'REGISTER',
      tenant_id: user.tenant_id,
      resource_type: 'user',
      resource_id: user.user_id,
      details: { email: user.email, role: 'candidate' }
    });

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenant_id: user.tenant_id,
        phone: user.phone
      },
      token
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'An account with this email already exists' });
    sendSafeError(res, err.name === 'ValidationError' ? 400 : 500, err);
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const { email, password, tenant_id } = req.body || {};
    const normalizedEmail = trimString(email).toLowerCase();
    if (!normalizedEmail || !password) {
      return res.status(400).json({ error: 'Please provide email and password' });
    }

    const query = { email: normalizedEmail };
    const cleanTenant = trimString(tenant_id);
    if (cleanTenant && KNOWN_TENANTS.includes(cleanTenant)) {
      query.tenant_id = cleanTenant;
    }

    const user = await User.findOne(query).select('+password');
    if (!user) {
      await logAuditEvent(req, {
        action: 'LOGIN_FAILED',
        resource_type: 'auth',
        severity: 'warn',
        details: { email: normalizedEmail, reason: 'user_not_found' }
      });
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const isBcrypt = typeof user.password === 'string' && user.password.startsWith('$2');
    const passwordMatches = isBcrypt
      ? await bcrypt.compare(String(password), user.password)
      : user.password === String(password);

    if (!passwordMatches) {
      await logAuditEvent(req, {
        action: 'LOGIN_FAILED',
        tenant_id: user.tenant_id,
        resource_type: 'auth',
        severity: 'warn',
        details: { email: normalizedEmail, reason: 'wrong_password' }
      });
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Transparently upgrade any legacy plaintext seed record on verified login
    if (!isBcrypt) {
      user.password = await bcrypt.hash(String(password), 10);
      await user.save();
    }

    const token = signSessionJwt(user);
    await logAuditEvent(req, {
      action: 'LOGIN_SUCCESS',
      tenant_id: user.tenant_id,
      resource_type: 'user',
      resource_id: user.user_id,
      details: { email: user.email, role: user.role }
    });

    res.json({
      success: true,
      message: 'Login successful',
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenant_id: user.tenant_id
      },
      token
    });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
  res.json({ success: true, user: req.user });
});

// 3. PUBLIC CANDIDATE SELF-APPLY & UPLOAD MAGIC-BYTE CHECK
app.post('/api/resumes/validate-upload', authenticateToken, async (req, res) => {
  const { bufferBase64, fileName, mimeType } = req.body || {};
  const check = validateUploadMagicBytes({ bufferBase64, fileName, mimeType });
  if (!check.valid) {
    await logAuditEvent(req, {
      action: 'FILE_REJECTED',
      resource_type: 'resume_upload',
      severity: 'warn',
      details: { fileName: trimString(fileName), reason: check.reason }
    });
    return res.status(400).json({ success: false, error: check.reason });
  }
  return res.json({ success: true, data: check });
});

app.post('/api/candidates/apply', publicFormLimiter, async (req, res) => {
  try {
    const { challengeToken, challengeAnswer, honeypot } = req.body || {};
    const botCheck = verifyHumanChallenge({ challengeToken, challengeAnswer, honeypot });
    if (!botCheck.ok) {
      await logAuditEvent(req, {
        action: 'BOT_CHALLENGE_FAILED',
        resource_type: 'public_apply',
        severity: 'warn',
        details: { reason: botCheck.reason }
      });
      return res.status(400).json({ error: botCheck.reason });
    }

    const openingId = trimString(req.body?.opening_id);
    const opening = await JobOpening.findOne({ opening_id: openingId });
    if (!opening) {
      return res.status(404).json({ error: 'Target job opening not found' });
    }

    const rawResume = trimString(req.body?.resume_text || req.body?.resumeText);
    const serverScored = rawResume ? analyzeResumeServer(rawResume, opening) : null;
    const ts = nextUniqueTimestamp();

    const candidate = await Candidate.create({
      candidate_id: `CAND-${ts.slice(-5)}`,
      interview_token: `TP-${ts.slice(-4)}`,
      opening_id: opening.opening_id,
      tenant_id: opening.tenant_id,
      full_name: trimString(req.body?.full_name),
      email: trimString(req.body?.email).toLowerCase(),
      phone: trimString(req.body?.phone),
      resume_text: rawResume.slice(0, 8000),
      extracted_skills: serverScored ? serverScored.matchedSkills : [],
      ats_score: serverScored ? serverScored.atsScore : 0,
      hire_signal: serverScored ? serverScored.hireSignal : 'Lean No',
      framework_scores: serverScored ? serverScored.frameworkScores : undefined,
      status: 'applied'
    });

    await recordNotification({
      tenant_id: candidate.tenant_id,
      target_role: 'hr_recruiter',
      candidate_id: candidate.candidate_id,
      title: 'Verified Public Application',
      message: `${candidate.full_name} applied for ${opening.title} (Server ATS ${candidate.ats_score}%)`,
      category: 'application'
    });
    invalidateSummary();

    res.status(201).json({ success: true, data: candidate });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

// 4. PROTECTED JOB OPENINGS ROUTES (Auth + RBAC + RLS)
app.get('/api/openings', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const filter = {};
    if (scope.tenant) filter.tenant_id = scope.tenant;
    const statusParam = trimString(req.query.status);
    const statusKey = statusParam && VALID_OPENING_STATUSES.includes(statusParam) ? statusParam : 'all';
    if (statusKey !== 'all') {
      filter.status = statusKey;
    }

    const cacheKey = `openings:${scope.tenant || 'all'}:${req.user.role}:${statusKey}`;
    const cached = responseCache.get(cacheKey);
    res.setHeader('Cache-Control', 'private, max-age=15');
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    const openings = await JobOpening.find(filter).sort({ createdAt: -1 }).lean();
    const output = req.user.role === 'candidate'
      ? openings.map((o) => sanitizeBlueprintForCandidate(o))
      : openings;
    const payload = { success: true, count: output.length, data: output };
    responseCache.set(cacheKey, payload, PROTECTED_OPENINGS_TTL_MS);
    res.setHeader('X-Cache', 'MISS');
    res.json(payload);
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.post('/api/openings', authenticateToken, requireRole('hr_recruiter', 'admin'), async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.body?.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant write blocked (RLS)' });

    const payload = {
      ...stripImmutableFields(req.body),
      ...(req.body?.interview_blueprint
        ? { interview_blueprint: normalizeBlueprintPayload(req.body.interview_blueprint) }
        : {}),
      tenant_id: scope.tenant || req.body?.tenant_id,
      opening_id: trimString(req.body?.opening_id) || `JOB-${nextUniqueTimestamp().slice(-5)}`
    };
    const opening = await JobOpening.create(payload);

    await logAuditEvent(req, {
      action: 'OPENING_CREATED',
      tenant_id: opening.tenant_id,
      resource_type: 'job_opening',
      resource_id: opening.opening_id,
      details: { title: opening.title }
    });
    invalidateOpeningsAndSummary();

    res.status(201).json({ success: true, data: opening });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.patch('/api/openings/:id', authenticateToken, requireRole('hr_recruiter', 'admin'), async (req, res) => {
  try {
    if (req.body?.status !== undefined && !VALID_OPENING_STATUSES.includes(req.body.status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${VALID_OPENING_STATUSES.join(', ')}`
      });
    }

    const existing = await JobOpening.findOne({ opening_id: trimString(req.params.id) });
    if (!existing) return res.status(404).json({ error: 'Job opening not found' });

    const scope = await resolveTenantScope(req, existing.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant mutation blocked (RLS)' });

    const updates = stripImmutableFields(req.body, ['opening_id', 'tenant_id']);
    if (updates.interview_blueprint !== undefined) {
      updates.interview_blueprint = normalizeBlueprintPayload(updates.interview_blueprint);
    }
    const opening = await JobOpening.findOneAndUpdate(
      { opening_id: existing.opening_id },
      updates,
      { new: true, runValidators: true }
    );

    await logAuditEvent(req, {
      action: 'OPENING_UPDATED',
      tenant_id: opening.tenant_id,
      resource_type: 'job_opening',
      resource_id: opening.opening_id,
      details: { status: opening.status }
    });
    invalidateOpeningsAndSummary();

    res.json({ success: true, data: opening });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.patch('/api/openings/:id/blueprint', authenticateToken, requireRole('hr_recruiter', 'admin'), async (req, res) => {
  try {
    const existing = await JobOpening.findOne({ opening_id: trimString(req.params.id) });
    if (!existing) return res.status(404).json({ error: 'Job opening not found' });

    const scope = await resolveTenantScope(req, existing.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant blueprint mutation blocked (RLS)' });

    const rawBlueprint = req.body?.interview_blueprint ?? req.body ?? {};
    const normalized = normalizeBlueprintPayload(rawBlueprint);

    const opening = await JobOpening.findOneAndUpdate(
      { opening_id: existing.opening_id },
      { $set: { interview_blueprint: normalized } },
      { new: true, runValidators: true }
    );

    await logAuditEvent(req, {
      action: 'BLUEPRINT_UPDATED',
      tenant_id: opening.tenant_id,
      resource_type: 'job_opening',
      resource_id: opening.opening_id,
      details: {
        difficulty: normalized.difficulty_level,
        source_mode: normalized.source_mode,
        cutoff: normalized.pass_cutoff_pct,
        questions_count: normalized.question_bank.length
      }
    });
    invalidateOpeningsAndSummary();

    res.json({ success: true, data: opening });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

// 5. PROTECTED CANDIDATES & SERVER-SIDE SCORING ROUTES (RLS + Anti-IDOR)
app.get('/api/candidates', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const filter = {};
    if (scope.tenant) filter.tenant_id = scope.tenant;
    if (req.query.opening_id) filter.opening_id = trimString(req.query.opening_id);
    if (req.query.status && VALID_CANDIDATE_STATUSES.includes(trimString(req.query.status))) {
      filter.status = trimString(req.query.status);
    }

    // Horizontal Anti-IDOR: candidates only see their own applications
    if (req.user.role === 'candidate') {
      filter.email = String(req.user.email).toLowerCase();
    }

    const candidates = await Candidate.find(filter).sort({ ats_score: -1 }).lean();
    res.json({ success: true, count: candidates.length, data: candidates });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.post('/api/candidates', authenticateToken, async (req, res) => {
  try {
    const requestedTenant = req.body?.tenant_id || req.user.tenant_id;
    const scope = await resolveTenantScope(req, requestedTenant);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant write blocked (RLS)' });

    const openingId = trimString(req.body?.opening_id);
    const opening = openingId ? await JobOpening.findOne({ opening_id: openingId }) : null;
    const rawResume = trimString(req.body?.resume_text || req.body?.resumeText);

    // Never trust client-submitted scores when resume_text is available: recompute via proprietary server engine
    const serverEval = rawResume ? analyzeResumeServer(rawResume, opening || {}) : null;
    const claimedAts = Number(req.body?.ats_score) || 0;
    if (serverEval && Math.abs(claimedAts - serverEval.atsScore) > 12) {
      await logAuditEvent(req, {
        action: 'SCORE_TAMPER_OVERRIDDEN',
        tenant_id: scope.tenant || requestedTenant,
        resource_type: 'proprietary_engine',
        resource_id: openingId,
        severity: 'warn',
        details: { claimed_ats: claimedAts, server_ats: serverEval.atsScore }
      });
    }

    const ts = nextUniqueTimestamp();
    const isCandidateActor = req.user.role === 'candidate';
    const resolvedEmail = isCandidateActor
      ? String(req.user.email).toLowerCase()
      : trimString(req.body?.email).toLowerCase();

    const payload = {
      ...stripImmutableFields(req.body, ['status', 'candidate_id', 'interview_token']),
      tenant_id: scope.tenant || opening?.tenant_id || requestedTenant,
      email: resolvedEmail,
      candidate_id: trimString(req.body?.candidate_id) || `CAND-${ts.slice(-5)}`,
      interview_token: trimString(req.body?.interview_token) || `TP-${ts.slice(-4)}`,
      ats_score: serverEval ? serverEval.atsScore : (isCandidateActor ? 0 : Math.min(100, Math.max(0, claimedAts))),
      hire_signal: serverEval ? serverEval.hireSignal : (isCandidateActor ? 'Lean No' : (req.body?.hire_signal || 'Hire')),
      extracted_skills: serverEval ? serverEval.matchedSkills : (isCandidateActor ? [] : (req.body?.extracted_skills || [])),
      framework_scores: serverEval ? serverEval.frameworkScores : (isCandidateActor ? undefined : req.body?.framework_scores),
      status: isCandidateActor ? 'applied' : (trimString(req.body?.status) || 'applied')
    };

    const candidate = await Candidate.create(payload);
    await recordNotification({
      tenant_id: candidate.tenant_id,
      target_role: 'hr_recruiter',
      candidate_id: candidate.candidate_id,
      title: 'New Candidate Application',
      message: `${candidate.full_name} applied for ${candidate.opening_id} (Verified ATS ${candidate.ats_score}%)`,
      category: 'application'
    });
    invalidateSummary();
    res.status(201).json({ success: true, data: candidate });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.post('/api/candidates/bulk', authenticateToken, requireRole('hr_recruiter', 'admin'), async (req, res) => {
  try {
    const items = Array.isArray(req.body?.candidates) ? req.body.candidates : [];
    if (items.length === 0) return res.status(400).json({ error: 'candidates array must not be empty' });

    const openingIds = [...new Set(items.map((i) => trimString(i.opening_id)).filter(Boolean))];
    const openings = await JobOpening.find({ opening_id: trustedIn(openingIds) }).lean();
    const openingMap = new Map(openings.map((o) => [o.opening_id, o]));

    const scopeCache = new Map();
    const scoredItems = [];
    for (const item of items.slice(0, 50)) {
      const requestedTenant = item.tenant_id || req.user.tenant_id;
      let scope;
      if (typeof requestedTenant === 'string') {
        scope = scopeCache.get(requestedTenant);
        if (!scope) {
          scope = await resolveTenantScope(req, requestedTenant);
          scopeCache.set(requestedTenant, scope);
        }
      } else {
        scope = await resolveTenantScope(req, requestedTenant);
      }
      if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant bulk write blocked (RLS)' });

      const opening = openingMap.get(trimString(item.opening_id)) || {};
      const rawResume = trimString(item.resume_text || item.resumeText);
      const serverEval = rawResume ? analyzeResumeServer(rawResume, opening) : null;
      const resolvedAts = serverEval ? serverEval.atsScore : Math.min(100, Math.max(0, Number(item.ats_score) || 0));

      scoredItems.push({ item, scope, serverEval, resolvedAts });
    }

    scoredItems.sort((a, b) => b.resolvedAts - a.resolvedAts);
    const total = scoredItems.length;

    const prepared = scoredItems.map(({ item, scope, serverEval, resolvedAts }, idx) => {
      const ts = nextUniqueTimestamp();
      const percentile =
        total > 1 ? Math.round(((total - idx) / total) * 100) : Math.min(99, Math.max(50, Math.round(resolvedAts)));
      return {
        ...stripImmutableFields(item, ['candidate_id', 'interview_token']),
        tenant_id: scope.tenant || item.tenant_id,
        candidate_id: `CAND-${ts.slice(-5)}`,
        interview_token: `TP-${ts.slice(-4)}`,
        ats_score: resolvedAts,
        extracted_skills: serverEval ? serverEval.matchedSkills : (item.extracted_skills || []),
        hire_signal: serverEval
          ? serverEval.hireSignal
          : resolvedAts >= 84 ? 'Strong Hire' : resolvedAts >= 68 ? 'Hire' : resolvedAts >= 50 ? 'Lean No' : 'No Hire',
        framework_scores: {
          ...(serverEval ? serverEval.frameworkScores : item.framework_scores),
          percentile_rank: percentile
        }
      };
    });

    const created = await Candidate.insertMany(prepared);
    const firstTenant = created[0]?.tenant_id || req.user.tenant_id;

    await logAuditEvent(req, {
      action: 'CANDIDATE_BATCH_INGESTED',
      tenant_id: firstTenant,
      resource_type: 'candidate_batch',
      resource_id: `${created.length}_records`,
      details: { count: created.length }
    });

    await recordNotification({
      tenant_id: firstTenant,
      target_role: 'hr_recruiter',
      candidate_id: created[0]?.candidate_id || null,
      title: 'Batch CV Screening Completed',
      message: `Ranked & ingested ${created.length} candidates (Top: ${created[0]?.full_name} at ${created[0]?.ats_score}% ATS).`,
      category: 'application'
    });
    invalidateSummary();

    res.status(201).json({ success: true, count: created.length, data: created });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.get('/api/reports/candidate/:candidateId', authenticateToken, async (req, res) => {
  try {
    const cid = trimString(req.params.candidateId);
    const candidate = await Candidate.findOne({ candidate_id: cid }).lean();
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    if (!(await enforceCandidateAccess(req, candidate))) {
      return res.status(403).json({ error: 'Forbidden: cross-tenant or horizontal IDOR access blocked' });
    }

    const candidateAts = Number(candidate.ats_score) || 0;
    const [opening, evaluation, assessments, session, letter, totalCohortCount, belowOrEqualCount] = await Promise.all([
      JobOpening.findOne({ opening_id: candidate.opening_id }).lean(),
      Evaluation.findOne({ candidate_id: cid }).lean(),
      AssessmentSubmission.find({ candidate_id: cid }).sort({ createdAt: -1 }).lean(),
      InterviewSession.findOne({ candidate_id: cid }).sort({ createdAt: -1 }).lean(),
      OfficialLetter.findOne({ candidate_id: cid }).lean(),
      Candidate.countDocuments({ tenant_id: candidate.tenant_id }),
      Candidate.countDocuments({ tenant_id: candidate.tenant_id, ats_score: mongoose.trusted({ $lte: candidateAts }) })
    ]);

    const cohortSize = totalCohortCount || 1;
    const atsPercentile = Math.round((belowOrEqualCount / cohortSize) * 100);
    const overallScore = evaluation
      ? Math.round((Number(candidate.ats_score) * 0.3 + Number(evaluation.composite_score) * 0.7) * 10) / 10
      : Number(candidate.ats_score) || 0;

    const hireSignal =
      overallScore >= 85 && (evaluation?.integrity_score ?? 100) >= 80
        ? 'Strong Hire'
        : overallScore >= 72
          ? 'Hire'
          : overallScore >= 55
            ? 'Lean No'
            : 'No Hire';

    const strengths = [];
    const risks = [];
    if ((candidate.ats_score || 0) >= 85) strengths.push(`High JD alignment (${candidate.ats_score}% ATS, ${atsPercentile}th percentile)`);
    if ((evaluation?.technical_score || 0) >= 85) strengths.push(`Strong technical depth (${evaluation.technical_score}%)`);
    if ((evaluation?.integrity_score ?? 100) >= 95) strengths.push('Clean proctoring integrity');
    if (assessments.some((a) => a.tests_passed === a.tests_total && a.tests_total > 0)) {
      strengths.push('Passed 100% of algorithmic coding test cases');
    }

    const reqSkills = Array.isArray(opening?.required_skills) ? opening.required_skills : [];
    const candSet = new Set((candidate.extracted_skills || []).map((s) => s.toLowerCase()));
    const missingSkills = reqSkills.filter((s) => !candSet.has(s.toLowerCase()));
    if (missingSkills.length > 0) risks.push(`Missing role skills: ${missingSkills.join(', ')}`);
    if (Array.isArray(evaluation?.red_flags) && evaluation.red_flags.length > 0) {
      risks.push(...evaluation.red_flags);
    }

    const recommendedProbes =
      candidate.cv_summary?.custom_probe_questions?.length > 0
        ? candidate.cv_summary.custom_probe_questions
        : missingSkills.map((sk) => `Probe hands-on production depth in ${sk} since it is missing from the candidate CV.`);

    const isCandidateActor = req.user.role === 'candidate';
    const responseOpening = isCandidateActor && opening ? sanitizeBlueprintForCandidate(opening) : opening;
    const responseEvaluation = isCandidateActor && evaluation ? sanitizeEvaluationForCandidate(evaluation) : evaluation;

    const reportPayload = {
      candidate,
      opening: responseOpening,
      evaluation: responseEvaluation,
      assessments,
      session,
      letter,
      analytics: {
        overall_score: overallScore,
        hire_signal: hireSignal,
        cohort_size: isCandidateActor ? 1 : cohortSize,
        ats_percentile: atsPercentile,
        missing_skills: missingSkills,
        strengths,
        risks,
        recommended_probes: recommendedProbes
      }
    };

    res.json({
      success: true,
      data: {
        ...reportPayload,
        cryptographic_seal: signReportDigest(reportPayload)
      }
    });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.patch('/api/candidates/:id/status', authenticateToken, requireRole('hr_recruiter', 'admin'), async (req, res) => {
  try {
    const status = trimString(req.body?.status);
    if (!status || !VALID_CANDIDATE_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${VALID_CANDIDATE_STATUSES.join(', ')}`
      });
    }

    const existing = await Candidate.findOne({ candidate_id: trimString(req.params.id) });
    if (!existing) return res.status(404).json({ error: 'Candidate not found' });

    const scope = await resolveTenantScope(req, existing.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant status mutation blocked (RLS)' });

    const candidate = await Candidate.findOneAndUpdate(
      { candidate_id: existing.candidate_id },
      { status },
      { new: true, runValidators: true }
    );

    await logAuditEvent(req, {
      action: 'STATUS_UPDATED',
      tenant_id: candidate.tenant_id,
      resource_type: 'candidate',
      resource_id: candidate.candidate_id,
      details: { from: existing.status, to: status }
    });
    invalidateSummary();

    res.json({ success: true, data: candidate });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

// 6. PROTECTED EVALUATIONS & CRYPTOGRAPHICALLY SEALED LETTERS
app.get('/api/evaluations', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const filter = {};
    if (scope.tenant) filter.tenant_id = scope.tenant;
    if (req.query.candidate_id) filter.candidate_id = trimString(req.query.candidate_id);

    if (req.user.role === 'candidate') {
      filter.candidate_id = trustedIn(await getActorCandidateIds(req));
    }

    const evaluations = await Evaluation.find(filter).sort({ createdAt: -1 }).lean();
    const data = req.user.role === 'candidate'
      ? evaluations.map((ev) => sanitizeEvaluationForCandidate(ev))
      : evaluations;
    res.json({ success: true, count: data.length, data });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.get('/api/evaluations/:candidateId', authenticateToken, async (req, res) => {
  try {
    const cid = trimString(req.params.candidateId);
    const candidate = await Candidate.findOne({ candidate_id: cid });
    if (candidate && !(await enforceCandidateAccess(req, candidate))) {
      return res.status(403).json({ error: 'Forbidden: cross-tenant or IDOR access blocked' });
    }
    const evaluation = await Evaluation.findOne({ candidate_id: cid });
    if (!evaluation) return res.status(404).json({ error: 'Evaluation not found for this candidate' });
    if (!candidate) {
      const scope = await resolveTenantScope(req, evaluation.tenant_id);
      if (!scope.allowed) return res.status(403).json({ error: 'Forbidden' });
    }
    const data = req.user.role === 'candidate' ? sanitizeEvaluationForCandidate(evaluation) : evaluation;
    res.json({ success: true, data });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.post('/api/evaluations/score-turn', authenticateToken, async (req, res) => {
  try {
    const openingId = trimString(req.body?.opening_id);
    const candidateId = trimString(req.body?.candidate_id);

    let candidateDoc = null;
    if (candidateId) {
      candidateDoc = await Candidate.findOne({ candidate_id: candidateId });
      if (!candidateDoc) {
        return res.status(404).json({ error: 'Candidate not found' });
      }
      if (!(await enforceCandidateAccess(req, candidateDoc))) {
        return res.status(403).json({ error: 'Forbidden: cross-tenant or IDOR turn access blocked' });
      }
    }

    const resolvedOpeningId = openingId || candidateDoc?.opening_id || '';
    const opening = resolvedOpeningId ? await JobOpening.findOne({ opening_id: resolvedOpeningId }) : null;
    if (opening) {
      const scope = await resolveTenantScope(req, opening.tenant_id);
      if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant evaluation blocked (RLS)' });
    }

    const result = evaluateInterviewTurnServer({
      question: req.body?.question || '',
      answerText: req.body?.answerText || req.body?.answer || '',
      durationSec: Number(req.body?.durationSec) || 45,
      wpm: req.body?.wpm,
      fillerCount: req.body?.fillerCount,
      proctoringFlags: req.body?.proctoringFlags || {},
      opening,
      stage: req.body?.stage || 2,
      question_id: req.body?.question_id || ''
    });

    res.json({ success: true, data: result });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.post('/api/evaluations', authenticateToken, async (req, res) => {
  try {
    const candidateId = trimString(req.body?.candidate_id);
    if (!candidateId) return res.status(400).json({ error: 'candidate_id is required' });

    const existingCand = await Candidate.findOne({ candidate_id: candidateId });
    if (!existingCand) return res.status(404).json({ error: 'Candidate not found' });
    if (!(await enforceCandidateAccess(req, existingCand))) {
      return res.status(403).json({ error: 'Forbidden: cross-tenant or IDOR mutation blocked' });
    }

    const isCandidateActor = req.user.role === 'candidate';
    if (isCandidateActor && (!Array.isArray(req.body?.question_evaluations) || req.body.question_evaluations.length === 0)) {
      return res.status(400).json({ error: 'Interview evaluation requires completed question transcripts' });
    }

    const opening = await JobOpening.findOne({ opening_id: existingCand.opening_id });

    // Server-side score verification, baseline matching, and proctoring integrity checks.
    const verifiedScores = verifyEvaluationScoresServer(req.body, opening, {
      enforceTranscriptVerification: isCandidateActor
    });
    const claimedComposite = Number(req.body?.composite_score) || 0;
    if (
      Math.abs(claimedComposite - verifiedScores.composite_score) > 10 ||
      verifiedScores.injection_blocked ||
      verifiedScores.transcript_tamper_detected
    ) {
      await logAuditEvent(req, {
        action: 'SCORE_TAMPER_OVERRIDDEN',
        tenant_id: existingCand.tenant_id,
        resource_type: 'evaluation',
        resource_id: candidateId,
        severity: 'warn',
        details: {
          claimed_composite: claimedComposite,
          verified_composite: verifiedScores.composite_score,
          injection_blocked: verifiedScores.injection_blocked,
          transcript_tamper_detected: verifiedScores.transcript_tamper_detected
        }
      });
    }

    const updateOp = buildUpsertUpdate(req.body, 'evaluation_id', 'EVAL', 5);
    updateOp.$set = {
      ...updateOp.$set,
      ...verifiedScores,
      candidate_id: candidateId,
      tenant_id: existingCand.tenant_id
    };

    const evaluation = await Evaluation.findOneAndUpdate(
      { candidate_id: candidateId },
      updateOp,
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    let autoShortlisted = false;
    let draftedLetter = null;

    if (verifiedScores.cutoff_qualified && !['hired', 'rejected'].includes(existingCand.status)) {
      if (existingCand.status !== 'shortlisted') {
        await Candidate.findOneAndUpdate(
          { candidate_id: candidateId },
          { status: 'shortlisted' },
          { new: true, runValidators: true }
        );
      }
      autoShortlisted = true;

      const existingLetter = await OfficialLetter.findOne({ candidate_id: candidateId });
      if (!existingLetter) {
        const isCollege = existingCand.tenant_id === 'govt_polytechnic';
        const baseLetter = {
          letter_id: `LTR-DFT-${nextUniqueTimestamp().slice(-5)}`,
          candidate_id: candidateId,
          tenant_id: existingCand.tenant_id,
          letter_type: isCollege ? 'appointment_order' : 'offer_letter',
          candidate_name: existingCand.full_name,
          designation: opening?.title || 'Technical Specialist',
          department: opening?.department || 'Engineering & Operations',
          compensation_details: opening?.salary_range || 'As per approved compensation band',
          joining_date: 'To Be Confirmed',
          is_sealed: false,
          issued_by: isCollege
            ? 'Office of the Principal (AI Pre-Draft — Pending Seal)'
            : 'Talent Acquisition Lead (AI Pre-Draft — Pending Seal)'
        };
        draftedLetter = await OfficialLetter.create({
          ...baseLetter,
          ...signOfficialLetterPayload(baseLetter)
        });
      }
    } else if (EVALUATION_ADVANCEABLE_STATUSES.includes(existingCand.status)) {
      await Candidate.findOneAndUpdate(
        { candidate_id: candidateId },
        { status: 'evaluated' },
        { new: true, runValidators: true }
      );
    }

    await recordNotification({
      tenant_id: evaluation.tenant_id,
      target_role: 'hr_recruiter',
      candidate_id: candidateId,
      title: verifiedScores.cutoff_qualified ? 'AI Evaluation Passed Cutoff' : 'AI Evaluation Recorded',
      message: `Evaluation ${evaluation.evaluation_id} saved (${verifiedScores.composite_score}% verified composite).`,
      category: 'evaluation'
    });
    invalidateSummary();

    res.status(201).json({
      success: true,
      data: isCandidateActor ? sanitizeEvaluationForCandidate(evaluation) : evaluation,
      auto_action: {
        cutoff_qualified: verifiedScores.cutoff_qualified,
        auto_shortlisted: autoShortlisted,
        drafted_letter: draftedLetter
      }
    });
  } catch (err) {
    sendSafeError(res, err.code === 11000 ? 409 : 400, err);
  }
});

app.get('/api/letters', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const filter = {};
    if (scope.tenant) filter.tenant_id = scope.tenant;
    if (req.query.candidate_id) filter.candidate_id = trimString(req.query.candidate_id);

    if (req.user.role === 'candidate') {
      filter.candidate_id = trustedIn(await getActorCandidateIds(req));
    }

    const letters = await OfficialLetter.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ success: true, count: letters.length, data: letters });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.get('/api/letters/:candidateId', authenticateToken, async (req, res) => {
  try {
    const cid = trimString(req.params.candidateId);
    const candidate = await Candidate.findOne({ candidate_id: cid });
    if (candidate && !(await enforceCandidateAccess(req, candidate))) {
      return res.status(403).json({ error: 'Forbidden: cross-tenant or IDOR access blocked' });
    }
    const letter = await OfficialLetter.findOne({ candidate_id: cid });
    if (!letter) return res.status(404).json({ error: 'Official letter not found for this candidate' });
    res.json({ success: true, data: letter });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.post('/api/letters', authenticateToken, requireRole('hr_recruiter', 'admin'), async (req, res) => {
  try {
    const candidateId = trimString(req.body?.candidate_id);
    if (!candidateId) return res.status(400).json({ error: 'candidate_id is required' });

    const candidate = await Candidate.findOne({ candidate_id: candidateId });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    const scope = await resolveTenantScope(req, candidate.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant letter issue blocked (RLS)' });

    let targetCandidateStatus = 'hired';
    const rawCandidateStatus = req.body?.candidate_status;
    if (rawCandidateStatus === null || rawCandidateStatus === false) {
      targetCandidateStatus = null;
    } else if (rawCandidateStatus !== undefined && trimString(rawCandidateStatus)) {
      const normalizedStatus = trimString(rawCandidateStatus);
      if (!VALID_CANDIDATE_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({
          error: `Invalid candidate_status. Allowed values: ${VALID_CANDIDATE_STATUSES.join(', ')}`
        });
      }
      targetCandidateStatus = normalizedStatus;
    }

    const existingLetter = await OfficialLetter.findOne({ candidate_id: candidateId });
    const baseData = {
      ...stripImmutableFields(req.body, ['candidate_status', 'letter_id']),
      letter_id:
        trimString(req.body?.letter_id) ||
        existingLetter?.letter_id ||
        `LTR-${nextUniqueTimestamp().slice(-6)}`,
      candidate_id: candidateId,
      tenant_id: candidate.tenant_id
    };
    const cryptographicSeal = signOfficialLetterPayload(baseData);

    const letter = await OfficialLetter.findOneAndUpdate(
      { candidate_id: candidateId },
      { $set: { ...baseData, ...cryptographicSeal } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    if (targetCandidateStatus) {
      await Candidate.findOneAndUpdate(
        { candidate_id: candidateId },
        { status: targetCandidateStatus },
        { new: true, runValidators: true }
      );
    }

    await logAuditEvent(req, {
      action: 'LETTER_SEALED',
      tenant_id: letter.tenant_id,
      resource_type: 'official_letter',
      resource_id: letter.letter_id,
      details: { candidate_id: candidateId, seal_hash: letter.seal_hash }
    });

    await recordNotification({
      tenant_id: letter.tenant_id,
      target_role: 'candidate',
      candidate_id: candidateId,
      title: 'Official Letter Issued',
      message: `${letter.letter_type === 'appointment_order' ? 'Appointment Order' : 'Offer Letter'} (${letter.letter_id}) sealed for ${letter.candidate_name}`,
      category: 'letter'
    });
    invalidateSummary();

    res.status(201).json({ success: true, data: letter });
  } catch (err) {
    sendSafeError(res, err.code === 11000 ? 409 : 400, err);
  }
});

// 7. PROTECTED ASSESSMENTS, SESSIONS, NOTIFICATIONS & AUDIT LOGS
app.get('/api/assessments', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const filter = {};
    if (scope.tenant) filter.tenant_id = scope.tenant;
    if (req.query.candidate_id) filter.candidate_id = trimString(req.query.candidate_id);

    if (req.user.role === 'candidate') {
      filter.candidate_id = trustedIn(await getActorCandidateIds(req));
    }

    const submissions = await AssessmentSubmission.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ success: true, count: submissions.length, data: submissions });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.post('/api/assessments', authenticateToken, async (req, res) => {
  try {
    const candidateId = trimString(req.body?.candidate_id);
    if (!candidateId) return res.status(400).json({ error: 'candidate_id is required' });
    const candidate = await Candidate.findOne({ candidate_id: candidateId });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    if (!(await enforceCandidateAccess(req, candidate))) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const payload = {
      ...stripImmutableFields(req.body),
      candidate_id: candidate.candidate_id,
      tenant_id: candidate.tenant_id,
      submission_id: trimString(req.body?.submission_id) || `SUB-${nextUniqueTimestamp().slice(-6)}`
    };
    const submission = await AssessmentSubmission.create(payload);
    invalidateSummary();
    res.status(201).json({ success: true, data: submission });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.get('/api/sessions', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const filter = {};
    if (scope.tenant) filter.tenant_id = scope.tenant;
    if (req.query.candidate_id) filter.candidate_id = trimString(req.query.candidate_id);
    if (req.query.status) filter.status = trimString(req.query.status);

    if (req.user.role === 'candidate') {
      filter.candidate_id = trustedIn(await getActorCandidateIds(req));
    }

    const sessions = await InterviewSession.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ success: true, count: sessions.length, data: sessions });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.post('/api/sessions', authenticateToken, async (req, res) => {
  try {
    const candidateId = trimString(req.body?.candidate_id);
    if (!candidateId) return res.status(400).json({ error: 'candidate_id is required' });
    const candidate = await Candidate.findOne({ candidate_id: candidateId });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    if (!(await enforceCandidateAccess(req, candidate))) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const payload = {
      ...stripImmutableFields(req.body),
      candidate_id: candidate.candidate_id,
      tenant_id: candidate.tenant_id,
      session_id: trimString(req.body?.session_id) || `SES-${nextUniqueTimestamp().slice(-6)}`
    };
    const session = await InterviewSession.create(payload);
    invalidateSummary();
    res.status(201).json({ success: true, data: session });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.patch('/api/sessions/:id', authenticateToken, async (req, res) => {
  try {
    const existing = await InterviewSession.findOne({ session_id: trimString(req.params.id) });
    if (!existing) return res.status(404).json({ error: 'Interview session not found' });

    const candidate = await Candidate.findOne({ candidate_id: existing.candidate_id });
    if (!candidate || !(await enforceCandidateAccess(req, candidate))) {
      return res.status(403).json({ error: 'Cross-tenant or horizontal session access blocked' });
    }

    const updates = stripImmutableFields(req.body, ['session_id', 'tenant_id', 'candidate_id']);
    const session = await InterviewSession.findOneAndUpdate(
      { session_id: existing.session_id },
      updates,
      { new: true, runValidators: true }
    );
    res.json({ success: true, data: session });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.get('/api/notifications', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const filter = {};
    if (scope.tenant) filter.tenant_id = trustedIn([scope.tenant, 'all']);
    if (req.user.role === 'candidate') {
      filter.target_role = trustedIn(['candidate', 'all']);
    } else if (req.query.target_role && req.query.target_role !== 'all') {
      filter.target_role = trustedIn([trimString(req.query.target_role), 'all']);
    }
    if (req.query.unread_only === 'true') filter.is_read = false;

    const notifications = await Notification.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ success: true, count: notifications.length, data: notifications });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.patch('/api/notifications/:id/read', authenticateToken, async (req, res) => {
  try {
    const existing = await Notification.findOne({ notification_id: trimString(req.params.id) });
    if (!existing) return res.status(404).json({ error: 'Notification not found' });
    if (existing.tenant_id !== 'all') {
      const scope = await resolveTenantScope(req, existing.tenant_id);
      if (!scope.allowed) return res.status(403).json({ error: 'Forbidden' });
    }
    const notification = await Notification.findOneAndUpdate(
      { notification_id: existing.notification_id },
      { is_read: true },
      { new: true }
    );
    invalidateSummary();
    res.json({ success: true, data: notification });
  } catch (err) {
    sendSafeError(res, 400, err);
  }
});

app.post('/api/notifications/mark-all-read', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.body?.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Forbidden' });

    const filter = scope.tenant ? { tenant_id: trustedIn([scope.tenant, 'all']) } : {};
    const result = await Notification.updateMany({ ...filter, is_read: false }, { is_read: true });
    invalidateSummary();
    res.json({ success: true, modified: result.modifiedCount });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

app.get('/api/audit-logs', authenticateToken, requireRole('hr_recruiter', 'admin'), async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant audit access blocked (RLS)' });

    const filter = scope.tenant ? { tenant_id: trustedIn([scope.tenant, 'all']) } : {};
    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ success: true, count: logs.length, data: logs });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

// 8. PROTECTED DASHBOARD SUMMARY & GLOBAL ERROR SHIELD
app.get('/api/dashboard/summary', authenticateToken, async (req, res) => {
  try {
    const scope = await resolveTenantScope(req, req.query.tenant_id);
    if (!scope.allowed) return res.status(403).json({ error: 'Cross-tenant access blocked (RLS)' });

    const tenantId = scope.tenant;
    const filter = tenantId ? { tenant_id: tenantId } : {};
    const isCandidateActor = req.user.role === 'candidate';
    const summaryCacheKey = !isCandidateActor ? `summary:${tenantId || 'all'}:${req.user.role}` : null;

    if (summaryCacheKey) {
      const cachedSummary = responseCache.get(summaryCacheKey);
      res.setHeader('Cache-Control', 'private, max-age=10');
      if (cachedSummary) {
        res.setHeader('X-Cache', 'HIT');
        return res.json(cachedSummary);
      }
    }

    let candFilter = filter;
    let recordFilter = filter;
    let notifFilter = {
      ...(tenantId ? { tenant_id: trustedIn([tenantId, 'all']) } : {}),
      is_read: false
    };

    if (isCandidateActor) {
      const normalizedEmail = String(req.user.email || '').toLowerCase();
      candFilter = { tenant_id: req.user.tenant_id, email: normalizedEmail };
      const ownIds = await getActorCandidateIds(req);
      recordFilter = { tenant_id: req.user.tenant_id, candidate_id: trustedIn(ownIds) };
      notifFilter = {
        tenant_id: trustedIn([req.user.tenant_id, 'all']),
        target_role: trustedIn(['candidate', 'all']),
        is_read: false
      };
    }

    const openingFilter = isCandidateActor ? { ...filter, status: 'active' } : filter;

    const [
      openingStats,
      candidateStats,
      evaluationStats,
      letterStats,
      assessmentsCount,
      sessionsCount,
      unreadNotificationsCount
    ] = await Promise.all([
      JobOpening.aggregate([
        { $match: openingFilter },
        {
          $group: {
            _id: { tenant_id: '$tenant_id', status: '$status' },
            count: { $sum: 1 },
            vacancies: { $sum: { $ifNull: ['$vacancies', 0] } }
          }
        }
      ]),
      Candidate.aggregate([
        { $match: candFilter },
        {
          $group: {
            _id: { tenant_id: '$tenant_id', status: '$status' },
            count: { $sum: 1 },
            sum_ats: { $sum: { $ifNull: ['$ats_score', 0] } }
          }
        }
      ]),
      Evaluation.aggregate([
        { $match: recordFilter },
        {
          $group: {
            _id: '$tenant_id',
            count: { $sum: 1 },
            sum_composite: { $sum: { $ifNull: ['$composite_score', 0] } }
          }
        }
      ]),
      OfficialLetter.aggregate([
        { $match: recordFilter },
        {
          $group: {
            _id: { tenant_id: '$tenant_id', letter_type: '$letter_type' },
            count: { $sum: 1 },
            sealed: { $sum: { $cond: ['$is_sealed', 1, 0] } }
          }
        }
      ]),
      AssessmentSubmission.countDocuments(recordFilter),
      InterviewSession.countDocuments(recordFilter),
      Notification.countDocuments(notifFilter)
    ]);

    const tenantsToReport = tenantId ? [tenantId] : KNOWN_TENANTS;
    const byTenant = tenantsToReport.reduce((acc, tid) => {
      acc[tid] = { openings: 0, candidates: 0, evaluations: 0, letters: 0 };
      return acc;
    }, {});

    const ensureTenantBucket = (tid) => {
      if (tid && !byTenant[tid]) byTenant[tid] = { openings: 0, candidates: 0, evaluations: 0, letters: 0 };
      return byTenant[tid];
    };

    const openingByStatus = createCountMap(VALID_OPENING_STATUSES);
    let totalOpenings = 0;
    let totalVacancies = 0;
    for (const row of openingStats) {
      const { tenant_id: tid, status } = row._id || {};
      totalOpenings += row.count;
      totalVacancies += row.vacancies || 0;
      if (status in openingByStatus) openingByStatus[status] += row.count;
      const bucket = ensureTenantBucket(tid);
      if (bucket) bucket.openings += row.count;
    }

    const candidateByStatus = createCountMap(VALID_CANDIDATE_STATUSES);
    let totalCandidates = 0;
    let totalAtsScore = 0;
    for (const row of candidateStats) {
      const { tenant_id: tid, status } = row._id || {};
      totalCandidates += row.count;
      totalAtsScore += row.sum_ats || 0;
      if (status in candidateByStatus) candidateByStatus[status] += row.count;
      const bucket = ensureTenantBucket(tid);
      if (bucket) bucket.candidates += row.count;
    }

    let totalEvaluations = 0;
    let totalCompositeScore = 0;
    for (const row of evaluationStats) {
      totalEvaluations += row.count;
      totalCompositeScore += row.sum_composite || 0;
      const bucket = ensureTenantBucket(row._id);
      if (bucket) bucket.evaluations += row.count;
    }

    const letterByType = createCountMap(VALID_LETTER_TYPES);
    let totalLetters = 0;
    let sealedLetters = 0;
    for (const row of letterStats) {
      const { tenant_id: tid, letter_type: letterType } = row._id || {};
      totalLetters += row.count;
      sealedLetters += row.sealed || 0;
      if (letterType in letterByType) letterByType[letterType] += row.count;
      const bucket = ensureTenantBucket(tid);
      if (bucket) bucket.letters += row.count;
    }

    const summaryPayload = {
      success: true,
      tenant_id: tenantId || 'all',
      data: {
        openings: { total: totalOpenings, ...openingByStatus, total_vacancies: totalVacancies, by_status: openingByStatus },
        candidates: {
          total: totalCandidates,
          ...candidateByStatus,
          average_ats_score: totalCandidates ? Number((totalAtsScore / totalCandidates).toFixed(2)) : 0,
          by_status: candidateByStatus
        },
        evaluations: {
          total: totalEvaluations,
          average_composite_score: totalEvaluations ? Number((totalCompositeScore / totalEvaluations).toFixed(2)) : 0
        },
        letters: { total: totalLetters, sealed: sealedLetters, ...letterByType, by_type: letterByType },
        assessments: { total: assessmentsCount },
        sessions: { total: sessionsCount },
        notifications: { unread: unreadNotificationsCount },
        by_tenant: byTenant
      }
    };
    if (summaryCacheKey) {
      responseCache.set(summaryCacheKey, summaryPayload, STAFF_SUMMARY_TTL_MS);
      res.setHeader('X-Cache', 'MISS');
    } else {
      res.setHeader('Cache-Control', 'private, no-store');
    }
    res.json(summaryPayload);
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

// Admin-only cleanup for synthetic QA test records (@qa-talentpulse.test / @qa-bp.test / JOB-QA- / CAND-QA-)
app.delete('/api/admin/qa-artifacts', authenticateToken, requireRole('admin'), async (req, res) => {
  try {
    const qaEmailRx = /@qa-(?:talentpulse|bp)\.test$/i;
    const qaIdRx = /^(?:JOB|CAND)-QA-/i;
    const qaCands = await Candidate.find({ $or: [{ candidate_id: qaIdRx }, { email: qaEmailRx }] }).select('candidate_id').lean();
    const qaJobs = await JobOpening.find({ opening_id: qaIdRx }).select('opening_id').lean();
    const candIds = qaCands.map((c) => c.candidate_id);
    const jobIds = qaJobs.map((j) => j.opening_id);
    const idPool = [...candIds, ...jobIds];

    const results = await Promise.all([
      JobOpening.deleteMany({ opening_id: qaIdRx }),
      Candidate.deleteMany({ $or: [{ candidate_id: qaIdRx }, { email: qaEmailRx }] }),
      Evaluation.deleteMany({ candidate_id: candIds.length ? trustedIn(candIds) : qaIdRx }),
      OfficialLetter.deleteMany({ candidate_id: candIds.length ? trustedIn(candIds) : qaIdRx }),
      AssessmentSubmission.deleteMany({ candidate_id: candIds.length ? trustedIn(candIds) : qaIdRx }),
      InterviewSession.deleteMany({ candidate_id: candIds.length ? trustedIn(candIds) : qaIdRx }),
      Notification.deleteMany({ candidate_id: candIds.length ? trustedIn(candIds) : qaIdRx }),
      User.deleteMany({ email: qaEmailRx }),
      AuditLog.deleteMany({ resource_id: idPool.length ? trustedIn(idPool) : qaIdRx })
    ]);
    const deletedCount = results.reduce((sum, r) => sum + (r.deletedCount || 0), 0);
    invalidateOpeningsAndSummary();
    res.json({ success: true, deletedCount });
  } catch (err) {
    sendSafeError(res, 500, err);
  }
});

// Production-Safe Global Error Handler (never leaks stack traces)
app.use((err, _req, res, _next) => {
  if (err?.message?.includes('CORS')) {
    return res.status(403).json({ error: 'Origin rejected by CORS security policy' });
  }
  return sendSafeError(res, err?.status || 500, err);
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`[Server] TalentPulse API listening on port ${PORT} (${IS_PROD ? 'production' : 'development'})`);
});
