import type { AppState } from '../model/app-state.js';
import { NotFoundError, ValidationError } from '../errors.js';

/**
 * The sidebar tree: folders (`k: 'f'`) holding projects or tags.
 *
 * Every transform returns a new tree and preserves fields we do not model.
 */
export interface MenuTreeNode {
  readonly k: string;
  readonly id: string;
  readonly name?: string;
  readonly children?: readonly MenuTreeNode[];
  readonly [unmodelledField: string]: unknown;
}

export type MenuTreeKey = 'projectTree' | 'tagTree';

const FOLDER = 'f';

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** Reads one tree. Real sync files may omit it entirely. */
export const readTree = (state: AppState, key: MenuTreeKey): MenuTreeNode[] => {
  const tree = asRecord(state['menuTree'])[key];
  return Array.isArray(tree) ? (tree as MenuTreeNode[]) : [];
};

export const writeTree = (
  state: AppState,
  key: MenuTreeKey,
  tree: readonly MenuTreeNode[],
): AppState => ({
  ...state,
  menuTree: { ...asRecord(state['menuTree']), [key]: tree },
});

/*
 * Trees come from a synced file other clients write, and are only partly
 * validated upstream. Walkers skip what they cannot understand and never drop it.
 */
const isNode = (value: unknown): value is MenuTreeNode =>
  typeof value === 'object' && value !== null;

const isFolder = (value: unknown): value is MenuTreeNode =>
  isNode(value) && value.k === FOLDER;

const childrenOf = (folder: MenuTreeNode): readonly MenuTreeNode[] =>
  Array.isArray(folder.children) ? (folder.children as MenuTreeNode[]) : [];

const findFolders = (tree: readonly MenuTreeNode[], name: string): MenuTreeNode[] =>
  tree.flatMap((node) => {
    if (!isFolder(node)) {
      return [];
    }
    const matches =
      typeof node.name === 'string' && node.name.trim().toLowerCase() === name;
    return [...(matches ? [node] : []), ...findFolders(childrenOf(node), name)];
  });

/** The single folder with this name, ignoring case. */
export const requireFolder = (
  tree: readonly MenuTreeNode[],
  name: string,
): MenuTreeNode => {
  const [first, ...others] = findFolders(tree, name.trim().toLowerCase());
  if (first === undefined) {
    throw new NotFoundError('Folder', name);
  }
  if (others.length > 0) {
    throw new ValidationError(
      `More than one folder is named "${name}"; rename one in Super Productivity.`,
    );
  }
  return first;
};

const mapFolder = (
  tree: readonly MenuTreeNode[],
  folderId: string,
  change: (folder: MenuTreeNode) => MenuTreeNode,
): MenuTreeNode[] =>
  tree.map((node) => {
    if (!isFolder(node)) {
      return node;
    }
    if (node.id === folderId) {
      return change(node);
    }
    return Array.isArray(node.children)
      ? { ...node, children: mapFolder(childrenOf(node), folderId, change) }
      : node;
  });

export const appendToFolder = (
  tree: readonly MenuTreeNode[],
  folderId: string,
  child: MenuTreeNode,
): MenuTreeNode[] =>
  mapFolder(tree, folderId, (folder) => ({
    ...folder,
    children: [...childrenOf(folder), child],
  }));

export const renameFolder = (
  tree: readonly MenuTreeNode[],
  folderId: string,
  name: string,
): MenuTreeNode[] => mapFolder(tree, folderId, (folder) => ({ ...folder, name }));

export const removeFolder = (
  tree: readonly MenuTreeNode[],
  folderId: string,
): MenuTreeNode[] =>
  tree
    .filter((node) => !(isFolder(node) && node.id === folderId))
    .map((node) =>
      isFolder(node) && Array.isArray(node.children)
        ? { ...node, children: removeFolder(childrenOf(node), folderId) }
        : node,
    );

/** Name of the folder directly holding an item, if it sits in one. */
export const parentFolderName = (
  tree: readonly MenuTreeNode[],
  itemId: string,
  parent?: string,
): string | undefined => {
  for (const node of tree) {
    if (!isNode(node)) {
      continue;
    }
    if (node.k === FOLDER) {
      const found = parentFolderName(childrenOf(node), itemId, node.name);
      if (found !== undefined) {
        return found;
      }
    } else if (node.id === itemId) {
      return parent;
    }
  }
  return undefined;
};
