import mongoose from 'mongoose';

// Ordered lowest to highest; roleRank() is what requireOrgRole compares.
export const ORG_ROLES = ['member', 'admin', 'owner'];
export const roleRank = (role) => ORG_ROLES.indexOf(role) + 1;

const membershipSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    role: { type: String, enum: ORG_ROLES, required: true, default: 'member' },
  },
  { timestamps: true },
);

membershipSchema.index({ userId: 1, orgId: 1 }, { unique: true });

export default mongoose.model('Membership', membershipSchema);
