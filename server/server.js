/**
 * TalentPulse AI — Express MERN Backend Server & REST API Gateway
 * Managed by Backend Leads: Atharva Teli & Viraj
 */

const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const connectDB = require('./config/db');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '.env') });

// Connect to MongoDB Atlas
connectDB();

const app = express();

// Middlewares
app.use(cors());
app.use(express.json({ limit: '4mb' }));

// Models
const User = require('./models/User');
const JobOpening = require('./models/JobOpening');
const Candidate = require('./models/Candidate');
const Evaluation = require('./models/Evaluation');
const OfficialLetter = require('./models/OfficialLetter');
const AssessmentSubmission = require('./models/AssessmentSubmission');
const InterviewSession = require('./models/InterviewSession');
const Notification = require('./models/Notification');

// Shared domain constants & helpers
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

/**
 * Generates a monotonically increasing millisecond timestamp string so rapid
 * sequential requests within the same millisecond never collide on generated IDs.
 */
const nextUniqueTimestamp = () => {
  const now = Date.now();
  lastGeneratedTimestamp = now > lastGeneratedTimestamp ? now : lastGeneratedTimestamp + 1;
  return String(lastGeneratedTimestamp);
};

const trimString = (value) => (typeof value === 'string' ? value.trim() : '');

const stripImmutableFields = (source, extraKeys = []) => {
  const excluded = new Set(['_id', '__v', 'createdAt', 'updatedAt', ...extraKeys]);
  const sanitized = {};
  for (const [key, value] of Object.entries(source || {})) {
    if (!excluded.has(key)) {
      sanitized[key] = value;
    }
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
    update.$setOnInsert = {
      [idField]: `${prefix}-${nextUniqueTimestamp().slice(-digits)}`
    };
  }

  return update;
};

const createCountMap = (keys) => keys.reduce((acc, key) => ({ ...acc, [key]: 0 }), {});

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
  } catch (err) {
    console.warn(`[Notification] Non-blocking insert skipped: ${err.message}`);
  }
};

// -------------------------------------------------------------
// 1. HEALTH & DATABASE STATUS ROUTE
// -------------------------------------------------------------
app.get('/api/health', (req, res) => {
  const mongoose = require('mongoose');
  const stateMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };

  res.json({
    status: 'healthy',
    platform: 'TalentPulse AI MERN Gateway',
    leads: ['Atharva Teli', 'Viraj'],
    database: {
      status: stateMap[mongoose.connection.readyState],
      name: mongoose.connection.name,
      host: mongoose.connection.host,
      cluster: 'Cluster0 (Atlas Cloud)'
    },
    timestamp: new Date().toISOString()
  });
});

// -------------------------------------------------------------
// 2. AUTHENTICATION & USERS ROUTES
// -------------------------------------------------------------
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, role, tenant_id, phone } = req.body || {};
    const trimmedName = trimString(name);
    const normalizedEmail = trimString(email).toLowerCase();
    const trimmedTenant = trimString(tenant_id);

    if (!trimmedName || !normalizedEmail || !password || !trimmedTenant) {
      return res.status(400).json({
        error: 'Please provide name, email, password, and tenant_id'
      });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const userPayload = {
      user_id: `USR-${nextUniqueTimestamp()}`,
      name: trimmedName,
      email: normalizedEmail,
      password,
      tenant_id: trimmedTenant
    };

    const trimmedRole = trimString(role);
    if (trimmedRole) {
      userPayload.role = trimmedRole;
    }

    const trimmedPhone = trimString(phone);
    if (trimmedPhone) {
      userPayload.phone = trimmedPhone;
    }

    const user = await User.create(userPayload);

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
      token: `jwt_session_token_${user.user_id}_${Date.now()}`
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, tenant_id } = req.body || {};
    const normalizedEmail = trimString(email).toLowerCase();
    if (!normalizedEmail || !password) {
      return res.status(400).json({ error: 'Please provide email and password' });
    }

    const query = { email: normalizedEmail };
    if (tenant_id) query.tenant_id = tenant_id;

    const user = await User.findOne(query).select('+password');
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials or user not found' });
    }

    if (user.password !== password) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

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
      token: `jwt_session_token_${user.user_id}_${Date.now()}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 3. JOB OPENINGS CRUD ROUTES
// -------------------------------------------------------------
app.get('/api/openings', async (req, res) => {
  try {
    const { tenant_id, status } = req.query;
    const filter = {};
    if (tenant_id) filter.tenant_id = tenant_id;
    if (status) filter.status = status;

    const openings = await JobOpening.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, count: openings.length, data: openings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/openings', async (req, res) => {
  try {
    const payload = {
      ...req.body,
      opening_id: trimString(req.body?.opening_id) || `JOB-${nextUniqueTimestamp().slice(-5)}`
    };
    const opening = await JobOpening.create(payload);
    res.status(201).json({ success: true, data: opening });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/openings/:id', async (req, res) => {
  try {
    if (req.body?.status !== undefined && !VALID_OPENING_STATUSES.includes(req.body.status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${VALID_OPENING_STATUSES.join(', ')}`
      });
    }

    const updates = stripImmutableFields(req.body, ['opening_id']);
    const opening = await JobOpening.findOneAndUpdate(
      { opening_id: req.params.id },
      updates,
      { new: true, runValidators: true }
    );

    if (!opening) {
      return res.status(404).json({ error: 'Job opening not found' });
    }

    res.json({ success: true, data: opening });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 4. CANDIDATES & APPLICATIONS ROUTES
// -------------------------------------------------------------
app.get('/api/candidates', async (req, res) => {
  try {
    const { tenant_id, opening_id, status } = req.query;
    const filter = {};
    if (tenant_id) filter.tenant_id = tenant_id;
    if (opening_id) filter.opening_id = opening_id;
    if (status) filter.status = status;

    const candidates = await Candidate.find(filter).sort({ ats_score: -1 });
    res.json({ success: true, count: candidates.length, data: candidates });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/candidates', async (req, res) => {
  try {
    const ts = nextUniqueTimestamp();
    const payload = {
      ...req.body,
      candidate_id: trimString(req.body?.candidate_id) || `CAND-${ts.slice(-5)}`,
      interview_token: trimString(req.body?.interview_token) || `TP-${ts.slice(-4)}`
    };
    const candidate = await Candidate.create(payload);
    await recordNotification({
      tenant_id: candidate.tenant_id,
      target_role: 'hr_recruiter',
      candidate_id: candidate.candidate_id,
      title: 'New Candidate Application',
      message: `${candidate.full_name} applied for ${candidate.opening_id} (ATS ${candidate.ats_score}%)`,
      category: 'application'
    });
    res.status(201).json({ success: true, data: candidate });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/candidates/bulk', async (req, res) => {
  try {
    const items = Array.isArray(req.body?.candidates) ? req.body.candidates : [];
    if (items.length === 0) {
      return res.status(400).json({ error: 'candidates array must not be empty' });
    }

    const sortedByAts = [...items].sort((a, b) => (Number(b.ats_score) || 0) - (Number(a.ats_score) || 0));
    const total = sortedByAts.length;
    const prepared = sortedByAts.map((item, idx) => {
      const ts = nextUniqueTimestamp();
      const ats = Number(item.ats_score) || 0;
      const percentile = total > 1 ? Math.round(((total - idx) / total) * 100) : Math.min(99, Math.max(50, Math.round(ats)));
      const hireSignal = item.hire_signal || (ats >= 85 ? 'Strong Hire' : ats >= 70 ? 'Hire' : ats >= 50 ? 'Lean No' : 'No Hire');
      return {
        ...stripImmutableFields(item),
        candidate_id: trimString(item.candidate_id) || `CAND-${ts.slice(-5)}`,
        interview_token: trimString(item.interview_token) || `TP-${ts.slice(-4)}`,
        hire_signal: hireSignal,
        framework_scores: {
          google_xyz: item.framework_scores?.google_xyz ?? Math.round(ats),
          amazon_star: item.framework_scores?.amazon_star ?? Math.round(ats * 0.95),
          skill_matrix: item.framework_scores?.skill_matrix ?? Math.round(ats),
          format_rigor: item.framework_scores?.format_rigor ?? 85,
          percentile_rank: item.framework_scores?.percentile_rank ?? percentile
        }
      };
    });

    const created = await Candidate.insertMany(prepared);
    const firstTenant = created[0]?.tenant_id || 'all';
    await recordNotification({
      tenant_id: firstTenant,
      target_role: 'hr_recruiter',
      candidate_id: created[0]?.candidate_id || null,
      title: 'Batch CV Screening Completed',
      message: `Ranked & ingested ${created.length} candidates (Top: ${created[0]?.full_name} at ${created[0]?.ats_score}% ATS).`,
      category: 'application'
    });

    res.status(201).json({ success: true, count: created.length, data: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/reports/candidate/:candidateId', async (req, res) => {
  try {
    const cid = req.params.candidateId;
    const candidate = await Candidate.findOne({ candidate_id: cid });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    const [opening, evaluation, assessments, session, letter, cohort] = await Promise.all([
      JobOpening.findOne({ opening_id: candidate.opening_id }),
      Evaluation.findOne({ candidate_id: cid }),
      AssessmentSubmission.find({ candidate_id: cid }).sort({ createdAt: -1 }),
      InterviewSession.findOne({ candidate_id: cid }).sort({ createdAt: -1 }),
      OfficialLetter.findOne({ candidate_id: cid }),
      Candidate.find({ tenant_id: candidate.tenant_id }).select('candidate_id ats_score')
    ]);

    const cohortSize = cohort.length || 1;
    const belowOrEqual = cohort.filter((c) => (Number(c.ats_score) || 0) <= (Number(candidate.ats_score) || 0)).length;
    const atsPercentile = Math.round((belowOrEqual / cohortSize) * 100);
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

    res.json({
      success: true,
      data: {
        candidate,
        opening,
        evaluation,
        assessments,
        session,
        letter,
        analytics: {
          overall_score: overallScore,
          hire_signal: hireSignal,
          cohort_size: cohortSize,
          ats_percentile: atsPercentile,
          missing_skills: missingSkills,
          strengths,
          risks,
          recommended_probes: recommendedProbes
        }
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/candidates/:id/status', async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!status || !VALID_CANDIDATE_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${VALID_CANDIDATE_STATUSES.join(', ')}`
      });
    }

    const candidate = await Candidate.findOneAndUpdate(
      { candidate_id: req.params.id },
      { status },
      { new: true, runValidators: true }
    );
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    res.json({ success: true, data: candidate });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 5. EVALUATIONS & OFFICIAL LETTERS ROUTES
// -------------------------------------------------------------
app.get('/api/evaluations', async (req, res) => {
  try {
    const { tenant_id, candidate_id } = req.query;
    const filter = {};
    if (tenant_id) filter.tenant_id = tenant_id;
    if (candidate_id) filter.candidate_id = candidate_id;

    const evaluations = await Evaluation.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, count: evaluations.length, data: evaluations });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/evaluations/:candidateId', async (req, res) => {
  try {
    const evaluation = await Evaluation.findOne({ candidate_id: req.params.candidateId });
    if (!evaluation) return res.status(404).json({ error: 'Evaluation not found for this candidate' });
    res.json({ success: true, data: evaluation });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/evaluations', async (req, res) => {
  try {
    const candidateId = trimString(req.body?.candidate_id);
    if (!candidateId) {
      return res.status(400).json({ error: 'candidate_id is required' });
    }

    const compositeScore = Number(req.body?.composite_score) || 0;
    const integrityScore = req.body?.integrity_score !== undefined ? Number(req.body.integrity_score) : 100;
    const cutoffQualified = compositeScore >= 85 && integrityScore >= 80;

    const updateOp = buildUpsertUpdate(req.body, 'evaluation_id', 'EVAL', 5);
    updateOp.$set.candidate_id = candidateId;
    updateOp.$set.cutoff_qualified = cutoffQualified;

    const evaluation = await Evaluation.findOneAndUpdate(
      { candidate_id: candidateId },
      updateOp,
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    const existingCand = await Candidate.findOne({ candidate_id: candidateId });
    let autoShortlisted = false;
    let draftedLetter = null;

    if (existingCand) {
      if (cutoffQualified && !['hired', 'rejected'].includes(existingCand.status)) {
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
          const opening = await JobOpening.findOne({ opening_id: existingCand.opening_id });
          const isCollege = existingCand.tenant_id === 'govt_polytechnic';
          draftedLetter = await OfficialLetter.create({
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
          });

          await recordNotification({
            tenant_id: existingCand.tenant_id,
            target_role: 'hr_recruiter',
            candidate_id: candidateId,
            title: 'Cutoff Passed — Letter Pre-Drafted',
            message: `${existingCand.full_name} scored ${compositeScore}% and was auto-shortlisted with draft letter ${draftedLetter.letter_id}.`,
            category: 'letter'
          });
        }
      } else if (EVALUATION_ADVANCEABLE_STATUSES.includes(existingCand.status)) {
        await Candidate.findOneAndUpdate(
          { candidate_id: candidateId },
          { status: 'evaluated' },
          { new: true, runValidators: true }
        );
      }
    }

    await recordNotification({
      tenant_id: evaluation.tenant_id,
      target_role: 'hr_recruiter',
      candidate_id: candidateId,
      title: cutoffQualified ? 'AI Evaluation Passed Cutoff' : 'AI Evaluation Recorded',
      message: `Evaluation ${evaluation.evaluation_id} saved (${evaluation.composite_score}% composite, ${integrityScore}% integrity).`,
      category: 'evaluation'
    });

    res.status(201).json({
      success: true,
      data: evaluation,
      auto_action: {
        cutoff_qualified: cutoffQualified,
        auto_shortlisted: autoShortlisted,
        drafted_letter: draftedLetter
      }
    });
  } catch (err) {
    res.status(err.code === 11000 ? 409 : 400).json({ error: err.message });
  }
});

app.get('/api/letters', async (req, res) => {
  try {
    const { tenant_id, candidate_id } = req.query;
    const filter = {};
    if (tenant_id) filter.tenant_id = tenant_id;
    if (candidate_id) filter.candidate_id = candidate_id;

    const letters = await OfficialLetter.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, count: letters.length, data: letters });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/letters/:candidateId', async (req, res) => {
  try {
    const letter = await OfficialLetter.findOne({ candidate_id: req.params.candidateId });
    if (!letter) return res.status(404).json({ error: 'Official letter not found for this candidate' });
    res.json({ success: true, data: letter });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/letters', async (req, res) => {
  try {
    const candidateId = trimString(req.body?.candidate_id);
    if (!candidateId) {
      return res.status(400).json({ error: 'candidate_id is required' });
    }

    let targetCandidateStatus = 'hired';
    const rawCandidateStatus = req.body?.candidate_status;
    if (rawCandidateStatus === null || rawCandidateStatus === false) {
      targetCandidateStatus = null;
    } else if (rawCandidateStatus !== undefined) {
      const normalizedStatus = trimString(rawCandidateStatus);
      if (normalizedStatus) {
        if (!VALID_CANDIDATE_STATUSES.includes(normalizedStatus)) {
          return res.status(400).json({
            error: `Invalid candidate_status. Allowed values: ${VALID_CANDIDATE_STATUSES.join(', ')}`
          });
        }
        targetCandidateStatus = normalizedStatus;
      } else if (typeof rawCandidateStatus !== 'string') {
        return res.status(400).json({
          error: `Invalid candidate_status. Allowed values: ${VALID_CANDIDATE_STATUSES.join(', ')}`
        });
      }
    }

    const updateOp = buildUpsertUpdate(req.body, 'letter_id', 'LTR', 6, ['candidate_status']);
    updateOp.$set.candidate_id = candidateId;

    const letter = await OfficialLetter.findOneAndUpdate(
      { candidate_id: candidateId },
      updateOp,
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    if (targetCandidateStatus) {
      await Candidate.findOneAndUpdate(
        { candidate_id: candidateId },
        { status: targetCandidateStatus },
        { new: true, runValidators: true }
      );
    }

    await recordNotification({
      tenant_id: letter.tenant_id,
      target_role: 'candidate',
      candidate_id: candidateId,
      title: 'Official Letter Issued',
      message: `${letter.letter_type === 'appointment_order' ? 'Appointment Order' : 'Offer Letter'} (${letter.letter_id}) sealed for ${letter.candidate_name}`,
      category: 'letter'
    });

    res.status(201).json({ success: true, data: letter });
  } catch (err) {
    res.status(err.code === 11000 ? 409 : 400).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 6. ASSESSMENT SUBMISSIONS, INTERVIEW SESSIONS & NOTIFICATIONS
// -------------------------------------------------------------
app.get('/api/assessments', async (req, res) => {
  try {
    const { tenant_id, candidate_id } = req.query;
    const filter = {};
    if (tenant_id) filter.tenant_id = tenant_id;
    if (candidate_id) filter.candidate_id = candidate_id;

    const submissions = await AssessmentSubmission.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, count: submissions.length, data: submissions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/assessments', async (req, res) => {
  try {
    const payload = {
      ...stripImmutableFields(req.body),
      submission_id: trimString(req.body?.submission_id) || `SUB-${nextUniqueTimestamp().slice(-6)}`
    };
    const submission = await AssessmentSubmission.create(payload);
    await recordNotification({
      tenant_id: submission.tenant_id,
      target_role: 'hr_recruiter',
      candidate_id: submission.candidate_id,
      title: 'Coding Assessment Submitted',
      message: `${submission.challenge_title}: ${submission.tests_passed}/${submission.tests_total} tests passed (Integrity ${submission.integrity_score}%)`,
      category: 'assessment'
    });
    res.status(201).json({ success: true, data: submission });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/sessions', async (req, res) => {
  try {
    const { tenant_id, candidate_id, status } = req.query;
    const filter = {};
    if (tenant_id) filter.tenant_id = tenant_id;
    if (candidate_id) filter.candidate_id = candidate_id;
    if (status) filter.status = status;

    const sessions = await InterviewSession.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, count: sessions.length, data: sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  try {
    const payload = {
      ...stripImmutableFields(req.body),
      session_id: trimString(req.body?.session_id) || `SES-${nextUniqueTimestamp().slice(-6)}`
    };
    const session = await InterviewSession.create(payload);
    res.status(201).json({ success: true, data: session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id', async (req, res) => {
  try {
    const updates = stripImmutableFields(req.body, ['session_id']);
    const session = await InterviewSession.findOneAndUpdate(
      { session_id: req.params.id },
      updates,
      { new: true, runValidators: true }
    );
    if (!session) return res.status(404).json({ error: 'Interview session not found' });
    res.json({ success: true, data: session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/notifications', async (req, res) => {
  try {
    const { tenant_id, target_role, unread_only } = req.query;
    const filter = {};
    if (tenant_id && tenant_id !== 'all') {
      filter.tenant_id = { $in: [tenant_id, 'all'] };
    }
    if (target_role && target_role !== 'all') {
      filter.target_role = { $in: [target_role, 'all'] };
    }
    if (unread_only === 'true') {
      filter.is_read = false;
    }

    const notifications = await Notification.find(filter).sort({ createdAt: -1 }).limit(50);
    res.json({ success: true, count: notifications.length, data: notifications });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/notifications/:id/read', async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { notification_id: req.params.id },
      { is_read: true },
      { new: true }
    );
    if (!notification) return res.status(404).json({ error: 'Notification not found' });
    res.json({ success: true, data: notification });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/notifications/mark-all-read', async (req, res) => {
  try {
    const { tenant_id } = req.body || {};
    const filter = tenant_id && tenant_id !== 'all' ? { tenant_id: { $in: [tenant_id, 'all'] } } : {};
    const result = await Notification.updateMany({ ...filter, is_read: false }, { is_read: true });
    res.json({ success: true, modified: result.modifiedCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 7. DASHBOARD ANALYTICS & SUMMARY ROUTE
// -------------------------------------------------------------
app.get('/api/dashboard/summary', async (req, res) => {
  try {
    const tenantId = trimString(req.query.tenant_id);
    const filter = tenantId ? { tenant_id: tenantId } : {};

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
        { $match: filter },
        {
          $group: {
            _id: { tenant_id: '$tenant_id', status: '$status' },
            count: { $sum: 1 },
            vacancies: { $sum: { $ifNull: ['$vacancies', 0] } }
          }
        }
      ]),
      Candidate.aggregate([
        { $match: filter },
        {
          $group: {
            _id: { tenant_id: '$tenant_id', status: '$status' },
            count: { $sum: 1 },
            sum_ats: { $sum: { $ifNull: ['$ats_score', 0] } }
          }
        }
      ]),
      Evaluation.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$tenant_id',
            count: { $sum: 1 },
            sum_composite: { $sum: { $ifNull: ['$composite_score', 0] } }
          }
        }
      ]),
      OfficialLetter.aggregate([
        { $match: filter },
        {
          $group: {
            _id: { tenant_id: '$tenant_id', letter_type: '$letter_type' },
            count: { $sum: 1 },
            sealed: { $sum: { $cond: ['$is_sealed', 1, 0] } }
          }
        }
      ]),
      AssessmentSubmission.countDocuments(filter),
      InterviewSession.countDocuments(filter),
      Notification.countDocuments({
        ...(tenantId ? { tenant_id: { $in: [tenantId, 'all'] } } : {}),
        is_read: false
      })
    ]);

    const tenantsToReport = tenantId ? [tenantId] : KNOWN_TENANTS;
    const byTenant = tenantsToReport.reduce((acc, tid) => {
      acc[tid] = { openings: 0, candidates: 0, evaluations: 0, letters: 0 };
      return acc;
    }, {});

    const ensureTenantBucket = (tid) => {
      if (tid && !byTenant[tid]) {
        byTenant[tid] = { openings: 0, candidates: 0, evaluations: 0, letters: 0 };
      }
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

    res.json({
      success: true,
      tenant_id: tenantId || 'all',
      data: {
        openings: {
          total: totalOpenings,
          ...openingByStatus,
          total_vacancies: totalVacancies,
          by_status: openingByStatus
        },
        candidates: {
          total: totalCandidates,
          ...candidateByStatus,
          average_ats_score: totalCandidates ? Number((totalAtsScore / totalCandidates).toFixed(2)) : 0,
          by_status: candidateByStatus
        },
        evaluations: {
          total: totalEvaluations,
          average_composite_score: totalEvaluations
            ? Number((totalCompositeScore / totalEvaluations).toFixed(2))
            : 0
        },
        letters: {
          total: totalLetters,
          sealed: sealedLetters,
          ...letterByType,
          by_type: letterByType
        },
        assessments: { total: assessmentsCount },
        sessions: { total: sessionsCount },
        notifications: { unread: unreadNotificationsCount },
        by_tenant: byTenant
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 [Server] TalentPulse AI MERN Server running on port ${PORT}`);
});
