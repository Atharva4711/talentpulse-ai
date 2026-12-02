/**
 * Client-side Resume File Parser (.pdf, .docx, .txt, .md) and Candidate Profile Extractor.
 * Uses dynamic imports for pdfjs-dist and mammoth so bundle splitting keeps initial load fast
 * and pure text profile helpers remain runnable in Node tests.
 */

const KNOWN_SKILLS = [
  'JavaScript',
  'TypeScript',
  'React',
  'Next.js',
  'Node.js',
  'Express',
  'MongoDB',
  'PostgreSQL',
  'MySQL',
  'Redis',
  'Python',
  'Java',
  'Spring Boot',
  'Go',
  'C++',
  'AWS',
  'GCP',
  'Azure',
  'Docker',
  'Kubernetes',
  'Terraform',
  'GraphQL',
  'REST API',
  'Microservices',
  'System Design',
  'CI/CD',
  'Git',
  'Tailwind CSS',
  'LLM',
  'Machine Learning',
  'TensorFlow',
  'PyTorch',
  'Pandas',
  'Figma',
  'Product Management',
  'Agile',
];

const HEADER_STOPWORDS =
  /\b(resume|curriculum vitae|cv|profile|summary|objective|experience|work history|education|skills|technical skills|projects|certifications|contact|portfolio|references|page \d+)\b/i;

const DEGREE_PATTERN =
  /\b(b\.?tech|b\.?e\.?|b\.?sc|b\.?s\.?|m\.?tech|m\.?s\.?|m\.?sc|mba|mca|bca|ph\.?d|bachelor(?:'s)?|master(?:'s)?|iit|nit|iiit|university|institute of technology|college of engineering)\b/i;

function normalizeText(raw = '') {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function deriveNameFromFilename(fileName = '') {
  if (!fileName) return '';
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/\b(resume|cv|updated|final|v\d+|20\d{2})\b/gi, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base || base.length < 3 || /\d/.test(base)) return '';
  return base
    .split(' ')
    .slice(0, 3)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function extractNameFromLines(lines, fallbackFileName) {
  for (const rawLine of lines.slice(0, 10)) {
    const firstSegment = rawLine.split(/\s*[|•·—–]\s*/)[0].trim();
    if (!firstSegment || firstSegment.length < 4 || firstSegment.length > 48) continue;
    if (
      /@|https?:\/\/|linkedin\.com|github\.com|\d{3,}/i.test(firstSegment) ||
      HEADER_STOPWORDS.test(firstSegment)
    ) {
      continue;
    }
    const clean = firstSegment.replace(/[,:;]+$/, '').trim();
    const words = clean.split(/\s+/);
    if (
      words.length >= 2 &&
      words.length <= 4 &&
      words.every((w) => /^[A-Za-z][A-Za-z'.-]*$/.test(w))
    ) {
      return words
        .map((w) =>
          w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w
        )
        .join(' ');
    }
  }
  return deriveNameFromFilename(fallbackFileName);
}

function extractExperienceYears(text) {
  const explicitMatch = text.match(
    /(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp|in\s+[A-Za-z])/i
  );
  if (explicitMatch) {
    const val = Math.round(Number(explicitMatch[1]));
    if (Number.isFinite(val) && val >= 0 && val <= 45) return val;
  }

  const currentYear = new Date().getFullYear();
  const rangeRegex = /(20\d{2}|19\d{2})\s*[-–—to]+\s*(present|current|now|20\d{2})/gi;
  let earliest = null;
  let latest = null;
  let match = rangeRegex.exec(text);
  while (match !== null) {
    const startY = Number(match[1]);
    const endRaw = match[2].toLowerCase();
    const endY = /present|current|now/.test(endRaw) ? currentYear : Number(endRaw);
    if (startY >= 1990 && endY >= startY && endY <= currentYear + 1) {
      earliest = earliest === null ? startY : Math.min(earliest, startY);
      latest = latest === null ? endY : Math.max(latest, endY);
    }
    match = rangeRegex.exec(text);
  }
  if (earliest !== null && latest !== null && latest > earliest) {
    return Math.min(40, Math.max(1, latest - earliest));
  }
  return /\b(fresher|intern|student|undergraduate|graduating)\b/i.test(text) ? 0 : null;
}

function extractPhoneFromText(text) {
  const candidates =
    text.match(
      /(?:\+\d{1,3}[ \t.-]?)?(?:\(\d{2,5}\)[ \t.-]?|\d{2,5}[ \t.-]?){1,4}\d{3,6}/g
    ) || [];
  for (const raw of candidates) {
    const clean = raw.trim();
    if (/^(?:19|20)\d{2}[ \t.-]+(?:19|20)\d{2}/.test(clean)) continue;
    const digits = clean.replace(/[^\d]/g, '');
    if (digits.length >= 10 && digits.length <= 15) {
      return clean;
    }
  }
  return '';
}

/**
 * Extracts structured candidate profile fields from normalized resume text.
 * @param {string} resumeText
 * @param {string} [fallbackFileName]
 */
export function extractCandidateProfile(resumeText = '', fallbackFileName = '') {
  const text = normalizeText(resumeText);
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const validPhone = extractPhoneFromText(text);

  const eduLine =
    lines.find((line) => DEGREE_PATTERN.test(line) && line.length <= 120) || '';

  const skills = KNOWN_SKILLS.filter((skill) => {
    const pattern = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegex(skill)}(?:$|[^A-Za-z0-9])`, 'i');
    return pattern.test(text);
  });

  return {
    full_name: extractNameFromLines(lines, fallbackFileName),
    email: emailMatch ? emailMatch[0].toLowerCase() : '',
    phone: validPhone ? validPhone.trim() : '',
    education: eduLine.replace(/^[-•*]\s*/, '').slice(0, 96),
    experience_years: extractExperienceYears(text),
    skills: skills.slice(0, 14),
  };
}

const MAX_RESUME_FILE_BYTES = 5 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 32000;

/**
 * Verifies real binary magic headers before passing file buffers into pdfjs/mammoth parsers.
 * Blocks disguised executables (MZ / ELF / scripts) and corrupted headers.
 */
export function verifyFileMagicBytes(arrayBuffer, fileName = '', mimeType = '') {
  const bytes = ArrayBuffer.isView(arrayBuffer)
    ? new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength)
    : new Uint8Array(arrayBuffer || 0);
  if (bytes.length === 0 || bytes.length > MAX_RESUME_FILE_BYTES) {
    throw new Error(`File "${fileName}" is empty or exceeds the 5 MB security limit.`);
  }

  // Reject Windows PE (MZ) or Linux ELF binaries disguised with document extensions
  if (
    (bytes[0] === 0x4d && bytes[1] === 0x5a) ||
    (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46)
  ) {
    throw new Error(`Security Alert: Executable binary header blocked inside "${fileName}".`);
  }

  const lowerName = String(fileName).toLowerCase();
  const extMatch = lowerName.match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  if (ext === 'pdf' || mimeType === 'application/pdf') {
    const sig = String.fromCharCode(...bytes.subarray(0, 5));
    if (sig !== '%PDF-') {
      throw new Error(`Invalid PDF signature inside "${fileName}" (expected %PDF- header).`);
    }
    return 'pdf';
  }

  if (
    ext === 'docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05);
    if (!isZip) {
      throw new Error(`Invalid DOCX ZIP archive signature inside "${fileName}".`);
    }
    return 'docx';
  }

  const isAllowedTextExt = ['txt', 'md', 'markdown', 'csv'].includes(ext);
  const isSafeTextMime = ['text/plain', 'text/markdown', 'text/csv'].includes(String(mimeType).toLowerCase());
  if (isAllowedTextExt || (!ext && isSafeTextMime)) {
    if (bytes.includes(0x00)) {
      throw new Error(`Binary NUL bytes rejected inside plain-text file "${fileName}".`);
    }
    return ext || 'txt';
  }

  throw new Error(`Unsupported file type ".${ext || 'unknown'}". Allowed: .pdf, .docx, .txt, .md.`);
}

async function extractPdfText(arrayBuffer) {
  const pdfjs = await import('pdfjs-dist');
  const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  if (pdfjs.GlobalWorkerOptions && workerMod?.default) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdfDoc = await loadingTask.promise;
  const pageTexts = [];

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    let currentY = null;
    const chunks = [];

    for (const item of content.items || []) {
      const str = typeof item.str === 'string' ? item.str : '';
      if (!str.trim() && !item.hasEOL) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : currentY;
      if (currentY !== null && y !== null && Math.abs(y - currentY) > 4) {
        chunks.push('\n');
      } else if (chunks.length > 0 && !chunks[chunks.length - 1].endsWith('\n')) {
        chunks.push(' ');
      }
      chunks.push(str);
      if (item.hasEOL) chunks.push('\n');
      currentY = y;
    }
    pageTexts.push(chunks.join('').trim());
  }

  return {
    text: normalizeText(pageTexts.join('\n\n')),
    pageCount: pdfDoc.numPages,
  };
}

async function extractDocxText(arrayBuffer) {
  const mod = await import('mammoth/mammoth.browser.min.js');
  const mammoth = mod?.default?.extractRawText ? mod.default : mod;
  if (!mammoth || typeof mammoth.extractRawText !== 'function') {
    throw new Error('DOCX parser failed to initialize in browser.');
  }
  const result = await mammoth.extractRawText({ arrayBuffer });
  return {
    text: normalizeText(result?.value || ''),
    pageCount: null,
  };
}

/**
 * Parses an uploaded CV/resume File (.pdf, .docx, .txt, .md) cleanly in the browser.
 * @param {File} file
 */
export async function parseResumeFile(file) {
  if (!file) {
    throw new Error('No resume file provided.');
  }
  const fileName = file.name || 'resume.txt';
  const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  if (ext === 'doc') {
    throw new Error(
      `Legacy .doc files are binary Word 97-2003 format. Please re-save "${fileName}" as .docx or .pdf.`
    );
  }

  let parsed = { text: '', pageCount: null };
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    const detectedType = verifyFileMagicBytes(buffer, fileName, file.type || '');
    if (detectedType === 'pdf') {
      parsed = await extractPdfText(buffer);
    } else if (detectedType === 'docx') {
      parsed = await extractDocxText(buffer);
    } else {
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
      parsed = { text: normalizeText(decoded).slice(0, MAX_EXTRACTED_CHARS), pageCount: null };
    }
  } else if (
    ['txt', 'md', 'markdown', 'csv'].includes(ext) ||
    String(file.type || '').startsWith('text/')
  ) {
    parsed = {
      text: normalizeText(await file.text()).slice(0, MAX_EXTRACTED_CHARS),
      pageCount: null,
    };
  } else {
    throw new Error(
      `Unsupported file format ".${ext || 'unknown'}". Upload a .pdf, .docx, .txt, or .md resume.`
    );
  }

  if (!parsed.text) {
    throw new Error(
      `No selectable text could be extracted from "${fileName}". If it is a scanned image PDF, export it with OCR text first.`
    );
  }

  const wordCount = parsed.text.split(/\s+/).filter(Boolean).length;
  const profile = extractCandidateProfile(parsed.text, fileName);

  return {
    text: parsed.text,
    fileName,
    fileType: ext || 'txt',
    pageCount: parsed.pageCount,
    wordCount,
    profile,
  };
}
