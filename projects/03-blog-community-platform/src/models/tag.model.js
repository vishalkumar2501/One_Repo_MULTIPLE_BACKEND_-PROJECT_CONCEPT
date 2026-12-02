const mongoose = require('mongoose');
const { slugify } = require('../utils/slugify');

/**
 * Tag Schema for granular article labeling and discovery.
 */
const tagSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Tag name is required'],
      unique: true,
      lowercase: true,
      trim: true,
      minlength: [2, 'Tag name must be at least 2 characters long'],
      maxlength: [30, 'Tag name cannot exceed 30 characters']
    },
    slug: {
      type: String,
      required: [true, 'Tag slug is required'],
      unique: true,
      lowercase: true,
      trim: true
    },
    description: {
      type: String,
      trim: true,
      maxlength: [200, 'Tag description cannot exceed 200 characters'],
      default: ''
    },
    usageCount: {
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

tagSchema.index({ usageCount: -1, name: 1 });

tagSchema.pre('validate', function () {
  if (this.name && (!this.slug || this.isModified('name'))) {
    this.slug = slugify(this.name);
  }
});

/**
 * Find a tag by ObjectId or slug.
 *
 * @param {string} idOrSlug
 * @returns {Query}
 */
tagSchema.statics.findByIdOrSlug = function (idOrSlug) {
  if (!idOrSlug || typeof idOrSlug !== 'string') {
    return null;
  }
  if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
    return this.findById(idOrSlug);
  }
  return this.findOne({ slug: idOrSlug.toLowerCase().trim() });
};

const Tag = mongoose.model('Tag', tagSchema);

module.exports = Tag;
