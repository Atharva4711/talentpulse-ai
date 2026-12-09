/**
 * TalentPulse AI — Offline Fallback Data & Benchmark Assets
 * Schema-aligned with MongoDB models in `server/models/` and `server/seeders/cleanAndSeedDB.js`.
 */

export const FALLBACK_HEALTH = {
  status: 'fallback',
  platform: 'TalentPulse AI Client Fallback Engine',
  leads: ['Atharva Teli', 'Viraj'],
  database: {
    status: 'offline_fallback',
    name: 'talentpulse_local_cache',
    host: 'browser-memory',
    cluster: 'Local Resilience Mode'
  },
  timestamp: '2026-10-15T09:00:00.000Z'
};

/**
 * Mirrors `JobOpeningSchema` (`server/models/JobOpening.js`).
 */
export const FALLBACK_OPENINGS = [
  {
    opening_id: 'JOB-POLY-01',
    tenant_id: 'govt_polytechnic',
    title: 'Lecturer in Information Technology',
    department: 'Information Technology',
    description:
      'Conduct classroom lectures, manage database and programming lab sessions, and mentor diploma engineering students.',
    required_skills: ['Python', 'Database Management', 'Data Structures', 'Linux'],
    min_experience_years: 2,
    vacancies: 2,
    salary_range: '₹56,100 - ₹1,77,500 (Level 10)',
    status: 'active',
    createdAt: '2026-09-10T08:30:00.000Z'
  },
  {
    opening_id: 'JOB-POLY-02',
    tenant_id: 'govt_polytechnic',
    title: 'Junior ERP Developer',
    department: 'Campus Automation Cell',
    description:
      'Maintain institutional student ERP, digital fee gateway, attendance automation, and online examination portals.',
    required_skills: ['React', 'Node.js', 'Express', 'MongoDB'],
    min_experience_years: 1,
    vacancies: 1,
    salary_range: '₹40,000 - ₹60,000 / month',
    status: 'active',
    createdAt: '2026-09-14T10:15:00.000Z'
  },
  {
    opening_id: 'JOB-POLY-03',
    tenant_id: 'govt_polytechnic',
    title: 'Computer Laboratory Technician',
    department: 'Computer Engineering',
    description:
      'Maintain campus LAN cabling, configure managed switches, and administer dual-boot Windows/Linux workstations.',
    required_skills: ['Hardware', 'Networking', 'Troubleshooting', 'Linux'],
    min_experience_years: 1,
    vacancies: 3,
    salary_range: '₹25,000 - ₹35,000 / month',
    status: 'active',
    createdAt: '2026-09-18T11:00:00.000Z'
  },
  {
    opening_id: 'JOB-APEX-01',
    tenant_id: 'apex_systems',
    title: 'Full-Stack MERN Engineer',
    department: 'Enterprise Engineering',
    description:
      'Build scalable React + Node.js WebRTC interview rooms, resilient REST gateways, and high-throughput MongoDB pipelines.',
    required_skills: ['React', 'Node.js', 'Express', 'MongoDB', 'Docker'],
    min_experience_years: 2,
    vacancies: 3,
    salary_range: '₹8,00,000 - ₹14,00,000 CTC',
    status: 'active',
    createdAt: '2026-09-20T09:45:00.000Z'
  },
  {
    opening_id: 'JOB-APEX-02',
    tenant_id: 'apex_systems',
    title: 'Cloud DevOps & Infrastructure Lead',
    department: 'Cloud Operations',
    description:
      'Manage AWS cloud deployments, containerized microservices, automated CI/CD pipelines, and high-availability clusters.',
    required_skills: ['Docker', 'Kubernetes', 'AWS', 'CI/CD'],
    min_experience_years: 3,
    vacancies: 2,
    salary_range: '₹12,00,000 - ₹18,00,000 CTC',
    status: 'active',
    createdAt: '2026-09-24T14:20:00.000Z'
  },
  {
    opening_id: 'JOB-APEX-03',
    tenant_id: 'apex_systems',
    title: 'Backend API & Systems Engineer',
    department: 'Core Platform Services',
    description:
      'Design low-latency REST and WebSocket services, distributed caching layers, and automated telemetry collectors.',
    required_skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker'],
    min_experience_years: 2,
    vacancies: 2,
    salary_range: '₹10,00,000 - ₹15,50,000 CTC',
    status: 'active',
    createdAt: '2026-09-29T12:00:00.000Z'
  }
];

/**
 * Mirrors `CandidateSchema` (`server/models/Candidate.js`).
 */
export const FALLBACK_CANDIDATES = [
  {
    candidate_id: 'CAND-8921',
    tenant_id: 'govt_polytechnic',
    opening_id: 'JOB-POLY-01',
    full_name: 'Sarah Jones',
    email: 'sarah.jones@example.com',
    phone: '+91 98234 56781',
    resume_url: '/resumes/sarah_jones_cv.pdf',
    extracted_skills: ['Python', 'Database Management', 'Data Structures', 'PostgreSQL', 'Linux'],
    ats_score: 94.5,
    status: 'shortlisted',
    interview_token: 'TP-POLY-8921',
    createdAt: '2026-10-01T09:15:00.000Z'
  },
  {
    candidate_id: 'CAND-8922',
    tenant_id: 'govt_polytechnic',
    opening_id: 'JOB-POLY-02',
    full_name: 'Rohan Verma',
    email: 'rohan.verma@example.edu',
    phone: '+91 98345 67892',
    resume_url: '/resumes/rohan_verma_cv.pdf',
    extracted_skills: ['React', 'Node.js', 'Express', 'MongoDB'],
    ats_score: 91.0,
    status: 'evaluated',
    interview_token: 'TP-POLY-8922',
    createdAt: '2026-10-02T11:30:00.000Z'
  },
  {
    candidate_id: 'CAND-8923',
    tenant_id: 'apex_systems',
    opening_id: 'JOB-APEX-01',
    full_name: 'Priya Sharma',
    email: 'priya.sharma@apex.internal',
    phone: '+91 98112 33445',
    resume_url: '/resumes/priya_sharma_cv.pdf',
    extracted_skills: ['React', 'Node.js', 'Express', 'MongoDB', 'Docker'],
    ats_score: 96.0,
    status: 'shortlisted',
    interview_token: 'TP-APEX-8923',
    createdAt: '2026-10-03T10:00:00.000Z'
  },
  {
    candidate_id: 'CAND-8924',
    tenant_id: 'govt_polytechnic',
    opening_id: 'JOB-POLY-03',
    full_name: 'Siddharth Kulkarni',
    email: 'siddharth.k@example.in',
    phone: '+91 97654 32109',
    resume_url: '/resumes/siddharth_kulkarni_cv.pdf',
    extracted_skills: ['Hardware', 'Networking', 'Linux', 'Troubleshooting'],
    ats_score: 84.0,
    status: 'interview_scheduled',
    interview_token: 'TP-POLY-8924',
    createdAt: '2026-10-05T13:45:00.000Z'
  },
  {
    candidate_id: 'CAND-8925',
    tenant_id: 'apex_systems',
    opening_id: 'JOB-APEX-02',
    full_name: 'Ananya Deshmukh',
    email: 'ananya.deshmukh@cloudmail.io',
    phone: '+91 98221 77889',
    resume_url: '/resumes/ananya_deshmukh_cv.pdf',
    extracted_skills: ['Docker', 'Kubernetes', 'AWS', 'CI/CD'],
    ats_score: 89.5,
    status: 'evaluated',
    interview_token: 'TP-APEX-8925',
    createdAt: '2026-10-06T15:20:00.000Z'
  },
  {
    candidate_id: 'CAND-8926',
    tenant_id: 'apex_systems',
    opening_id: 'JOB-APEX-01',
    full_name: 'Kabir Malhotra',
    email: 'kabir.m@devmail.com',
    phone: '+91 98109 65432',
    resume_url: '/resumes/kabir_malhotra_cv.pdf',
    extracted_skills: ['React', 'Node.js', 'MongoDB'],
    ats_score: 69.5,
    status: 'screening',
    interview_token: 'TP-APEX-8926',
    createdAt: '2026-10-08T16:10:00.000Z'
  }
];

/**
 * Mirrors `EvaluationSchema` (`server/models/Evaluation.js`).
 */
export const FALLBACK_EVALUATIONS = [
  {
    evaluation_id: 'EVAL-301',
    candidate_id: 'CAND-8921',
    opening_id: 'JOB-POLY-01',
    tenant_id: 'govt_polytechnic',
    composite_score: 92.5,
    technical_score: 94.0,
    communication_score: 91.0,
    problem_solving_score: 92.5,
    integrity_score: 100,
    proctoring_flags: {
      tab_switches: 0,
      gaze_deviations: 0,
      multiple_faces_detected: 0
    },
    star_breakdown: {
      situation: 'Explains relational indexing and query optimization on student records.',
      task: 'Demonstrated query execution plan and B-Tree structure design.',
      action: 'Implemented composite index reducing execution latency from 450ms to 12ms.',
      result: 'Proved mastery in database systems suitable for teaching diploma students.'
    },
    acoustic_metrics: {
      average_wpm: 138,
      filler_words_count: 2,
      speech_confidence: 0.92
    },
    verdict: 'Strong Hire — Recommend for Lecturer Appointment Order',
    createdAt: '2026-10-04T11:20:00.000Z'
  },
  {
    evaluation_id: 'EVAL-302',
    candidate_id: 'CAND-8923',
    opening_id: 'JOB-APEX-01',
    tenant_id: 'apex_systems',
    composite_score: 95.0,
    technical_score: 97.0,
    communication_score: 93.0,
    problem_solving_score: 95.0,
    integrity_score: 100,
    proctoring_flags: {
      tab_switches: 0,
      gaze_deviations: 0,
      multiple_faces_detected: 0
    },
    star_breakdown: {
      situation: 'Explained scaling WebRTC peer connections and Mongoose schemas.',
      task: 'Designed high-concurrency interview room signaling pipeline.',
      action: 'Applied WebSocket event throttling and Mongoose compound index optimizations.',
      result: 'Achieved 60 FPS real-time feedback with zero frame drops.'
    },
    acoustic_metrics: {
      average_wpm: 142,
      filler_words_count: 1,
      speech_confidence: 0.95
    },
    verdict: 'Selected for Offer — Issue Corporate Offer Letter (12 LPA)',
    createdAt: '2026-10-05T14:10:00.000Z'
  },
  {
    evaluation_id: 'EVAL-303',
    candidate_id: 'CAND-8922',
    opening_id: 'JOB-POLY-02',
    tenant_id: 'govt_polytechnic',
    composite_score: 84.5,
    technical_score: 86.0,
    communication_score: 82.0,
    problem_solving_score: 85.5,
    integrity_score: 97,
    proctoring_flags: {
      tab_switches: 0,
      gaze_deviations: 1,
      multiple_faces_detected: 0
    },
    star_breakdown: {
      situation: 'Campus fee reconciliation portal experienced timeouts during exam registration.',
      task: 'Stabilize Node.js transaction workflow and eliminate duplicate receipts.',
      action: 'Added idempotent payment tokens and indexed MongoDB receipt queries.',
      result: 'Zero duplicate ledger entries across 4,200 student submissions.'
    },
    acoustic_metrics: {
      average_wpm: 129,
      filler_words_count: 4,
      speech_confidence: 0.87
    },
    verdict: 'Recommended for Shortlist — Technical Panel Verification',
    createdAt: '2026-10-06T10:35:00.000Z'
  },
  {
    evaluation_id: 'EVAL-304',
    candidate_id: 'CAND-8925',
    opening_id: 'JOB-APEX-02',
    tenant_id: 'apex_systems',
    composite_score: 88.0,
    technical_score: 90.0,
    communication_score: 85.0,
    problem_solving_score: 89.0,
    integrity_score: 100,
    proctoring_flags: {
      tab_switches: 0,
      gaze_deviations: 0,
      multiple_faces_detected: 0
    },
    star_breakdown: {
      situation: 'Production Kubernetes cluster suffered rolling deployment downtime during peak load.',
      task: 'Eliminate zero-downtime deployment failures and tighten CI/CD guardrails.',
      action: 'Configured readiness probes, PodDisruptionBudgets, and canary rollouts on AWS EKS.',
      result: 'Cut rollback frequency by 78% and maintained 99.98% uptime.'
    },
    acoustic_metrics: {
      average_wpm: 134,
      filler_words_count: 3,
      speech_confidence: 0.90
    },
    verdict: 'Strong Hire — Proceed to Final DevOps Leadership Review',
    createdAt: '2026-10-07T17:00:00.000Z'
  }
];

/**
 * Mirrors `OfficialLetterSchema` (`server/models/OfficialLetter.js`).
 */
export const FALLBACK_LETTERS = [
  {
    letter_id: 'LTR-POLY-2026-001',
    candidate_id: 'CAND-8921',
    tenant_id: 'govt_polytechnic',
    letter_type: 'appointment_order',
    candidate_name: 'Sarah Jones',
    designation: 'Lecturer in Information Technology',
    department: 'Department of Information Technology',
    compensation_details: 'Pay Matrix Level 10 (₹56,100 basic + DA + HRA)',
    joining_date: '01-Nov-2026',
    is_sealed: true,
    issued_by: 'Office of the Principal, Government Polytechnic Institute',
    createdAt: '2026-10-09T10:00:00.000Z'
  },
  {
    letter_id: 'LTR-APEX-2026-001',
    candidate_id: 'CAND-8923',
    tenant_id: 'apex_systems',
    letter_type: 'offer_letter',
    candidate_name: 'Priya Sharma',
    designation: 'Full-Stack MERN Engineer',
    department: 'Enterprise Engineering Group',
    compensation_details: 'Fixed CTC ₹12,00,000 per annum + Performance Bonus',
    joining_date: '15-Oct-2026',
    is_sealed: true,
    issued_by: 'Talent Acquisition Director, Apex Software Systems',
    createdAt: '2026-10-09T11:30:00.000Z'
  }
];

/**
 * 3 One-Click Benchmark Resumes for Module 1 (ATS Scanner).
 * Calibrated for `JOB-APEX-01` (Full-Stack MERN Engineer) and general technical grading.
 */
export const SAMPLE_RESUMES = [
  {
    id: 'resume-high-match',
    label: 'High Match Benchmark (~92%)',
    tier: 'high',
    targetOpeningId: 'JOB-APEX-01',
    candidateName: 'Priya Sharma',
    text: `PRIYA SHARMA
Email: priya.sharma@apex.internal | Phone: +91 98112 33445 | Bengaluru, India

SUMMARY
Full-Stack MERN Engineer with 3+ years of experience building real-time WebRTC platforms and high-throughput REST APIs.

EXPERIENCE
Senior Software Engineer — FinStack Cloud (2024 – Present)
- Architected React and Node.js interview telemetry dashboards serving 18,000+ monthly active candidates with 99.95% uptime.
- Engineered Express middleware and compound MongoDB indexes that reduced p95 API latency from 420ms to 38ms.
- Containerized microservices using Docker and automated CI/CD release workflows.

Software Engineer — PulseGrid Labs (2022 – 2024)
- Implemented WebSocket event throttling in Node.js and Express, stabilizing live audio streams.
- Built reusable React component primitives for candidate assessment rooms.

PROJECTS
Real-Time ATS & Proctoring Engine
- Designed deterministic scoring modules using React, Express, MongoDB, and Docker for enterprise hiring pipelines.

SKILLS
React, Node.js, Express, MongoDB, Docker, JavaScript, REST APIs, Git

EDUCATION
B.Tech in Computer Science & Engineering — Pune Institute of Technology (2022)`
  },
  {
    id: 'resume-median-match',
    label: 'Median Match Benchmark (~68%)',
    tier: 'median',
    targetOpeningId: 'JOB-APEX-01',
    candidateName: 'Kabir Malhotra',
    text: `KABIR MALHOTRA
Email: kabir.m@devmail.com | Phone: +91 98109 65432 | Pune, India

EXPERIENCE
Junior Web Developer — BrightWave Digital (2024 – Present)
- Developed client dashboards in React and integrated backend endpoints built with Node.js.
- Maintained MongoDB collections for an internal ticketing system used by 450 employees.
- Responsible for updating UI forms and fixing CSS layout bugs across internal portals.
- Collaborated with senior engineers and deployed sprint updates using Git workflows.

PROJECTS
Campus Event Portal
- Created a React web application with basic authentication and MongoDB storage for student registrations.
- Improved page load speed by 15% by compressing image assets and streamlining API calls.

SKILLS
React, Node.js, MongoDB, HTML, CSS, JavaScript, Tailwind

EDUCATION
B.E. in Information Technology — Savitribai Phule University (2024)`
  },
  {
    id: 'resume-flawed-match',
    label: 'Flawed Match Benchmark (~42%)',
    tier: 'flawed',
    targetOpeningId: 'JOB-APEX-01',
    candidateName: 'Aarav Kulkarni',
    text: `AARAV KULKARNI
Email: aarav.dev@example.com

OBJECTIVE
Looking for a challenging position where I can utilize my skills and grow professionally in a dynamic team while learning new technologies every day.

EXPERIENCE
Web Intern — Local IT Solutions (2025)
- Responsible for helping with React pages and working on basic website layouts for local clients.
- Built small HTML forms, maintained simple Node.js scripts, and created static landing pages during the internship period.
- Duties included attending team meetings, updating text content, and checking minor UI bugs across web views.
- Assisted senior staff with miscellaneous technical documentation and office tasks.

SKILLS
React, Node.js, HTML, MS Office, Communication, Teamwork

EDUCATION
Diploma in Computer Engineering (2025)`
  }
];

/**
 * 3 Algorithmic JS Coding Challenges for Module 2 (Technical Lab).
 */
export const CODING_CHALLENGES = [
  {
    id: 'two-sum',
    title: 'Two Sum',
    difficulty: 'Easy',
    fnName: 'twoSum',
    prompt:
      'Given an array of integers `nums` and an integer `target`, return the indices `[i, j]` (`i < j`) of the two numbers such that they add up to `target`. Assume each input has exactly one valid solution.',
    starterCode: `function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const complement = target - nums[i];
    if (seen.has(complement)) {
      return [seen.get(complement), i];
    }
    seen.set(nums[i], i);
  }
  return [];
}`,
    tests: [
      { label: 'Standard pair [2, 7, 11, 15], target 9', inputArgs: [[2, 7, 11, 15], 9], expected: [0, 1] },
      { label: 'Middle pair [3, 2, 4], target 6', inputArgs: [[3, 2, 4], 6], expected: [1, 2] },
      { label: 'Duplicate values [3, 3], target 6', inputArgs: [[3, 3], 6], expected: [0, 1] },
      { label: 'Negative numbers [-3, 4, 3, 90], target 0', inputArgs: [[-3, 4, 3, 90], 0], expected: [0, 2] }
    ]
  },
  {
    id: 'valid-parentheses',
    title: 'Valid Parentheses',
    difficulty: 'Easy',
    fnName: 'isValid',
    prompt:
      'Given a string `s` containing only `(`, `)`, `{`, `}`, `[`, `]`, return `true` if open brackets are closed by the same type of brackets in the correct order, and `false` otherwise.',
    starterCode: `function isValid(s) {
  const pairs = { ')': '(', '}': '{', ']': '[' };
  const stack = [];
  for (const ch of s) {
    if (ch === '(' || ch === '{' || ch === '[') {
      stack.push(ch);
    } else if (stack.pop() !== pairs[ch]) {
      return false;
    }
  }
  return stack.length === 0;
}`,
    tests: [
      { label: 'Simple pair "()"', inputArgs: ['()'], expected: true },
      { label: 'Sequential pairs "()[]{}"', inputArgs: ['()[]{}'], expected: true },
      { label: 'Mismatched "(]"', inputArgs: ['(]'], expected: false },
      { label: 'Deeply nested "([{}])"', inputArgs: ['([{}])'], expected: true },
      { label: 'Unclosed openers "((("', inputArgs: ['((('], expected: false }
    ]
  },
  {
    id: 'merge-intervals',
    title: 'Merge Intervals',
    difficulty: 'Medium',
    fnName: 'merge',
    prompt:
      'Given an array of `intervals` where `intervals[i] = [start, end]`, merge all overlapping intervals and return an array of non-overlapping intervals sorted by start time.',
    starterCode: `function merge(intervals) {
  if (!intervals.length) return [];
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged = [[...sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i];
    const last = merged[merged.length - 1];
    if (start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}`,
    tests: [
      {
        label: 'Standard overlaps [[1,3],[2,6],[8,10],[15,18]]',
        inputArgs: [[[1, 3], [2, 6], [8, 10], [15, 18]]],
        expected: [[1, 6], [8, 10], [15, 18]]
      },
      {
        label: 'Touching boundaries [[1,4],[4,5]]',
        inputArgs: [[[1, 4], [4, 5]]],
        expected: [[1, 5]]
      },
      {
        label: 'Unsorted & fully contained [[4,7],[1,8],[2,3]]',
        inputArgs: [[[4, 7], [1, 8], [2, 3]]],
        expected: [[1, 8]]
      },
      {
        label: 'Empty input []',
        inputArgs: [[]],
        expected: []
      }
    ]
  }
];

/**
 * 4 Core CS Multiple-Choice Questions (OS, DBMS, DSA, CN) for Module 2.
 */
export const CS_QUIZ_BANK = [
  {
    id: 'cs-os-1',
    topic: 'Operating Systems (OS)',
    question:
      'Which of the following is NOT one of the four Coffman necessary conditions for a deadlock to occur?',
    options: [
      'Mutual Exclusion',
      'Preemptive Scheduling',
      'Hold and Wait',
      'Circular Wait'
    ],
    correctIndex: 1,
    explanation:
      'Deadlock requires Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait. Preemptive scheduling allows resource reclamation and helps prevent deadlocks.'
  },
  {
    id: 'cs-dbms-1',
    topic: 'Database Management Systems (DBMS)',
    question:
      'Why do relational databases and MongoDB primarily use B-Tree / B+ Tree structures for range-query indexes rather than Hash indexes?',
    options: [
      'B+ Trees eliminate all disk I/O by fitting completely inside CPU L1 cache',
      'Hash indexes cannot enforce primary key uniqueness',
      'B+ Trees preserve sorted key order, enabling efficient O(log N) range scans and prefix queries',
      'B+ Trees automatically compress JSON documents without extra memory'
    ],
    correctIndex: 2,
    explanation:
      'Hash indexes excel at O(1) exact equality lookups, whereas B+ Trees store keys in sorted order with linked leaf pages, making range queries (`>`, `<`, `BETWEEN`) fast.'
  },
  {
    id: 'cs-dsa-1',
    topic: 'Data Structures & Algorithms (DSA)',
    question:
      'What is the worst-case time complexity of inserting N elements into a Min-Heap one by one versus building a Min-Heap bottom-up via heapify?',
    options: [
      'O(N log N) for sequential insertion, O(N) for bottom-up heapify',
      'O(N) for sequential insertion, O(N log N) for bottom-up heapify',
      'O(N^2) for sequential insertion, O(N log N) for bottom-up heapify',
      'O(log N) for both approaches'
    ],
    correctIndex: 0,
    explanation:
      'Inserting N items individually takes up to O(log N) per sift-up -> O(N log N). Floyd’s bottom-up heapify weights sift-downs across geometric levels and completes in O(N).'
  },
  {
    id: 'cs-cn-1',
    topic: 'Computer Networks (CN)',
    question:
      'During a standard TCP 3-way handshake, what is the exact sequence of control flags exchanged between Client and Server?',
    options: [
      'Client sends ACK -> Server sends SYN -> Client sends FIN',
      'Client sends SYN -> Server sends SYN-ACK -> Client sends ACK',
      'Client sends SYN-ACK -> Server sends SYN -> Client sends ACK',
      'Client sends RST -> Server sends SYN-ACK -> Client sends SYN'
    ],
    correctIndex: 1,
    explanation:
      'TCP establishes bidirectional sequence numbers via SYN (Client -> Server), SYN-ACK (Server -> Client), and final ACK (Client -> Server).'
  }
];

/**
 * Role-aware behavioral & technical interview prompts for Module 3 (AI Interview Room).
 */
export const INTERVIEW_PROMPTS = [
  {
    id: 'int-apex-1',
    tenantId: 'apex_systems',
    roleTag: 'fullstack',
    category: 'Technical Architecture',
    difficulty: 'Medium',
    prompt:
      'Walk me through how you would diagnose and fix an API endpoint in Node.js + MongoDB whose p95 latency jumped from 45ms to 900ms under concurrent load.'
  },
  {
    id: 'int-apex-2',
    tenantId: 'apex_systems',
    roleTag: 'fullstack',
    category: 'System Design',
    difficulty: 'Hard',
    prompt:
      'How do you keep a real-time React + WebRTC interview interface responsive at 60 FPS while simultaneously streaming audio telemetry and saving evaluation drafts?'
  },
  {
    id: 'int-apex-3',
    tenantId: 'apex_systems',
    roleTag: 'devops',
    category: 'Cloud & Reliability',
    difficulty: 'Medium',
    prompt:
      'Describe a production deployment or container incident you resolved using Docker, Kubernetes, or CI/CD guardrails. What changed permanently afterward?'
  },
  {
    id: 'int-poly-1',
    tenantId: 'govt_polytechnic',
    roleTag: 'lecturer',
    category: 'Pedagogy & Core CS',
    difficulty: 'Medium',
    prompt:
      'How would you explain B-Tree database indexing and query execution plans to second-year diploma students so they understand both theory and practical SQL tuning?'
  },
  {
    id: 'int-poly-2',
    tenantId: 'govt_polytechnic',
    roleTag: 'lecturer',
    category: 'Lab & Systems Management',
    difficulty: 'Medium',
    prompt:
      'Tell me about a time you modernized a lab curriculum, Linux environment, or campus software system with strict resource constraints. What measurable impact did it achieve?'
  },
  {
    id: 'int-gen-1',
    tenantId: 'all',
    roleTag: 'general',
    category: 'Behavioral (STAR)',
    difficulty: 'Medium',
    prompt:
      'Describe a high-stakes technical disagreement or tight deadline where you had to align stakeholders and ship a reliable fallback. Use Situation, Task, Action, and Result.'
  },
  {
    id: 'int-gen-2',
    tenantId: 'all',
    roleTag: 'general',
    category: 'Code Quality & Ownership',
    difficulty: 'Medium',
    prompt:
      'Tell me about a subtle bug or security/integrity issue you caught before release. How did you verify the root cause and prevent regression?'
  }
];

/**
 * Mirrors `AssessmentSubmissionSchema` (`server/models/AssessmentSubmission.js`).
 */
export const FALLBACK_ASSESSMENTS = [
  {
    submission_id: 'SUB-101',
    candidate_id: 'CAND-8923',
    opening_id: 'JOB-APEX-01',
    tenant_id: 'apex_systems',
    challenge_id: 'two-sum',
    challenge_title: 'Two Sum Index Lookup',
    language: 'javascript',
    tests_passed: 4,
    tests_total: 4,
    runtime_ms: 0.3,
    cs_quiz_score: 100,
    tab_switches: 0,
    integrity_score: 100,
    createdAt: '2026-10-05T11:15:00.000Z'
  },
  {
    submission_id: 'SUB-102',
    candidate_id: 'CAND-8922',
    opening_id: 'JOB-POLY-02',
    tenant_id: 'govt_polytechnic',
    challenge_id: 'valid-parentheses',
    challenge_title: 'Balanced Bracket Validator',
    language: 'javascript',
    tests_passed: 5,
    tests_total: 5,
    runtime_ms: 0.4,
    cs_quiz_score: 75,
    tab_switches: 0,
    integrity_score: 100,
    createdAt: '2026-10-06T09:30:00.000Z'
  }
];

/**
 * Mirrors `InterviewSessionSchema` (`server/models/InterviewSession.js`).
 */
export const FALLBACK_SESSIONS = [
  {
    session_id: 'SES-201',
    candidate_id: 'CAND-8921',
    opening_id: 'JOB-POLY-01',
    tenant_id: 'govt_polytechnic',
    interview_token: 'TP-POLY-8921',
    mode: 'ai_live',
    status: 'completed',
    ai_source: 'local-heuristic',
    transcript: [
      {
        speaker: 'ai',
        text: 'Explain how you optimize slow relational queries for a 100k-row student database.'
      },
      {
        speaker: 'candidate',
        text: 'I inspect EXPLAIN ANALYZE plans and add composite B-Tree indexes, reducing latency from 450ms to 12ms.',
        wpm: 138,
        filler_count: 1,
        score: 94
      }
    ],
    gaze_focus_pct: 96,
    average_wpm: 138,
    total_fillers: 2,
    tab_switches: 0,
    createdAt: '2026-10-04T11:00:00.000Z'
  },
  {
    session_id: 'SES-202',
    candidate_id: 'CAND-8923',
    opening_id: 'JOB-APEX-01',
    tenant_id: 'apex_systems',
    interview_token: 'TP-APEX-8923',
    mode: 'ai_live',
    status: 'completed',
    ai_source: 'local-heuristic',
    transcript: [
      {
        speaker: 'ai',
        text: 'How do you scale real-time WebRTC signaling and MongoDB queries under concurrent load?'
      },
      {
        speaker: 'candidate',
        text: 'We isolate tenant queries using Mongoose compound indexes and throttle WebSocket batches at 60 FPS.',
        wpm: 142,
        filler_count: 1,
        score: 95
      }
    ],
    gaze_focus_pct: 97,
    average_wpm: 142,
    total_fillers: 1,
    tab_switches: 0,
    createdAt: '2026-10-05T13:50:00.000Z'
  }
];

/**
 * Mirrors `NotificationSchema` (`server/models/Notification.js`).
 */
export const FALLBACK_NOTIFICATIONS = [
  {
    notification_id: 'NTF-001',
    tenant_id: 'govt_polytechnic',
    target_role: 'hr_recruiter',
    candidate_id: 'CAND-8921',
    title: 'Appointment Order Sealed',
    message: 'Appointment Order LTR-POLY-2026-001 issued for Sarah Jones (Lecturer in IT).',
    category: 'letter',
    is_read: false,
    createdAt: '2026-10-09T10:05:00.000Z'
  },
  {
    notification_id: 'NTF-002',
    tenant_id: 'apex_systems',
    target_role: 'hr_recruiter',
    candidate_id: 'CAND-8923',
    title: 'Top Candidate Evaluated',
    message: 'Priya Sharma scored 95% composite and passed 4/4 coding test cases.',
    category: 'evaluation',
    is_read: false,
    createdAt: '2026-10-05T14:12:00.000Z'
  },
  {
    notification_id: 'NTF-003',
    tenant_id: 'govt_polytechnic',
    target_role: 'hr_recruiter',
    candidate_id: 'CAND-8922',
    title: 'Evaluation Ready for Review',
    message: 'Rohan Verma completed Junior ERP Developer evaluation (88% composite).',
    category: 'evaluation',
    is_read: false,
    createdAt: '2026-10-06T10:40:00.000Z'
  }
];
