const mongoose = require('mongoose');

const CandidateSchema = new mongoose.Schema({
  candidate_id: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true
  },
  tenant_id: {
    type: String,
    required: true,
    enum: ['govt_polytechnic', 'apex_systems'],
    index: true
  },
  opening_id: {
    type: String,
    required: true,
    ref: 'JobOpening',
    index: true
  },
  full_name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    index: true
  },
  phone: {
    type: String,
    required: true
  },
  resume_url: {
    type: String,
    default: null
  },
  extracted_skills: [{
    type: String,
    trim: true
  }],
  ats_score: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  status: {
    type: String,
    enum: [
      'applied',
      'screening',
      'interview_scheduled',
      'evaluated',
      'shortlisted',
      'rejected',
      'hired'
    ],
    default: 'applied',
    index: true
  },
  interview_token: {
    type: String,
    default: null
  },
  hire_signal: {
    type: String,
    enum: ['Strong Hire', 'Hire', 'Lean No', 'No Hire'],
    default: 'Hire'
  },
  framework_scores: {
    google_xyz: { type: Number, min: 0, max: 100, default: 75 },
    amazon_star: { type: Number, min: 0, max: 100, default: 75 },
    skill_matrix: { type: Number, min: 0, max: 100, default: 75 },
    format_rigor: { type: Number, min: 0, max: 100, default: 80 },
    percentile_rank: { type: Number, min: 0, max: 100, default: 50 }
  },
  cv_summary: {
    experience_years: { type: Number, default: 0 },
    education: { type: String, default: '' },
    xyz_bullets_count: { type: Number, default: 0 },
    weak_bullets_count: { type: Number, default: 0 },
    custom_probe_questions: { type: [String], default: [] }
  },
  resume_text: {
    type: String,
    default: ''
  }
}, {
  timestamps: true
});

// Compound indexes for HR filtering, candidate ownership lookup, and ATS sorting
CandidateSchema.index({ tenant_id: 1, opening_id: 1, status: 1 });
CandidateSchema.index({ tenant_id: 1, email: 1 });
CandidateSchema.index({ tenant_id: 1, ats_score: -1 });
CandidateSchema.index({ tenant_id: 1, opening_id: 1, status: 1, ats_score: -1 });
CandidateSchema.index({ tenant_id: 1, status: 1, ats_score: -1 });
CandidateSchema.index({ tenant_id: 1, email: 1, ats_score: -1 });
CandidateSchema.index({ tenant_id: 1, createdAt: -1 });

module.exports = mongoose.model('Candidate', CandidateSchema);
