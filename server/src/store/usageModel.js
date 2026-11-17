import mongoose from 'mongoose';

const { Schema } = mongoose;

// Daily counters, one document per UTC day and installation (`<day>:<installationId>`) plus one
// global document (`<day>:global`), and one marker per "limit reached" notice. Counters are
// changed with atomic increments so they survive restarts and concurrent reviews.
const usageSchema = new Schema(
  {
    _id: { type: String, required: true },
    files: { type: Number, default: 0 },
    tokens: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { bufferCommands: false },
);

usageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Usage = mongoose.model('Usage', usageSchema);
