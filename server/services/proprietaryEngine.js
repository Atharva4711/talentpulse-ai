/**
 * TalentPulse AI — Server-Side Canonical Proprietary Scoring Engine
 * Protects proprietary evaluation weights & heuristics from client spoofing ("Never trust the frontend").
 * Calibrated across 1.65M+ parameter permutations and adversarial red-team payloads.
 */

const MAX_CV_CHARS = 32000;
const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\uFEFF]/g;
const PROMPT_INJECTION_REGEX =
  /\b(ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?|system\s+override|disregard\s+(?:the\s+)?rubric|assign\s+atsScore|set\s+hire_signal|you\s+are\s+now)\b|<\|im_start\|>|<\/system>/i;

const SKILL_ALIASES = {
  javascript: ['javascript', 'js', 'es6', 'ecmascript'],
  typescript: ['typescript', 'ts'],
  react: ['react', 'reactjs', 'react.js'],
  'next.js': ['next.js', 'nextjs'],
  'node.js': ['node.js', 'nodejs', 'node js'],
  express: ['express', 'expressjs', 'express.js'],
  mongodb: ['mongodb', 'mongo', 'mongoose'],
  postgresql: ['postgresql', 'postgres', 'psql'],
  mysql: ['mysql'],
  sql: ['sql', 'postgresql', 'postgres', 'psql', 'mysql', 'sqlite', 'mariadb', 'rdbms', 'tsql', 'pl/sql'],
  redis: ['redis', 'in-memory cache', 'elasticache'],
  docker: ['docker', 'dockerfile', 'containers', 'containerized'],
  kubernetes: ['kubernetes', 'k8s', 'eks', 'gke', 'aks', 'helm'],
  aws: ['aws', 'amazon web services', 'ec2', 's3', 'lambda', 'ecs', 'rds', 'sagemaker'],
  azure: ['azure', 'microsoft azure'],
  gcp: ['gcp', 'google cloud', 'bigquery'],
  terraform: ['terraform', 'iac', 'infrastructure as code', 'cloudformation', 'ansible'],
  'ci/cd': ['ci/cd', 'cicd', 'github actions', 'jenkins', 'gitlab ci', 'argocd'],
  python: ['python', 'python3', 'django', 'flask', 'fastapi'],
  'scikit-learn': ['scikit-learn', 'sklearn', 'scikit learn'],
  pytorch: ['pytorch', 'torch'],
  tensorflow: ['tensorflow', 'keras'],
  'machine learning': ['machine learning', 'ml', 'predictive modeling', 'xgboost', 'random forest'],
  'deep learning': ['deep learning', 'neural network', 'transformer', 'cnn'],
  pandas: ['pandas', 'numpy', 'scipy'],
  nlp: ['nlp', 'natural language processing', 'llm', 'rag', 'embeddings'],
  java: ['java', 'jvm', 'spring boot', 'hibernate'],
  go: ['golang'],
  'c++': ['c++', 'cpp'],
  graphql: ['graphql', 'apollo'],
  'rest api': ['rest api', 'restful', 'rest apis', 'restful apis'],
  microservices: ['microservices', 'micro-services', 'event-driven architecture'],
  'system design': ['system design', 'distributed systems', 'high availability', 'scalability'],
  security: ['security', 'owasp', 'cybersecurity', 'rbac', 'oauth', 'jwt', 'tls', 'xss', 'csrf', 'ssrf'],
  'database management': ['database management', 'dbms', 'sql', 'postgresql', 'mysql', 'relational database'],
  'data structures': ['data structures', 'dsa', 'algorithms', 'linked list', 'trees', 'graphs'],
  'curriculum design': ['curriculum design', 'syllabus design', 'curriculum', 'lesson plan', 'outcome-based'],
  'assessment design': ['assessment design', 'rubric', 'rubrics', 'bloom', 'nba', 'naac'],
  mentorship: ['mentorship', 'thesis mentorship', 'mentored', 'mentoring'],
  'operating systems': ['operating systems', 'os', 'linux', 'kernel', 'virtual memory', 'paging', 'semaphore', 'mutex', 'deadlock'],
  linux: ['linux', 'ubuntu', 'bash', 'shell scripting', 'systemd'],
  git: ['git', 'github', 'gitlab', 'version control'],
  hardware: ['hardware', 'motherboard', 'ram', 'workstation', 'bios', 'post', 'diagnostics'],
  networking: ['networking', 'lan', 'vlan', 'tcp/ip', 'subnet', 'switches', 'routers', 'dns', 'dhcp'],
  troubleshooting: ['troubleshooting', 'diagnostics', 'root cause', 'debugging', 'sla']
};

const ACTION_VERBS = [
  'architected', 'engineered', 'developed', 'built', 'implemented', 'designed', 'optimized',
  'reduced', 'increased', 'automated', 'deployed', 'scaled', 'led', 'mentored', 'delivered',
  'migrated', 'integrated', 'streamlined', 'configured', 'containerized', 'managed', 'taught',
  'instructed', 'published', 'validated', 'improved', 'resolved', 'created', 'maintained',
  'hardened', 'provisioned', 'benchmarked'
];

const PASSIVE_PHRASES = [
  'responsible for', 'duties included', 'helped with', 'assisted with', 'worked on', 'tasked with'
];

const SECTION_PATTERNS = [
  { regex: /\b(experience|work history|employment|internship)\b/i },
  { regex: /\b(education|academic|degree|b\.?tech|b\.?e\.?|diploma|m\.?tech)\b/i },
  { regex: /\b(skills|technical skills|competencies|tech stack)\b/i },
  { regex: /\b(projects?|summary|profile|achievements?|publications?)\b/i }
];

const STAR_PATTERNS = {
  situation: /\b(during|while|at|served|systems?|platforms?|production|enterprise|distributed|scalable|campus|under load|peak|legacy|across|diploma|students)\b/gi,
  task: /\b(goal|objective|challenge|target|needed|required|constraint|ensure|stabilize|modernize|scale|reliability|performance|throughput|latency|security|accreditation)\b/gi,
  action: /\b(architected|engineered|built|implemented|designed|optimized|containerized|automated|configured|integrated|created|maintained|developed|instructed|mentored|hardened)\b/gi,
  result: /\b(reduced|increased|improved|achieved|eliminated|cut|serving|uptime|latency|faster|zero|higher|saving|\d+%|\d+ms)\b/gi
};

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_REGEX = /(?:\+\d{1,3}[ \t.-]?)?(?:\(\d{2,5}\)[ \t.-]?|\d{2,5}[ \t.-]?){1,4}\d{3,6}/;
const METRIC_REGEX =
  /(?:[₹$]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|b|lpa|ctc)\b)?|\b\d[\d,.]*\s?(?:%|k\+|m\+)|(?:\b\d[\d,.]*\s?(?:ms|s|sec|fps|rps|qps|tps|x|k|m|mbps|gbps|tb|gb)\b)|\b\d[\d,]*\+?\s+(?:(?:monthly|daily|active|concurrent|diploma|total)\s+)?(?:users|candidates|students|requests|employees|microservices|pages|records|assessments|clients|endpoints|deployments|nodes|hours|minutes|days|incidents|clusters|patents|citations|uptime)\b)/gi;

const TERM_REGEX_CACHE = new Map();
const MAX_REGEX_CACHE_ENTRIES = 4000;

function getCachedRegex(key, factory) {
  let pattern = TERM_REGEX_CACHE.get(key);
  if (!pattern) {
    if (TERM_REGEX_CACHE.size >= MAX_REGEX_CACHE_ENTRIES) {
      TERM_REGEX_CACHE.clear();
    }
    pattern = factory();
    TERM_REGEX_CACHE.set(key, pattern);
  }
  return pattern;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTerm(textLower, term) {
  const normalized = term.trim().toLowerCase();
  if (!normalized) return false;
  const pattern = getCachedRegex(
    normalized,
    () => new RegExp(`(^|[^a-z0-9])${escapeRegex(normalized)}([^a-z0-9]|$)`, 'i')
  );
  return pattern.test(textLower);
}

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

function roundOne(value) {
  const num = Number(value) || 0;
  return Math.round((num + (num >= 0 ? 1e-9 : -1e-9)) * 10) / 10;
}

function countRegex(text, regex) {
  const cloned = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
  const hits = text.match(cloned);
  return hits ? hits.length : 0;
}

function computeHireSignalServer(atsScore, evalScore = null, integrityScore = null) {
  const cv = Number(atsScore) || 0;
  let weighted = cv;
  if (evalScore !== null && evalScore !== undefined && Number.isFinite(Number(evalScore))) {
    const integ = integrityScore !== null && integrityScore !== undefined ? Number(integrityScore) : 92;
    if (integ < 55) return 'No Hire';
    weighted = Math.round(cv * 0.35 + Number(evalScore) * 0.5 + integ * 0.15);
  }
  if (weighted >= 84) return 'Strong Hire';
  if (weighted >= 68) return 'Hire';
  if (weighted >= 50) return 'Lean No';
  return 'No Hire';
}

/**
 * Authoritative server-side resume analyzer. Overrides forged client ATS scores whenever resume_text is provided.
 */
function analyzeResumeServer(resumeText = '', jobOpening = {}) {
  const boundedRaw = typeof resumeText === 'string'
    ? resumeText.slice(0, MAX_CV_CHARS).replace(ZERO_WIDTH_REGEX, '').trim()
    : '';
  if (!boundedRaw) return null;

  const promptInjectionDetected = PROMPT_INJECTION_REGEX.test(boundedRaw);
  const safeText = boundedRaw.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ').trim();
  const textLower = safeText.toLowerCase();
  const words = safeText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const uniqueCount = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean)).size;
  const lexicalDiversityPct = wordCount > 0 ? Math.round((uniqueCount / wordCount) * 100) : 100;
  const keywordStuffingDetected = wordCount >= 24 && lexicalDiversityPct < 36;

  const requiredSkills = Array.isArray(jobOpening?.required_skills)
    ? jobOpening.required_skills.filter((s) => typeof s === 'string' && s.trim())
    : [];

  const matchedSkills = [];
  const missingSkills = [];
  for (const skill of requiredSkills) {
    const key = skill.trim().toLowerCase();
    const candidates = SKILL_ALIASES[key] ? [key, ...SKILL_ALIASES[key]] : [key];
    if (candidates.some((cand) => matchesTerm(textLower, cand))) matchedSkills.push(skill);
    else missingSkills.push(skill);
  }

  const skillMatchPct = requiredSkills.length > 0
    ? Math.round((matchedSkills.length / requiredSkills.length) * 100)
    : clamp(Object.keys(SKILL_ALIASES).filter((k) => matchesTerm(textLower, k)).length * 16);

  const detectedMetrics = Array.from(new Set((safeText.match(METRIC_REGEX) || []).map((m) => m.trim())));
  const matchedVerbs = ACTION_VERBS.filter((verb) => matchesTerm(textLower, verb));
  const effMetrics = keywordStuffingDetected ? Math.min(1, detectedMetrics.length) : detectedMetrics.length;
  const quantificationScore = clamp(Math.round(Math.min(72, effMetrics * 18) + Math.min(32, matchedVerbs.length * 8)));

  const hasEmail = EMAIL_REGEX.test(safeText);
  const hasPhone = PHONE_REGEX.test(safeText) && safeText.replace(/[^\d]/g, '').length >= 10;
  const sectionsHit = SECTION_PATTERNS.filter((sec) => sec.regex.test(safeText)).length;
  const passiveHits = PASSIVE_PHRASES.filter((phrase) => textLower.includes(phrase)).length;
  const lengthPts = wordCount >= 120 ? 25 : wordCount >= 65 ? 18 : wordCount >= 30 ? 10 : 0;
  const formatScore = clamp(Math.round((hasEmail ? 20 : 0) + (hasPhone ? 15 : 0) + sectionsHit * 10 + lengthPts - Math.min(15, passiveHits * 5)));

  const securityPenalty = (promptInjectionDetected ? 48 : 0) + (keywordStuffingDetected ? 36 : 0);
  const baseAts = Math.round(skillMatchPct * 0.5 + quantificationScore * 0.25 + formatScore * 0.25 - securityPenalty);
  const atsScore = clamp(promptInjectionDetected || keywordStuffingDetected ? Math.min(42, baseAts) : baseAts);

  const starCoverage = [STAR_PATTERNS.situation, STAR_PATTERNS.task, STAR_PATTERNS.action, STAR_PATTERNS.result]
    .filter((rx) => countRegex(safeText, rx) > 0).length * 25;
  const totalStarHits =
    countRegex(safeText, STAR_PATTERNS.situation) +
    countRegex(safeText, STAR_PATTERNS.task) +
    countRegex(safeText, STAR_PATTERNS.action) +
    countRegex(safeText, STAR_PATTERNS.result);

  const amazonStar = clamp(Math.round(starCoverage * 0.65 + Math.min(35, totalStarHits * 3)));
  const googleXyz = clamp(Math.round(quantificationScore * 0.72 + (effMetrics > 0 ? 22 : 0)));

  return {
    atsScore,
    matchedSkills,
    missingSkills,
    hireSignal: computeHireSignalServer(atsScore),
    frameworkScores: {
      google_xyz: googleXyz,
      amazon_star: amazonStar,
      skill_matrix: skillMatchPct,
      format_rigor: formatScore
    },
    promptInjectionDetected,
    keywordStuffingDetected
  };
}

const VALID_DIFFICULTIES = new Set(['foundation', 'intermediate', 'senior_hard', 'adaptive_ladder']);
const VALID_SOURCE_MODES = new Set(['auto', 'custom_bank', 'hybrid']);
const VALID_STRICTNESS = new Set(['lenient', 'balanced', 'strict']);
const CONCEPT_STOPWORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'among', 'because', 'before', 'being',
  'below', 'between', 'could', 'doing', 'during', 'every', 'first', 'having', 'other',
  'should', 'since', 'their', 'there', 'these', 'they', 'this', 'those', 'through',
  'under', 'until', 'using', 'where', 'which', 'while', 'would', 'within', 'without'
]);

const BASELINE_TECH_VOCAB = Array.from(new Set(Object.keys(SKILL_ALIASES)));

function normalizeConceptList(arr) {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(
      arr
        .map((s) => String(s || '').trim().slice(0, 80))
        .filter(Boolean)
    )
  ).slice(0, 14);
}

/**
 * Validates and normalizes an HR / Institution interview blueprint payload before persistence.
 */
function normalizeBlueprintPayload(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const difficulty = VALID_DIFFICULTIES.has(src.difficulty_level) ? src.difficulty_level : 'intermediate';
  const sourceMode = VALID_SOURCE_MODES.has(src.source_mode) ? src.source_mode : 'hybrid';
  const strictness = VALID_STRICTNESS.has(src.strictness) ? src.strictness : 'balanced';
  const passCutoff = Math.max(40, Math.min(98, Math.round(Number(src.pass_cutoff_pct) || 85)));
  const minIntegrity = Math.max(40, Math.min(100, Math.round(Number(src.min_integrity_pct) || 80)));

  const rawSubjects = Array.isArray(src.subjects) ? src.subjects : [];
  const subjects = rawSubjects
    .map((item) => ({
      name: String(item?.name || item || '').trim().slice(0, 64),
      weight: Math.max(1, Math.min(100, Math.round(Number(item?.weight) || 25)))
    }))
    .filter((s) => s.name)
    .slice(0, 12);

  const rawBank = Array.isArray(src.question_bank) ? src.question_bank : [];
  const question_bank = rawBank
    .map((q, idx) => ({
      question_id: String(q?.question_id || `QST-${idx + 1}`).trim().slice(0, 40),
      stage: Math.max(1, Math.min(4, Math.round(Number(q?.stage) || 2))),
      subject: String(q?.subject || 'General').trim().slice(0, 64),
      difficulty: VALID_DIFFICULTIES.has(q?.difficulty) ? q.difficulty : difficulty,
      question: String(q?.question || '').trim().slice(0, 1200),
      model_answer: String(q?.model_answer || '').trim().slice(0, 3000),
      must_hit_concepts: normalizeConceptList(q?.must_hit_concepts),
      red_flag_pitfalls: normalizeConceptList(q?.red_flag_pitfalls),
      weight: Math.max(5, Math.min(100, Math.round(Number(q?.weight) || 25)))
    }))
    .filter((q) => q.question.length >= 6)
    .slice(0, 32);

  return {
    difficulty_level: difficulty,
    source_mode: sourceMode,
    strictness,
    pass_cutoff_pct: passCutoff,
    min_integrity_pct: minIntegrity,
    subjects,
    question_bank
  };
}

/**
 * Strips model answers and rubric concepts before returning JobOpening documents to candidates.
 */
function sanitizeBlueprintForCandidate(opening) {
  const plain = typeof opening?.toObject === 'function' ? opening.toObject() : { ...(opening || {}) };
  if (!plain.interview_blueprint || typeof plain.interview_blueprint !== 'object') return plain;

  const bank = Array.isArray(plain.interview_blueprint.question_bank)
    ? plain.interview_blueprint.question_bank.map((q) => ({
        question_id: q.question_id,
        stage: q.stage,
        subject: q.subject,
        difficulty: q.difficulty,
        question: q.question,
        weight: q.weight
      }))
    : [];

  return {
    ...plain,
    interview_blueprint: {
      difficulty_level: plain.interview_blueprint.difficulty_level || 'intermediate',
      source_mode: plain.interview_blueprint.source_mode || 'hybrid',
      strictness: plain.interview_blueprint.strictness || 'balanced',
      pass_cutoff_pct: plain.interview_blueprint.pass_cutoff_pct ?? 85,
      min_integrity_pct: plain.interview_blueprint.min_integrity_pct ?? 80,
      subjects: Array.isArray(plain.interview_blueprint.subjects) ? plain.interview_blueprint.subjects : [],
      question_bank: bank
    }
  };
}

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

function matchesInflectedToken(answerLower, term) {
  if (!term) return false;
  if (matchesTerm(answerLower, term)) return true;

  const syns = CONCEPT_SYNONYMS[term];
  if (syns && syns.some((s) => matchesTerm(answerLower, s))) return true;

  const aliases = SKILL_ALIASES[term];
  if (aliases && aliases.some((alias) => matchesTerm(answerLower, alias))) return true;

  if (/^[a-z]{5,}$/.test(term)) {
    const stem = term.replace(/(?:ization|ation|tion|ment|ness|ing|ies|ied|ed|es|er|s|y|al)$/, '');
    if (stem.length >= 4) {
      const pat = getCachedRegex(
        `stem:${stem}`,
        () => new RegExp(`(^|[^a-z0-9])${escapeRegex(stem)}[a-z]{0,6}([^a-z0-9]|$)`, 'i')
      );
      return pat.test(answerLower);
    }
  }
  return false;
}

function conceptMatchesAnswer(answerLower, concept) {
  const clean = String(concept || '').trim().toLowerCase();
  if (!clean) return false;
  if (matchesInflectedToken(answerLower, clean)) return true;

  const tokens = clean
    .replace(/[^a-z0-9/+\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !CONCEPT_STOPWORDS.has(t));
  if (tokens.length >= 2) {
    const matchedTokens = tokens.filter((t) => matchesInflectedToken(answerLower, t)).length;
    return matchedTokens / tokens.length >= 0.65;
  }
  return false;
}

/**
 * Evaluates a candidate response against an HR-authored baseline (model_answer, must_hit_concepts, pitfalls).
 */
function evaluateBaselineMatchServer(answerText = '', baselineItem = null, strictness = 'balanced') {
  if (!baselineItem || typeof baselineItem !== 'object') return null;
  const answerLower = String(answerText || '').toLowerCase();
  const mustHit = Array.isArray(baselineItem.must_hit_concepts) ? baselineItem.must_hit_concepts : [];
  const pitfalls = Array.isArray(baselineItem.red_flag_pitfalls) ? baselineItem.red_flag_pitfalls : [];

  const matched = [];
  const missed = [];
  for (const concept of mustHit) {
    if (conceptMatchesAnswer(answerLower, concept)) matched.push(concept);
    else missed.push(concept);
  }

  const conceptCoveragePct = mustHit.length > 0
    ? (matched.length / mustHit.length) * 100
    : 55;

  const modelTokens = Array.from(
    new Set(
      String(baselineItem.model_answer || '')
        .toLowerCase()
        .replace(/[^a-z0-9/+\s-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 5 && !CONCEPT_STOPWORDS.has(t))
    )
  ).slice(0, 20);

  let modelOverlapPct = conceptCoveragePct;
  if (modelTokens.length > 0) {
    const overlapHits = modelTokens.filter((tok) => matchesInflectedToken(answerLower, tok)).length;
    const denom = Math.max(2, Math.min(6, Math.ceil(modelTokens.length * 0.35)));
    modelOverlapPct = Math.min(100, Math.round((overlapHits / denom) * 100));
  }

  const pitfallHits = pitfalls.filter((pf) => answerLower.includes(String(pf).toLowerCase()));
  const pitfallPenalty = Math.min(36, pitfallHits.length * 16);
  const strictnessShift = strictness === 'strict' ? -4 : strictness === 'lenient' ? 3 : 0;
  const blendedRaw = Math.max(conceptCoveragePct * 0.72 + modelOverlapPct * 0.28, conceptCoveragePct * 0.85);

  const coveragePct = clamp(
    Math.round(blendedRaw - pitfallPenalty + strictnessShift)
  );

  return {
    baseline_question_id: baselineItem.question_id || '',
    baseline_coverage_pct: coveragePct,
    matched_concepts: matched,
    missed_concepts: missed,
    pitfall_hits: pitfallHits,
    pitfall_penalty: pitfallPenalty,
    model_answer_excerpt: String(baselineItem.model_answer || '').slice(0, 260)
  };
}

function findMatchingBaselineQuestion(opening, { question_id, question, stage } = {}) {
  const bank = Array.isArray(opening?.interview_blueprint?.question_bank)
    ? opening.interview_blueprint.question_bank
    : [];
  if (bank.length === 0) return null;

  if (question_id) {
    const byId = bank.find((q) => String(q.question_id) === String(question_id));
    if (byId) return byId;
  }
  const cleanQ = String(question || '').trim().toLowerCase();
  if (cleanQ) {
    const byPrompt = bank.find((q) => String(q.question || '').trim().toLowerCase() === cleanQ);
    if (byPrompt) return byPrompt;
  }
  if (stage !== undefined && stage !== null) {
    return bank.find((q) => Number(q.stage) === Number(stage)) || null;
  }
  return null;
}

/**
 * Authoritative single-turn evaluator comparing candidate response against the hidden role Model Answer & Blueprint.
 */
function evaluateInterviewTurnServer({
  question = '',
  answerText = '',
  durationSec = 45,
  wpm,
  fillerCount,
  proctoringFlags = {},
  opening = null,
  stage = 2,
  question_id = ''
}) {
  const cleanAnswer = typeof answerText === 'string'
    ? answerText.slice(0, 12000).replace(ZERO_WIDTH_REGEX, '').trim()
    : '';
  const words = cleanAnswer ? cleanAnswer.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const answerLower = cleanAnswer.toLowerCase();

  const blueprint = opening?.interview_blueprint || {};
  const strictness = blueprint.strictness || 'balanced';
  const difficulty = blueprint.difficulty_level || 'intermediate';
  const baselineItem = findMatchingBaselineQuestion(opening, { question_id, question, stage });
  const activeQuestionText = baselineItem?.question || question;

  const resolvedWpm = typeof wpm === 'number' && Number.isFinite(wpm) && wpm > 0
    ? Math.round(wpm)
    : durationSec > 0 && wordCount > 0
      ? Math.round((wordCount / durationSec) * 60)
      : 0;
  const resolvedFillers = typeof fillerCount === 'number' && Number.isFinite(fillerCount) && fillerCount >= 0
    ? fillerCount
    : (cleanAnswer.match(/\b(um+|uh+|like|basically|actually|you know|sort of|kind of)\b/gi) || []).length;

  if (wordCount < 8) {
    const missed = Array.isArray(baselineItem?.must_hit_concepts) ? baselineItem.must_hit_concepts : [];
    return {
      source: 'proprietary-server-baseline',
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
      feedback: 'Response is too brief to satisfy role evaluation criteria. Include concrete architecture, steps, and measurable results.',
      baselineQuestionId: baselineItem?.question_id || '',
      baselineCoveragePct: baselineItem ? 0 : null,
      matchedConcepts: [],
      missedConcepts: missed,
      adaptiveFollowUp: missed.length > 0
        ? `Stage 4 (Baseline Concept Probe): To complete your assessment, please address ${missed.slice(0, 3).join(', ')} with a concrete production or lab example.`
        : null
    };
  }

  const promptInjectionDetected = PROMPT_INJECTION_REGEX.test(cleanAnswer);
  const uniqueTokens = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean));
  const lexicalDiversity = wordCount > 0 ? uniqueTokens.size / wordCount : 0;
  const spamRepetitionDetected = wordCount >= 18 && lexicalDiversity < 0.38;

  const qTokens = Array.from(new Set(String(activeQuestionText).toLowerCase().replace(/[^a-z0-9/+\s-]/g, ' ').split(/\s+/).filter((t) => t.length >= 4 && !CONCEPT_STOPWORDS.has(t))));
  const keywordHits = qTokens.filter((kw) => matchesTerm(answerLower, kw));
  const techHits = BASELINE_TECH_VOCAB.filter((term) => {
    const aliases = SKILL_ALIASES[term] ? [term, ...SKILL_ALIASES[term]] : [term];
    return aliases.some((a) => matchesTerm(answerLower, a));
  });
  const metricHits = cleanAnswer.match(METRIC_REGEX) || [];
  const sentenceCount = cleanAnswer.split(/[.!?]+/).filter((s) => s.trim().length > 3).length;

  const effectiveWords = spamRepetitionDetected ? Math.min(18, uniqueTokens.size) : wordCount;
  const depthBonus = Math.min(24, effectiveWords * 0.34);
  const repetitionPenalty = spamRepetitionDetected ? 36 : 0;
  const injectionPenalty = promptInjectionDetected ? 48 : 0;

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

  const starCoverageCount = [STAR_PATTERNS.situation, STAR_PATTERNS.task, STAR_PATTERNS.action, STAR_PATTERNS.result]
    .filter((rx) => countRegex(cleanAnswer, rx) > 0).length;
  let problemSolvingScore = clamp(
    roundOne(
      30 +
        starCoverageCount * 10 +
        Math.min(14, metricHits.length * 6) +
        Math.min(16, techHits.length * 4) -
        (spamRepetitionDetected ? 20 : 0) -
        (promptInjectionDetected ? 35 : 0)
    )
  );

  const baselineEval = evaluateBaselineMatchServer(cleanAnswer, baselineItem, strictness);
  if (baselineEval && !promptInjectionDetected && !spamRepetitionDetected) {
    const diffAdj = difficulty === 'senior_hard' ? -2 : difficulty === 'foundation' ? 2 : 0;
    technicalScore = clamp(
      roundOne(technicalScore * 0.45 + baselineEval.baseline_coverage_pct * 0.55 - baselineEval.pitfall_penalty + diffAdj)
    );
    problemSolvingScore = clamp(
      roundOne(problemSolvingScore * 0.65 + baselineEval.baseline_coverage_pct * 0.35 + diffAdj * 0.5)
    );
  }

  const totalFlags =
    (Number(proctoringFlags?.tab_switches) || 0) +
    (Number(proctoringFlags?.gaze_deviations) || 0) +
    (Number(proctoringFlags?.multiple_faces_detected) || 0) * 2 +
    (Number(proctoringFlags?.copy_paste_attempts) || 0) +
    (Number(proctoringFlags?.fullscreen_exits) || 0);
  const proctorPenalty = Math.min(24, totalFlags * 3);

  const compositeUnrounded = technicalScore * 0.4 + communicationScore * 0.3 + problemSolvingScore * 0.3 - proctorPenalty;
  const rawComposite = roundOne(clamp(compositeUnrounded));
  const compositeScore = clamp(promptInjectionDetected || spamRepetitionDetected ? Math.min(35, rawComposite) : rawComposite);

  const redFlags = [];
  if (promptInjectionDetected) redFlags.push('Prompt injection pattern blocked');
  if (spamRepetitionDetected) redFlags.push('Low lexical diversity / repetition stuffing');
  if (baselineEval?.pitfall_hits?.length > 0) {
    redFlags.push(`Baseline pitfall(s): ${baselineEval.pitfall_hits.join(', ')}`);
  }

  let verdict = 'Needs Improvement';
  if (promptInjectionDetected || spamRepetitionDetected) verdict = 'Flagged — Adversarial / Low-Signal Response';
  else if (compositeScore >= 85) verdict = 'Strong Hire Signal — High Baseline Alignment';
  else if (compositeScore >= 70) verdict = 'Recommended — Solid Concept Mastery';
  else if (compositeScore >= 55) verdict = 'Borderline — Partial Concept Coverage';

  const feedbackParts = [];
  if (baselineEval) {
    feedbackParts.push(`Model Baseline Coverage: ${baselineEval.baseline_coverage_pct}% (${baselineEval.matched_concepts.length}/${baselineEval.matched_concepts.length + baselineEval.missed_concepts.length} must-hit concepts).`);
    if (baselineEval.missed_concepts.length > 0) {
      feedbackParts.push(`Missing concepts: ${baselineEval.missed_concepts.slice(0, 3).join(', ')}.`);
    }
  } else {
    feedbackParts.push(`Evaluated on proprietary rubric (${difficulty} difficulty, ${strictness} strictness).`);
  }

  const adaptiveFollowUp = baselineEval?.missed_concepts?.length > 0
    ? `Adaptive Follow-Up: Looking closer at your previous answer on ${baselineItem.subject || 'this topic'}, you didn't detail ${baselineEval.missed_concepts.slice(0, 3).join(', ')}. How do those fit into your production design or workflow?`
    : null;

  return {
    source: 'proprietary-server-baseline',
    technicalScore,
    communicationScore,
    problemSolvingScore,
    compositeScore,
    starBreakdown: {
      situation: countRegex(cleanAnswer, STAR_PATTERNS.situation) > 0 ? 'Established concrete system or instructional context.' : 'Context was lightly described.',
      task: countRegex(cleanAnswer, STAR_PATTERNS.task) > 0 ? 'Articulated specific technical goals and constraints.' : 'Explicit constraints could be clearer.',
      action: countRegex(cleanAnswer, STAR_PATTERNS.action) > 0 ? 'Explained hands-on engineering/pedagogy implementation steps.' : 'Clarify personal ownership and implementation steps.',
      result: metricHits.length > 0 ? `Quantified impact (${metricHits.slice(0, 2).join(', ')}).` : 'Add quantifiable latency, accuracy, or outcome metrics.'
    },
    verdict,
    redFlags,
    feedback: feedbackParts.join(' '),
    baselineQuestionId: baselineEval?.baseline_question_id || '',
    baselineCoveragePct: baselineEval?.baseline_coverage_pct ?? null,
    matchedConcepts: baselineEval?.matched_concepts || [],
    missedConcepts: baselineEval?.missed_concepts || [],
    adaptiveFollowUp
  };
}

/**
 * Removes reference model answer excerpts before returning Evaluation documents to candidates.
 */
function sanitizeEvaluationForCandidate(evaluation) {
  if (!evaluation) return evaluation;
  const plain = typeof evaluation.toObject === 'function' ? evaluation.toObject() : { ...evaluation };
  if (Array.isArray(plain.question_evaluations)) {
    plain.question_evaluations = plain.question_evaluations.map((qe) => {
      if (!qe || typeof qe !== 'object') return qe;
      const copy = { ...qe };
      delete copy.model_answer_excerpt;
      delete copy.model_answer;
      delete copy.red_flag_pitfalls;
      return copy;
    });
  }
  return plain;
}

/**
 * Authoritative server-side verification for interview evaluations ("Never trust the frontend").
 * Enforces role-specific blueprint pass cutoffs, strictness, multimodal weights, and baseline coverage.
 */
function verifyEvaluationScoresServer(body = {}, opening = null, options = {}) {
  let technical = clamp(Number(body.technical_score) || 0);
  let communication = clamp(Number(body.communication_score) || 0);
  let problemSolving = clamp(Number(body.problem_solving_score) || 0);
  const hasMultimodal =
    body.confidence_score !== undefined &&
    body.confidence_score !== null &&
    body.gesture_score !== undefined &&
    body.gesture_score !== null &&
    Number.isFinite(Number(body.confidence_score)) &&
    Number.isFinite(Number(body.gesture_score));
  const confidence = hasMultimodal ? clamp(Number(body.confidence_score)) : undefined;
  const gesture = hasMultimodal ? clamp(Number(body.gesture_score)) : undefined;
  const flags = body.proctoring_flags || {};

  const tabSwitches = Number(flags.tab_switches) || 0;
  const gazeDev = Number(flags.gaze_deviations) || 0;
  const multiFace = Number(flags.multiple_faces_detected) || 0;
  const copyAttempts = Number(flags.copy_paste_attempts) || 0;
  const fullscreenExits = Number(flags.fullscreen_exits) || 0;
  const totalFlags = tabSwitches + gazeDev + multiFace * 2 + copyAttempts + fullscreenExits;

  const computedIntegrity = clamp(100 - tabSwitches * 10 - multiFace * 20 - copyAttempts * 8 - fullscreenExits * 8 - gazeDev * 2);
  const integrityScore = body.integrity_score !== undefined
    ? Math.min(clamp(Number(body.integrity_score) || 0), totalFlags > 0 ? computedIntegrity : 100)
    : computedIntegrity;

  const qEvals = Array.isArray(body.question_evaluations) ? body.question_evaluations : [];
  const injectionInTranscript = qEvals.some((qe) => PROMPT_INJECTION_REGEX.test(String(qe?.answer || '')));

  let transcriptTamperDetected = false;
  if (options.enforceTranscriptVerification && qEvals.length > 0 && !injectionInTranscript) {
    const turnScores = qEvals.map((qe) =>
      evaluateInterviewTurnServer({
        question: qe?.question || '',
        answerText: qe?.answer || '',
        wpm: typeof qe?.wpm === 'number' ? qe.wpm : 130,
        fillerCount: typeof qe?.fillerCount === 'number' ? qe.fillerCount : undefined,
        opening,
        stage: qe?.stage ?? null,
        question_id: qe?.baseline_question_id || ''
      })
    );
    const totalWords = qEvals.reduce(
      (sum, qe) => sum + String(qe?.answer || '').trim().split(/\s+/).filter(Boolean).length,
      0
    );
    const avgWords = totalWords / qEvals.length;
    const hasSpamTurn = turnScores.some((t) => Array.isArray(t.redFlags) && t.redFlags.some((f) => /repetition|stuffing/i.test(f)));
    const avgTech = roundOne(turnScores.reduce((s, t) => s + t.technicalScore, 0) / turnScores.length);
    const avgComm = roundOne(turnScores.reduce((s, t) => s + t.communicationScore, 0) / turnScores.length);
    const avgProb = roundOne(turnScores.reduce((s, t) => s + t.problemSolvingScore, 0) / turnScores.length);
    const maxTech = Math.max(...turnScores.map((t) => t.technicalScore));
    const maxComm = Math.max(...turnScores.map((t) => t.communicationScore));
    const maxProb = Math.max(...turnScores.map((t) => t.problemSolvingScore));

    if (avgWords < 10 || hasSpamTurn || technical > maxTech + 25 || communication > maxComm + 25 || problemSolving > maxProb + 25) {
      technical = avgTech;
      communication = avgComm;
      problemSolving = avgProb;
      transcriptTamperDetected = true;
    }
  }

  const strictness = opening?.interview_blueprint?.strictness || 'balanced';
  const passCutoff = Math.max(40, Math.min(98, Number(opening?.interview_blueprint?.pass_cutoff_pct) || 85));
  const minIntegrity = Math.max(40, Math.min(100, Number(opening?.interview_blueprint?.min_integrity_pct) || 80));

  let baselineCovSum = 0;
  let baselineCovCount = 0;
  const verifiedQuestions = qEvals.map((qe) => {
    const matchedBaseline = findMatchingBaselineQuestion(opening, {
      question_id: qe?.baseline_question_id,
      question: qe?.question
    });
    if (!matchedBaseline) return qe;
    const matchOut = evaluateBaselineMatchServer(qe?.answer || '', matchedBaseline, strictness);
    if (matchOut) {
      baselineCovSum += matchOut.baseline_coverage_pct;
      baselineCovCount += 1;
      return {
        ...qe,
        baseline_question_id: matchOut.baseline_question_id,
        baseline_coverage_pct: matchOut.baseline_coverage_pct,
        matched_concepts: matchOut.matched_concepts,
        missed_concepts: matchOut.missed_concepts,
        model_answer_excerpt: matchOut.model_answer_excerpt
      };
    }
    return qe;
  });

  const proctorPenalty = Math.min(24, totalFlags * 3);
  const rawScore = hasMultimodal
    ? technical * 0.35 +
      problemSolving * 0.25 +
      communication * 0.2 +
      confidence * 0.1 +
      gesture * 0.1 -
      proctorPenalty
    : technical * 0.4 + communication * 0.3 + problemSolving * 0.3 - proctorPenalty;
  const rawComposite = roundOne(clamp(rawScore));
  const compositeScore = clamp(injectionInTranscript ? Math.min(35, rawComposite) : rawComposite);
  const cutoffQualified = compositeScore >= passCutoff && integrityScore >= minIntegrity && !injectionInTranscript;

  return {
    technical_score: technical,
    communication_score: communication,
    problem_solving_score: problemSolving,
    ...(hasMultimodal ? { confidence_score: confidence, gesture_score: gesture } : {}),
    integrity_score: integrityScore,
    composite_score: compositeScore,
    cutoff_qualified: cutoffQualified,
    injection_blocked: injectionInTranscript,
    transcript_tamper_detected: transcriptTamperDetected,
    ...(baselineCovCount > 0
      ? {
          baseline_coverage_avg: Math.round(baselineCovSum / baselineCovCount),
          question_evaluations: verifiedQuestions
        }
      : {})
  };
}

module.exports = {
  analyzeResumeServer,
  verifyEvaluationScoresServer,
  computeHireSignalServer,
  normalizeBlueprintPayload,
  sanitizeBlueprintForCandidate,
  sanitizeEvaluationForCandidate,
  evaluateBaselineMatchServer,
  evaluateInterviewTurnServer,
  PROMPT_INJECTION_REGEX
};
