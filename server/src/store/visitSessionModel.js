import mongoose from 'mongoose';

const { Schema } = mongoose;

// One document per visit: one browser tab from its first page until it closes or sits idle for
// 30 minutes. Holds what the per-view log cannot: how the visitor arrived (source and campaign
// tags), the pages in order, how long the tab was in front of them, and when they were last
// seen (which is what "online now" reads). The person's details are those of the first view,
// with the same masking as the view log. Not created for visitors who send Global Privacy
// Control or Do Not Track. Deleted after 30 days.
const visitSessionSchema = new Schema(
  {
    _id: { type: String, required: true }, // random id the browser keeps for this visit
    startedAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    // Time the tab was visible, as the browser reports it (never more than 12 hours).
    activeMs: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
    // Route names in the order viewed, at most the newest 50.
    pages: { type: [String], default: [] },
    entryPath: { type: String, required: true },
    lastPath: { type: String, required: true },
    source: { type: String, required: true },
    sourceName: { type: String, default: null },
    referrerHost: { type: String, default: null },
    utm: {
      type: {
        _id: false,
        source: String,
        medium: String,
        campaign: String,
        term: String,
        content: String,
      },
      default: null,
    },
    ip: { type: String, default: null },
    country: { type: String, default: null },
    region: { type: String, default: null },
    city: { type: String, default: null },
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

visitSessionSchema.index({ lastSeenAt: -1 });
visitSessionSchema.index({ startedAt: -1 });
visitSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const VisitSession = mongoose.model('VisitSession', visitSessionSchema);
