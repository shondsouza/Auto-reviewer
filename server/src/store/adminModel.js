import mongoose from 'mongoose';

const { Schema } = mongoose;

// Who may open /admin: one document per email address, lower-cased, as `_id`. Kept in the
// database, not in code or config. Matched against the user's verified GitHub emails at sign-in.
// Managed with `npm run admin -- add|remove|list`.
const adminSchema = new Schema(
  { _id: { type: String, required: true } },
  { timestamps: { createdAt: true, updatedAt: false }, bufferCommands: false },
);

export const Admin = mongoose.model('Admin', adminSchema);
