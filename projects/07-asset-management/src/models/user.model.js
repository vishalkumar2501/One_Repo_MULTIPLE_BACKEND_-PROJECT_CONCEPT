const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = Object.freeze(['employee', 'it_support', 'asset_manager', 'admin']);
const ROLE_HIERARCHY = Object.freeze({
  employee: 0,
  it_support: 1,
  asset_manager: 2,
  admin: 3
});

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [60, 'Name cannot exceed 60 characters']
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address']
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false
    },
    department: {
      type: String,
      trim: true,
      maxlength: 60,
      default: 'Engineering'
    },
    employeeCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    role: {
      type: String,
      enum: ROLES,
      default: 'employee'
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.password;
        delete ret.__v;
        return ret;
      }
    }
  }
);

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password || !candidatePassword) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.generateAuthToken = function () {
  const { generateToken } = require('../utils/token');
  return generateToken({
    id: this._id ? this._id.toString() : undefined,
    email: this.email,
    role: this.role
  });
};

userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.__v;
  return obj;
};

const User = mongoose.model('User', userSchema);

module.exports = User;
module.exports.ROLES = ROLES;
module.exports.ROLE_HIERARCHY = ROLE_HIERARCHY;
