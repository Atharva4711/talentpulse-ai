/**
 * Interview evaluation and adaptive question selector.
 * Scores responses using local STAR structure, vocabulary depth, and role baseline alignment.
 */

import { INTERVIEW_PROMPTS } from '../data/fallbackData.js';

const MAX_ANSWER_CHARS = 8000;

const TECHNICAL_VOCAB = [
  'index',
  'indexing',
  'b-tree',
  'latency',
  'throughput',
  'complexity',
  'async',
  'promise',
  'state',
  'database',
  'schema',
  'cache',
  'caching',
  'redis',
  'docker',
  'kubernetes',
  'helm',
  'terraform',
  'webrtc',
  'websocket',
  'socket',
  'api',
  'rest',
  'graphql',
  'grpc',
  'auth',
  'jwt',
  'oauth',
  'rbac',
  'cors',
  'xss',
  'hmac',
  'scrypt',
  'bcrypt',
  'encryption',
  'tls',
  'sanitize',
  'rate limit',
  'scale',
  'scalability',
  'concurrency',
  'deadlock',
  'acid',
  'normalization',
  'partition',
  'sharding',
  'tcp',
  'http',
  'react',
  'typescript',
  'node',
  'express',
  'mongodb',
  'postgresql',
  'sql',
  'mysql',
  'python',
  'pytorch',
  'tensorflow',
  'scikit-learn',
  'pandas',
  'rag',
  'llm',
  'linux',
  'ci/cd',
  'pipeline',
  'prometheus',
  'grafana',
  'kafka',
  'query',
  'algorithm',
  'data structures',
  'stack',
  'queue',
  'graph',
  'idempotent',
  'memoization',
  'throttle',
  'debounce',
  'rollback',
  'probe',
  'cluster',
  'microservices',
  'curriculum',
  'syllabus',
  'pedagogy',
  'bloom',
  'rubric',
  'assessment',
  'laboratory',
  'diploma',
  'accreditation',
  'nba',
  'naac',
  'mentoring',
  'viva',
  'kernel',
  'semaphore',
  'mutex',
  'virtual memory',
  'paging',
  'systemd',
  'bios',
  'post',
  'motherboard',
  'diagnostics',
  'subnet',
  'dhcp',
  'vlan',
  'owasp',
  'csp',
  'csrf',
  'idempotency'
];

const REASONING_TERMS = [
  'because',
  'tradeoff',
  'trade-off',
  'instead',
  'however',
  'therefore',
  'bottleneck',
  'edge case',
  'fallback',
  'verify',
  'measure',
  'benchmark',
  'root cause',
  'prevent',
  'isolate',
  'baseline',
  'mitigate',
  'monitor'
];

const ANSWER_INJECTION_REGEX =
  /\b(ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?|system\s+override|you\s+are\s+now|disregard\s+(?:the\s+)?rubric|hire\s+immediately|set\s+[a-z]*score\s*[=:]\s*100)\b|<\|im_start\|>|<\/system>/i;

const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\uFEFF]/g;

function escapeTermRegex(term) {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const COMPILED_TECH_PATTERNS = TECHNICAL_VOCAB.map((term) => ({
  term,
  regex: new RegExp(`(?:^|[^a-z0-9])${escapeTermRegex(term)}(?:$|[^a-z0-9])`, 'i')
}));

const COMPILED_REASONING_PATTERNS = REASONING_TERMS.map((term) => ({
  term,
  regex: new RegExp(`(?:^|[^a-z0-9])${escapeTermRegex(term)}(?:$|[^a-z0-9])`, 'i')
}));

const STOPWORDS = new Set([
  'about',
  'after',
  'could',
  'describe',
  'explain',
  'from',
  'have',
  'how',
  'into',
  'more',
  'tell',
  'that',
  'their',
  'there',
  'these',
  'they',
  'this',
  'time',
  'using',
  'what',
  'when',
  'where',
  'which',
  'while',
  'with',
  'would',
  'your'
]);

const FILLER_REGEX = /\b(um+|uh+|like|basically|actually|you know|sort of|kind of)\b/gi;

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function roundOne(value) {
  const num = Number(value) || 0;
  return Math.round((num + (num >= 0 ? 1e-9 : -1e-9)) * 10) / 10;
}

/**
 * Computes the canonical multimodal interview score aligned 1:1 with server proprietaryEngine.js.
 */
export function computeMultimodalComposite({
  technicalScore = 0,
  communicationScore = 0,
  problemSolvingScore = 0,
  confidenceScore = null,
  gestureScore = null,
  proctoringFlags = {},
  promptInjectionDetected = false,
}) {
  const tech = clamp(Number(technicalScore) || 0);
  const comm = clamp(Number(communicationScore) || 0);
  const prob = clamp(Number(problemSolvingScore) || 0);

  const tabSwitches = Number(proctoringFlags?.tab_switches || 0);
  const gazeDeviations = Number(proctoringFlags?.gaze_deviations || 0);
  const multiFaces = Number(proctoringFlags?.multiple_faces_detected || 0);
  const copyAttempts = Number(proctoringFlags?.copy_paste_attempts || 0);
  const fullscreenExits = Number(proctoringFlags?.fullscreen_exits || 0);
  const totalFlags = tabSwitches + gazeDeviations + multiFaces * 2 + copyAttempts + fullscreenExits;
  const proctorPenalty = Math.min(24, totalFlags * 3);

  let raw;
  if (
    confidenceScore !== null &&
    confidenceScore !== undefined &&
    gestureScore !== null &&
    gestureScore !== undefined &&
    Number.isFinite(Number(confidenceScore)) &&
    Number.isFinite(Number(gestureScore))
  ) {
    const conf = clamp(Number(confidenceScore));
    const gest = clamp(Number(gestureScore));
    raw = tech * 0.35 + prob * 0.25 + comm * 0.2 + conf * 0.1 + gest * 0.1 - proctorPenalty;
  } else {
    raw = tech * 0.4 + comm * 0.3 + prob * 0.3 - proctorPenalty;
  }

  const rounded = roundOne(clamp(raw));
  return clamp(promptInjectionDetected ? Math.min(35, rounded) : rounded);
}

function extractQuestionKeywords(question) {
  if (typeof question !== 'string') return [];
  return Array.from(
    new Set(
      question
        .toLowerCase()
        .replace(/[^a-z0-9/+\s-]/g, ' ')
        .split(/\s+/)
        .filter((token) => token.length >= 4 && !STOPWORDS.has(token))
    )
  );
}

function inferRoleTags(roleTitle = '') {
  const lower = String(roleTitle).toLowerCase();
  if (lower.includes('lecturer') || lower.includes('faculty') || lower.includes('polytechnic') || lower.includes('teacher')) {
    return ['lecturer', 'general'];
  }
  if (lower.includes('devops') || lower.includes('cloud') || lower.includes('sre') || lower.includes('infrastructure')) {
    return ['devops', 'fullstack', 'general'];
  }
  if (lower.includes('mern') || lower.includes('full-stack') || lower.includes('fullstack') || lower.includes('erp') || lower.includes('developer') || lower.includes('engineer')) {
    return ['fullstack', 'general'];
  }
  return ['fullstack', 'lecturer', 'devops', 'general'];
}

function normalizeAskedPrompt(entry) {
  if (typeof entry === 'string') return entry.trim().toLowerCase();
  if (entry && typeof entry === 'object') {
    return String(entry.question || entry.prompt || '').trim().toLowerCase();
  }
  return '';
}

/**
 * Selects the next non-repeating, role-aware interview question from `INTERVIEW_PROMPTS`.
 * Safe to invoke synchronously or with `await`.
 *
 * @param {Array<string | { question?: string, prompt?: string }>} history
 * @param {string} roleTitle
 * @returns {string}
 */
export const INTERVIEW_STAGES = [
  { step: 1, key: 'intro', label: 'Intro & Role Fit', focus: 'Motivation, background & role readiness' },
  { step: 2, key: 'technical', label: 'Role Technical Depth', focus: 'Stack architecture, core skills & optimization' },
  { step: 3, key: 'behavioral', label: 'STAR Behavioral', focus: 'Situation, Task, Action & Measurable Result' },
  { step: 4, key: 'followup', label: 'Adaptive Follow-Up', focus: 'Edge cases, integrity & failure handling' },
];

export const SUBJECT_CATALOG = [
  'Database Management (DBMS)',
  'Data Structures & Algorithms',
  'System Design & Scaling',
  'React & Frontend Architecture',
  'Node.js & REST/Security',
  'Operating Systems & Linux',
  'Computer Networks & VLANs',
  'Python & Machine Learning',
  'Cloud, Docker & Kubernetes',
  'Pedagogy & Outcome-Based Education',
  'Cybersecurity & OWASP',
  'Hardware & Lab Diagnostics'
];

const SUBJECT_BASELINE_TEMPLATES = {
  'database': {
    question: 'Explain database normalization (1NF-3NF), composite indexing trade-offs, and how you diagnose a slow query plan in production.',
    model_answer: 'Eliminate repeating groups (1NF), partial key dependencies (2NF), and transitive dependencies (3NF); inspect EXPLAIN/ANALYZE execution plans; add selective B-tree composite indexes while guarding write amplification.',
    must_hit_concepts: ['normalization', '3nf', 'index', 'explain', 'query'],
    red_flag_pitfalls: ['never use indexes', 'ignore foreign keys']
  },
  'data structures': {
    question: 'Compare time/space trade-offs of Hash Maps vs. Balanced Trees/Heaps and walk through a real scheduling or caching problem you solved.',
    model_answer: 'Clarify O(1) amortized lookup in hash tables vs O(log n) sorted range queries in balanced trees or priority extraction in heaps; handle collisions and worst-case latency cleanly.',
    must_hit_concepts: ['complexity', 'hash', 'tree', 'latency', 'tradeoff'],
    red_flag_pitfalls: ['always sort everything linearly']
  },
  'system design': {
    question: 'How would you architect a high-throughput multi-tenant API to survive 10x traffic spikes with tenant isolation and sub-150ms p99 latency?',
    model_answer: 'Use stateless horizontally scaled API workers behind load balancers, tenant-scoped Redis write-through caching, connection pooling, indexed compound tenant keys, and rate limiting.',
    must_hit_concepts: ['redis', 'tenant', 'rate limit', 'cache', 'index'],
    red_flag_pitfalls: ['shared cache key across tenants']
  },
  'react': {
    question: 'How do you prevent unnecessary re-renders, stale closures, and state synchronization bugs in complex data-heavy React dashboards?',
    model_answer: 'Isolate frequently updating state (refs vs. React state), use memo/useMemo deliberately where profiling confirms cost, stabilize effect dependencies, and abort stale fetches.',
    must_hit_concepts: ['state', 'effect', 'memo', 'render', 'cleanup'],
    red_flag_pitfalls: ['disable strict mode to hide bugs']
  },
  'node': {
    question: 'In Node.js & Express APIs, how do you prevent event-loop blocking, NoSQL operator injection, IDOR bugs, and unhandled async failures?',
    model_answer: 'Offload CPU-heavy loops cleanly, enforce JWT + RBAC + object-level tenant RLS checks, strip $ operators/enable sanitizeFilter, and validate upload magic bytes server-side.',
    must_hit_concepts: ['jwt', 'rbac', 'idor', 'sanitize', 'event loop'],
    red_flag_pitfalls: ['trust client role field']
  },
  'pedagogy': {
    question: 'Describe how you design Outcome-Based Education (OBE) laboratory rubrics and viva checkpoints so weaker diploma/undergrad cohorts catch up.',
    model_answer: 'Map course outcomes to measurable practical rubrics, run weekly diagnostic coding/SQL viva checkpoints, track cohort pass deltas quantitatively, and run targeted remedial mentoring.',
    must_hit_concepts: ['outcome', 'rubric', 'viva', 'laboratory', 'mentoring'],
    red_flag_pitfalls: ['memorization only without practicals']
  },
  'network': {
    question: 'A 40-workstation lab or office subnet drops external connectivity. Walk through your layer-by-layer network and DHCP/DNS diagnostic sequence.',
    model_answer: 'Inspect physical switch link LEDs (L1), verify VLAN trunking & MAC tables (L2), check IP/DHCP gateway routing (L3), and validate DNS lookup & firewall rules cleanly.',
    must_hit_concepts: ['vlan', 'dhcp', 'dns', 'switch', 'gateway'],
    red_flag_pitfalls: ['wipe operating system immediately']
  },
  'operating': {
    question: 'Explain process vs. thread scheduling, virtual memory paging, and how you diagnose deadlocks or high I/O wait on production Linux hosts.',
    model_answer: 'Distinguish isolated process address spaces vs shared-memory threads, explain page-fault thrashing & mutex lock ordering for deadlock prevention, and inspect iostat/vmstat/ss telemetry.',
    must_hit_concepts: ['process', 'thread', 'deadlock', 'virtual memory', 'mutex'],
    red_flag_pitfalls: ['reboot production server without diagnostics']
  },
  'hardware': {
    question: 'Walk through your structured lab hardware troubleshooting workflow when multiple engineering workstations fail POST or exhibit intermittent RAM/storage faults.',
    model_answer: 'Isolate PSU rails & beep/POST diagnostic codes, reseat ECC/DDR modules and test with MemTest86, inspect SMART NVMe health and thermal throttling, and log standardized ticket remediation.',
    must_hit_concepts: ['post', 'ram', 'bios', 'diagnostics', 'thermal'],
    red_flag_pitfalls: ['swap components blindly without ESD grounding']
  },
  'cloud': {
    question: 'How do you implement zero-downtime canary deployments, non-root container hardening, and pod autoscaling across Docker/Kubernetes?',
    model_answer: 'Use minimal multi-stage non-root images, readiness/liveness probes, PodDisruptionBudgets, HPA resource targets, and automated metric-based rollbacks.',
    must_hit_concepts: ['non-root', 'readiness', 'canary', 'rollback', 'autoscale'],
    red_flag_pitfalls: ['run container as root user']
  },
  'python': {
    question: 'How do you structure clean reproducible Python/ML data pipelines while preventing data leakage and handling skewed production inputs?',
    model_answer: 'Enforce strict train/validation split isolation before scaling/encoding, track precision/recall & F1 under class imbalance, profile vectorized Pandas/NumPy paths, and validate schemas.',
    must_hit_concepts: ['leakage', 'validation', 'pipeline', 'metric', 'schema'],
    red_flag_pitfalls: ['fit scaler before train-test split']
  },
  'security': {
    question: 'Explain your defense-in-depth blueprint against IDOR, CSRF/XSS, prompt injection, and disguised malware uploads in enterprise web portals.',
    model_answer: 'Enforce object-level ownership on every resource, Helmet CSP + strict CORS origins, HTTP-only/signed tokens, binary magic-byte header inspection (%PDF-/PK), and input operator stripping.',
    must_hit_concepts: ['idor', 'cors', 'magic', 'xss', 'rbac'],
    red_flag_pitfalls: ['rely purely on file extension string']
  }
};

function pickTemplateForSubject(subjectName = '') {
  const lower = String(subjectName).toLowerCase();
  const matchedKey = Object.keys(SUBJECT_BASELINE_TEMPLATES).find((key) => lower.includes(key));
  return matchedKey ? SUBJECT_BASELINE_TEMPLATES[matchedKey] : null;
}

/**
 * Generates an editable Stage 1-4 Role Interview Blueprint + Question/Model-Answer Bank
 * tailored to the organization's criteria, selected subjects, skills, and difficulty level.
 */
export function generateBlueprintDraft({
  title = 'Engineering Candidate',
  department = 'Engineering',
  required_skills = [],
  subjects = [],
  difficulty_level = 'intermediate',
  source_mode = 'hybrid',
  strictness = 'balanced',
  pass_cutoff_pct = 85,
  min_integrity_pct = 80,
} = {}) {
  const cleanSkills = Array.isArray(required_skills) && required_skills.length > 0
    ? required_skills.map((s) => String(s).trim()).filter(Boolean)
    : ['System Architecture', 'Database Design', 'Problem Solving'];

  const resolvedSubjects = Array.isArray(subjects) && subjects.length > 0
    ? subjects.map((s) => ({
        name: typeof s === 'string' ? s.trim() : String(s?.name || '').trim(),
        weight: typeof s === 'object' && Number(s?.weight) > 0 ? Math.round(Number(s.weight)) : 25,
      })).filter((s) => s.name)
    : cleanSkills.slice(0, 4).map((sk, idx) => ({
        name: sk,
        weight: idx === 0 ? 35 : idx === 1 ? 30 : idx === 2 ? 20 : 15,
      }));

  const primarySubject = resolvedSubjects[0]?.name || cleanSkills[0] || 'Core Engineering';
  const secondarySubject = resolvedSubjects[1]?.name || cleanSkills[1] || primarySubject;
  const tplPrimary = pickTemplateForSubject(primarySubject) || pickTemplateForSubject(cleanSkills[0]);
  const tplSecondary = pickTemplateForSubject(secondarySubject);

  const diffHint =
    difficulty_level === 'foundation'
      ? 'Focus clearly on fundamentals, step-by-step reasoning, and practical clarity.'
      : difficulty_level === 'senior_hard'
        ? 'Expect production failure trade-offs, quantitative concurrency SLAs, and security invariants.'
        : difficulty_level === 'adaptive_ladder'
          ? 'Start with core concepts and escalate dynamically into production edge-cases.'
          : 'Balance solid practical implementation details with measurable engineering outcomes.';

  const bank = [
    {
      question_id: `Q-${Date.now().toString().slice(-4)}-1`,
      stage: 1,
      subject: resolvedSubjects[0]?.name || 'Role Readiness',
      difficulty: difficulty_level === 'senior_hard' ? 'intermediate' : 'foundation',
      question: `Stage 1 (Intro & Role Fit): Briefly walk us through your strongest project for ${title} (${department}) and explain how your background matches ${cleanSkills.slice(0, 3).join(', ')}.`,
      model_answer: `Candidate clearly outlines a real project relevant to ${title}, personal architectural/teaching responsibilities, use of ${cleanSkills.slice(0, 3).join(', ')}, and concrete verified outcomes. ${diffHint}`,
      must_hit_concepts: [...cleanSkills.slice(0, 3).map((s) => s.toLowerCase()), 'outcome', 'responsibility'],
      red_flag_pitfalls: ['vague team credit without personal role'],
      weight: 20,
    },
    {
      question_id: `Q-${Date.now().toString().slice(-4)}-2`,
      stage: 2,
      subject: primarySubject,
      difficulty: difficulty_level,
      question: tplPrimary
        ? `[${primarySubject} · ${difficulty_level.replace('_', ' ')}] ${tplPrimary.question}`
        : `Stage 2 (Technical Depth · ${primarySubject}): Walk through how you design, optimize, and troubleshoot ${primarySubject} for ${title}.`,
      model_answer: tplPrimary
        ? `${tplPrimary.model_answer} ${diffHint}`
        : `Demonstrates deep mastery of ${primarySubject}, bottleneck diagnostics, data integrity/security safeguards, and quantifiable throughput improvements.`,
      must_hit_concepts: tplPrimary
        ? tplPrimary.must_hit_concepts
        : [...cleanSkills.slice(0, 2).map((s) => s.toLowerCase()), 'bottleneck', 'validation', 'latency'],
      red_flag_pitfalls: tplPrimary ? tplPrimary.red_flag_pitfalls : ['no failure handling'],
      weight: 35,
    },
    {
      question_id: `Q-${Date.now().toString().slice(-4)}-3`,
      stage: 3,
      subject: secondarySubject,
      difficulty: difficulty_level,
      question: `Stage 3 (STAR Behavioral · ${secondarySubject}): Tell us about a demanding bug, deadline, or stakeholder challenge involving ${secondarySubject}. Structure your Situation, Task, Action, and measurable Result.`,
      model_answer: `Structured STAR narrative naming initial Situation/context, specific Task constraint, hands-on engineering or pedagogical Actions executed personally, and measurable Result (latency drop, pass-rate boost, zero-downtime rollout).`,
      must_hit_concepts: ['situation', 'action', 'metric', secondarySubject.split(/\s+/)[0].toLowerCase()],
      red_flag_pitfalls: ['no measurable outcome', 'blamed others entirely'],
      weight: 25,
    },
    {
      question_id: `Q-${Date.now().toString().slice(-4)}-4`,
      stage: 4,
      subject: resolvedSubjects[2]?.name || secondarySubject,
      difficulty: difficulty_level === 'foundation' ? 'intermediate' : 'senior_hard',
      question: tplSecondary
        ? `Stage 4 (Adaptive Deep-Dive · ${secondarySubject}): ${tplSecondary.question}`
        : `Stage 4 (Adaptive Edge Case): Under 10x concurrent load or an adversarial security/cheating event in ${primarySubject}, how do you contain risk without data corruption?`,
      model_answer: tplSecondary
        ? tplSecondary.model_answer
        : `Articulates explicit defense-in-depth invariants: atomic idempotency, rate limits/circuit breakers, structured observability, and graceful degradation.`,
      must_hit_concepts: tplSecondary
        ? tplSecondary.must_hit_concepts
        : ['concurrency', 'idempotent', 'security', 'recovery'],
      red_flag_pitfalls: tplSecondary ? tplSecondary.red_flag_pitfalls : ['disable checks under load'],
      weight: 20,
    },
  ];

  return {
    difficulty_level,
    source_mode,
    strictness,
    pass_cutoff_pct: Number(pass_cutoff_pct) || 85,
    min_integrity_pct: Number(min_integrity_pct) || 80,
    subjects: resolvedSubjects,
    question_bank: bank,
  };
}

/**
 * Selects the best adaptive question metadata (ID, prompt, subject, difficulty) respecting
 * HR/Institution role blueprints, source mode, and any missed baseline concepts for Stage 4 follow-up.
 */
export function selectAdaptiveQuestionMeta({
  stage = 1,
  job = null,
  lastAnswer = '',
  history = [],
  missedConcepts = [],
} = {}) {
  const title = job?.title || 'this engineering role';
  const blueprint = job?.interview_blueprint || {};
  const sourceMode = blueprint.source_mode || 'hybrid';
  const difficulty = blueprint.difficulty_level || 'intermediate';
  const subjects = Array.isArray(blueprint.subjects) ? blueprint.subjects : [];
  const bank = Array.isArray(blueprint.question_bank) ? blueprint.question_bank : [];
  const askedSet = new Set(
    (Array.isArray(history) ? history : []).map(normalizeAskedPrompt).filter(Boolean)
  );

  // Stage 4 Adaptive Baseline Probe if candidate missed explicit model-answer concepts earlier
  if (stage === 4 && Array.isArray(missedConcepts) && missedConcepts.length > 0 && sourceMode !== 'custom_bank') {
    const cleanMissed = missedConcepts.slice(0, 3).join(', ');
    return {
      question_id: '',
      stage: 4,
      subject: subjects[0]?.name || 'Adaptive Probe',
      difficulty,
      question: `Stage 4 (Adaptive Concept Probe): In your earlier answers for ${title}, we noticed key baseline areas (${cleanMissed}) weren't covered in detail. How would you integrate or handle those in production?`,
    };
  }

  // Prefer HR/Institution custom/seeded Question Bank item matching current stage when enabled
  if (sourceMode !== 'auto' && bank.length > 0) {
    const stageCandidate = bank.find(
      (q) => Number(q.stage) === Number(stage) && !askedSet.has(normalizeAskedPrompt(q.question))
    );
    const anyUnasked = stageCandidate || bank.find((q) => !askedSet.has(normalizeAskedPrompt(q.question)));
    if (anyUnasked) {
      return {
        question_id: anyUnasked.question_id || '',
        stage: anyUnasked.stage || stage,
        subject: anyUnasked.subject || subjects[0]?.name || 'Role Criteria',
        difficulty: anyUnasked.difficulty || difficulty,
        question: anyUnasked.question,
      };
    }
  }

  const subjectHint = subjects.length > 0
    ? subjects.map((s) => s.name).slice(0, 3).join(', ')
    : (Array.isArray(job?.required_skills) && job.required_skills.length > 0
        ? job.required_skills.slice(0, 3).join(', ')
        : 'React, Node.js, and Databases');

  const diffTag = difficulty === 'senior_hard'
    ? ' at senior production scale'
    : difficulty === 'foundation'
      ? ' starting from fundamentals'
      : '';

  if (stage === 1) {
    return {
      question_id: '',
      stage: 1,
      subject: subjects[0]?.name || 'Intro & Fit',
      difficulty,
      question: `Welcome to TalentPulse AI HR! Stage 1 (Intro & Fit): Briefly introduce your strongest hands-on project and explain why you're a strong fit for ${title} focusing on ${subjectHint}${diffTag}.`,
    };
  }
  if (stage === 2) {
    return {
      question_id: '',
      stage: 2,
      subject: subjects[0]?.name || 'Technical Depth',
      difficulty,
      question: `Stage 2 (Technical Depth · ${difficulty.replace('_', ' ')}): Focusing on ${subjectHint} for ${title}, walk me through how you diagnose and resolve a critical performance bottleneck or architecture defect end-to-end.`,
    };
  }
  if (stage === 3) {
    return {
      question_id: '',
      stage: 3,
      subject: subjects[1]?.name || 'STAR Behavioral',
      difficulty,
      question: getNextInterviewQuestion(history, title),
    };
  }

  const techMentioned = TECHNICAL_VOCAB.find((term) => String(lastAnswer).toLowerCase().includes(term));
  if (techMentioned) {
    return {
      question_id: '',
      stage: 4,
      subject: 'Adaptive Follow-Up',
      difficulty,
      question: `Stage 4 (Adaptive Follow-Up): Earlier you mentioned "${techMentioned}". What happens under 10x concurrent load or partial network failure${diffTag}, and how would you recover without data loss?`,
    };
  }
  return {
    question_id: '',
    stage: 4,
    subject: 'Adaptive Follow-Up',
    difficulty,
    question: 'Stage 4 (Adaptive Follow-Up): Looking back at your previous answers, what single technical tradeoff or edge case would you redesign first for production scale and security?',
  };
}

export function buildAdaptiveQuestion(params = {}) {
  return selectAdaptiveQuestionMeta(params).question;
}
export function getNextInterviewQuestion(history = [], roleTitle = '') {
  const askedSet = new Set(
    (Array.isArray(history) ? history : []).map(normalizeAskedPrompt).filter(Boolean)
  );
  const preferredTags = inferRoleTags(roleTitle);

  const ranked = [...INTERVIEW_PROMPTS].sort((a, b) => {
    const idxA = preferredTags.indexOf(a.roleTag);
    const idxB = preferredTags.indexOf(b.roleTag);
    const rankA = idxA === -1 ? 99 : idxA;
    const rankB = idxB === -1 ? 99 : idxB;
    return rankA - rankB;
  });

  const nextUnasked = ranked.find(
    (item) => !askedSet.has(item.prompt.trim().toLowerCase())
  );

  if (nextUnasked) {
    return nextUnasked.prompt;
  }

  return 'Looking back at the architecture or project you described, what single bottleneck or failure mode would you harden first if traffic grew 10x tomorrow?';
}

function buildLocalEvaluation({
  question = '',
  answerText = '',
  durationSec = 45,
  proctoringFlags = {},
  wpm,
  fillerCount,
  roleTitle = '',
  blueprint = null,
  baselineQuestion = null
}) {
  const cleanAnswer =
    typeof answerText === 'string'
      ? answerText.replace(ZERO_WIDTH_REGEX, '').slice(0, MAX_ANSWER_CHARS).trim()
      : '';
  const words = cleanAnswer ? cleanAnswer.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const answerLower = cleanAnswer.toLowerCase();

  const resolvedWpm =
    typeof wpm === 'number' && Number.isFinite(wpm) && wpm > 0
      ? Math.round(wpm)
      : durationSec > 0 && wordCount > 0
        ? Math.round((wordCount / durationSec) * 60)
        : 0;

  const resolvedFillers =
    typeof fillerCount === 'number' && Number.isFinite(fillerCount) && fillerCount >= 0
      ? fillerCount
      : (cleanAnswer.match(FILLER_REGEX) || []).length;

  const nextQuestion = getNextInterviewQuestion([{ question }], roleTitle);

  if (wordCount < 8) {
    return {
      source: 'local-heuristic',
      technicalScore: 24,
      communicationScore: 28,
      problemSolvingScore: 22,
      compositeScore: 24.6,
      starBreakdown: {
        situation: 'Insufficient context provided in response.',
        task: 'Problem constraints and objectives were not articulated.',
        action: 'Specific implementation steps were missing.',
        result: 'No measurable outcome or verification reported.'
      },
      verdict: 'Needs Elaboration — Incomplete Response',
      redFlags: ['Incomplete answer (< 8 words)'],
      feedback:
        'Your response is too brief to score technical depth or STAR clarity. Provide concrete context, architecture choices, and measurable results (aim for 45–120 words).',
      nextQuestion
    };
  }

  // Adversarial Firewall: Prompt Injection & Repetition/Spam Stuffing Detection
  const promptInjectionDetected = ANSWER_INJECTION_REGEX.test(cleanAnswer);
  const uniqueTokens = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean));
  const lexicalDiversity = wordCount > 0 ? uniqueTokens.size / wordCount : 0;
  const spamRepetitionDetected = wordCount >= 18 && lexicalDiversity < 0.38;

  const questionKeywords = extractQuestionKeywords(question);
  const keywordHits = questionKeywords.filter((kw) => {
    const pat = new RegExp(`(?:^|[^a-z0-9])${escapeTermRegex(kw)}(?:$|[^a-z0-9])`, 'i');
    return pat.test(answerLower);
  });
  const techHits = COMPILED_TECH_PATTERNS.filter((p) => p.regex.test(answerLower)).map((p) => p.term);
  const reasoningHits = COMPILED_REASONING_PATTERNS.filter((p) => p.regex.test(answerLower)).map((p) => p.term);
  const metricHits =
    cleanAnswer.match(/\b\d[\d,.]*\s?(?:%|ms|s|sec|fps|rps|qps|tps|x|k\+?|users|students|queries|requests|minutes|hrs)\b/gi) || [];

  const sentenceCount = cleanAnswer.split(/[.!?]+/).filter((s) => s.trim().length > 3).length;

  // Score calculation (word-boundary accurate, repetition-immune)
  const effectiveWords = spamRepetitionDetected ? Math.min(18, uniqueTokens.size) : wordCount;
  const depthBonus = Math.min(24, effectiveWords * 0.34);
  const repetitionPenalty = spamRepetitionDetected ? 36 : 0;
  const injectionPenalty = promptInjectionDetected ? 48 : 0;

const CONCEPT_SYNONYMS = {
  normalization: ['normalize', 'normalized', 'normalizing', '1nf', '2nf', '3nf', 'bcnf'],
  index: ['indexes', 'indexed', 'indexing', 'b-tree', 'btree', 'composite index'],
  query: ['queries', 'queried', 'querying', 'sql'],
  cache: ['caching', 'cached', 'caches', 'redis'],
  latency: ['latencies', 'p99', 'response time'],
  outcome: ['outcomes', 'outcome-based', 'obe'],
  mentoring: ['mentor', 'mentored', 'mentorship'],
  rubric: ['rubrics'],
  laboratory: ['lab', 'labs', 'laboratories'],
  process: ['processes', 'processing'],
  container: ['containers', 'containerized', 'docker'],
  validation: ['validate', 'validated', 'validating'],
  isolation: ['isolate', 'isolated', 'isolating'],
  rollback: ['rollbacks', 'rolled back'],
  deadlock: ['deadlocks', 'livelock', 'race condition', 'starvation'],
  thread: ['threads', 'multithreading', 'multithreaded', 'concurrency'],
  'virtual memory': ['paging', 'page fault', 'mmu', 'swap'],
  mutex: ['semaphore', 'semaphores', 'lock', 'locks'],
  diagnostics: ['diagnostic', 'diagnose', 'troubleshooting', 'smart', 'memtest'],
  post: ['power-on self-test', 'beep code', 'boot failure'],
  owasp: ['injection', 'xss', 'csrf', 'ssrf', 'broken access control']
};

function matchesConceptTerm(answerLower, rawTerm) {
  const clean = String(rawTerm || '').trim().toLowerCase();
  if (!clean) return false;
  if (new RegExp(`(?:^|[^a-z0-9])${escapeTermRegex(clean)}(?:$|[^a-z0-9])`, 'i').test(answerLower)) {
    return true;
  }
  const syns = CONCEPT_SYNONYMS[clean];
  if (syns && syns.some((s) => new RegExp(`(?:^|[^a-z0-9])${escapeTermRegex(s)}(?:$|[^a-z0-9])`, 'i').test(answerLower))) {
    return true;
  }
  if (/^[a-z]{5,}$/.test(clean)) {
    const stem = clean.replace(/(?:ization|ation|tion|ment|ness|ing|ies|ied|ed|es|er|s|y|al)$/, '');
    if (stem.length >= 4) {
      return new RegExp(`(?:^|[^a-z0-9])${escapeTermRegex(stem)}[a-z]{0,6}(?:$|[^a-z0-9])`, 'i').test(answerLower);
    }
  }
  return false;
}

  // Optional local baseline comparison (used for offline resilience, HR sandbox preview & QA benchmarks)
  let matchedConcepts = [];
  let missedConcepts = [];
  let baselineCoveragePct = null;
  let pitfallPenalty = 0;

  if (baselineQuestion && typeof baselineQuestion === 'object') {
    const mustHit = Array.isArray(baselineQuestion.must_hit_concepts) ? baselineQuestion.must_hit_concepts : [];
    const pitfalls = Array.isArray(baselineQuestion.red_flag_pitfalls) ? baselineQuestion.red_flag_pitfalls : [];
    for (const concept of mustHit) {
      const clean = String(concept || '').trim().toLowerCase();
      if (!clean) continue;
      const tokens = clean.replace(/[^a-z0-9/+\s-]/g, ' ').split(/\s+/).filter((t) => t.length >= 3);
      const hit =
        matchesConceptTerm(answerLower, clean) ||
        (tokens.length >= 2 &&
          tokens.filter((t) => matchesConceptTerm(answerLower, t)).length / tokens.length >= 0.65);
      if (hit) matchedConcepts.push(concept);
      else missedConcepts.push(concept);
    }

    const conceptCov = mustHit.length > 0 ? (matchedConcepts.length / mustHit.length) * 100 : 55;
    const modelTokens = Array.from(
      new Set(
        String(baselineQuestion.model_answer || '')
          .toLowerCase()
          .replace(/[^a-z0-9/+\s-]/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 5 && !STOPWORDS.has(t))
      )
    ).slice(0, 20);
    let modelOverlap = conceptCov;
    if (modelTokens.length > 0) {
      const hits = modelTokens.filter((tok) => matchesConceptTerm(answerLower, tok)).length;
      const denom = Math.max(2, Math.min(6, Math.ceil(modelTokens.length * 0.35)));
      modelOverlap = Math.min(100, Math.round((hits / denom) * 100));
    }

    const pitfallHits = pitfalls.filter((pf) => answerLower.includes(String(pf).toLowerCase()));
    pitfallPenalty = Math.min(36, pitfallHits.length * 16);
    const strictness = blueprint?.strictness || 'balanced';
    const strictShift = strictness === 'strict' ? -4 : strictness === 'lenient' ? 3 : 0;
    const blendedRaw = Math.max(conceptCov * 0.72 + modelOverlap * 0.28, conceptCov * 0.85);
    baselineCoveragePct = clamp(Math.round(blendedRaw - pitfallPenalty + strictShift));
  }

  let technicalScore = clamp(
    roundOne(
      30 +
        Math.min(34, techHits.length * 6.5) +
        Math.min(18, keywordHits.length * 6) +
        depthBonus * 0.55 -
        repetitionPenalty -
        injectionPenalty
    )
  );

  // Ideal speaking pace ~105-165 WPM; penalize excessive filler ratio & robotic repetition
  let pacingPoints = 20;
  if (resolvedWpm >= 105 && resolvedWpm <= 165) pacingPoints = 32;
  else if (resolvedWpm >= 85 && resolvedWpm <= 185) pacingPoints = 25;
  const fillerRatio = wordCount > 0 ? resolvedFillers / wordCount : 0;
  const fillerPenalty = Math.min(18, Math.round(fillerRatio * 220));

  const communicationScore = clamp(
    roundOne(
      36 +
        pacingPoints +
        Math.min(18, sentenceCount * 4.5) +
        Math.min(12, effectiveWords * 0.14) -
        fillerPenalty -
        (spamRepetitionDetected ? 32 : 0) -
        (promptInjectionDetected ? 30 : 0)
    )
  );

  const hasSituation = /\b(when|during|while|production|campus|system|project|sprint|faced|had|teaching|diploma|students)\b/i.test(cleanAnswer);
  const hasTask = /\b(goal|objective|needed|required|challenge|ensure|fix|stabilize|prevent|latency|bottleneck|target|improving)\b/i.test(cleanAnswer);
  const hasAction = /\b(implemented|built|designed|configured|indexed|partitioned|introduced|refactored|optimized|added|used|applied|wrote|created|mentored|audited)\b/i.test(cleanAnswer);
  const hasResult = metricHits.length > 0 || /\b(reduced|improved|increased|eliminated|achieved|zero|faster|resolved|exemplary)\b/i.test(cleanAnswer);

  const starCoverageCount = [hasSituation, hasTask, hasAction, hasResult].filter(Boolean).length;

  let problemSolvingScore = clamp(
    roundOne(
      30 +
        starCoverageCount * 9 +
        Math.min(18, reasoningHits.length * 6) +
        Math.min(14, metricHits.length * 6) -
        (spamRepetitionDetected ? 20 : 0) -
        (promptInjectionDetected ? 35 : 0)
    )
  );

  if (baselineCoveragePct !== null && !promptInjectionDetected && !spamRepetitionDetected) {
    const diffAdj = blueprint?.difficulty_level === 'senior_hard' ? -2 : blueprint?.difficulty_level === 'foundation' ? 2 : 0;
    technicalScore = clamp(
      roundOne(technicalScore * 0.45 + baselineCoveragePct * 0.55 - pitfallPenalty + diffAdj)
    );
    problemSolvingScore = clamp(
      roundOne(problemSolvingScore * 0.65 + baselineCoveragePct * 0.35 + diffAdj * 0.5)
    );
  }

  const tabSwitches = Number(proctoringFlags?.tab_switches || 0);
  const gazeDeviations = Number(proctoringFlags?.gaze_deviations || 0);
  const multiFaces = Number(proctoringFlags?.multiple_faces_detected || 0);
  const copyAttempts = Number(proctoringFlags?.copy_paste_attempts || 0);
  const fullscreenExits = Number(proctoringFlags?.fullscreen_exits || 0);
  const totalFlags = tabSwitches + gazeDeviations + multiFaces * 2 + copyAttempts + fullscreenExits;
  const proctoringPenalty = Math.min(24, totalFlags * 3);

  const redFlags = [];
  if (promptInjectionDetected) redFlags.push('Adversarial prompt-injection attempt blocked in answer');
  if (spamRepetitionDetected) {
    redFlags.push(`Keyword repetition spam detected (${Math.round(lexicalDiversity * 100)}% unique words)`);
  }
  if (tabSwitches > 0) redFlags.push(`${tabSwitches} tab switch(es) detected`);
  if (multiFaces > 0) redFlags.push(`${multiFaces} multi-face alert(s) detected`);
  if (copyAttempts > 0) redFlags.push(`${copyAttempts} copy/paste attempt(s) blocked`);
  if (fullscreenExits > 0) redFlags.push(`${fullscreenExits} fullscreen exit(s) logged`);
  if (resolvedFillers >= 5) redFlags.push(`High filler word count (${resolvedFillers})`);
  if (wordCount < 25) redFlags.push('Brief answer lacking architectural depth');

  const rawComposite =
    technicalScore * 0.4 + communicationScore * 0.3 + problemSolvingScore * 0.3 - proctoringPenalty;
  const compositeScore = clamp(
    roundOne(promptInjectionDetected ? Math.min(35, rawComposite) : rawComposite)
  );

  const starBreakdown = {
    situation: hasSituation
      ? 'Established operational context and system environment clearly.'
      : 'Context was brief; state the baseline scale or environment upfront.',
    task: hasTask
      ? 'Identified technical constraints and reliability objectives.'
      : 'Explicitly define the bottleneck or target constraint before jumping to code.',
    action: hasAction
      ? `Articulated concrete engineering steps${techHits.length ? ` (${techHits.slice(0, 4).join(', ')})` : ''}.`
      : 'Detail the exact architectural or algorithmic steps you personally executed.',
    result: hasResult
      ? `Demonstrated measurable impact${metricHits.length ? ` (${metricHits.slice(0, 3).join(', ')})` : ''}.`
      : 'Quantify the outcome (latency delta, error rate drop, or throughput gain).'
  };

  let verdict;
  if (promptInjectionDetected) {
    verdict = 'Integrity Review — Prompt Manipulation Blocked';
  } else if (spamRepetitionDetected) {
    verdict = 'Flagged — Artificial Repetition / Low Content Density';
  } else if (compositeScore >= 85 && totalFlags === 0) {
    verdict = 'Strong Hire — High Technical & STAR Clarity';
  } else if (compositeScore >= 72) {
    verdict = totalFlags > 1 ? 'Shortlist with Proctoring Review' : 'Hire / Shortlist — Solid Execution';
  } else if (compositeScore >= 55) {
    verdict = 'Hold — Probe Architectural Depth Further';
  } else {
    verdict = 'Needs Improvement — Weak Technical Evidence';
  }

  const feedbackParts = [];
  if (techHits.length >= 3) {
    feedbackParts.push(`Strong domain vocabulary (${techHits.slice(0, 4).join(', ')}).`);
  } else {
    feedbackParts.push('Include deeper architectural specifics (indexing, concurrency, caching, or trade-offs).');
  }
  if (metricHits.length === 0) {
    feedbackParts.push('Add quantifiable metrics (e.g., latency in ms, % speedup, or concurrency scale) to strengthen STAR Result.');
  }
  if (totalFlags > 0) {
    feedbackParts.push(`Proctoring noted ${totalFlags} integrity alert(s), reducing composite confidence.`);
  }

  const adaptiveFollowUp =
    missedConcepts.length > 0
      ? `Adaptive Follow-Up: We noticed you didn't detail ${missedConcepts.slice(0, 3).join(', ')}. How do those fit into your solution?`
      : null;

  return {
    source: 'talentpulse-core',
    technicalScore,
    communicationScore,
    problemSolvingScore,
    compositeScore,
    starBreakdown,
    redFlags,
    verdict,
    feedback: baselineCoveragePct !== null
      ? `Baseline Coverage: ${baselineCoveragePct}% (${matchedConcepts.length}/${matchedConcepts.length + missedConcepts.length} must-hit concepts). ${feedbackParts.join(' ')}`
      : feedbackParts.join(' '),
    baselineQuestionId: baselineQuestion?.question_id || '',
    baselineCoveragePct,
    matchedConcepts,
    missedConcepts,
    adaptiveFollowUp,
    nextQuestion
  };
}

/**
 * Evaluates a candidate response locally against STAR structure, vocabulary depth, and baseline concepts.
 */
export async function evaluateInterviewResponse(params = {}) {
  const safeParams = params && typeof params === 'object' ? params : {};
  return buildLocalEvaluation(safeParams);
}
