import { describe, expect, it } from 'vitest';
import { addProject } from '../../../src/domain/reducers/project.js';
import {
  parentFolderName,
  readTree,
  removeFolder,
  renameFolder,
  type MenuTreeNode,
} from '../../../src/domain/reducers/menu-tree.js';
import { toProjectView } from '../../../src/application/read-models.js';
import { NotFoundError, ValidationError } from '../../../src/domain/errors.js';
import { makeContext, makeState } from '../../support/fakes.js';

const folder = (
  id: string,
  name: string,
  children: MenuTreeNode[] = [],
): MenuTreeNode => ({
  k: 'f',
  id,
  name,
  children,
});

const stateWith = (projectTree: MenuTreeNode[]) =>
  makeState({ extraSlices: { menuTree: { projectTree, tagTree: [] } } });

describe('addProject inside a folder', () => {
  it('places the project under the folder and sends that tree in MP', () => {
    const { state, operations, project } = addProject(
      stateWith([folder('f1', 'EPN')]),
      { title: 'Redes', folderName: 'epn' },
      makeContext(),
    );
    const expected = [
      folder('f1', 'EPN', [{ k: 'p', id: project.id, projectId: project.id }]),
    ];
    expect(readTree(state, 'projectTree')).toEqual(expected);
    expect(operations[1]?.p.actionPayload).toEqual({ tree: expected });
    expect(toProjectView(project, state).folder).toBe('EPN');
  });

  it('finds a nested folder', () => {
    const { state, project } = addProject(
      stateWith([folder('f0', 'Uni', [folder('f1', 'EPN')])]),
      { title: 'Redes', folderName: 'EPN' },
      makeContext(),
    );
    expect(parentFolderName(readTree(state, 'projectTree'), project.id)).toBe('EPN');
  });

  it('fails when the folder does not exist', () => {
    expect(() =>
      addProject(stateWith([]), { title: 'Redes', folderName: 'EPN' }, makeContext()),
    ).toThrow(NotFoundError);
  });

  it('refuses to guess between two folders with the same name', () => {
    expect(() =>
      addProject(
        stateWith([folder('f1', 'EPN'), folder('f2', 'epn')]),
        { title: 'Redes', folderName: 'EPN' },
        makeContext(),
      ),
    ).toThrow(ValidationError);
  });

  it('omits folder for a project at the top level', () => {
    const { state, project } = addProject(
      stateWith([]),
      { title: 'Suelto' },
      makeContext(),
    );
    expect(toProjectView(project, state)).not.toHaveProperty('folder');
  });
});

describe('folder edits', () => {
  const tree = [folder('f0', 'Uni', [folder('f1', 'EPN')])];

  it('renames a nested folder', () => {
    expect(renameFolder(tree, 'f1', 'Poli')).toEqual([
      folder('f0', 'Uni', [folder('f1', 'Poli')]),
    ]);
  });

  it('removes a nested folder', () => {
    expect(removeFolder(tree, 'f1')).toEqual([folder('f0', 'Uni')]);
  });
});

describe('malformed trees', () => {
  const broken = [
    null,
    { k: 'f', id: 'f0', name: 'Raro', children: {} },
    folder('f1', 'EPN'),
  ] as unknown as MenuTreeNode[];

  it('still reads and writes around nodes it cannot understand', () => {
    const { state, project } = addProject(
      stateWith(broken),
      { title: 'Redes', folderName: 'EPN' },
      makeContext(),
    );
    expect(toProjectView(project, state).folder).toBe('EPN');
    expect(readTree(state, 'projectTree').slice(0, 2)).toEqual(broken.slice(0, 2));
  });

  it('edits folders without touching those nodes', () => {
    expect(renameFolder(broken, 'f1', 'Poli')[0]).toBeNull();
    expect(removeFolder(broken, 'f1')).toEqual(broken.slice(0, 2));
  });
});
