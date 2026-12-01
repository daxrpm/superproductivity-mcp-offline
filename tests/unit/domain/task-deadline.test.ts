import { describe, expect, it } from 'vitest';
import {
  addTask,
  removeDeadline,
  setDeadline,
} from '../../../src/domain/reducers/task.js';
import { NotFoundError, ValidationError } from '../../../src/domain/errors.js';
import {
  FIXED_NOW,
  FIXED_TODAY,
  makeContext,
  makeState,
  makeTask,
} from '../../support/fakes.js';
import type { Task } from '../../../src/domain/model/app-state.js';

const DEADLINE = FIXED_NOW + 3_600_000;

const withTask = (overrides: Partial<Task> = {}) =>
  makeState({ tasks: [makeTask({ id: 't1', ...overrides })] });

describe('addTask with a deadline', () => {
  it('stores it on the task carried by the HA operation', () => {
    const { task, operations } = addTask(
      makeState(),
      { title: 'Deber', deadlineWithTime: DEADLINE },
      makeContext(),
    );
    expect(task.deadlineWithTime).toBe(DEADLINE);
    expect(operations[0]?.p.actionPayload).toMatchObject({
      task: { deadlineWithTime: DEADLINE },
    });
    expect(operations[0]?.p.actionPayload).not.toHaveProperty('autoPlanToday');
  });

  it('does not plan a task due today into Today', () => {
    const { task, state } = addTask(
      makeState(),
      { title: 'Deber', deadlineDay: FIXED_TODAY },
      makeContext(),
    );
    expect(task.dueDay).toBeUndefined();
    expect(state.tag.entities['TODAY']?.taskIds).toEqual([]);
  });

  it('keeps the deadline on a subtask', () => {
    const { task } = addTask(
      withTask(),
      { title: 'Parte', parentId: 't1', deadlineDay: '2026-12-04' },
      makeContext(),
    );
    expect(task.deadlineDay).toBe('2026-12-04');
  });

  it('rejects both deadline forms at once', () => {
    expect(() =>
      addTask(
        makeState(),
        { title: 'Deber', deadlineDay: '2026-12-04', deadlineWithTime: DEADLINE },
        makeContext(),
      ),
    ).toThrow(ValidationError);
  });
});

describe('setDeadline', () => {
  it('emits the exact HDL operation', () => {
    const { operations } = setDeadline(
      withTask(),
      't1',
      { deadlineWithTime: DEADLINE },
      makeContext(),
    );
    expect(operations).toEqual([
      {
        id: 'test-op-1',
        a: 'HDL',
        o: 'UPD',
        e: 'TASK',
        d: 't1',
        ds: ['t1'],
        c: 'MCP_TEST01',
        v: { MCP_TEST01: 1 },
        t: FIXED_NOW,
        s: 4,
        p: {
          actionPayload: { taskId: 't1', deadlineWithTime: DEADLINE },
          entityChanges: [],
        },
      },
    ]);
  });

  it('replaces the other form and drops the deadline reminder', () => {
    const { task } = setDeadline(
      withTask({ deadlineDay: '2026-12-01', deadlineRemindAt: 1 }),
      't1',
      { deadlineWithTime: DEADLINE },
      makeContext(),
    );
    expect(task.deadlineWithTime).toBe(DEADLINE);
    expect(task.deadlineDay).toBeUndefined();
    expect(task.deadlineRemindAt).toBeUndefined();
  });

  it('leaves the schedule untouched', () => {
    const { task } = setDeadline(
      withTask({ dueDay: '2026-12-02' }),
      't1',
      { deadlineDay: '2026-12-04' },
      makeContext(),
    );
    expect(task.dueDay).toBe('2026-12-02');
  });

  it('rejects a non-finite timestamp', () => {
    expect(() =>
      setDeadline(withTask(), 't1', { deadlineWithTime: Number.NaN }, makeContext()),
    ).toThrow(ValidationError);
  });

  it('fails for a missing task', () => {
    expect(() =>
      setDeadline(makeState(), 'nope', { deadlineDay: '2026-12-04' }, makeContext()),
    ).toThrow(NotFoundError);
  });
});

describe('removeDeadline', () => {
  it('clears every deadline field and emits HXD', () => {
    const { task, operations } = removeDeadline(
      withTask({ deadlineWithTime: DEADLINE, deadlineRemindAt: 1 }),
      't1',
      makeContext(),
    );
    expect(task.deadlineWithTime).toBeUndefined();
    expect(task.deadlineRemindAt).toBeUndefined();
    expect(operations.map((op) => op.a)).toEqual(['HXD']);
    expect(operations[0]?.p.actionPayload).toEqual({ taskId: 't1' });
  });

  it('fails for a missing task', () => {
    expect(() => removeDeadline(makeState(), 'nope', makeContext())).toThrow(
      NotFoundError,
    );
  });
});
