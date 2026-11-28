import mongoose from 'mongoose';

const refreshTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // SHA-256 of the raw token; the raw value only ever lives in the client's cookie.
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    // TTL index: MongoDB deletes the document once expiresAt has passed.
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: { type: Date },
    replacedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'RefreshToken' },
    userAgent: { type: String },
    ip: { type: String },
  },
  { timestamps: true },
);

export default mongoose.model('RefreshToken', refreshTokenSchema);
