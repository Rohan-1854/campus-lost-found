import mongoose from 'mongoose';

export const ROLES = ['student', 'staff', 'security', 'admin'];

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, trim: true, default: '' },
    registrationId: { type: String, trim: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    role: { type: String, enum: ROLES, default: 'student', index: true },
    // Where to find the person on campus (used instead of home address, for privacy)
    department: { type: String, trim: true, default: '' },
    hostel: { type: String, trim: true, default: '' },
    room: { type: String, trim: true, default: '' },
    // Security officers belong to one security office
    office: { type: mongoose.Schema.Types.ObjectId, ref: 'SecurityOffice', default: null },
    isActive: { type: Boolean, default: true },
    // Created by an admin (e.g. security staff without a college email): may sign in from any domain.
    addedByAdmin: { type: Boolean, default: false },
    // Raised to sign the person out everywhere (sign out on all devices, role change, account disabled).
    sessionVersion: { type: Number, default: 0, select: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.virtual('profileComplete').get(function profileComplete() {
  return Boolean(this.name && this.registrationId && this.phone && this.department);
});

userSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform: (_doc, out) => {
    delete out.sessionVersion;
    return out;
  },
});

export const User = mongoose.model('User', userSchema);
