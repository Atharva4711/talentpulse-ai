/**
 * TalentPulse AI — Cryptographic Integrity Service
 * Provides HMAC-SHA256 tamper-proof Digital Seals for Official Letters & Reports,
 * Replay-safe Webhook Signatures (X-TalentPulse-Signature), and Stateless Anti-Bot Challenge Tokens.
 */

const crypto = require('crypto');

const EPHEMERAL_FALLBACK = crypto.randomBytes(32).toString('hex');
const usedChallengeNonces = new Map();

function pruneUsedNonces(nowMs) {
  if (usedChallengeNonces.size === 0) return;
  for (const [nonce, exp] of usedChallengeNonces.entries()) {
    if (exp <= nowMs) usedChallengeNonces.delete(nonce);
  }
  if (usedChallengeNonces.size > 5000) {
    const excess = usedChallengeNonces.size - 4000;
    let removed = 0;
    for (const key of usedChallengeNonces.keys()) {
      usedChallengeNonces.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

const getJwtSecret = () => process.env.JWT_SECRET || EPHEMERAL_FALLBACK;
const getSealSecret = () => process.env.SEAL_SECRET || process.env.JWT_SECRET || EPHEMERAL_FALLBACK;
const getWebhookSecret = () => process.env.WEBHOOK_SECRET || process.env.SEAL_SECRET || EPHEMERAL_FALLBACK;

function safeTimingEqualHex(a = '', b = '') {
  try {
    const bufA = Buffer.from(String(a), 'hex');
    const bufB = Buffer.from(String(b), 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function canonicalLetterPayload(letter = {}) {
  return JSON.stringify({
    letter_id: String(letter.letter_id || ''),
    candidate_id: String(letter.candidate_id || ''),
    tenant_id: String(letter.tenant_id || ''),
    letter_type: String(letter.letter_type || ''),
    candidate_name: String(letter.candidate_name || ''),
    designation: String(letter.designation || ''),
    department: String(letter.department || ''),
    compensation_details: String(letter.compensation_details || ''),
    joining_date: String(letter.joining_date || ''),
    is_sealed: Boolean(letter.is_sealed),
    issued_by: String(letter.issued_by || '')
  });
}

function signOfficialLetterPayload(letter) {
  const canonical = canonicalLetterPayload(letter);
  const seal_hash = crypto.createHash('sha256').update(canonical).digest('hex');
  const seal_signature = crypto
    .createHmac('sha256', getSealSecret())
    .update(seal_hash)
    .digest('hex');
  return {
    seal_hash,
    seal_signature,
    seal_algorithm: 'HMAC-SHA256-TPv1'
  };
}

function verifyOfficialLetterSeal(letter) {
  if (!letter || !letter.seal_hash || !letter.seal_signature) {
    return { verified: false, reason: 'Missing cryptographic seal metadata' };
  }
  const canonical = canonicalLetterPayload(letter);
  const expectedHash = crypto.createHash('sha256').update(canonical).digest('hex');
  if (!safeTimingEqualHex(expectedHash, letter.seal_hash)) {
    return { verified: false, reason: 'Document payload hash mismatch — tampering detected' };
  }
  const expectedSig = crypto
    .createHmac('sha256', getSealSecret())
    .update(expectedHash)
    .digest('hex');
  if (!safeTimingEqualHex(expectedSig, letter.seal_signature)) {
    return { verified: false, reason: 'Cryptographic signature verification failed' };
  }
  return {
    verified: true,
    algorithm: letter.seal_algorithm || 'HMAC-SHA256-TPv1',
    digest: expectedHash
  };
}

function signReportDigest(reportData) {
  const canonical = JSON.stringify({
    candidate_id: reportData?.candidate?.candidate_id || '',
    ats_score: Number(reportData?.candidate?.ats_score) || 0,
    overall_score: Number(reportData?.analytics?.overall_score) || 0,
    hire_signal: String(reportData?.analytics?.hire_signal || ''),
    evaluation_id: reportData?.evaluation?.evaluation_id || null,
    letter_id: reportData?.letter?.letter_id || null
  });
  const digest = crypto.createHash('sha256').update(canonical).digest('hex');
  const signature = crypto
    .createHmac('sha256', getSealSecret())
    .update(digest)
    .digest('hex');
  return { digest, signature, algorithm: 'HMAC-SHA256-TPv1' };
}

function signWebhookPayload(payload, timestampSec = Math.floor(Date.now() / 1000)) {
  const bodyStr = typeof payload === 'string' ? payload : JSON.stringify(payload || {});
  const signingInput = `${timestampSec}.${bodyStr}`;
  const sig = crypto
    .createHmac('sha256', getWebhookSecret())
    .update(signingInput)
    .digest('hex');
  return {
    timestamp: String(timestampSec),
    signature: `sha256=${sig}`
  };
}

function verifyWebhookSignature(payload, signatureHeader = '', timestampHeader = '') {
  const ts = Number(timestampHeader);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 300) {
    return { valid: false, reason: 'Webhook timestamp expired or missing (>300s drift)' };
  }
  const cleanHeader = String(signatureHeader || '').trim();
  if (!cleanHeader.startsWith('sha256=')) {
    return { valid: false, reason: 'Invalid X-TalentPulse-Signature prefix' };
  }
  const providedHex = cleanHeader.slice(7);
  const { signature } = signWebhookPayload(payload, ts);
  const expectedHex = signature.slice(7);
  if (!safeTimingEqualHex(providedHex, expectedHex)) {
    return { valid: false, reason: 'HMAC webhook signature mismatch' };
  }
  return { valid: true };
}

function issueHumanChallenge() {
  const a = 3 + crypto.randomInt(15);
  const b = 2 + crypto.randomInt(12);
  const expected = String(a + b);
  const exp = Date.now() + 10 * 60 * 1000;
  const nonce = crypto.randomBytes(8).toString('hex');
  const data = Buffer.from(JSON.stringify({ expected, exp, nonce })).toString('base64url');
  const sig = crypto.createHmac('sha256', getSealSecret()).update(data).digest('hex');
  return {
    question: `Security Verification: What is ${a} + ${b}?`,
    challengeToken: `${data}.${sig}`,
    expiresInSec: 600
  };
}

function verifyHumanChallenge({ challengeToken, challengeAnswer, honeypot = '' }) {
  if (honeypot && String(honeypot).trim().length > 0) {
    return { ok: false, reason: 'Automated bot trap triggered' };
  }
  const token = String(challengeToken || '').trim();
  const answer = String(challengeAnswer || '').trim();
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, reason: 'Missing or malformed human verification token' };
  }
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSealSecret()).update(data).digest('hex');
  if (!safeTimingEqualHex(sig, expectedSig)) {
    return { ok: false, reason: 'Invalid human verification signature' };
  }
  try {
    const decoded = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    const nowMs = Date.now();
    pruneUsedNonces(nowMs);
    if (!decoded.exp || nowMs > decoded.exp) {
      return { ok: false, reason: 'Human verification challenge expired — refresh and retry' };
    }
    if (!decoded.nonce || usedChallengeNonces.has(decoded.nonce)) {
      return { ok: false, reason: 'Human verification challenge already used — request a fresh challenge' };
    }
    if (answer !== String(decoded.expected)) {
      return { ok: false, reason: 'Incorrect verification answer' };
    }
    usedChallengeNonces.set(decoded.nonce, decoded.exp);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Corrupted challenge token' };
  }
}

module.exports = {
  getJwtSecret,
  getSealSecret,
  getWebhookSecret,
  signOfficialLetterPayload,
  verifyOfficialLetterSeal,
  signReportDigest,
  signWebhookPayload,
  verifyWebhookSignature,
  issueHumanChallenge,
  verifyHumanChallenge
};
