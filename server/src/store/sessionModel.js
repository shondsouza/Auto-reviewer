import mongoose from 'mongoose';

const { Schema } = mongoose;

// One document per signed-in browser. `_id` is the SHA-256 of the cookie value, never the value
// itself. The GitHub user token is stored encrypted and never leaves the server.
const sessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: Number, required: true },
    login: { type: String, required: true },
    avatarUrl: String,
    // Set only when one of the user's verified GitHub emails is on the admin list at sign-in.
    // Other users' emails are never stored.
    adminEmail: String,
    token: { type: String, required: true },
    // Repositories the user could access when last checked, so most requests need no GitHub call.
    repoIds: { type: [Number], default: [] },
    accessTruncated: { type: Boolean, default: false },
    accessFetchedAt: Date,
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, bufferCommands: false },
);

// MongoDB removes the document shortly after expiresAt (the reaper runs about once a minute),
// so readers still compare expiresAt themselves.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1 });

export const Session = mongoose.model('Session', sessionSchema);
