const mongoose = require('mongoose');

const AssessmentSubmissionSchema = new mongoose.Schema({
  submission_id: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true
  },
  candidate_id: {
    type: String,
    required: true,
    ref: 'Candidate',
    index: true
  },
  opening_id: {
    type: String,
    required: true,
    ref: 'JobOpening'
  },
  tenant_id: {
    type: String,
    required: true,
    enum: ['govt_polytechnic', 'apex_systems'],
    index: true
  },
  challenge_id: {
    type: String,
    required: true,
    trim: true
  },
  challenge_title: {
    type: String,
    required: true,
    trim: true
  },
  language: {
    type: String,
    default: 'javascript'
  },
  code_submitted: {
    type: String,
    default: ''
  },
  tests_passed: {
    type: Number,
    min: 0,
    default: 0
  },
  tests_total: {
    type: Number,
    min: 0,
    default: 0
  },
  runtime_ms: {
    type: Number,
    min: 0,
    default: 0
  },
  cs_quiz_score: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  tab_switches: {
    type: Number,
    min: 0,
    default: 0
  },
  integrity_score: {
    type: Number,
    min: 0,
    max: 100,
    default: 100
  }
}, {
  timestamps: true
});

AssessmentSubmissionSchema.index({ tenant_id: 1, candidate_id: 1, createdAt: -1 });
AssessmentSubmissionSchema.index({ tenant_id: 1, createdAt: -1 });
AssessmentSubmissionSchema.index({ candidate_id: 1, createdAt: -1 });

module.exports = mongoose.model('AssessmentSubmission', AssessmentSubmissionSchema);
