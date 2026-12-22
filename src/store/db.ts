/** Kho lưu trên máy. store: exams, papers, classes, sheets, docs (file Word gốc), images (ảnh phiếu đã nắn), bank (kho câu hỏi). */
const STORES = ['exams', 'papers', 'classes', 'sheets', 'docs', 'images', 'bank'] as const
export type Store = (typeof STORES)[number]
let conn: Promise<IDBDatabase> | null = null
const open = () => conn ??= new Promise((ok, no) => {
  const r = indexedDB.open('forma', 2)
  r.onupgradeneeded = () => {
    for (const s of STORES) {
      if (!r.result.objectStoreNames.contains(s)) {
        const o = r.result.createObjectStore(s)
        if (s === 'papers') o.createIndex('exam', 'examId')
      }
    }
  }
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); conn = null }; ok(r.result) }
  r.onerror = () => { conn = null; no(r.error) }
})
async function tx<T>(s: Store | Store[], mode: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const d = await open()
  return new Promise((ok, no) => { const t = d.transaction(s, mode); const r = f(t); t.oncomplete = () => ok(r ? r.result : undefined as T); t.onerror = t.onabort = () => no(t.error) })
}
export const db = {
  get: <T>(s: Store, k: string) => tx<T | undefined>(s, 'readonly', t => t.objectStore(s).get(k)),
  all: <T>(s: Store) => tx<T[]>(s, 'readonly', t => t.objectStore(s).getAll()),
  papers: <T>(exam: string) => tx<T[]>('papers', 'readonly', t => t.objectStore('papers').index('exam').getAll(exam)),
  put: (s: Store, k: string, v: unknown) => tx(s, 'readwrite', t => { t.objectStore(s).put(v, k) }),
  del: (s: Store, k: string) => tx(s, 'readwrite', t => { t.objectStore(s).delete(k) }),
  delMany: (s: Store, ks: string[]) => tx(s, 'readwrite', t => { const os = t.objectStore(s); for (const k of ks) os.delete(k) }),
  async delExam(id: string) {
    const ps = await db.papers<{ id: string }>(id)
    await tx(['exams', 'papers', 'docs', 'images'], 'readwrite', t => { t.objectStore('exams').delete(id); t.objectStore('docs').delete(id); for (const p of ps) { t.objectStore('papers').delete(p.id); t.objectStore('images').delete(p.id) } })
  },
}
