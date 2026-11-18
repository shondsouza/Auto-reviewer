import mongoose from 'mongoose';

const { Schema } = mongoose;

// Anonymous site-visit counters. One document per UTC day and thing being counted:
//   `<day>:total`            page views and unique visitors that day
//   `<day>:page:<path>`      page views of one route
//   `<day>:ref:<host>`       visits that arrived from one referring site ("(direct)" for none)
//   `<day>:visitor:<hash>`   "this visitor was already counted today" marker
//   `<day>:salt`             the random salt that day's visitor hashes use
// Markers and salts expire after two days, so a hash can never be linked back to an address
// once its salt is gone. Counters expire after 30 days.
const visitSchema = new Schema(
  {
    _id: { type: String, required: true },
    day: { type: String, required: true },
    kind: { type: String, enum: ['total', 'page', 'ref', 'visitor', 'salt'], required: true },
    key: { type: String, default: null },
    views: { type: Number, default: 0 },
    uniques: { type: Number, default: 0 },
    salt: { type: String, default: null },
    expiresAt: { type: Date, required: true },
  },
  { bufferCommands: false },
);

visitSchema.index({ kind: 1, day: 1 });
visitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Visit = mongoose.model('Visit', visitSchema);
