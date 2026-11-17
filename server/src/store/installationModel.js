import mongoose from 'mongoose';

const { Schema } = mongoose;

// One document per GitHub App installation, fed by `installation` webhooks, for the admin
// view. When an installation is removed the account name is erased and only the dates remain.
const installationSchema = new Schema(
  {
    _id: { type: Number, required: true }, // GitHub's installation id
    accountLogin: String,
    accountType: String,
    installedAt: Date,
    removedAt: Date,
  },
  { bufferCommands: false },
);

export const Installation = mongoose.model('Installation', installationSchema);
