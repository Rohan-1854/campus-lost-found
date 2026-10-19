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
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.virtual('profileComplete').get(function profileComplete() {
  return Boolean(this.name && this.registrationId && this.phone && this.department);
});

userSchema.set('toJSON', { virtuals: true, versionKey: false });

export const User = mongoose.model('User', userSchema);
