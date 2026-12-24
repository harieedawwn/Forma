/** Kho lưu trên máy. store: exams, papers, classes, sheets, docs (file Word gốc), images (ảnh phiếu đã nắn), bank (kho câu hỏi). */
const STORES = ['exams', 'papers', 'classes', 'sheets', 'docs', 'images', 'bank'] as const
export type Store = (typeof STORES)[number]
/** Báo cho tab khác biết dữ liệu vừa đổi. */
const bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel('forma') : null
const tell = (s: Store | Store[]) => { try { bc?.postMessage(s) } catch { /* không bắt buộc */ } }
export const onOtherTab = (f: () => void) => { if (bc) bc.onmessage = f }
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
  // tab khác đang mở bản cũ giữ khoá: báo lỗi sau 8 giây thay vì quay vòng mãi
  const late = setTimeout(() => { conn = null; no(new Error('dbBlocked')) }, 8000)
  r.onsuccess = () => { clearTimeout(late); r.result.onversionchange = () => { r.result.close(); conn = null }; r.result.onclose = () => { conn = null }; ok(r.result) }
  r.onerror = () => { clearTimeout(late); conn = null; no(r.error) }
})
async function tx<T>(s: Store | Store[], mode: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  // iPhone hay tự ngắt kết nối khi app nằm nền: mở lại một lần rồi làm tiếp
  try { return await once(await open(), s, mode, f) } catch (e) { if (!/InvalidState|Unknown|Connection/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`)) throw e; conn = null; return once(await open(), s, mode, f) }
}
function once<T>(d: IDBDatabase, s: Store | Store[], mode: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  return new Promise((ok, no) => { const t = d.transaction(s, mode); const r = f(t); t.oncomplete = () => { if (mode === 'readwrite') tell(s); ok(r ? r.result : undefined as T) }; t.onerror = t.onabort = () => no(t.error) })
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
