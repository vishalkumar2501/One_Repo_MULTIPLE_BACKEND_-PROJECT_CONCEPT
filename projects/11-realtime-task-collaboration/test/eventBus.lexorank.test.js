const { test, describe } = require('node:test');
const assert = require('node:assert');
const { WorkspaceEventBus } = require('../src/utils/eventBus');
const { computeInsertionPosition, rebalancePositions, extractMentions } = require('../src/utils/lexorank');

describe('Project 11 - SSE EventBus, Lexorank Ordering & @Mention Parser Unit Tests', () => {
  test('WorkspaceEventBus should broadcast live SSE frames and replay missed events via Last-Event-ID', () => {
    const bus = new WorkspaceEventBus({ replayBufferSize: 10 });
    const frames = [];

    const ev1 = bus.publish('ws_1', 'task.created', { taskKey: 'ENG-1' }, 'u1');
    const ev2 = bus.publish('ws_1', 'task.moved', { taskKey: 'ENG-1' }, 'u1');

    // Subscribe starting after ev1 -> should replay ev2 immediately
    const unsubscribe = bus.subscribe('ws_1', (chunk) => frames.push(chunk), ev1.id);
    assert.strictEqual(frames.length, 1);
    assert.match(frames[0], /event: task\.moved/);
    assert.match(frames[0], new RegExp(`id: ${ev2.id}`));

    // Live event should stream directly
    bus.publish('ws_1', 'comment.created', { taskKey: 'ENG-1' }, 'u2');
    assert.strictEqual(frames.length, 2);
    assert.match(frames[1], /event: comment\.created/);

    unsubscribe();
    assert.strictEqual(bus.stats().activeSubscribers, 0);
  });

  test('computeInsertionPosition & rebalancePositions should compute midpoint ranks and signal rebalancing', () => {
    const mid = computeInsertionPosition(1024, 2048);
    assert.strictEqual(mid.position, 1536);
    assert.strictEqual(mid.needsRebalance, false);

    const tight = computeInsertionPosition(1024, 1025);
    assert.strictEqual(tight.needsRebalance, true);

    const rebalanced = rebalancePositions([{ id: 'a' }, { id: 'b' }]);
    assert.strictEqual(rebalanced[0].position, 1024);
    assert.strictEqual(rebalanced[1].position, 2048);
  });

  test('extractMentions should parse unique lowercase @mentions from comment text', () => {
    const mentions = extractMentions('Hey @Alice and @bob.dev, please review with @alice!');
    assert.deepStrictEqual(mentions, ['alice', 'bob.dev']);
  });
});
