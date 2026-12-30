import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Guide, GuideProgress } from '#shared/schema'

/**
 * Persistencia local del tour en IndexedDB. El servidor no guarda estado.
 * Cualquier fallo de almacenamiento se ignora (la app sigue funcionando en memoria).
 */

export interface StoredGuideRecord {
  key: string
  guide: Guide
  savedAt: string
}

interface VeredaDB extends DBSchema {
  guides: {
    key: string
    value: StoredGuideRecord
  }
  progress: {
    key: string
    value: GuideProgress
  }
}

let dbPromise: Promise<IDBPDatabase<VeredaDB>> | null = null

function getDb(): Promise<IDBPDatabase<VeredaDB>> {
  if (!import.meta.client) {
    return Promise.reject(new Error('IndexedDB solo está disponible en el navegador'))
  }
  dbPromise ??= openDB<VeredaDB>('vereda', 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('guides')) db.createObjectStore('guides', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('progress')) db.createObjectStore('progress', { keyPath: 'key' })
    }
  })
  return dbPromise
}

export function guideStorageKey(repo: string, number: number): string {
  return `${repo}#${number}`
}

export function progressStorageKey(repo: string, number: number, headSha: string): string {
  return `${repo}#${number}@${headSha}`
}

export async function getGuideRecord(key: string): Promise<StoredGuideRecord | undefined> {
  try {
    return await (await getDb()).get('guides', key)
  } catch {
    return undefined
  }
}

export async function putGuideRecord(record: StoredGuideRecord): Promise<void> {
  try {
    await (await getDb()).put('guides', record)
  } catch {
    // sin almacenamiento disponible: la guía vive solo en memoria
  }
}

export async function deleteGuideRecord(key: string): Promise<void> {
  try {
    await (await getDb()).delete('guides', key)
  } catch {
    // ignore
  }
}

export async function getProgressRecord(key: string): Promise<GuideProgress | undefined> {
  try {
    return await (await getDb()).get('progress', key)
  } catch {
    return undefined
  }
}

export async function putProgressRecord(record: GuideProgress): Promise<void> {
  try {
    await (await getDb()).put('progress', record)
  } catch {
    // ignore
  }
}
