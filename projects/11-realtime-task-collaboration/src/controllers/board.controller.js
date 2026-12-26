const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const collabService = require('../services/collab.service');

const createBoard = asyncHandler(async (req, res) => {
  const board = await collabService.createBoard(req.workspace, req.user.id, req.body);
  ApiResponse.created(res, { board }, 'Kanban board created');
});

const listBoards = asyncHandler(async (req, res) => {
  const boards = await collabService.listWorkspaceBoards(req.workspace);
  ApiResponse.ok(res, { boards, count: boards.length }, 'Workspace boards retrieved');
});

const updateColumn = asyncHandler(async (req, res) => {
  const board = await collabService.updateBoardColumn(
    req.workspace,
    req.user.id,
    req.params.boardId,
    req.params.columnId,
    req.body
  );
  ApiResponse.ok(res, { board }, 'Kanban column updated');
});

module.exports = {
  createBoard,
  listBoards,
  updateColumn
};
