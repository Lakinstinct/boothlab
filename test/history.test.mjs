import test from 'node:test';
import assert from 'node:assert/strict';
import { History } from '../app/src/history.js';

test('undo returns the state before the last change', () => {
  const history = new History();
  history.reset({ y: 18 });
  history.record({ y: 65 });
  assert.equal(history.canUndo, true);
  assert.deepEqual(history.undo(), { y: 18 });
  assert.equal(history.canUndo, false);
});

test('redo returns the state the undo left behind', () => {
  const history = new History();
  history.reset({ y: 18 });
  history.record({ y: 65 });
  history.undo();
  assert.equal(history.canRedo, true);
  assert.deepEqual(history.redo(), { y: 65 });
  assert.equal(history.canRedo, false);
});

test('a new change after an undo drops the redo branch', () => {
  const history = new History();
  history.reset({ y: 18 });
  history.record({ y: 65 });
  history.undo();
  history.record({ y: 40 });
  assert.equal(history.canRedo, false);
  assert.deepEqual(history.undo(), { y: 18 });
});

test('nothing to undo on a freshly loaded template', () => {
  const history = new History();
  history.reset({ y: 18 });
  assert.equal(history.undo(), null);
  assert.equal(history.canRedo, false);
});

test('the stack is capped', () => {
  const history = new History(3);
  history.reset({ n: 0 });
  for (let n = 1; n <= 5; n += 1) history.record({ n });
  assert.equal(history.stack.length, 3);
  assert.deepEqual(history.undo(), { n: 4 });
});
