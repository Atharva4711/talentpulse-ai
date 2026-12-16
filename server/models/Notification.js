const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema({
  notification_id: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true
  },
  tenant_id: {
    type: String,
    enum: ['govt_polytechnic', 'apex_systems', 'all'],
    default: 'all',
    index: true
  },
  target_role: {
    type: String,
    enum: ['hr_recruiter', 'candidate', 'admin', 'interviewer', 'all'],
    default: 'all',
    index: true
  },
  candidate_id: {
    type: String,
    default: null
  },
  title: {
    type: String,
    required: true,
    trim: true
  },
  message: {
    type: String,
    required: true,
    trim: true
  },
  category: {
    type: String,
    enum: ['application', 'evaluation', 'interview', 'letter', 'assessment', 'system'],
    default: 'system'
  },
  is_read: {
    type: Boolean,
    default: false,
    index: true
  }
}, {
  timestamps: true
});

NotificationSchema.index({ tenant_id: 1, is_read: 1, createdAt: -1 });
NotificationSchema.index({ tenant_id: 1, target_role: 1, is_read: 1, createdAt: -1 });
NotificationSchema.index({ tenant_id: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', NotificationSchema);
