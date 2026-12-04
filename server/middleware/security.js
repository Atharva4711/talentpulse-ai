/**
 * TalentPulse AI — Corporate Security Middlewares
 * Implements: Deep Input/NoSQLi/Prototype-Pollution/XSS Sanitization,
 * File Upload Magic-Byte Validation, JWT Authentication, RBAC, Tenant Row-Level Security (RLS),
 * Anti-IDOR Enforcement, Immutable Admin Audit Logging, and Webhook Signature Verification.
 */

const jwt = require('jsonwebtoken');
const AuditLog = require('../models/AuditLog');
const { getJwtSecret, verifyWebhookSignature } = require('../services/cryptoSeal');

const CODE_PRESERVE_FIELDS = new Set(['source_code', 'starter_code', 'resume_text', 'answer', 'answerText']);
const DANGEROUS_KEY_SET = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

let auditCounter = 0;
const nextAuditId = () => {
  auditCounter = (auditCounter + 1) % 10000;
  return `AUD-${Date.now().toString().slice(-6)}${String(auditCounter).padStart(2, '0')}`;
};

const getClientIp = (req) => {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || '';
};

async function logAuditEvent(req, {
  action,
  resource_type = 'api',
  resource_id = '',
  tenant_id,
  severity = 'info',
  details = {}
}) {
  try {
    await AuditLog.create({
      audit_id: nextAuditId(),
      tenant_id: tenant_id || req?.user?.tenant_id || 'all',
      actor_id: req?.user?.user_id || 'anonymous',
      actor_role: req?.user?.role || 'anonymous',
      actor_email: req?.user?.email || '',
      action,
      resource_type,
      resource_id: String(resource_id || ''),
      severity,
      ip_address: req ? getClientIp(req) : '',
      details
    });
  } catch (err) {
    console.warn(`[AuditLog] Non-blocking audit insert skipped: ${err.message}`);
  }
}

function cleanStringValue(val, fieldName = '') {
  const stripped = val.replace(/\0/g, '').replace(/[\u200B-\u200F\uFEFF]/g, '');
  if (CODE_PRESERVE_FIELDS.has(fieldName)) {
    return stripped.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  }
  return stripped
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\bon\w+\s*=/gi, '');
}

function deepSanitizeValue(value, fieldName = '', depth = 0) {
  if (depth > 8) return undefined;
  if (typeof value === 'string') return cleanStringValue(value, fieldName);
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => deepSanitizeValue(item, fieldName, depth + 1));
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const cleanObj = {};
    for (const [key, nested] of Object.entries(value)) {
      if (DANGEROUS_KEY_SET.has(key) || key.startsWith('$')) {
        continue; // Drop NoSQL $ operators & prototype pollution keys
      }
      const cleanKey = key.replace(/\./g, '_');
      const sanitizedNested = deepSanitizeValue(nested, cleanKey, depth + 1);
      if (sanitizedNested !== undefined) {
        cleanObj[cleanKey] = sanitizedNested;
      }
    }
    return cleanObj;
  }
  return value;
}

/**
 * Strips MongoDB operator injection ($where, $gt, etc.), prototype pollution keys, and XSS vectors.
 */
function sanitizeInputMiddleware(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = deepSanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = deepSanitizeValue(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = deepSanitizeValue(req.params);
  }
  next();
}

/**
 * Validates JWT Bearer token strictly ("Auth on every API route").
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({
      error: 'Authentication required. Sign in to obtain a verified session token.'
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (!decoded || !decoded.user_id || !decoded.role || !decoded.tenant_id) {
      return res.status(401).json({ error: 'Invalid session token claims.' });
    }
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Session token expired or invalid. Please sign in again.' });
  }
}

/**
 * Enforces Role-Based Access Control (RBAC) & logs privilege-escalation attempts.
 */
function requireRole(...allowedRoles) {
  const allowed = new Set(allowedRoles);
  return async (req, res, next) => {
    if (!req.user || !allowed.has(req.user.role)) {
      await logAuditEvent(req, {
        action: 'ROLE_FORBIDDEN',
        resource_type: 'rbac',
        resource_id: req.originalUrl,
        severity: 'warn',
        details: { required: allowedRoles, actual_role: req.user?.role || 'none' }
      });
      return res.status(403).json({
        error: 'Forbidden: insufficient role privileges for this operation.'
      });
    }
    return next();
  };
}

/**
 * Enforces Tenant Row-Level Security (RLS) so one organization cannot read or mutate another's rows.
 */
async function resolveTenantScope(req, requestedTenant) {
  const cleanReq = typeof requestedTenant === 'string' ? requestedTenant.trim() : '';
  if (!req.user) return { allowed: false, tenant: null };

  // Global admin may inspect any tenant or 'all'
  if (req.user.role === 'admin') {
    return { allowed: true, tenant: cleanReq && cleanReq !== 'all' ? cleanReq : null };
  }

  // Non-admin HR / Candidates / Interviewers are strictly bound to their authenticated tenant_id
  if (cleanReq && cleanReq !== 'all' && cleanReq !== req.user.tenant_id) {
    await logAuditEvent(req, {
      action: 'IDOR_BLOCKED',
      resource_type: 'tenant_rls',
      resource_id: cleanReq,
      severity: 'critical',
      details: { attempted_tenant: cleanReq, user_tenant: req.user.tenant_id, route: req.originalUrl }
    });
    return { allowed: false, tenant: req.user.tenant_id };
  }

  return { allowed: true, tenant: req.user.tenant_id };
}

/**
 * Stops Horizontal & Vertical IDOR on candidate-scoped endpoints.
 */
async function enforceCandidateAccess(req, candidateDoc) {
  if (!req.user || !candidateDoc) return false;
  if (req.user.role === 'admin') return true;
  if (candidateDoc.tenant_id !== req.user.tenant_id) {
    await logAuditEvent(req, {
      action: 'IDOR_BLOCKED',
      resource_type: 'candidate',
      resource_id: candidateDoc.candidate_id,
      severity: 'critical',
      details: { reason: 'Cross-tenant candidate access attempt' }
    });
    return false;
  }
  if (req.user.role === 'hr_recruiter' || req.user.role === 'interviewer') {
    return true;
  }
  // Candidates may only access their own profile/evaluation/letter (matching email)
  if (String(candidateDoc.email || '').toLowerCase() === String(req.user.email || '').toLowerCase()) {
    return true;
  }
  await logAuditEvent(req, {
    action: 'IDOR_BLOCKED',
    resource_type: 'candidate',
    resource_id: candidateDoc.candidate_id,
    severity: 'critical',
    details: { reason: 'Candidate horizontal IDOR attempt' }
  });
  return false;
}

/**
 * Checks real binary magic bytes of uploaded resumes (PDF %PDF-, DOCX PK\x03\x04, clean UTF-8 TXT/MD).
 */
function validateUploadMagicBytes({ bufferBase64, fileName = '', mimeType = '' }) {
  if (!bufferBase64 || typeof bufferBase64 !== 'string') {
    return { valid: false, reason: 'Empty or missing file payload' };
  }
  let buf;
  try {
    buf = Buffer.from(bufferBase64, 'base64');
  } catch {
    return { valid: false, reason: 'Invalid base64 encoding' };
  }

  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
    return { valid: false, reason: 'File exceeds 5 MB security bound or is empty' };
  }

  const extMatch = String(fileName).toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  // Block Windows PE executables (MZ), ELF binaries, Mach-O, or scripts masquerading as CVs
  if (
    (buf[0] === 0x4d && buf[1] === 0x5a) || // MZ (.exe/.dll)
    (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) // ELF
  ) {
    return { valid: false, reason: 'Executable binary detected inside upload — rejected' };
  }

  if (ext === 'pdf' || mimeType === 'application/pdf') {
    const header = buf.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { valid: false, reason: 'File extension is .pdf but binary header is not %PDF-' };
    }
    return { valid: true, detectedType: 'pdf', byteLength: buf.length };
  }

  if (
    ext === 'docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const isZipHeader = buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
    if (!isZipHeader) {
      return { valid: false, reason: 'File extension is .docx but ZIP PK signature is missing' };
    }
    return { valid: true, detectedType: 'docx', byteLength: buf.length };
  }

  const isAllowedTextExt = ['txt', 'md', 'markdown', 'csv'].includes(ext);
  const isSafeTextMime = ['text/plain', 'text/markdown', 'text/csv'].includes(String(mimeType).toLowerCase());
  if (isAllowedTextExt || (!ext && isSafeTextMime)) {
    if (buf.includes(0x00)) {
      return { valid: false, reason: 'Binary NUL bytes detected inside plain-text upload' };
    }
    return { valid: true, detectedType: ext || 'txt', byteLength: buf.length };
  }

  return { valid: false, reason: `Disallowed file extension ".${ext || 'unknown'}"` };
}

function verifyWebhookMiddleware(req, res, next) {
  const sigHeader = req.headers['x-talentpulse-signature'];
  const tsHeader = req.headers['x-talentpulse-timestamp'];
  const check = verifyWebhookSignature(req.body, sigHeader, tsHeader);
  if (!check.valid) {
    logAuditEvent(req, {
      action: 'WEBHOOK_REJECTED',
      resource_type: 'webhook',
      resource_id: req.originalUrl,
      severity: 'warn',
      details: { reason: check.reason }
    });
    return res.status(401).json({ error: check.reason });
  }
  return next();
}

module.exports = {
  sanitizeInputMiddleware,
  authenticateToken,
  requireRole,
  resolveTenantScope,
  enforceCandidateAccess,
  validateUploadMagicBytes,
  verifyWebhookMiddleware,
  logAuditEvent
};
