import mongoose from 'mongoose';

const { Schema } = mongoose;

// Durable outbox for the review queue. A job is saved here before the webhook is answered 202
// and deleted once the review finishes, so a crash or redeploy cannot lose an accepted job:
// start-up re-queues whatever is left. Keyed by the webhook delivery id.
const reviewJobSchema = new Schema(
  {
    _id: { type: String, required: true }, // X-GitHub-Delivery
    installationId: { type: Number, required: true },
    repoId: Number,
    // The whole ReviewJob as received (a few hundred bytes; no code, no diff).
    job: { type: Schema.Types.Mixed, required: true },
    // How many times a worker started this job. A job that keeps killing the process is
    // dropped after a few starts instead of crashing every restart (dead letter).
    attempts: { type: Number, default: 0 },
    // Safety net: anything still here after two days is stale (the commit was long superseded).
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, bufferCommands: false, minimize: false },
);

reviewJobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
reviewJobSchema.index({ installationId: 1, repoId: 1 });
reviewJobSchema.index({ createdAt: 1 });

export const ReviewJob = mongoose.model('ReviewJob', reviewJobSchema);
