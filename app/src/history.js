// Snapshot undo/redo. Layouts are small JSON documents, so a snapshot stack is
// simpler and safer than tracking individual property changes.
//
// The stack holds states, not deltas: the first entry is the state a template
// loaded in, and every recorded change appends the state after it.

export class History {
  constructor(limit = 100) {
    this.limit = limit;
    this.stack = [];
    this.index = -1;
  }

  reset(state) {
    this.stack = [JSON.stringify(state)];
    this.index = 0;
  }

  record(state) {
    if (this.index === -1) {
      this.reset(state);
      return;
    }
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(JSON.stringify(state));
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
  }

  undo() {
    if (this.index <= 0) return null;
    this.index -= 1;
    return JSON.parse(this.stack[this.index]);
  }

  redo() {
    if (this.index >= this.stack.length - 1) return null;
    this.index += 1;
    return JSON.parse(this.stack[this.index]);
  }

  get canUndo() {
    return this.index > 0;
  }

  get canRedo() {
    return this.index > -1 && this.index < this.stack.length - 1;
  }

  clear() {
    this.stack = [];
    this.index = -1;
  }
}
