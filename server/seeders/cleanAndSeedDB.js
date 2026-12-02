/**
 * TalentPulse AI — Master MongoDB Atlas Database Cleaner & Seeder
 * Developed for Atharva Teli (Database Lead)
 */

const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const bcrypt = require('bcryptjs');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../.env') });
mongoose.set('sanitizeFilter', true);

const User = require('../models/User');
const JobOpening = require('../models/JobOpening');
const Candidate = require('../models/Candidate');
const Evaluation = require('../models/Evaluation');
const OfficialLetter = require('../models/OfficialLetter');
const AssessmentSubmission = require('../models/AssessmentSubmission');
const InterviewSession = require('../models/InterviewSession');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { signOfficialLetterPayload } = require('../services/cryptoSeal');

const MONGO_URI = process.env.MONGODB_URI;
if (!MONGO_URI) {
  console.error('❌ [Seeder Error] MONGODB_URI is not set in server/.env.');
  process.exit(1);
}

const cleanAndSeed = async () => {
  try {
    console.log('================================================================');
    console.log('🚀 TalentPulse AI — Connecting to MongoDB Atlas Cloud Cluster...');
    console.log('================================================================');

    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 8000
    });

    console.log(`✅ Connected to Database: '${mongoose.connection.name}' on Atlas Cluster0`);
    console.log('\n🧹 [Step 1] Cleaning old collections and resetting indexes...');

    // Drop previous collections cleanly if they exist
    await User.deleteMany({});
    await JobOpening.deleteMany({});
    await Candidate.deleteMany({});
    await Evaluation.deleteMany({});
    await OfficialLetter.deleteMany({});
    await AssessmentSubmission.deleteMany({});
    await InterviewSession.deleteMany({});
    await Notification.deleteMany({});
    await AuditLog.deleteMany({});
    console.log('✅ Collections purged of messy test data.');

    // -------------------------------------------------------------
    // 1. SEED USERS (Authentication & Role-Based Access with Bcrypt Hashing)
    // -------------------------------------------------------------
    console.log('\n👥 [Step 2] Seeding Users with Bcrypt Password Hashing & RBAC...');
    const rawUsers = [
      {
        user_id: 'USR-CAND-01',
        name: 'Sarah Jones',
        email: 'sarah.jones@example.com',
        password: 'Password@123',
        role: 'candidate',
        tenant_id: 'govt_polytechnic',
        phone: '+91 98234 56781'
      },
      {
        user_id: 'USR-HR-01',
        name: 'Dr. V. K. Patil (Principal & Head HR)',
        email: 'principal@govtpoly.ac.in',
        password: 'AdminPassword@2026',
        role: 'hr_recruiter',
        tenant_id: 'govt_polytechnic',
        phone: '+91 94220 11223'
      },
      {
        user_id: 'USR-CAND-02',
        name: 'Priya Sharma',
        email: 'priya.sharma@apex.internal',
        password: 'Password@123',
        role: 'candidate',
        tenant_id: 'apex_systems',
        phone: '+91 98112 33445'
      },
      {
        user_id: 'USR-HR-02',
        name: 'Vikram Mehta (Talent Acquisition Lead)',
        email: 'hr@apexsystems.com',
        password: 'ApexLead@2026',
        role: 'hr_recruiter',
        tenant_id: 'apex_systems',
        phone: '+91 98990 44556'
      },
      {
        user_id: 'USR-ADMIN-01',
        name: 'Atharva Teli (System & Database Admin)',
        email: 'atharva.teli4711@gmail.com',
        password: 'SuperAdmin@2026',
        role: 'admin',
        tenant_id: 'govt_polytechnic',
        phone: '+91 99999 88888'
      }
    ];

    const users = await Promise.all(
      rawUsers.map(async (u) => ({
        ...u,
        password: await bcrypt.hash(u.password, 10)
      }))
    );

    await User.insertMany(users);
    console.log(`✅ Seeded ${users.length} Users (Candidates, College HR, Corporate HR, System Admin).`);

    // -------------------------------------------------------------
    // 2. SEED JOB OPENINGS
    // -------------------------------------------------------------
    console.log('\n💼 [Step 3] Seeding Job Openings for College & Corporate Tenants...');
    const openings = [
      {
        opening_id: 'JOB-POLY-01',
        tenant_id: 'govt_polytechnic',
        title: 'Lecturer in Information Technology',
        department: 'Information Technology',
        description: 'Conduct classroom lectures, manage lab experiments, and mentor diploma students.',
        required_skills: ['Python', 'Database Management', 'Data Structures', 'Linux'],
        min_experience_years: 2,
        vacancies: 2,
        salary_range: '₹56,100 - ₹1,77,500 (Level 10)',
        status: 'active',
        interview_blueprint: {
          difficulty_level: 'intermediate',
          source_mode: 'hybrid',
          strictness: 'balanced',
          pass_cutoff_pct: 80,
          min_integrity_pct: 80,
          subjects: [
            { name: 'Database Management', weight: 35 },
            { name: 'Data Structures', weight: 30 },
            { name: 'Pedagogy & Mentorship', weight: 20 },
            { name: 'Linux & Python', weight: 15 }
          ],
          question_bank: [
            {
              question_id: 'BP-POLY1-Q1',
              stage: 1,
              subject: 'Pedagogy & Mentorship',
              difficulty: 'foundation',
              question: 'Explain your teaching philosophy and how you bridge practical laboratory experiments with Outcome-Based Education (OBE) for diploma IT students.',
              model_answer: 'Strong candidates describe mapping syllabus outcomes to hands-on lab rubrics, weekly viva assessments, scaffolded debugging clinics, and measurable improvements in student pass rates.',
              must_hit_concepts: ['outcome-based', 'rubric', 'laboratory', 'viva', 'mentoring'],
              red_flag_pitfalls: ['rote memorization only', 'no practical lab'],
              weight: 20
            },
            {
              question_id: 'BP-POLY1-Q2',
              stage: 2,
              subject: 'Database Management',
              difficulty: 'intermediate',
              question: 'How would you teach Database Normalization (1NF to 3NF) and B-Tree indexing while fixing a slow student attendance query in PostgreSQL/SQL?',
              model_answer: 'Explain eliminating repeating groups (1NF), partial dependencies (2NF), and transitive dependencies (3NF), plus adding composite B-tree indexes, inspecting EXPLAIN plans, and avoiding full sequential scans.',
              must_hit_concepts: ['normalization', '3nf', 'index', 'explain', 'foreign key'],
              red_flag_pitfalls: ['denormalize everything', 'never use indexes'],
              weight: 35
            },
            {
              question_id: 'BP-POLY1-Q3',
              stage: 3,
              subject: 'Data Structures',
              difficulty: 'intermediate',
              question: 'Tell me about a time you helped struggling students master complex algorithms or debugging under tight exam/project deadlines (STAR).',
              model_answer: 'Use STAR structure naming the cohort challenge, target pass/skill metric, peer-learning or live tracing actions taken, and verified student score improvement.',
              must_hit_concepts: ['cohort', 'tracing', 'metric', 'improvement'],
              red_flag_pitfalls: ['skipped struggling students'],
              weight: 25
            },
            {
              question_id: 'BP-POLY1-Q4',
              stage: 4,
              subject: 'Linux & Python',
              difficulty: 'senior_hard',
              question: 'If 120 diploma students run Python scripts concurrently on a lab server causing CPU/memory contention, how do you diagnose and isolate workloads on Linux?',
              model_answer: 'Inspect processes via top/htop and vmstat, enforce ulimit/cgroups resource quotas, containerize student sandboxes, and verify memory ceilings.',
              must_hit_concepts: ['cgroups', 'ulimit', 'process', 'memory', 'isolation'],
              red_flag_pitfalls: ['reboot server constantly'],
              weight: 20
            }
          ]
        }
      },
      {
        opening_id: 'JOB-POLY-02',
        tenant_id: 'govt_polytechnic',
        title: 'Junior ERP Developer',
        department: 'Campus Automation Cell',
        description: 'Maintain institutional student ERP, fee gateway, and online exam portals.',
        required_skills: ['React', 'Node.js', 'Express', 'MongoDB'],
        min_experience_years: 1,
        vacancies: 1,
        salary_range: '₹40,000 - ₹60,000 / month',
        status: 'active',
        interview_blueprint: {
          difficulty_level: 'intermediate',
          source_mode: 'hybrid',
          strictness: 'balanced',
          pass_cutoff_pct: 78,
          min_integrity_pct: 80,
          subjects: [
            { name: 'React & State Architecture', weight: 30 },
            { name: 'Node.js & Express Security', weight: 35 },
            { name: 'MongoDB Transactions', weight: 35 }
          ],
          question_bank: [
            {
              question_id: 'BP-POLY2-Q2',
              stage: 2,
              subject: 'MongoDB Transactions',
              difficulty: 'intermediate',
              question: 'In an institutional fee payment portal using Node.js and MongoDB, how do you guarantee double-payment idempotency and prevent NoSQL operator injection?',
              model_answer: 'Enforce unique idempotency keys with atomic writes/transactions, validate HMAC payment webhooks, enable Mongoose sanitizeFilter, and strip $ operators cleanly.',
              must_hit_concepts: ['idempotency', 'transaction', 'sanitize', 'webhook'],
              red_flag_pitfalls: ['trust client amount'],
              weight: 40
            }
          ]
        }
      },
      {
        opening_id: 'JOB-POLY-03',
        tenant_id: 'govt_polytechnic',
        title: 'Computer Laboratory Technician',
        department: 'Computer Engineering',
        description: 'Maintain network cables, manage switchboards, and configure Windows/Linux OS.',
        required_skills: ['Hardware', 'Networking', 'Troubleshooting', 'Linux'],
        min_experience_years: 1,
        vacancies: 3,
        salary_range: '₹25,000 - ₹35,000 / month',
        status: 'active',
        interview_blueprint: {
          difficulty_level: 'foundation',
          source_mode: 'hybrid',
          strictness: 'balanced',
          pass_cutoff_pct: 75,
          min_integrity_pct: 80,
          subjects: [
            { name: 'Networking & VLAN', weight: 40 },
            { name: 'Hardware Diagnostics', weight: 35 },
            { name: 'Linux Administration', weight: 25 }
          ],
          question_bank: [
            {
              question_id: 'BP-POLY3-Q2',
              stage: 2,
              subject: 'Networking & VLAN',
              difficulty: 'foundation',
              question: 'A 40-seat computer lab loses internet access simultaneously. Walk through your OSI-layer diagnostic checklist from physical cabling to DNS/DHCP.',
              model_answer: 'Check switch link LEDs and RJ45 cabling (Layer 1), inspect VLAN trunking (Layer 2), verify gateway/IP lease (Layer 3), and test ping/nslookup for DNS resolution.',
              must_hit_concepts: ['dhcp', 'dns', 'vlan', 'ping', 'switch'],
              red_flag_pitfalls: ['reinstall windows immediately'],
              weight: 40
            }
          ]
        }
      },
      {
        opening_id: 'JOB-APEX-01',
        tenant_id: 'apex_systems',
        title: 'Full-Stack MERN Engineer',
        department: 'Enterprise Engineering',
        description: 'Build scalable React + Node.js WebRTC interview rooms and high-throughput APIs.',
        required_skills: ['React', 'Node.js', 'Express', 'MongoDB', 'Docker'],
        min_experience_years: 2,
        vacancies: 3,
        salary_range: '₹8,00,000 - ₹14,00,000 CTC',
        status: 'active',
        interview_blueprint: {
          difficulty_level: 'senior_hard',
          source_mode: 'hybrid',
          strictness: 'strict',
          pass_cutoff_pct: 85,
          min_integrity_pct: 85,
          subjects: [
            { name: 'System Design & API Scaling', weight: 35 },
            { name: 'React Performance', weight: 25 },
            { name: 'MongoDB & Redis Caching', weight: 25 },
            { name: 'Security & Docker', weight: 15 }
          ],
          question_bank: [
            {
              question_id: 'BP-APEX1-Q1',
              stage: 1,
              subject: 'React Performance',
              difficulty: 'intermediate',
              question: 'Introduce your highest-scale full-stack architecture and explain why you fit Enterprise MERN Engineering at Apex Systems.',
              model_answer: 'Highlight end-to-end production ownership across React rendering optimization, Node API concurrency, database indexing, and quantified SLA gains.',
              must_hit_concepts: ['react', 'node.js', 'production', 'latency'],
              red_flag_pitfalls: ['no production metrics'],
              weight: 20
            },
            {
              question_id: 'BP-APEX1-Q2',
              stage: 2,
              subject: 'MongoDB & Redis Caching',
              difficulty: 'senior_hard',
              question: 'How would you scale a multi-tenant Node.js + MongoDB API experiencing 10x read spikes without stale cache bugs or cross-tenant data leaks?',
              model_answer: 'Use tenant-prefixed Redis cache keys with short TTL and write-through invalidation, compound MongoDB tenant indexes, JWT RLS scope enforcement, and rate limiting.',
              must_hit_concepts: ['redis', 'tenant', 'index', 'invalidation', 'rate limit'],
              red_flag_pitfalls: ['shared global cache without tenant key'],
              weight: 35
            },
            {
              question_id: 'BP-APEX1-Q3',
              stage: 3,
              subject: 'System Design & API Scaling',
              difficulty: 'senior_hard',
              question: 'Describe a severe production outage or race condition you resolved end-to-end using STAR methodology.',
              model_answer: 'Present incident scope, availability target, root-cause tracing via distributed logs/locks/queues, idempotency fix, and measured MTTR reduction.',
              must_hit_concepts: ['outage', 'root cause', 'idempotent', 'mttr'],
              red_flag_pitfalls: ['ignored monitoring'],
              weight: 25
            },
            {
              question_id: 'BP-APEX1-Q4',
              stage: 4,
              subject: 'Security & Docker',
              difficulty: 'senior_hard',
              question: 'When deploying containerized microservices in Docker, how do you prevent IDOR vulnerabilities, JWT forgery, and container privilege escalation?',
              model_answer: 'Enforce RS256/HS256 secret rotation, object-level ownership checks, non-root Docker user, minimal multi-stage Alpine images, and strict CORS/Helmet headers.',
              must_hit_concepts: ['idor', 'jwt', 'non-root', 'rbac', 'cors'],
              red_flag_pitfalls: ['run container as root'],
              weight: 20
            }
          ]
        }
      },
      {
        opening_id: 'JOB-APEX-02',
        tenant_id: 'apex_systems',
        title: 'Cloud DevOps & Infrastructure Lead',
        department: 'Cloud Operations',
        description: 'Manage AWS cloud deployments, CI/CD pipelines, and high availability clusters.',
        required_skills: ['Docker', 'Kubernetes', 'AWS', 'CI/CD'],
        min_experience_years: 3,
        vacancies: 2,
        salary_range: '₹12,00,000 - ₹18,00,000 CTC',
        status: 'active',
        interview_blueprint: {
          difficulty_level: 'senior_hard',
          source_mode: 'hybrid',
          strictness: 'strict',
          pass_cutoff_pct: 85,
          min_integrity_pct: 85,
          subjects: [
            { name: 'Kubernetes & Containers', weight: 35 },
            { name: 'AWS & Terraform IaC', weight: 35 },
            { name: 'CI/CD & Observability', weight: 30 }
          ],
          question_bank: [
            {
              question_id: 'BP-APEX2-Q2',
              stage: 2,
              subject: 'Kubernetes & Containers',
              difficulty: 'senior_hard',
              question: 'How do you design zero-downtime blue/green or canary rollouts on Kubernetes while enforcing HPA autoscaling and Pod Security?',
              model_answer: 'Configure readiness/liveness probes, PodDisruptionBudgets, Argo/Ingress traffic shifting, HPA memory/CPU metrics, and non-root securityContext.',
              must_hit_concepts: ['readiness', 'canary', 'hpa', 'pdb', 'rollback'],
              red_flag_pitfalls: ['delete running pods manually'],
              weight: 40
            }
          ]
        }
      }
    ];

    await JobOpening.insertMany(openings);
    console.log(`✅ Seeded ${openings.length} Job Openings.`);

    // -------------------------------------------------------------
    // 3. SEED CANDIDATES & APPLICATIONS
    // -------------------------------------------------------------
    console.log('\n📝 [Step 4] Seeding Candidate Applications & ATS Match Scores...');
    const candidates = [
      {
        candidate_id: 'CAND-8921',
        tenant_id: 'govt_polytechnic',
        opening_id: 'JOB-POLY-01',
        full_name: 'Sarah Jones',
        email: 'sarah.jones@example.com',
        phone: '+91 98234 56781',
        resume_url: '/resumes/sarah_jones_cv.pdf',
        extracted_skills: ['Python', 'Database Management', 'Data Structures', 'PostgreSQL'],
        ats_score: 94.5,
        status: 'shortlisted',
        interview_token: 'TP-POLY-8921',
        hire_signal: 'Strong Hire',
        framework_scores: { google_xyz: 93, amazon_star: 94, skill_matrix: 95, format_rigor: 96, percentile_rank: 95 },
        cv_summary: {
          experience_years: 4,
          education: 'M.Tech / B.E. Information Technology',
          xyz_bullets_count: 5,
          weak_bullets_count: 0,
          custom_probe_questions: ['How do you mentor diploma students on Linux shell automation and lab debugging?']
        }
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
        hire_signal: 'Strong Hire',
        framework_scores: { google_xyz: 88, amazon_star: 89, skill_matrix: 94, format_rigor: 90, percentile_rank: 85 },
        cv_summary: {
          experience_years: 2,
          education: 'Diploma + B.E. Computer Engineering',
          xyz_bullets_count: 4,
          weak_bullets_count: 1,
          custom_probe_questions: ['Walk through your idempotency strategy for concurrent ERP fee payments.']
        }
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
        hire_signal: 'Strong Hire',
        framework_scores: { google_xyz: 96, amazon_star: 95, skill_matrix: 100, format_rigor: 94, percentile_rank: 99 },
        cv_summary: {
          experience_years: 3,
          education: 'B.Tech Computer Science',
          xyz_bullets_count: 6,
          weak_bullets_count: 0,
          custom_probe_questions: ['How would you isolate WebRTC signaling rooms across multi-tenant Docker containers?']
        }
      }
    ];

    await Candidate.insertMany(candidates);
    console.log(`✅ Seeded ${candidates.length} Ingested Candidate Profiles.`);

    // -------------------------------------------------------------
    // 4. SEED INTERVIEW EVALUATIONS (STAR Rubrics)
    // -------------------------------------------------------------
    console.log('\n📊 [Step 5] Seeding Interview Evaluations & AI Telemetry...');
    const evaluations = [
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
        gesture_score: 94,
        confidence_score: 95,
        gaze_score: 96,
        cutoff_qualified: true,
        proctoring_flags: { tab_switches: 0, gaze_deviations: 0, multiple_faces_detected: 0 },
        red_flags: [],
        question_evaluations: [
          {
            stage: 'Core Technical',
            question: 'Explain how you optimize slow relational queries for a 100k-row student database.',
            answer: 'I run EXPLAIN ANALYZE to catch sequential scans and create a composite B-Tree index on tenant and roll_no, dropping latency from 450ms to 12ms.',
            technical_score: 94,
            communication_score: 91,
            star_score: 92,
            composite_score: 93,
            wpm: 138,
            filler_count: 1,
            feedback: 'Strong concrete metrics and accurate relational indexing walkthrough.'
          }
        ],
        star_breakdown: {
          situation: 'Explains relational indexing and query optimization on student records.',
          task: 'Demonstrated query execution plan and B-Tree structure design.',
          action: 'Implemented composite index reducing execution latency from 450ms to 12ms.',
          result: 'Proved mastery in database systems suitable for teaching diploma students.'
        },
        acoustic_metrics: { average_wpm: 138, filler_words_count: 2, speech_confidence: 0.92 },
        verdict: 'Strong Hire — Recommend for Lecturer Appointment Order'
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
        gesture_score: 96,
        confidence_score: 95,
        gaze_score: 97,
        cutoff_qualified: true,
        proctoring_flags: { tab_switches: 0, gaze_deviations: 0, multiple_faces_detected: 0 },
        red_flags: [],
        question_evaluations: [
          {
            stage: 'System Design',
            question: 'How do you scale real-time WebRTC signaling and MongoDB queries under concurrent load?',
            answer: 'We isolate tenant queries using Mongoose compound indexes and throttle WebSocket telemetry batches to 60 FPS with zero frame drops.',
            technical_score: 97,
            communication_score: 93,
            star_score: 95,
            composite_score: 95,
            wpm: 142,
            filler_count: 1,
            feedback: 'Clear production architecture and strong quantifiable outcome.'
          }
        ],
        star_breakdown: {
          situation: 'Explained scaling WebRTC peer connections and Mongoose schemas.',
          task: 'Designed high-concurrency interview room signaling pipeline.',
          action: 'Applied WebSocket event throttling and Mongoose compound index optimizations.',
          result: 'Achieved 60 FPS real-time feedback with zero frame drops.'
        },
        acoustic_metrics: { average_wpm: 142, filler_words_count: 1, speech_confidence: 0.95 },
        verdict: 'Selected for Offer — Issue Corporate Offer Letter (12 LPA)'
      },
      {
        evaluation_id: 'EVAL-303',
        candidate_id: 'CAND-8922',
        opening_id: 'JOB-POLY-02',
        tenant_id: 'govt_polytechnic',
        composite_score: 88.0,
        technical_score: 90.0,
        communication_score: 85.0,
        problem_solving_score: 89.0,
        integrity_score: 98,
        gesture_score: 88,
        confidence_score: 86,
        gaze_score: 90,
        cutoff_qualified: true,
        proctoring_flags: { tab_switches: 0, gaze_deviations: 1, multiple_faces_detected: 0 },
        red_flags: ['1 brief gaze deviation logged'],
        question_evaluations: [
          {
            stage: 'STAR Behavioral',
            question: 'Tell me about a time you resolved a high-impact production or campus portal failure.',
            answer: 'During semester fee registration timeouts, I introduced idempotency keys and Mongoose lean queries, preventing duplicate receipts across 4,200 transactions.',
            technical_score: 90,
            communication_score: 85,
            star_score: 89,
            composite_score: 88,
            wpm: 132,
            filler_count: 3,
            feedback: 'Solid STAR ownership and measurable zero-duplicate outcome.'
          }
        ],
        star_breakdown: {
          situation: 'Maintained institutional student portal APIs during semester registration load.',
          task: 'Eliminated timeout bottlenecks on fee gateway callback verification.',
          action: 'Introduced idempotency keys, Mongoose lean queries, and structured error retries.',
          result: 'Zero duplicate fee receipts across 4,200+ diploma student transactions.'
        },
        acoustic_metrics: { average_wpm: 132, filler_words_count: 3, speech_confidence: 0.89 },
        verdict: 'Recommended for Final Panel Review'
      }
    ];

    await Evaluation.insertMany(evaluations);
    console.log(`✅ Seeded ${evaluations.length} STAR Interview Evaluations.`);

    // -------------------------------------------------------------
    // 5. SEED OFFICIAL LETTERS
    // -------------------------------------------------------------
    console.log('\n📜 [Step 6] Seeding Sealed Official Letters...');
    const letters = [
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
        issued_by: 'Office of the Principal, Government Polytechnic Institute'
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
        issued_by: 'Talent Acquisition Director, Apex Software Systems'
      }
    ];

    const signedLetters = letters.map((ltr) => ({
      ...ltr,
      ...signOfficialLetterPayload(ltr)
    }));

    await OfficialLetter.insertMany(signedLetters);
    console.log(`✅ Seeded ${signedLetters.length} Cryptographically Sealed Documents.`);

    // -------------------------------------------------------------
    // 6. SEED ASSESSMENT SUBMISSIONS, INTERVIEW SESSIONS & NOTIFICATIONS
    // -------------------------------------------------------------
    console.log('\n💻 [Step 7] Seeding Coding Assessments, Interview Sessions & Notifications...');
    const submissions = [
      {
        submission_id: 'SUB-101',
        candidate_id: 'CAND-8923',
        opening_id: 'JOB-APEX-01',
        tenant_id: 'apex_systems',
        challenge_id: 'two-sum',
        challenge_title: 'Two Sum Index Lookup',
        language: 'javascript',
        code_submitted: 'function twoSum(nums, target) { const seen = new Map(); for (let i = 0; i < nums.length; i++) { const comp = target - nums[i]; if (seen.has(comp)) return [seen.get(comp), i]; seen.set(nums[i], i); } return []; }',
        tests_passed: 4,
        tests_total: 4,
        runtime_ms: 0.3,
        cs_quiz_score: 100,
        tab_switches: 0,
        integrity_score: 100
      },
      {
        submission_id: 'SUB-102',
        candidate_id: 'CAND-8922',
        opening_id: 'JOB-POLY-02',
        tenant_id: 'govt_polytechnic',
        challenge_id: 'valid-parentheses',
        challenge_title: 'Balanced Bracket Validator',
        language: 'javascript',
        code_submitted: 'function isValid(s) { const stack = []; const pairs = { ")": "(", "]": "[", "}": "{" }; for (const ch of s) { if (ch in pairs) { if (stack.pop() !== pairs[ch]) return false; } else stack.push(ch); } return stack.length === 0; }',
        tests_passed: 5,
        tests_total: 5,
        runtime_ms: 0.4,
        cs_quiz_score: 75,
        tab_switches: 0,
        integrity_score: 100
      }
    ];
    await AssessmentSubmission.insertMany(submissions);

    const sessions = [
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
          { speaker: 'ai', text: 'Explain how you optimize slow relational queries for a 100k-row student database.' },
          { speaker: 'candidate', text: 'I first run EXPLAIN ANALYZE to inspect sequential scans, then add a composite B-Tree index on tenant and roll_no, cutting query latency from 450ms to 12ms.', wpm: 138, filler_count: 1, score: 94 }
        ],
        gaze_focus_pct: 96,
        average_wpm: 138,
        total_fillers: 2,
        tab_switches: 0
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
          { speaker: 'ai', text: 'How do you scale real-time WebRTC signaling and MongoDB queries under concurrent load?' },
          { speaker: 'candidate', text: 'We isolate tenant queries using Mongoose compound indexes and throttle WebSocket telemetry batches to 60 FPS with zero frame drops.', wpm: 142, filler_count: 1, score: 95 }
        ],
        gaze_focus_pct: 97,
        average_wpm: 142,
        total_fillers: 1,
        tab_switches: 0
      }
    ];
    await InterviewSession.insertMany(sessions);

    const notifications = [
      {
        notification_id: 'NTF-001',
        tenant_id: 'govt_polytechnic',
        target_role: 'hr_recruiter',
        candidate_id: 'CAND-8921',
        title: 'Appointment Order Sealed',
        message: 'Appointment Order LTR-POLY-2026-001 issued for Sarah Jones (Lecturer in IT).',
        category: 'letter',
        is_read: false
      },
      {
        notification_id: 'NTF-002',
        tenant_id: 'apex_systems',
        target_role: 'hr_recruiter',
        candidate_id: 'CAND-8923',
        title: 'Top Candidate Evaluated',
        message: 'Priya Sharma scored 95% composite and passed 4/4 coding test cases.',
        category: 'evaluation',
        is_read: false
      },
      {
        notification_id: 'NTF-003',
        tenant_id: 'govt_polytechnic',
        target_role: 'hr_recruiter',
        candidate_id: 'CAND-8922',
        title: 'Evaluation Ready for Review',
        message: 'Rohan Verma completed Junior ERP Developer evaluation (88% composite).',
        category: 'evaluation',
        is_read: false
      }
    ];
    await Notification.insertMany(notifications);
    await AuditLog.create({
      audit_id: `AUD-SEED-${Date.now().toString().slice(-6)}`,
      tenant_id: 'all',
      actor_id: 'USR-ADMIN-01',
      actor_role: 'admin',
      actor_email: 'atharva.teli4711@gmail.com',
      action: 'SYSTEM_SEED_INITIALIZED',
      resource_type: 'database',
      resource_id: 'talentpulse_db',
      severity: 'info',
      details: { users_hashed: users.length, sealed_letters: signedLetters.length }
    });
    console.log(`✅ Seeded ${submissions.length} Assessments, ${sessions.length} Interview Sessions, ${notifications.length} Notifications, and Audit Log.`);

    console.log('\n================================================================');
    console.log('🎉 [COMPLETE] MongoDB Atlas `talentpulse_db` is Clean & Production-Ready!');
    console.log('================================================================');
    process.exit(0);
  } catch (error) {
    console.error('❌ [Error during seeding]:', error);
    process.exit(1);
  }
};

cleanAndSeed();
