/**
 * TalentPulse AI — Calibrated Enterprise CV & ATS Analysis Engine
 * O*NET/ESCO multi-domain skill matching, Google XYZ quantification, Amazon STAR audit,
 * ReDoS-bounded linear scanning, and Prompt-Injection / Keyword-Stuffing Firewall.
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
  'architected',
  'engineered',
  'developed',
  'built',
  'implemented',
  'designed',
  'optimized',
  'reduced',
  'increased',
  'automated',
  'deployed',
  'scaled',
  'led',
  'mentored',
  'delivered',
  'migrated',
  'integrated',
  'streamlined',
  'configured',
  'containerized',
  'managed',
  'taught',
  'instructed',
  'published',
  'validated',
  'improved',
  'resolved',
  'created',
  'maintained',
  'hardened',
  'provisioned',
  'benchmarked'
];

const PASSIVE_PHRASES = [
  'responsible for',
  'duties included',
  'helped with',
  'assisted with',
  'worked on',
  'tasked with'
];

const SECTION_PATTERNS = [
  { key: 'experience', label: 'Experience', regex: /\b(experience|work history|employment|internship)\b/i },
  { key: 'education', label: 'Education', regex: /\b(education|academic|degree|b\.?tech|b\.?e\.?|diploma|m\.?tech)\b/i },
  { key: 'skills', label: 'Skills', regex: /\b(skills|technical skills|competencies|tech stack)\b/i },
  { key: 'projects', label: 'Projects / Summary', regex: /\b(projects?|summary|profile|achievements?|publications?)\b/i }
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

function skillAppearsInResume(textLower, requiredSkill) {
  const key = requiredSkill.trim().toLowerCase();
  const candidates = SKILL_ALIASES[key] ? [key, ...SKILL_ALIASES[key]] : [key];
  return candidates.some((candidate) => matchesTerm(textLower, candidate));
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function countRegexMatches(text, regex) {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const cloned = new RegExp(regex.source, flags);
  const hits = text.match(cloned);
  return hits ? hits.length : 0;
}

/**
 * Deterministically evaluates resume text against a JobOpening document.
 *
 * @param {string} resumeText
 * @param {object|null} jobOpening
 * @returns {{
 *   atsScore: number,
 *   skillMatchPct: number,
 *   quantificationScore: number,
 *   formatScore: number,
 *   matchedSkills: string[],
 *   missingSkills: string[],
 *   detectedMetrics: string[],
 *   redFlags: string[],
 *   recommendations: string[],
 *   starSignals: { situation: number, task: number, action: number, result: number, coveragePct: number }
 * }}
 */
export function analyzeResumeAgainstJob(resumeText, jobOpening = {}) {
  const boundedRaw =
    typeof resumeText === 'string'
      ? resumeText.slice(0, MAX_CV_CHARS).replace(ZERO_WIDTH_REGEX, '').trim()
      : '';

  if (!boundedRaw) {
    return {
      atsScore: 0,
      skillMatchPct: 0,
      quantificationScore: 0,
      formatScore: 0,
      matchedSkills: [],
      missingSkills: Array.isArray(jobOpening?.required_skills) ? [...jobOpening.required_skills] : [],
      detectedMetrics: [],
      redFlags: ['Resume content is empty. Paste resume text or load a benchmark resume to evaluate.'],
      recommendations: ['Include contact details, core sections (Experience, Skills, Education), and quantified project impact.'],
      starSignals: { situation: 0, task: 0, action: 0, result: 0, coveragePct: 0 },
      promptInjectionDetected: false,
      keywordStuffingDetected: false,
      securityStatus: { safe: true, promptInjectionDetected: false, keywordStuffingDetected: false, lexicalDiversityPct: 0 }
    };
  }

  const promptInjectionDetected = PROMPT_INJECTION_REGEX.test(boundedRaw);
  const safeText = boundedRaw.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ').trim();
  const textLower = safeText.toLowerCase();
  const words = safeText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const uniqueWordCount = new Set(
    words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean)
  ).size;
  const lexicalDiversityPct = wordCount > 0 ? Math.round((uniqueWordCount / wordCount) * 100) : 100;
  const keywordStuffingDetected = wordCount >= 24 && lexicalDiversityPct < 36;

  // 1. Required skill matching
  const requiredSkills = Array.isArray(jobOpening?.required_skills)
    ? jobOpening.required_skills.filter((s) => typeof s === 'string' && s.trim())
    : [];

  const matchedSkills = [];
  const missingSkills = [];

  for (const skill of requiredSkills) {
    if (skillAppearsInResume(textLower, skill)) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  let skillMatchPct;
  if (requiredSkills.length > 0) {
    skillMatchPct = Math.round((matchedSkills.length / requiredSkills.length) * 100);
  } else {
    const knownTechCount = Object.keys(SKILL_ALIASES).filter((k) => skillAppearsInResume(textLower, k)).length;
    skillMatchPct = clamp(knownTechCount * 16);
  }

  // 2. Quantifiable metrics & action verbs (calibrated for concise 1-page + detailed multi-page CVs)
  const rawMetrics = safeText.match(METRIC_REGEX) || [];
  const detectedMetrics = Array.from(new Set(rawMetrics.map((m) => m.trim())));
  const matchedVerbs = ACTION_VERBS.filter((verb) => matchesTerm(textLower, verb));

  const effectiveMetricCount = keywordStuffingDetected
    ? Math.min(1, detectedMetrics.length)
    : detectedMetrics.length;
  const quantificationScore = clamp(
    Math.round(Math.min(72, effectiveMetricCount * 18) + Math.min(32, matchedVerbs.length * 8))
  );

  // 3. Structural & formatting audit
  const hasEmail = EMAIL_REGEX.test(safeText);
  const digitRuns = safeText.replace(/[^\d]/g, '').length;
  const hasPhone = PHONE_REGEX.test(safeText) && digitRuns >= 10;

  const detectedSections = SECTION_PATTERNS.filter((sec) => sec.regex.test(safeText));
  const missingSections = SECTION_PATTERNS.filter((sec) => !sec.regex.test(safeText)).map((sec) => sec.label);
  const passiveHits = PASSIVE_PHRASES.filter((phrase) => textLower.includes(phrase));

  let lengthPoints = 0;
  if (wordCount >= 120) lengthPoints = 25;
  else if (wordCount >= 65) lengthPoints = 18;
  else if (wordCount >= 30) lengthPoints = 10;

  const rawFormatScore =
    (hasEmail ? 20 : 0) +
    (hasPhone ? 15 : 0) +
    detectedSections.length * 10 +
    lengthPoints -
    Math.min(15, passiveHits.length * 5);

  const formatScore = clamp(Math.round(rawFormatScore));

  // 4. Composite ATS & Enterprise Framework scores with anti-tamper firewall
  const securityPenalty =
    (promptInjectionDetected ? 48 : 0) + (keywordStuffingDetected ? 36 : 0);
  const baseAts = Math.round(
    skillMatchPct * 0.5 + quantificationScore * 0.25 + formatScore * 0.25 - securityPenalty
  );
  const atsScore = clamp(
    promptInjectionDetected || keywordStuffingDetected ? Math.min(42, baseAts) : baseAts
  );

  // 5. STAR signal breakdown
  const situationCount = countRegexMatches(safeText, STAR_PATTERNS.situation);
  const taskCount = countRegexMatches(safeText, STAR_PATTERNS.task);
  const actionCount = countRegexMatches(safeText, STAR_PATTERNS.action);
  const resultCount = countRegexMatches(safeText, STAR_PATTERNS.result);
  const starBucketsPresent = [situationCount, taskCount, actionCount, resultCount].filter((c) => c > 0).length;

  const starSignals = {
    situation: situationCount,
    task: taskCount,
    action: actionCount,
    result: resultCount,
    coveragePct: Math.round((starBucketsPresent / 4) * 100)
  };

  // 6. Google XYZ Bullet Audit & Rewriter + Amazon STAR Score
  const bulletAudit = auditAndRewriteBullets(safeText, jobOpening);
  const strongBulletCount = bulletAudit.filter((b) => b.status === 'strong-xyz').length;
  const weakBulletCount = bulletAudit.filter((b) => b.status === 'weak').length;
  const bulletRatio = bulletAudit.length > 0 ? Math.round((strongBulletCount / bulletAudit.length) * 100) : quantificationScore;
  const googleXyz = clamp(Math.round(quantificationScore * 0.55 + bulletRatio * 0.45));
  const amazonStar = clamp(
    Math.round(starSignals.coveragePct * 0.65 + Math.min(35, (situationCount + taskCount + actionCount + resultCount) * 3))
  );

  const frameworkScores = {
    googleXyz,
    amazonStar,
    skillMatrix: skillMatchPct,
    formatRigor: formatScore
  };

  // 7. Red flags & targeted recommendations
  const redFlags = [];
  const recommendations = [];

  if (promptInjectionDetected) {
    redFlags.push('Adversarial prompt-injection payload detected and quarantined.');
    recommendations.push('Remove hidden instructions or score-override directives from resume body.');
  }
  if (keywordStuffingDetected) {
    redFlags.push(`Abnormal keyword repetition detected (${lexicalDiversityPct}% lexical diversity).`);
    recommendations.push('Replace repeated keyword blocks with authentic achievement bullets.');
  }

  if (!hasEmail) {
    redFlags.push('Missing valid email address in contact header.');
    recommendations.push('Add a professional email address at the top of your resume.');
  }
  if (!hasPhone) {
    redFlags.push('Missing reachable phone number (10+ digits).');
    recommendations.push('Include a direct contact phone number in standard international or local format.');
  }
  if (missingSections.length > 0) {
    redFlags.push(`Missing standard ATS section headers: ${missingSections.join(', ')}.`);
    recommendations.push(`Organize content under clear headings (${missingSections.join(', ')}) for reliable ATS parsing.`);
  }
  if (wordCount < 100) {
    redFlags.push(`Resume is unusually brief (${wordCount} words), limiting technical context.`);
    recommendations.push('Expand project and experience bullet points with architectural details and tools used.');
  }
  if (detectedMetrics.length === 0) {
    redFlags.push('No quantifiable metrics (%, ms, latency, scale, or user counts) detected.');
    recommendations.push('Quantify achievements using concrete numbers (e.g., "Reduced API latency by 40%" or "Supported 5,000+ users").');
  }
  if (passiveHits.length > 0) {
    redFlags.push(`Passive phrasing detected (${passiveHits.map((p) => `"${p}"`).join(', ')}).`);
    recommendations.push('Replace passive wording with ownership verbs such as Architected, Engineered, Automated, or Optimized.');
  }
  if (missingSkills.length > 0) {
    if (skillMatchPct < 60) {
      redFlags.push(`Low role alignment: missing ${missingSkills.length} of ${requiredSkills.length} required skills.`);
    }
    recommendations.push(`Incorporate verified experience or project work demonstrating: ${missingSkills.join(', ')}.`);
  }

  if (recommendations.length === 0) {
    recommendations.push('Strong ATS alignment! Prepare concrete STAR stories around your quantified metrics for the live AI interview.');
  }

  const hireSignal = computeHireSignal(atsScore);
  const probeQuestions = generateCvProbeQuestions(
    {
      atsScore,
      missingSkills,
      matchedSkills,
      detectedMetrics,
      redFlags,
      bulletAudit,
      frameworkScores
    },
    jobOpening
  );

  return {
    atsScore,
    skillMatchPct,
    quantificationScore,
    formatScore,
    matchedSkills,
    missingSkills,
    detectedMetrics,
    redFlags,
    recommendations,
    starSignals,
    frameworkScores,
    hireSignal,
    bulletAudit,
    strongBulletCount,
    weakBulletCount,
    probeQuestions,
    promptInjectionDetected,
    keywordStuffingDetected,
    securityStatus: {
      safe: !promptInjectionDetected && !keywordStuffingDetected,
      promptInjectionDetected,
      keywordStuffingDetected,
      lexicalDiversityPct
    }
  };
}

/**
 * Maps CV ATS score (and optional live interview composite + integrity score) to FAANG Hire Signal.
 * @param {number} atsScore
 * @param {number|null} [evalScore]
 * @param {number|null} [integrityScore]
 */
export function computeHireSignal(atsScore, evalScore = null, integrityScore = null) {
  const cv = Number(atsScore) || 0;
  let weighted = cv;

  if (evalScore !== null && evalScore !== undefined && Number.isFinite(Number(evalScore))) {
    const ev = Number(evalScore);
    const integ =
      integrityScore !== null && integrityScore !== undefined && Number.isFinite(Number(integrityScore))
        ? Number(integrityScore)
        : 92;
    if (integ < 55) return 'No Hire';
    weighted = Math.round(cv * 0.35 + ev * 0.5 + integ * 0.15);
  }

  if (weighted >= 84) return 'Strong Hire';
  if (weighted >= 68) return 'Hire';
  if (weighted >= 50) return 'Lean No';
  return 'No Hire';
}

export function getHireSignalClass(signal = 'Hire') {
  return String(signal || 'Hire').trim().toLowerCase().replace(/\s+/g, '-');
}

function cleanBulletLine(line) {
  return line
    .replace(/^[\s•*\-–—\d.)]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasMethodContext(bulletLower) {
  return /\b(by|using|via|with|through|leveraging|built on|in)\b/.test(bulletLower);
}

function buildLocalXyzRewrite(bullet, targetSkills = []) {
  const lower = bullet.toLowerCase();
  let core = bullet
    .replace(/^(responsible for|duties included|helped with|assisted with|worked on|tasked with)\s+/i, '')
    .replace(/\.$/, '')
    .trim();

  if (!core) return '';
  core = core.charAt(0).toLowerCase() + core.slice(1);

  const verbMatch = ACTION_VERBS.find((v) => lower.startsWith(v));
  const leadVerb = verbMatch
    ? `${verbMatch.charAt(0).toUpperCase()}${verbMatch.slice(1)}`
    : 'Engineered and delivered';

  const hasMetric = new RegExp(METRIC_REGEX.source, 'i').test(bullet);
  const metricClause = hasMetric ? '' : ' reducing turnaround/latency by [X%] across [N+] requests';
  const stackHint = targetSkills.length > 0 ? targetSkills.slice(0, 2).join(' & ') : 'modular production architecture';
  const methodClause = hasMethodContext(lower) ? '' : ` by implementing ${stackHint}`;

  if (verbMatch) {
    return `${bullet.replace(/\.$/, '')},${metricClause}${methodClause}.`.replace(', by ', ' by ');
  }
  return `${leadVerb} ${core},${metricClause}${methodClause}.`.replace(/,\s*\./g, '.');
}

/**
 * Extracts resume achievement bullets, audits Google XYZ compliance, and generates upgraded XYZ rewrites.
 * @param {string} resumeText
 * @param {object} [jobOpening]
 */
export function auditAndRewriteBullets(resumeText = '', jobOpening = {}) {
  const targetSkills = Array.isArray(jobOpening?.required_skills) ? jobOpening.required_skills : [];
  const rawLines = String(resumeText || '').split(/\r?\n/);

  const explicitBullets = rawLines
    .filter((line) => /^\s*(?:[-•*–—]|\d+[.)])\s+/.test(line))
    .map(cleanBulletLine)
    .filter((line) => line.length >= 24 && !EMAIL_REGEX.test(line));

  const fallbackSentences =
    explicitBullets.length >= 2
      ? []
      : String(resumeText || '')
          .split(/(?<=[.!?])\s+|\r?\n/)
          .map(cleanBulletLine)
          .filter(
            (line) =>
              line.length >= 34 &&
              line.length <= 220 &&
              !EMAIL_REGEX.test(line) &&
              !/^(summary|experience|education|skills|projects|contact)\b/i.test(line)
          );

  const candidates = (explicitBullets.length > 0 ? explicitBullets : fallbackSentences).slice(0, 6);

  return candidates.map((original) => {
    const lower = original.toLowerCase();
    const hasPassive = PASSIVE_PHRASES.some((p) => lower.includes(p));
    const hasVerb = !hasPassive && ACTION_VERBS.some((v) => matchesTerm(lower, v));
    const hasMetric = new RegExp(METRIC_REGEX.source, 'i').test(original);
    const hasMethod = hasMethodContext(lower);

    let status = 'weak';
    if (hasVerb && hasMetric && !hasPassive) {
      status = 'strong-xyz';
    } else if ((hasVerb || hasMetric) && !hasPassive) {
      status = 'partial';
    }

    return {
      original,
      hasVerb,
      hasMetric,
      hasMethod,
      status,
      rewritten:
        status === 'strong-xyz'
          ? original
          : buildLocalXyzRewrite(original, targetSkills)
    };
  });
}

/**
 * Upgrades weak/partial resume bullets into Google XYZ format using Gemini when API key is configured,
 * with instant deterministic local XYZ fallback.
 * @param {string} resumeText
 * @param {object} [jobOpening]
 */
export async function rewriteBulletsWithAi(resumeText = '', jobOpening = {}) {
  const baseAudit = auditAndRewriteBullets(resumeText, jobOpening);
  if (baseAudit.length === 0) return [];

  let apiKey = '';
  try {
    apiKey =
      (typeof window !== 'undefined' && window.localStorage?.getItem('tp_gemini_api_key')) ||
      '';
  } catch {
    apiKey = '';
  }

  if (!apiKey) {
    return baseAudit;
  }

  const weakOrPartial = baseAudit.filter((b) => b.status !== 'strong-xyz').slice(0, 4);
  if (weakOrPartial.length === 0) return baseAudit;

  try {
    const prompt = [
      `Rewrite each resume bullet for role "${jobOpening?.title || 'Software Engineer'}" strictly using the Google XYZ formula:`,
      '"Accomplished [X outcome] as measured by [Y metric], by doing [Z technical action]."',
      'Preserve factual claims; if a number is absent use "[X%]" placeholder. Return strict JSON array of strings matching input order.',
      JSON.stringify(weakOrPartial.map((b) => b.original))
    ].join('\n');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, responseMimeType: 'application/json' }
        })
      }
    );

    if (!response.ok) return baseAudit;
    const data = await response.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const cleaned = raw.replace(/```json|```/g, '').trim();
    const rewrites = JSON.parse(cleaned);
    if (!Array.isArray(rewrites)) return baseAudit;

    let idx = 0;
    return baseAudit.map((entry) => {
      if (entry.status === 'strong-xyz') return entry;
      const aiLine = typeof rewrites[idx] === 'string' && rewrites[idx].trim() ? rewrites[idx].trim() : entry.rewritten;
      idx += 1;
      return { ...entry, rewritten: aiLine, aiEnhanced: true };
    });
  } catch {
    return baseAudit;
  }
}

/**
 * Generates targeted HR & technical interview probes directly from CV skill gaps and unquantified claims.
 * @param {object} analysis
 * @param {object} [jobOpening]
 */
export function generateCvProbeQuestions(analysis = {}, jobOpening = {}) {
  const probes = [];
  const roleTitle = jobOpening?.title || 'this role';
  const missing = Array.isArray(analysis.missingSkills) ? analysis.missingSkills : [];
  const matched = Array.isArray(analysis.matchedSkills) ? analysis.matchedSkills : [];
  const metrics = Array.isArray(analysis.detectedMetrics) ? analysis.detectedMetrics : [];
  const weakBullets = Array.isArray(analysis.bulletAudit)
    ? analysis.bulletAudit.filter((b) => b.status === 'weak')
    : [];

  if (missing.length > 0) {
    probes.push(
      `Your resume omits ${missing.slice(0, 2).join(' and ')}, which are core to ${roleTitle}. Walk through a production problem where you applied equivalent fundamentals or ramped up fast.`
    );
  }
  if (weakBullets.length > 0) {
    probes.push(
      `Regarding "${weakBullets[0].original.slice(0, 72)}..." — what specific baseline vs. final metric (latency, error rate, cost, or throughput) changed because of your personal contribution?`
    );
  }
  if (metrics.length > 0) {
    probes.push(
      `You reported impact metrics (${metrics.slice(0, 2).join(', ')}). How did you instrument and isolate your architecture's contribution versus external team changes?`
    );
  } else {
    probes.push(
      `None of your listed projects include quantified SLAs or throughput metrics. How would you benchmark and measure success after deploying a service for ${roleTitle}?`
    );
  }
  if (matched.length > 0) {
    probes.push(
      `Deep-dive on ${matched[0]}: describe the hardest edge case, failure mode, or scaling bottleneck you diagnosed and fixed end to end.`
    );
  }
  return probes.slice(0, 4);
}

/**
 * Computes cohort percentile ranks across candidates for a given opening (or 'all').
 * @param {Array} candidates
 * @param {string} [openingId]
 */
export function computeCohortRanks(candidates = [], openingId = 'all') {
  const pool = candidates.filter((c) => openingId === 'all' || c.opening_id === openingId);
  if (pool.length === 0) return {};

  const sortedScores = pool
    .map((c) => Number(c.ats_score) || 0)
    .sort((a, b) => b - a);

  const byId = {};
  pool.forEach((cand) => {
    const score = Number(cand.ats_score) || 0;
    const rank = sortedScores.indexOf(score) + 1;
    const percentile =
      pool.length === 1
        ? 100
        : Math.max(5, Math.min(99, Math.round(((pool.length - rank + 1) / pool.length) * 100)));
    byId[cand.candidate_id] = {
      rank,
      cohortSize: pool.length,
      percentile,
      topLabel: `Top ${Math.max(1, 100 - percentile + (percentile === 100 ? 0 : 1))}%`
    };
  });
  return byId;
}

/**
 * Builds a unified Executive Recruiter Dossier brief shared by Reports Center and Candidate Dossier Modal.
 * @param {object} params
 */
export function buildExecutiveBrief({
  candidate,
  job = null,
  evaluation = null,
  session = null,
  cohortRank = null,
}) {
  if (!candidate) return null;

  const atsScore = Math.round(Number(candidate.ats_score) || 0);
  const evalScore =
    evaluation && Number.isFinite(Number(evaluation.composite_score))
      ? Math.round(Number(evaluation.composite_score))
      : null;
  const integrityScore =
    evaluation && Number.isFinite(Number(evaluation.integrity_score))
      ? Math.round(Number(evaluation.integrity_score))
      : null;

  const hireSignal =
    candidate.hire_signal || computeHireSignal(atsScore, evalScore, integrityScore);

  const storedFw = candidate.framework_scores || {};
  const hasStoredFw =
    Number.isFinite(Number(storedFw.google_xyz)) &&
    Number(storedFw.google_xyz) > 0;

  let computedAnalysis = null;
  if (!hasStoredFw && candidate.resume_text) {
    computedAnalysis = analyzeResumeAgainstJob(candidate.resume_text, job || {});
  }

  const reqSkills = Array.isArray(job?.required_skills) ? job.required_skills : [];
  const candSkills = Array.isArray(candidate.extracted_skills)
    ? candidate.extracted_skills
    : [];
  const candSet = new Set(candSkills.map((s) => String(s).trim().toLowerCase()));
  const matchedSkills =
    computedAnalysis?.matchedSkills ||
    reqSkills.filter((s) => candSet.has(String(s).trim().toLowerCase()));
  const missingSkills =
    computedAnalysis?.missingSkills ||
    reqSkills.filter((s) => !candSet.has(String(s).trim().toLowerCase()));

  const skillMatrix = hasStoredFw
    ? Math.round(Number(storedFw.skill_matrix) || 0)
    : computedAnalysis?.frameworkScores?.skillMatrix ??
      (reqSkills.length > 0
        ? Math.round((matchedSkills.length / reqSkills.length) * 100)
        : atsScore);

  const frameworkScores = {
    googleXyz: hasStoredFw
      ? Math.round(Number(storedFw.google_xyz) || 0)
      : computedAnalysis?.frameworkScores?.googleXyz ??
        clamp(Math.round(atsScore * 0.92)),
    amazonStar: hasStoredFw
      ? Math.round(Number(storedFw.amazon_star) || 0)
      : computedAnalysis?.frameworkScores?.amazonStar ??
        clamp(
          evaluation?.star_breakdown?.overall ?? Math.round(atsScore * 0.88 + 6)
        ),
    skillMatrix,
    formatRigor: hasStoredFw
      ? Math.round(Number(storedFw.format_rigor) || 0)
      : computedAnalysis?.frameworkScores?.formatRigor ??
        clamp(Math.round(atsScore * 0.95)),
  };

  const strengths = [];
  if (atsScore >= 80) {
    strengths.push(`High role-CV alignment (${atsScore}% ATS · ${frameworkScores.googleXyz}% Google XYZ rigor).`);
  }
  if (matchedSkills.length > 0) {
    strengths.push(`Verified core stack proficiency: ${matchedSkills.slice(0, 4).join(', ')}.`);
  }
  if (evaluation && evalScore >= 75) {
    strengths.push(
      `Strong AI interview score (${evalScore}% composite, ${evaluation.technical_score}% technical).`
    );
  }
  if (integrityScore !== null && integrityScore >= 90) {
    strengths.push(`High proctoring integrity (${integrityScore}% trust score · clean telemetry).`);
  }
  if (strengths.length === 0) {
    strengths.push(`Initial screening completed (${skillMatrix}% skill matrix alignment).`);
  }

  const risks = [];
  if (missingSkills.length > 0) {
    risks.push(`Missing ${missingSkills.length} required skill(s): ${missingSkills.join(', ')}.`);
  }
  if (frameworkScores.googleXyz < 65) {
    risks.push(`Low Google XYZ impact score (${frameworkScores.googleXyz}%): resume lacks quantified metrics.`);
  }
  const tabSwitches = Number(session?.tab_switches) || 0;
  if (tabSwitches > 0 || (integrityScore !== null && integrityScore < 85)) {
    risks.push(
      `Proctoring telemetry alerts: ${tabSwitches} tab switch(es), integrity ${integrityScore ?? 80}%.`
    );
  }
  if (evaluation && Number(evaluation.technical_score) < 65) {
    risks.push(`Technical depth scored ${evaluation.technical_score}% during live AI evaluation.`);
  }
  if (risks.length === 0) {
    risks.push('No major screening or proctoring risks flagged at this stage.');
  }

  const storedProbes = candidate.cv_summary?.custom_probe_questions;
  const probeQuestions =
    Array.isArray(storedProbes) && storedProbes.length > 0
      ? storedProbes
      : generateCvProbeQuestions(
          {
            missingSkills,
            matchedSkills,
            detectedMetrics: computedAnalysis?.detectedMetrics || [],
            bulletAudit: computedAnalysis?.bulletAudit || [],
          },
          job || {}
        );

  const percentile =
    cohortRank?.percentile ??
    (Number.isFinite(Number(storedFw.percentile_rank))
      ? Math.round(Number(storedFw.percentile_rank))
      : clamp(atsScore));

  return {
    hireSignal,
    atsScore,
    evalScore,
    integrityScore,
    frameworkScores,
    matchedSkills,
    missingSkills,
    strengths: strengths.slice(0, 4),
    risks: risks.slice(0, 4),
    probeQuestions,
    cohort: {
      rank: cohortRank?.rank ?? 1,
      cohortSize: cohortRank?.cohortSize ?? 1,
      percentile,
      topLabel:
        cohortRank?.topLabel ||
        `Top ${Math.max(1, 100 - percentile + (percentile === 100 ? 0 : 1))}%`,
    },
  };
}
