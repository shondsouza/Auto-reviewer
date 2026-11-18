import mongoose from 'mongoose';

const { Schema } = mongoose;

// One row per page view, for the operator's "Recent visits" table: when, from which address and
// place, on what device (browser, OS, screen size, timezone, language), which page, and who when
// signed in. `visitorId` groups one visitor's views within a day. Deleted after 30 days.
const visitLogSchema = new Schema(
  {
    at: { type: Date, required: true },
    ip: { type: String, default: null },
    country: { type: String, default: null },
    region: { type: String, default: null },
    city: { type: String, default: null },
    path: { type: String, required: true },
    referrerHost: { type: String, default: null },
    browser: { type: String, default: null },
    os: { type: String, default: null },
    device: { type: String, default: null },
    timezone: { type: String, default: null },
    screen: { type: String, default: null },
    language: { type: String, default: null },
    login: { type: String, default: null },
    visitorId: { type: String, default: null },
    expiresAt: { type: Date, required: true },
  },
  { bufferCommands: false, versionKey: false },
);

visitLogSchema.index({ at: -1 });
visitLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const VisitLog = mongoose.model('VisitLog', visitLogSchema);
