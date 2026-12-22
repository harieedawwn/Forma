import { locate, readSheet, sharpness, toGray, warp } from './omr'
import type { Template } from './types'
export interface Job { id: number; kind: 'read' | 'track'; w: number; h: number; buf: ArrayBuffer; t: Template; strict: number }
const post = (m: unknown, tr: Transferable[] = []) => (self as unknown as Worker).postMessage(m, tr)
self.onmessage = (e: MessageEvent<Job>) => {
  const { id, kind, w, h, buf, t, strict } = e.data
  try {
    const px = new Uint8ClampedArray(buf), g = toGray(px, w, h), l = locate(g, t, kind === 'track')
    if (kind === 'track') return post({ id, corners: l?.corners ?? null, score: l?.score ?? 0, sharp: l ? sharpness(g) : 0 })
    if (!l) return post({ id, miss: true })
    const p = warp(g.d, w, h, 1, t, l.H, 1200), r = readSheet(p, t, { strict }), c = warp(px, w, h, 4, t, l.H, 1100)
    post({ id, r, image: { d: c.d, w: c.w, h: c.h } }, [c.d.buffer])
  } catch (err) { post({ id, miss: true, err: String(err) }) }
}
