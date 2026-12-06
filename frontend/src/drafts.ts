/** Only video selections with a verified account and checkpoint identity are persisted. */
const DB_NAME = 'campus-checkpoint-drafts'
const STORE = 'video-drafts'
const videoExtension = /\.(mp4|mov|m4v|3gp|3g2|mkv|webm|avi)$/i
let connection: Promise<IDBDatabase> | null = null

export function draftKey(volunteer: string, task: number, checkpoint: number, generation: string) {
  return JSON.stringify([volunteer, task, checkpoint, generation])
}

function openDb() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 2)
      request.onupgradeneeded = () => {
        const db = request.result
        // Version 1 keys only contained a reusable numeric checkpoint ID.
        if (db.objectStoreNames.contains('drafts')) db.deleteObjectStore('drafts')
        db.createObjectStore(STORE)
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => { db.close(); connection = null }
        db.onclose = () => { connection = null }
        resolve(db)
      }
      request.onerror = () => reject(request.error)
    }).catch(error => { connection = null; throw error })
  }
  return connection
}

export function isDraftVideo(file: File) {
  return file instanceof File && videoExtension.test(file.name) && !file.type.startsWith('image/')
}

export async function readDraft(key: string): Promise<File[]> {
  try {
    const db = await openDb()
    return await new Promise<File[]>((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(key)
      request.onsuccess = () => {
        const saved = request.result
        resolve(Array.isArray(saved) && saved.every(isDraftVideo) ? saved : [])
      }
      request.onerror = () => reject(request.error)
    })
  } catch {
    return []
  }
}

export async function writeDraft(key: string, files: File[]): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite')
      const store = transaction.objectStore(STORE)
      if (files.length && files.every(isDraftVideo)) store.put(files, key)
      else store.delete(key)
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
  } catch {
    // Browsers may deny storage or exhaust their quota. Uploads use the in-memory selection.
  }
}
