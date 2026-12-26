const Workspace = require('../models/workspace.model');
const Board = require('../models/board.model');
const Task = require('../models/task.model');
const ActivityLog = require('../models/activityLog.model');
const User = require('../models/user.model');
const ApiError = require('../utils/apiError');
const { withTransaction } = require('../config/db');
const { workspaceEventBus } = require('../utils/eventBus');
const { computeInsertionPosition, DEFAULT_STEP } = require('../utils/lexorank');
const { escapeRegex, buildPagination } = require('../utils/queryHelpers');

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

async function recordActivityAndBroadcast({
  workspaceId,
  boardId = null,
  taskId = null,
  actorId,
  action,
  summary,
  changes = {},
  eventType,
  eventPayload = {}
}) {
  const log = await ActivityLog.create({
    workspaceId,
    boardId,
    taskId,
    actorId,
    action,
    summary,
    changes
  });

  const event = workspaceEventBus.publish(
    workspaceId,
    eventType || action,
    {
      activityId: log._id,
      boardId,
      taskId,
      summary,
      ...eventPayload
    },
    actorId
  );

  return { log, event };
}

async function createWorkspace(userId, payload) {
  const slug = payload.slug || slugify(payload.name);
  const existing = await Workspace.findOne({ slug });
  if (existing) {
    throw ApiError.conflict(`Workspace slug '${slug}' is already taken`);
  }

  return Workspace.create({
    name: payload.name,
    slug,
    keyPrefix: payload.keyPrefix || 'TASK',
    ownerId: userId,
    members: [{ userId, role: 'owner' }]
  });
}

async function listUserWorkspaces(userId) {
  return Workspace.find({
    isArchived: false,
    $or: [{ ownerId: userId }, { 'members.userId': userId }]
  }).sort({ createdAt: -1 });
}

async function addWorkspaceMember(workspace, actorId, payload) {
  const targetUser = await User.findById(payload.userId);
  if (!targetUser) {
    throw ApiError.notFound('Target user does not exist');
  }

  const idx = workspace.members.findIndex((m) => m.userId && m.userId.toString() === payload.userId);
  if (idx >= 0) {
    workspace.members[idx].role = payload.role;
  } else {
    workspace.members.push({ userId: payload.userId, role: payload.role });
  }
  await workspace.save();

  await recordActivityAndBroadcast({
    workspaceId: workspace._id,
    actorId,
    action: 'member.updated',
    summary: `Added/updated ${targetUser.name} as ${payload.role}`,
    changes: { targetUserId: payload.userId, role: payload.role },
    eventType: 'workspace.member_updated',
    eventPayload: { targetUserId: payload.userId, role: payload.role }
  });

  return workspace;
}

async function createBoard(workspace, userId, payload) {
  const board = await Board.create({
    workspaceId: workspace._id,
    name: payload.name,
    description: payload.description || '',
    ...(payload.columns ? { columns: payload.columns } : {}),
    createdBy: userId
  });

  await recordActivityAndBroadcast({
    workspaceId: workspace._id,
    boardId: board._id,
    actorId: userId,
    action: 'board.created',
    summary: `Created board '${board.name}'`,
    eventType: 'board.created',
    eventPayload: { board }
  });

  return board;
}

async function listWorkspaceBoards(workspace) {
  return Board.find({ workspaceId: workspace._id, isArchived: false }).sort({ createdAt: -1 });
}

async function updateBoardColumn(workspace, userId, boardId, columnId, payload) {
  const board = await Board.findOne({ _id: boardId, workspaceId: workspace._id, isArchived: false });
  if (!board) {
    throw ApiError.notFound('Board not found in this workspace');
  }

  const column = board.getColumn(columnId);
  if (!column) {
    throw ApiError.notFound(`Column '${columnId}' not found on board`);
  }

  if (payload.name !== undefined) column.name = payload.name;
  if (payload.wipLimit !== undefined) column.wipLimit = payload.wipLimit;
  if (payload.isDoneColumn !== undefined) column.isDoneColumn = payload.isDoneColumn;
  await board.save();

  await recordActivityAndBroadcast({
    workspaceId: workspace._id,
    boardId: board._id,
    actorId: userId,
    action: 'board.column_updated',
    summary: `Updated column '${column.name}'`,
    changes: payload,
    eventType: 'board.column_updated',
    eventPayload: { column }
  });

  return board;
}

async function createTask(workspace, userId, payload) {
  const board = await Board.findOne({
    _id: payload.boardId,
    workspaceId: workspace._id,
    isArchived: false
  });
  if (!board) {
    throw ApiError.notFound('Target board not found in this workspace');
  }

  const column = board.getColumn(payload.columnId || 'backlog');
  if (!column) {
    throw ApiError.badRequest(`Column '${payload.columnId}' does not exist on board`);
  }

  if (column.wipLimit) {
    const currentCount = await Task.countDocuments({
      boardId: board._id,
      columnId: column.columnId
    });
    if (currentCount >= column.wipLimit) {
      throw ApiError.conflict(
        `WIP limit reached for column '${column.name}' (${currentCount}/${column.wipLimit})`
      );
    }
  }

  const lastTaskInCol = await Task.findOne({ boardId: board._id, columnId: column.columnId }).sort({
    position: -1
  });
  const position = lastTaskInCol ? lastTaskInCol.position + DEFAULT_STEP : DEFAULT_STEP;

  const task = await withTransaction(async (session) => {
    const opts = session ? { session } : {};
    const updatedWs = await Workspace.findByIdAndUpdate(
      workspace._id,
      { $inc: { nextTaskNumber: 1 } },
      { new: false, ...opts }
    );
    const seqNum = (updatedWs && updatedWs.nextTaskNumber) || workspace.nextTaskNumber || 1;
    const taskKey = `${workspace.keyPrefix || 'TASK'}-${seqNum}`;

    const [created] = await Task.create(
      [
        {
          workspaceId: workspace._id,
          boardId: board._id,
          columnId: column.columnId,
          taskKey,
          title: payload.title,
          description: payload.description || '',
          priority: payload.priority || 'medium',
          labels: payload.labels || [],
          assignees: payload.assignees || [],
          position,
          dueDate: payload.dueDate || null,
          checklist: payload.checklist || [],
          completedAt: column.isDoneColumn ? new Date() : null,
          createdBy: userId
        }
      ],
      opts
    );

    return created;
  });

  await recordActivityAndBroadcast({
    workspaceId: workspace._id,
    boardId: board._id,
    taskId: task._id,
    actorId: userId,
    action: 'task.created',
    summary: `Created ${task.taskKey}: ${task.title}`,
    changes: { columnId: task.columnId, priority: task.priority },
    eventType: 'task.created',
    eventPayload: { task }
  });

  return task;
}

async function moveTask(workspace, userId, taskId, payload) {
  const task = await Task.findOne({ _id: taskId, workspaceId: workspace._id });
  if (!task) {
    throw ApiError.notFound('Task not found in this workspace');
  }

  if (payload.expectedVersion !== undefined && task.version !== payload.expectedVersion) {
    throw ApiError.conflict(
      `Optimistic concurrency conflict: expected version ${payload.expectedVersion}, current is ${task.version}`
    );
  }

  const board = await Board.findOne({ _id: task.boardId, workspaceId: workspace._id });
  if (!board) {
    throw ApiError.notFound('Parent board not found');
  }

  const targetCol = board.getColumn(payload.targetColumnId);
  if (!targetCol) {
    throw ApiError.badRequest(`Target column '${payload.targetColumnId}' does not exist`);
  }

  const isCrossColumn = task.columnId !== targetCol.columnId;
  if (isCrossColumn && targetCol.wipLimit) {
    const targetCount = await Task.countDocuments({
      boardId: board._id,
      columnId: targetCol.columnId
    });
    if (targetCount >= targetCol.wipLimit) {
      throw ApiError.conflict(
        `WIP limit reached for column '${targetCol.name}' (${targetCount}/${targetCol.wipLimit})`
      );
    }
  }

  const { position, needsRebalance } = computeInsertionPosition(
    payload.prevPosition ?? null,
    payload.nextPosition ?? null
  );

  const prevColumnId = task.columnId;
  task.columnId = targetCol.columnId;
  task.position = position;
  task.version += 1;
  task.completedAt = targetCol.isDoneColumn ? task.completedAt || new Date() : null;
  await task.save();

  await recordActivityAndBroadcast({
    workspaceId: workspace._id,
    boardId: board._id,
    taskId: task._id,
    actorId: userId,
    action: 'task.moved',
    summary: `Moved ${task.taskKey} from '${prevColumnId}' to '${targetCol.columnId}'`,
    changes: {
      fromColumnId: prevColumnId,
      toColumnId: targetCol.columnId,
      position,
      version: task.version
    },
    eventType: 'task.moved',
    eventPayload: { task, fromColumnId: prevColumnId, toColumnId: targetCol.columnId, needsRebalance }
  });

  return { task, needsRebalance };
}

async function updateTask(workspace, userId, taskId, payload) {
  const task = await Task.findOne({ _id: taskId, workspaceId: workspace._id });
  if (!task) {
    throw ApiError.notFound('Task not found in this workspace');
  }

  Object.assign(task, payload);
  task.version += 1;
  await task.save();

  await recordActivityAndBroadcast({
    workspaceId: workspace._id,
    boardId: task.boardId,
    taskId: task._id,
    actorId: userId,
    action: 'task.updated',
    summary: `Updated ${task.taskKey}`,
    changes: payload,
    eventType: 'task.updated',
    eventPayload: { task }
  });

  return task;
}

async function listTasks(workspace, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
  const filter = { workspaceId: workspace._id };
  if (query.boardId) filter.boardId = query.boardId;
  if (query.columnId) filter.columnId = query.columnId;
  if (query.priority) filter.priority = query.priority;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ title: rx }, { taskKey: rx }];
  }

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .sort({ position: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Task.countDocuments(filter)
  ]);

  return { tasks, pagination: buildPagination(total, page, limit) };
}

module.exports = {
  recordActivityAndBroadcast,
  createWorkspace,
  listUserWorkspaces,
  addWorkspaceMember,
  createBoard,
  listWorkspaceBoards,
  updateBoardColumn,
  createTask,
  moveTask,
  updateTask,
  listTasks
};
