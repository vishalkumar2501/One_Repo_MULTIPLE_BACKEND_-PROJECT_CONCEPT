const mongoose = require('mongoose');

const columnSchema = new mongoose.Schema(
  {
    columnId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: [40, 'Column name cannot exceed 40 characters']
    },
    position: {
      type: Number,
      required: true,
      default: 0
    },
    wipLimit: {
      type: Number,
      default: null,
      min: [1, 'WIP limit must be at least 1 if configured']
    },
    isDoneColumn: {
      type: Boolean,
      default: false
    }
  },
  { _id: false }
);

const DEFAULT_COLUMNS = [
  { columnId: 'backlog', name: 'Backlog', position: 0, wipLimit: null, isDoneColumn: false },
  { columnId: 'in_progress', name: 'In Progress', position: 1, wipLimit: 5, isDoneColumn: false },
  { columnId: 'review', name: 'In Review', position: 2, wipLimit: 3, isDoneColumn: false },
  { columnId: 'done', name: 'Done', position: 3, wipLimit: null, isDoneColumn: true }
];

const boardSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: [true, 'Board name is required'],
      trim: true,
      maxlength: [80, 'Board name cannot exceed 80 characters']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
      default: ''
    },
    columns: {
      type: [columnSchema],
      default: () => DEFAULT_COLUMNS.map((c) => ({ ...c }))
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    isArchived: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

boardSchema.index({ workspaceId: 1, isArchived: 1 });

boardSchema.methods.getColumn = function (columnId) {
  return (this.columns || []).find((col) => col.columnId === columnId) || null;
};

const Board = mongoose.model('Board', boardSchema);

module.exports = Board;
module.exports.DEFAULT_COLUMNS = DEFAULT_COLUMNS;
