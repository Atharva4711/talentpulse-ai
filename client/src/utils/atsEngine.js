/**
 * TalentPulse AI — Deterministic ATS Resume Analysis Engine
 * Performs keyword/skill matching, quantification detection, format auditing, and STAR signal extraction.
 */

const SKILL_ALIASES = {
  react: ['react', 'reactjs', 'react.js'],
  'node.js': ['node.js', 'nodejs', 'node js'],
  express: ['express', 'expressjs', 'express.js'],
  mongodb: ['mongodb', 'mongo', 'mongoose'],
  docker: ['docker', 'dockerfile', 'containers', 'containerized'],
  kubernetes: ['kubernetes', 'k8s', 'eks', 'gke'],
  aws: ['aws', 'amazon web services', 'ec2', 's3', 'lambda'],
  'ci/cd': ['ci/cd', 'cicd', 'github actions', 'jenkins', 'gitlab ci'],
  python: ['python', 'python3', 'django', 'flask', 'fastapi'],
  'database management': ['database management', 'dbms', 'sql', 'postgresql', 'mysql', 'relational database'],
  'data structures': ['data structures', 'dsa', 'algorithms', 'linked list', 'trees', 'graphs'],
  linux: ['linux', 'ubuntu', 'bash', 'shell scripting'],
  typescript: ['typescript', 'ts'],
  postgresql: ['postgresql', 'postgres'],
  redis: ['redis', 'in-memory cache'],
  hardware: ['hardware', 'motherboard', 'ram', 'workstation'],
  networking: ['networking', 'lan', 'tcp/ip', 'switches', 'routers', 'dns', 'dhcp'],
  troubleshooting: ['troubleshooting', 'diagnostics', 'root cause', 'debugging']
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
  'published',
  'validated',
  'improved',
  'resolved',
  'created',
  'maintained'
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
  situation: /\b(during|while|at|served|system|platform|production|campus|under load|peak|legacy)\b/gi,
  task: /\b(goal|objective|challenge|target|needed|required|constraint|ensure|stabilize|modernize)\b/gi,
  action: /\b(architected|engineered|built|implemented|designed|optimized|containerized|automated|configured|integrated|created|maintained|developed)\b/gi,
  result: /\b(reduced|increased|improved|achieved|eliminated|cut|serving|uptime|latency|faster|zero|\d+%|\d+ms)\b/gi
};

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?){1,2}\d{4,6}/;
const METRIC_REGEX =
  /(?:[₹$]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|lpa|ctc)\b)?|\b\d[\d,.]*\s?(?:%|k\+|m\+)|(?:\b\d[\d,.]*\s?(?:ms|s|sec|fps|rps|qps|x|k|m)\b)|\b\d[\d,]*\+?\s+(?:(?:monthly|daily|active|concurrent|total)\s+)*(?:users|candidates|students|requests|employees|microservices|pages|records|assessments|clients|endpoints|deployments|nodes|hours|days)\b)/gi;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTerm(textLower, term) {
  const normalized = term.trim().toLowerCase();
  if (!normalized) return false;
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(normalized)}([^a-z0-9]|$)`, 'i');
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
  const safeText = typeof resumeText === 'string' ? resumeText.trim() : '';

  if (!safeText) {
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
      starSignals: { situation: 0, task: 0, action: 0, result: 0, coveragePct: 0 }
    };
  }

  const textLower = safeText.toLowerCase();
  const words = safeText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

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

  // 2. Quantifiable metrics & action verbs
  const rawMetrics = safeText.match(METRIC_REGEX) || [];
  const detectedMetrics = Array.from(new Set(rawMetrics.map((m) => m.trim())));
  const matchedVerbs = ACTION_VERBS.filter((verb) => matchesTerm(textLower, verb));

  const quantificationScore = clamp(
    Math.round(Math.min(70, detectedMetrics.length * 14) + Math.min(30, matchedVerbs.length * 6))
  );

  // 3. Structural & formatting audit
  const hasEmail = EMAIL_REGEX.test(safeText);
  const digitRuns = safeText.replace(/[^\d]/g, '').length;
  const hasPhone = PHONE_REGEX.test(safeText) && digitRuns >= 10;

  const detectedSections = SECTION_PATTERNS.filter((sec) => sec.regex.test(safeText));
  const missingSections = SECTION_PATTERNS.filter((sec) => !sec.regex.test(safeText)).map((sec) => sec.label);
  const passiveHits = PASSIVE_PHRASES.filter((phrase) => textLower.includes(phrase));

  let lengthPoints = 0;
  if (wordCount >= 140) lengthPoints = 25;
  else if (wordCount >= 80) lengthPoints = 15;
  else if (wordCount >= 30) lengthPoints = 8;

  const rawFormatScore =
    (hasEmail ? 20 : 0) +
    (hasPhone ? 15 : 0) +
    detectedSections.length * 10 +
    lengthPoints -
    Math.min(15, passiveHits.length * 5);

  const formatScore = clamp(Math.round(rawFormatScore));

  // 4. Composite ATS score
  const atsScore = clamp(
    Math.round(skillMatchPct * 0.5 + quantificationScore * 0.25 + formatScore * 0.25)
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

  // 6. Red flags & targeted recommendations
  const redFlags = [];
  const recommendations = [];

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
    starSignals
  };
}
