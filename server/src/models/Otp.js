import mongoose from 'mongoose';

// One-time login codes. Only a bcrypt hash of the code is stored.
const otpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, index: true },
    purpose: { type: String, enum: ['login', 'handover'], default: 'login' },
    codeHash: { type: String, required: true },
    // For handover codes: the claim it belongs to, and the code sealed (encrypted) so the
    // claimant can also read it in the app if the email is slow.
    ref: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    sealedCode: { type: { iv: String, tag: String, data: String }, default: null, select: false },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Otp = mongoose.model('Otp', otpSchema);
