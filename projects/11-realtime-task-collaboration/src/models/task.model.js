const mongoose = require('mongoose');

const PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);

const checklistItemSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 160 },
    completed: { type: Boolean, default: false }
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    boardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
      index: true
    },
    columnId: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true
    },
    taskKey: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      minlength: [2, 'Task title must be at least 2 characters'],
      maxlength: [160, 'Task title cannot exceed 160 characters']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [4000, 'Description cannot exceed 4000 characters'],
      default: ''
    },
    priority: {
      type: String,
      enum: PRIORITIES,
      default: 'medium',
      index: true
    },
    labels: {
      type: [String],
      default: []
    },
    assignees: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: []
    },
    position: {
      type: Number,
      default: 1024,
      index: true
    },
    dueDate: {
      type: Date,
      default: null
    },
    checklist: {
      type: [checklistItemSchema],
      default: []
    },
    completedAt: {
      type: Date,
      default: null
    },
    version: {
      type: Number,
      default: 1
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  {
    timestamps: true
  }
);

taskSchema.index({ workspaceId: 1, taskKey: 1 }, { unique: true });
taskSchema.index({ boardId: 1, columnId: 1, position: 1 });

const Task = mongoose.model('Task', taskSchema);

module.exports = Task;
module.exports.PRIORITIES = PRIORITIES;
