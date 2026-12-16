const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema({
  audit_id: {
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
  actor_id: {
    type: String,
    default: 'anonymous',
    index: true
  },
  actor_role: {
    type: String,
    default: 'anonymous'
  },
  actor_email: {
    type: String,
    default: ''
  },
  action: {
    type: String,
    required: true,
    index: true
  },
  resource_type: {
    type: String,
    default: 'system'
  },
  resource_id: {
    type: String,
    default: ''
  },
  severity: {
    type: String,
    enum: ['info', 'warn', 'critical'],
    default: 'info',
    index: true
  },
  ip_address: {
    type: String,
    default: ''
  },
  details: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, {
  timestamps: true
});

AuditLogSchema.index({ tenant_id: 1, createdAt: -1 });
AuditLogSchema.index({ tenant_id: 1, action: 1, createdAt: -1 });
AuditLogSchema.index({ tenant_id: 1, severity: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', AuditLogSchema);
