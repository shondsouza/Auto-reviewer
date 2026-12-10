import mongoose from 'mongoose';
import { CATEGORIES, CONFIDENCES, SEVERITIES } from '../config/constants.js';

const { Schema } = mongoose;

const commentSchema = new Schema(
  {
    path: { type: String, required: true },
    line: { type: Number, required: true },
    severity: { type: String, enum: SEVERITIES, required: true },
    category: {
      type: String,
      enum: CATEGORIES,
      required: true,
    },
    // Not required: reviews saved before confidence existed have none.
    confidence: { type: String, enum: CONFIDENCES },
    message: { type: String, required: true },
    suggestion: String,
    // 👍 / 👎 counts read from GitHub when the PR closed. Counts only, never who reacted.
    reactions: {
      type: { _id: false, up: { type: Number, default: 0 }, down: { type: Number, default: 0 } },
      default: () => ({ up: 0, down: 0 }),
    },
  },
  { _id: false },
);

// Comments are embedded: a review has at most a handful, they are always read together
// with it, and they never change after being written.
const reviewSchema = new Schema(
  {
    installationId: { type: Number, required: true },
    // GitHub's numeric repository id. Access control uses it (names can be renamed or reused).
    // Absent only on reviews stored before login existed; those are backfilled at start-up and
    // are visible to nobody (except as demo data) until then.
    repoId: Number,
    repoPrivate: Boolean,
    repoFullName: { type: String, required: true },
    owner: { type: String, required: true },
    repo: { type: String, required: true },
    prNumber: { type: Number, required: true },
    prTitle: String,
    prUrl: String,
    author: String,
    headSha: { type: String, required: true, lowercase: true },
    deliveryId: String,
    // in_progress = claimed and running; the other three are final.
    status: {
      type: String,
      enum: ['in_progress', 'completed', 'partial', 'failed'],
      required: true,
      default: 'in_progress',
    },
    providers: { type: [String], default: [] },
    durationMs: { type: Number, default: 0 },
    filesReviewed: { type: [{ _id: false, path: String, provider: String }], default: [] },
    filesSkipped: { type: [{ _id: false, path: String, reason: String }], default: [] },
    filesFailed: { type: [{ _id: false, path: String, error: String }], default: [] },
    comments: { type: [commentSchema], default: [] },
    totalFindings: { type: Number, default: 0 },
    githubReviewId: Number,
    error: String,
    // When MongoDB deletes this review (retention). A date, not a TTL on createdAt, so changing
    // REVIEW_RETENTION_DAYS never needs an index rebuild.
    expiresAt: Date,
    feedbackCheckedAt: Date,
  },
  {
    timestamps: true,
    // Fail immediately when the DB is down instead of queueing the call for 10 seconds.
    bufferCommands: false,
  },
);

// Idempotency: one review per commit. The database enforces it, so it holds even when
// two webhook deliveries are handled at the same moment or after a restart.
reviewSchema.index({ repoFullName: 1, prNumber: 1, headSha: 1 }, { unique: true });
// Dashboard queries: newest first, filtered by repo, filtered by severity.
reviewSchema.index({ createdAt: -1 });
reviewSchema.index({ repoFullName: 1, createdAt: -1 });
reviewSchema.index({ repoId: 1, createdAt: -1 });
reviewSchema.index({ 'comments.severity': 1, createdAt: -1 });
reviewSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
reviewSchema.index({ installationId: 1 });

export const Review = mongoose.model('Review', reviewSchema);
