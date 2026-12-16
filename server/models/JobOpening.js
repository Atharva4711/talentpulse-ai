const mongoose = require('mongoose');

const JobOpeningSchema = new mongoose.Schema({
  opening_id: {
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
  title: {
    type: String,
    required: [true, 'Job title is mandatory'],
    trim: true
  },
  department: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  required_skills: [{
    type: String,
    trim: true
  }],
  min_experience_years: {
    type: Number,
    default: 0
  },
  vacancies: {
    type: Number,
    default: 1
  },
  salary_range: {
    type: String,
    default: 'Competitive CTC'
  },
  status: {
    type: String,
    enum: ['active', 'closed', 'draft'],
    default: 'active',
    index: true
  },
  interview_blueprint: {
    difficulty_level: {
      type: String,
      enum: ['foundation', 'intermediate', 'senior_hard', 'adaptive_ladder'],
      default: 'intermediate'
    },
    source_mode: {
      type: String,
      enum: ['auto', 'custom_bank', 'hybrid'],
      default: 'hybrid'
    },
    strictness: {
      type: String,
      enum: ['lenient', 'balanced', 'strict'],
      default: 'balanced'
    },
    pass_cutoff_pct: {
      type: Number,
      default: 85,
      min: 40,
      max: 98
    },
    min_integrity_pct: {
      type: Number,
      default: 80,
      min: 40,
      max: 100
    },
    subjects: {
      type: [{
        name: { type: String, trim: true, required: true },
        weight: { type: Number, default: 25, min: 1, max: 100 }
      }],
      default: []
    },
    question_bank: {
      type: [{
        question_id: { type: String, trim: true, required: true },
        stage: { type: Number, min: 1, max: 4, default: 2 },
        subject: { type: String, trim: true, default: 'General' },
        difficulty: {
          type: String,
          enum: ['foundation', 'intermediate', 'senior_hard', 'adaptive_ladder'],
          default: 'intermediate'
        },
        question: { type: String, trim: true, required: true },
        model_answer: { type: String, trim: true, default: '' },
        must_hit_concepts: { type: [String], default: [] },
        red_flag_pitfalls: { type: [String], default: [] },
        weight: { type: Number, default: 25, min: 5, max: 100 }
      }],
      default: []
    }
  }
}, {
  timestamps: true
});

// Compound indexes for multi-tenant role queries and newest-first listing
JobOpeningSchema.index({ tenant_id: 1, status: 1 });
JobOpeningSchema.index({ status: 1, createdAt: -1 });
JobOpeningSchema.index({ tenant_id: 1, status: 1, createdAt: -1 });
JobOpeningSchema.index({ tenant_id: 1, createdAt: -1 });

module.exports = mongoose.model('JobOpening', JobOpeningSchema);
