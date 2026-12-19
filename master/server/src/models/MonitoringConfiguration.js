import mongoose from 'mongoose';

const monitoringConfigurationSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    deviceRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
      unique: true,
    },
    deviceId: { type: String, required: true, index: true },
    collectionIntervalSeconds: {
      type: Number,
      default: 30,
      min: 10,
      max: 300,
    },
    collectors: {
      cpu: { type: Boolean, default: true },
      memory: { type: Boolean, default: true },
      disk: { type: Boolean, default: true },
      network: { type: Boolean, default: true },
      uptime: { type: Boolean, default: true },
      nginx: { type: Boolean, default: false },
      systemd: { type: Boolean, default: false },
    },
    diskMounts: {
      type: [String],
      default: ['/'],
    },
    networkInterfaces: {
      type: [String],
      default: [],
    },
    includeIpAddresses: {
      type: Boolean,
      default: true,
    },
    nginxHealthUrl: {
      type: String,
      default: 'http://127.0.0.1/nginx-health',
      maxlength: 200,
    },
    approvedServices: {
      type: [String],
      default: [],
    },
    allowServiceControl: {
      type: Boolean,
      default: false,
    },
    configVersion: {
      type: Number,
      default: 1,
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const MonitoringConfiguration = mongoose.model(
  'MonitoringConfiguration',
  monitoringConfigurationSchema
);
