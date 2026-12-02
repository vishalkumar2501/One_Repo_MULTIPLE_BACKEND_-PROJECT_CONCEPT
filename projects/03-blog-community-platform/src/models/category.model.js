const mongoose = require('mongoose');
const { slugify } = require('../utils/slugify');

const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

/**
 * Category Schema for organizing blog articles into broad topics.
 */
const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      unique: true,
      trim: true,
      minlength: [2, 'Category name must be at least 2 characters long'],
      maxlength: [50, 'Category name cannot exceed 50 characters']
    },
    slug: {
      type: String,
      required: [true, 'Category slug is required'],
      unique: true,
      lowercase: true,
      trim: true
    },
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Category description cannot exceed 300 characters'],
      default: ''
    },
    color: {
      type: String,
      trim: true,
      match: [HEX_COLOR_REGEX, 'Color must be a valid hex code (e.g. #3B82F6)'],
      default: '#3B82F6'
    },
    isActive: {
      type: Boolean,
      default: true
    },
    articlesCount: {
      type: Number,
      default: 0,
      min: 0
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

categorySchema.index({ isActive: 1, name: 1 });

categorySchema.pre('validate', function () {
  if (this.name && (!this.slug || this.isModified('name'))) {
    this.slug = slugify(this.name);
  }
});

/**
 * Find a category by ObjectId or slug.
 *
 * @param {string} idOrSlug
 * @returns {Query}
 */
categorySchema.statics.findByIdOrSlug = function (idOrSlug) {
  if (!idOrSlug || typeof idOrSlug !== 'string') {
    return null;
  }
  if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
    return this.findById(idOrSlug);
  }
  return this.findOne({ slug: idOrSlug.toLowerCase().trim() });
};

const Category = mongoose.model('Category', categorySchema);

module.exports = Category;
