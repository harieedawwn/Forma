import type { Template } from './types'
import type { ReadOut } from './omr'
import OmrWorker from './omr.worker?worker'
let w: Worker | null = null, n = 0
const wait = new Map<number, (m: any) => void>()
const drop = () => { w?.terminate(); w = null; const all = [...wait.values()]; wait.clear(); all.forEach(f => f({ miss: true })) }
function call(kind: 'read' | 'track', d: ImageData, t: Template, strict: number): Promise<any> {
  if (!w) { w = new OmrWorker(); w.onmessage = e => { wait.get(e.data.id)?.(e.data); wait.delete(e.data.id) }; w.onerror = w.onmessageerror = drop }
  const id = ++n, { image: _i, ...tpl } = t
  return new Promise(done => {
    // bộ đọc bị treo hoặc bị máy thu hồi bộ nhớ: bỏ, lần sau tạo bộ mới
    const h = setTimeout(drop, 25000), ok = (m: any) => { clearTimeout(h); done(m) }
    wait.set(id, ok); w!.postMessage({ id, kind, w: d.width, h: d.height, buf: d.data.buffer, t: tpl, strict }, [d.data.buffer])
  })
}
export const track = (d: ImageData, t: Template) => call('track', d, t, 0.5) as Promise<{ corners: [number, number][] | null; score: number; sharp: number; miss?: boolean }>
export async function read(d: ImageData, t: Template, strict: number): Promise<{ r: ReadOut; image: Blob } | null> {
  const m = await call('read', d, t, strict); if (m.miss) return null
  const c = document.createElement('canvas'); c.width = m.image.w; c.height = m.image.h
  c.getContext('2d')!.putImageData(new ImageData(m.image.d, m.image.w, m.image.h), 0, 0)
  const image = await new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('blob')), 'image/jpeg', 0.72)); c.width = 0
  return { r: m.r, image }
}
const canvas = document.createElement('canvas')
/** Ảnh bất kì sang điểm ảnh, cạnh dài tối đa max. Dùng chung một canvas để không tràn bộ nhớ điện thoại. */
export function pixels(src: CanvasImageSource, w: number, h: number, max: number): ImageData {
  const k = Math.min(1, max / Math.max(w, h)); canvas.width = Math.round(w * k); canvas.height = Math.round(h * k)
  const c = canvas.getContext('2d', { willReadFrequently: true })!; c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); c.drawImage(src, 0, 0, canvas.width, canvas.height)
  return c.getImageData(0, 0, canvas.width, canvas.height)
}
export async function loadBitmap(f: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; close(): void }> {
  try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); return { src: b, w: b.width, h: b.height, close: () => b.close() } } catch {
    const u = URL.createObjectURL(f), i = new Image(); i.src = u; try { await i.decode() } catch (e) { URL.revokeObjectURL(u); throw e } return { src: i, w: i.naturalWidth, h: i.naturalHeight, close: () => URL.revokeObjectURL(u) }
  }
}
export async function openPdf(data: ArrayBuffer) {
  const [lib, url] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
  lib.GlobalWorkerOptions.workerSrc = url.default
  return lib.getDocument({ data }).promise
}
export async function pdfPage(pdf: Awaited<ReturnType<typeof openPdf>>, i: number, long: number): Promise<HTMLCanvasElement> {
  const p = await pdf.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: long / Math.max(v0.width, v0.height) }), c = document.createElement('canvas')
  c.width = Math.round(v.width); c.height = Math.round(v.height); await p.render({ canvas: c, viewport: v } as any).promise; p.cleanup(); return c
}
