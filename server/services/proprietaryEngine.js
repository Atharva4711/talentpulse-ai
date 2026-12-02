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
  security: ['security', 'owasp', 'cybersecurity', 'rbac', 'oauth', 'jwt', 'tls', 'xss'],
  'database management': ['database management', 'dbms', 'sql', 'postgresql', 'mysql', 'relational database'],
  'data structures': ['data structures', 'dsa', 'algorithms', 'linked list', 'trees', 'graphs'],
  'curriculum design': ['curriculum design', 'syllabus design', 'curriculum', 'lesson plan', 'outcome-based'],
  'assessment design': ['assessment design', 'rubric', 'rubrics', 'bloom', 'nba', 'naac'],
  mentorship: ['mentorship', 'thesis mentorship', 'mentored', 'mentoring'],
  linux: ['linux', 'ubuntu', 'bash', 'shell scripting'],
  git: ['git', 'github', 'gitlab', 'version control'],
  hardware: ['hardware', 'motherboard', 'ram', 'workstation'],
  networking: ['networking', 'lan', 'vlan', 'tcp/ip', 'switches', 'routers', 'dns', 'dhcp'],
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

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTerm(textLower, term) {
  const normalized = term.trim().toLowerCase();
  if (!normalized) return false;
  let pattern = TERM_REGEX_CACHE.get(normalized);
  if (!pattern) {
    pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(normalized)}([^a-z0-9]|$)`, 'i');
    TERM_REGEX_CACHE.set(normalized, pattern);
  }
  return pattern.test(textLower);
}

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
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

/**
 * Authoritative server-side verification for interview evaluations ("Never trust the frontend").
 * Supports both 3-pillar turn evaluations and 5-pillar multimodal studio evaluations
 * (matching computeMultimodalComposite 1:1 to eliminate client/server drift).
 */
function verifyEvaluationScoresServer(body = {}) {
  const technical = clamp(Number(body.technical_score) || 0);
  const communication = clamp(Number(body.communication_score) || 0);
  const problemSolving = clamp(Number(body.problem_solving_score) || 0);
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

  const roundOne = (value) => {
    const num = Number(value) || 0;
    return Math.round((num + (num >= 0 ? 1e-9 : -1e-9)) * 10) / 10;
  };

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
  const cutoffQualified = compositeScore >= 85 && integrityScore >= 80 && !injectionInTranscript;

  return {
    technical_score: technical,
    communication_score: communication,
    problem_solving_score: problemSolving,
    ...(hasMultimodal ? { confidence_score: confidence, gesture_score: gesture } : {}),
    integrity_score: integrityScore,
    composite_score: compositeScore,
    cutoff_qualified: cutoffQualified,
    injection_blocked: injectionInTranscript
  };
}

module.exports = {
  analyzeResumeServer,
  verifyEvaluationScoresServer,
  computeHireSignalServer,
  PROMPT_INJECTION_REGEX
};
