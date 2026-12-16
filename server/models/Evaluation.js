const mongoose = require('mongoose');

const EvaluationSchema = new mongoose.Schema({
  evaluation_id: {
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
  composite_score: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  technical_score: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  communication_score: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  problem_solving_score: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  integrity_score: {
    type: Number,
    default: 100,
    min: 0,
    max: 100
  },
  gesture_score: {
    type: Number,
    default: 90,
    min: 0,
    max: 100
  },
  confidence_score: {
    type: Number,
    default: 90,
    min: 0,
    max: 100
  },
  gaze_score: {
    type: Number,
    default: 92,
    min: 0,
    max: 100
  },
  proctoring_flags: {
    tab_switches: { type: Number, default: 0 },
    gaze_deviations: { type: Number, default: 0 },
    multiple_faces_detected: { type: Number, default: 0 },
    window_blurs: { type: Number, default: 0 },
    fullscreen_exits: { type: Number, default: 0 },
    copy_paste_attempts: { type: Number, default: 0 },
    face_absent_seconds: { type: Number, default: 0 }
  },
  red_flags: {
    type: [String],
    default: []
  },
  question_evaluations: {
    type: [{
      stage: { type: String, default: 'Technical' },
      question: { type: String, required: true },
      answer: { type: String, default: '' },
      technical_score: { type: Number, default: 0 },
      communication_score: { type: Number, default: 0 },
      star_score: { type: Number, default: 0 },
      composite_score: { type: Number, default: 0 },
      wpm: { type: Number, default: 0 },
      filler_count: { type: Number, default: 0 },
      feedback: { type: String, default: '' },
      baseline_question_id: { type: String, default: '' },
      baseline_coverage_pct: { type: Number, default: null },
      matched_concepts: { type: [String], default: [] },
      missed_concepts: { type: [String], default: [] },
      model_answer_excerpt: { type: String, default: '' }
    }],
    default: []
  },
  baseline_coverage_avg: {
    type: Number,
    default: null
  },
  cutoff_qualified: {
    type: Boolean,
    default: false
  },
  star_breakdown: {
    situation: { type: String, default: 'Clear contextual background provided' },
    task: { type: String, default: 'Identified problem constraints and requirements' },
    action: { type: String, default: 'Systematic solution applied with verified logic' },
    result: { type: String, default: 'Positive outcome with quantifiable impact' }
  },
  acoustic_metrics: {
    average_wpm: { type: Number, default: 135 },
    filler_words_count: { type: Number, default: 2 },
    speech_confidence: { type: Number, default: 0.88 }
  },
  verdict: {
    type: String,
    required: true,
    default: 'Recommended for Selection'
  }
}, {
  timestamps: true
});

EvaluationSchema.index({ tenant_id: 1, composite_score: -1 });
EvaluationSchema.index({ tenant_id: 1, createdAt: -1 });
EvaluationSchema.index({ tenant_id: 1, candidate_id: 1, createdAt: -1 });

module.exports = mongoose.model('Evaluation', EvaluationSchema);
