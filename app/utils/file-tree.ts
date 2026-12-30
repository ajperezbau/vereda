import type { DiffFile } from '#shared/schema'

export interface FileTreeDir {
  type: 'dir'
  name: string
  path: string
  children: FileTreeNode[]
}

export interface FileTreeFile {
  type: 'file'
  name: string
  path: string
  file: DiffFile
}

export type FileTreeNode = FileTreeDir | FileTreeFile

/** Construye un árbol de carpetas a partir de los paths de los archivos del diff. */
export function buildFileTree(files: DiffFile[]): FileTreeNode[] {
  const root: FileTreeDir = { type: 'dir', name: '', path: '', children: [] }

  for (const file of files) {
    const segments = file.path.split('/')
    let current = root
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i]!
      const isFile = i === segments.length - 1
      const nodePath = segments.slice(0, i + 1).join('/')
      if (isFile) {
        current.children.push({ type: 'file', name: segment, path: nodePath, file })
      } else {
        let dir = current.children.find(child => child.type === 'dir' && child.name === segment) as FileTreeDir | undefined
        if (!dir) {
          dir = { type: 'dir', name: segment, path: nodePath, children: [] }
          current.children.push(dir)
        }
        current = dir
      }
    }
  }

  const sortNodes = (nodes: FileTreeNode[]): FileTreeNode[] => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    for (const node of nodes) {
      if (node.type === 'dir') sortNodes(node.children)
    }
    return nodes
  }

  return sortNodes(root.children)
}

export interface FlatTreeRow {
  type: 'dir' | 'file'
  name: string
  path: string
  depth: number
  file?: DiffFile
}

/** Aplana el árbol respetando las carpetas plegadas. */
export function flattenFileTree(nodes: FileTreeNode[], expanded: Set<string>, depth = 0): FlatTreeRow[] {
  const rows: FlatTreeRow[] = []
  for (const node of nodes) {
    if (node.type === 'dir') {
      rows.push({ type: 'dir', name: node.name, path: node.path, depth })
      if (expanded.has(node.path)) {
        rows.push(...flattenFileTree(node.children, expanded, depth + 1))
      }
    } else {
      rows.push({ type: 'file', name: node.name, path: node.path, depth, file: node.file })
    }
  }
  return rows
}

export function allDirectoryPaths(nodes: FileTreeNode[]): string[] {
  const paths: string[] = []
  for (const node of nodes) {
    if (node.type === 'dir') {
      paths.push(node.path)
      paths.push(...allDirectoryPaths(node.children))
    }
  }
  return paths
}
