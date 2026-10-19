import mongoose from 'mongoose';

// One-time login codes. Only a bcrypt hash of the code is stored.
const otpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, index: true },
    purpose: { type: String, enum: ['login', 'handover'], default: 'login' },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Otp = mongoose.model('Otp', otpSchema);
