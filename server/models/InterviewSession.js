const mongoose = require('mongoose');

const TranscriptEntrySchema = new mongoose.Schema({
  speaker: {
    type: String,
    enum: ['ai', 'candidate'],
    required: true
  },
  text: {
    type: String,
    required: true
  },
  wpm: {
    type: Number,
    default: 0
  },
  filler_count: {
    type: Number,
    default: 0
  },
  score: {
    type: Number,
    default: null
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const InterviewSessionSchema = new mongoose.Schema({
  session_id: {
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
  interview_token: {
    type: String,
    default: null
  },
  mode: {
    type: String,
    enum: ['ai_live', 'mock', 'panel'],
    default: 'ai_live'
  },
  status: {
    type: String,
    enum: ['scheduled', 'in_progress', 'completed', 'cancelled'],
    default: 'scheduled',
    index: true
  },
  scheduled_at: {
    type: Date,
    default: Date.now
  },
  ai_source: {
    type: String,
    default: 'local-heuristic'
  },
  transcript: {
    type: [TranscriptEntrySchema],
    default: []
  },
  gaze_focus_pct: {
    type: Number,
    min: 0,
    max: 100,
    default: 94
  },
  average_wpm: {
    type: Number,
    min: 0,
    default: 135
  },
  total_fillers: {
    type: Number,
    min: 0,
    default: 0
  },
  tab_switches: {
    type: Number,
    min: 0,
    default: 0
  }
}, {
  timestamps: true
});

InterviewSessionSchema.index({ tenant_id: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('InterviewSession', InterviewSessionSchema);
