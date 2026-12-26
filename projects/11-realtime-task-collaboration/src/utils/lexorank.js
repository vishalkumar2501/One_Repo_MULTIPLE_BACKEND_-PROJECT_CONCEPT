/**
 * Numeric gap-based Kanban column ordering & @mention text parser helpers.
 */

const DEFAULT_STEP = 1024;

/**
 * Computes a new numeric position between `prevPosition` and `nextPosition`.
 * Signals `needsRebalance: true` when adjacent gap narrows below 1.
 */
function computeInsertionPosition(prevPosition = null, nextPosition = null) {
  if (prevPosition === null && nextPosition === null) {
    return { position: DEFAULT_STEP, needsRebalance: false };
  }
  if (prevPosition === null) {
    const pos = Math.floor(nextPosition / 2);
    return {
      position: pos > 0 ? pos : 0,
      needsRebalance: nextPosition <= 2
    };
  }
  if (nextPosition === null) {
    return { position: prevPosition + DEFAULT_STEP, needsRebalance: false };
  }

  const gap = nextPosition - prevPosition;
  if (gap <= 1) {
    return { position: prevPosition + 0.5, needsRebalance: true };
  }
  return { position: Math.floor((prevPosition + nextPosition) / 2), needsRebalance: false };
}

/**
 * Re-spaces ordered items cleanly by DEFAULT_STEP increments.
 */
function rebalancePositions(items = []) {
  return items.map((item, idx) => ({
    ...item,
    position: (idx + 1) * DEFAULT_STEP
  }));
}

/**
 * Extracts unique lowercase `@username` / `@email-handle` mentions from comment text.
 */
function extractMentions(text) {
  if (!text || typeof text !== 'string') return [];
  const regex = /(?:^|\s)@([a-zA-Z0-9._-]{2,40})/g;
  const found = new Set();
  let match;
  while ((match = regex.exec(text)) !== null) {
    found.add(match[1].toLowerCase());
  }
  return Array.from(found);
}

module.exports = {
  DEFAULT_STEP,
  computeInsertionPosition,
  rebalancePositions,
  extractMentions
};
