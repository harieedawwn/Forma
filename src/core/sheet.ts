/** Phiếu Forma: tự vẽ vừa đúng số câu của đề. Cùng một hàm sinh ra hình in lẫn toạ độ để chấm. */
import type { Struct, Template, Zone } from './types'
export const A4 = { w: 210, h: 297 }
export interface SheetInfo { title: string; school: string; exam: string; labels: SheetLabels }
export interface SheetLabels { name: string; cls: string; date: string; sbd: string; code: string; part1: string; part2: string; part3: string; q: string; yes: string; no: string; how: string }
interface Box { x: number; y: number; w: number; h: number }
const CW = A4.w - 34, M = 7.5, MARK = 6, BR = 1.95

export const LIMIT = { n1: 40, n2: 8, n3: 6 }
export function layout(s: Struct, sbd: number, code: number) {
  const zones: Zone[] = [], add = (name: string, type: Zone['type'], role: Zone['role'], from: number, x: number, y: number, cw: number, rh: number, rows: number, cols: number) => zones.push({ name, type, role, from, x: x / A4.w, y: y / A4.h, w: (cw * cols) / A4.w, h: (rh * rows) / A4.h, rows, cols })
  const n1 = Math.min(s.n1, 40), n2 = Math.min(s.n2, 8), n3 = Math.min(s.n3, 6)
  const cw = 5.4, right = A4.w - 17, codeX = right - code * cw, sbdX = codeX - 7 - sbd * cw, idY = 37, boxes: Record<string, Box> = {}
  add('Số báo danh', 'digits', 'sbd', 0, sbdX, idY, cw, 5.1, 10, sbd); add('Mã đề', 'digits', 'code', 0, codeX, idY, cw, 5.1, 10, code)
  let y = 95
  const L = 17, FW = A4.w - 2 * L
  if (n1) { const rows = Math.min(10, n1), g = FW / 4; boxes.p1 = { x: L, y, w: g * Math.ceil(n1 / 10), h: 9.5 + rows * 5.4 + 1.5 }; for (let i = 0; i * 10 < n1; i++) add(`P1: ${i * 10 + 1}-${Math.min(n1, i * 10 + 10)}`, 'choices', 'p1', i * 10, L + i * g + 11, y + 9.5, 7.6, 5.4, Math.min(10, n1 - i * 10), 4); y += boxes.p1.h + 5 }
  if (n2) { const g = FW / 8; boxes.p2 = { x: L, y, w: g * n2, h: 13.5 + 4 * 5.4 + 1.5 }; for (let i = 0; i < n2; i++) add(`P2: ${i + 1}`, 'yesno', 'p2', i, L + i * g + 5.6, y + 13.5, 7.6, 5.4, 4, 2); y += boxes.p2.h + 5 }
  if (n3) { const g = FW / 6; boxes.p3 = { x: L, y, w: g * n3, h: 15 + 12 * 5.1 + 1.5 }; for (let i = 0; i < n3; i++) add(`P3: ${i + 1}`, 'decimal', 'p3', i, L + i * g + 6.3, y + 15, 5.4, 5.1, 12, 4) }
  return { zones, boxes, sbdX, codeX, idY, cw }
}
export function formaTemplate(s: Struct, sbd: number, code: number): Template {
  const m = M + MARK / 2, l = m / A4.w, r = 1 - l, t = m / A4.h, b = 1 - t
  return { id: 'auto', name: 'Forma', ratio: A4.h / A4.w, marks: [[l, t], [r, t], [l, b], [r, b]], r: BR / A4.w, zones: layout(s, sbd, code).zones, struct: s, sbdDigits: sbd, codeDigits: code }
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export function drawSheet(c: Ctx, k: number, s: Struct, sbd: number, code: number, f: SheetInfo, preCode?: string) {
  const L = layout(s, sbd, code), ink = '#1c2321', line = '#7d8784', font = (sz: number, w = 400) => `${w} ${sz * k}px "Be Vietnam Pro", Arial, sans-serif`
  c.fillStyle = '#fff'; c.fillRect(0, 0, A4.w * k, A4.h * k)
  const tx = (t: string, x: number, y: number, sz: number, w = 400, al: CanvasTextAlign = 'left', col = ink, max?: number) => { c.fillStyle = col; c.textAlign = al; c.textBaseline = 'middle'; let z = sz; c.font = font(z, w); while (max && z > 1.6 && c.measureText(t).width > max * k) { z -= 0.1; c.font = font(z, w) } c.fillText(t, x * k, y * k) }
  const box = (x: number, y: number, w: number, h: number, lw = 0.25) => { c.strokeStyle = line; c.lineWidth = lw * k; c.strokeRect(x * k, y * k, w * k, h * k) }
  const bub = (x: number, y: number, t = '', on = false) => { c.beginPath(); c.arc(x * k, y * k, BR * k, 0, 7); c.strokeStyle = '#59625f'; c.lineWidth = 0.22 * k; if (on) { c.fillStyle = '#111'; c.fill() } c.stroke(); if (t && !on) tx(t, x, y + 0.12, 2.15, 400, 'center', '#8d9693') }
  const vl = (x: number, y: number, h: number) => { c.beginPath(); c.moveTo(x * k, y * k); c.lineTo(x * k, (y + h) * k); c.strokeStyle = line; c.lineWidth = 0.2 * k; c.stroke() }
  c.fillStyle = '#000'
  for (const [x, y] of [[M, M], [A4.w - M - MARK, M], [M, A4.h - M - MARK], [A4.w - M - MARK, A4.h - M - MARK]]) c.fillRect(x * k, y * k, MARK * k, MARK * k)
  const idL = L.sbdX - 5, LW = idL - 17
  tx(f.school.toUpperCase(), 17, 11, 3.3, 600, 'left', ink, 84); tx(f.exam, A4.w - 17, 11, 3.3, 500, 'right', ink, 84)
  tx(f.title, 17, 21.5, 5.6, 700, 'left', ink, LW)
  let y = 33; for (const t of [f.labels.name, f.labels.cls, f.labels.date]) { tx(t, 17, y, 3.5, 500); const w = (c.measureText(t).width / k) + 2; c.beginPath(); c.setLineDash([0.5 * k, 0.9 * k]); c.moveTo((17 + w) * k, (y + 1.6) * k); c.lineTo(idL * k, (y + 1.6) * k); c.strokeStyle = '#59625f'; c.lineWidth = 0.25 * k; c.stroke(); c.setLineDash([]); y += 11 }
  // cách tô
  const hy = 70, hw = 62; box(17, hy, hw, 15); tx(f.labels.how, 20, hy + 7.5, 3.1, 500); c.font = font(3.1, 500); let hx = 20 + c.measureText(f.labels.how).width / k + 6; bub(hx, hy + 7.5, '', true); c.strokeStyle = ink; c.lineWidth = 0.5 * k; c.beginPath(); c.moveTo((hx + 3.4) * k, (hy + 7.4) * k); c.lineTo((hx + 4.6) * k, (hy + 8.8) * k); c.lineTo((hx + 7) * k, (hy + 5.6) * k); c.stroke()
  hx += 15; if (hx + 12 < 17 + hw) { bub(hx, hy + 7.5); c.beginPath(); c.moveTo((hx - 1.2) * k, (hy + 6.3) * k); c.lineTo((hx + 1.2) * k, (hy + 8.7) * k); c.moveTo((hx + 1.2) * k, (hy + 6.3) * k); c.lineTo((hx - 1.2) * k, (hy + 8.7) * k); c.stroke(); c.beginPath(); c.moveTo((hx + 4) * k, (hy + 6) * k); c.lineTo((hx + 7) * k, (hy + 9) * k); c.moveTo((hx + 7) * k, (hy + 6) * k); c.lineTo((hx + 4) * k, (hy + 9) * k); c.stroke() }
  // số báo danh, mã đề
  for (const [t, x, n, pre] of [[f.labels.sbd, L.sbdX, sbd, ''], [f.labels.code, L.codeX, code, preCode ?? '']] as [string, number, number, string][]) {
    tx(t, x + (n * L.cw) / 2, L.idY - 11.2, 3.1, 600, 'center', ink, n * L.cw + 6)
    for (let i = 0; i < n; i++) { box(x + i * L.cw, L.idY - 8.2, L.cw, 7); if (pre[i]) tx(pre[i], x + (i + 0.5) * L.cw, L.idY - 4.6, 3.8, 600, 'center'); for (let r = 0; r < 10; r++) bub(x + (i + 0.5) * L.cw, L.idY + (r + 0.5) * 5.1, String(r), pre[i] === String(r)) }
    box(x, L.idY - 0.3, n * L.cw, 51.6)
  }
  const cells = (z: Zone) => (r: number, q: number) => [(z.x + z.w * (q + 0.5) / z.cols) * A4.w, (z.y + z.h * (r + 0.5) / z.rows) * A4.h]
  const by = (r: string) => L.zones.filter(z => z.role === r), head = (b: Box, t: string) => tx(t, b.x, b.y - 2.1, 3, 700)
  if (L.boxes.p1) { const b = L.boxes.p1; head(b, f.labels.part1); box(b.x, b.y, b.w, b.h); by('p1').forEach((z, i) => { const p = cells(z); if (i) vl(b.x + i * CW / 4, b.y, b.h); for (let q = 0; q < 4; q++) tx('ABCD'[q], p(0, q)[0], b.y + 5.5, 3, 600, 'center'); for (let r = 0; r < z.rows; r++) { tx(String(z.from + r + 1), p(r, 0)[0] - 5, p(r, 0)[1], 3.1, 600, 'right'); for (let q = 0; q < 4; q++) bub(p(r, q)[0], p(r, q)[1]) } }) }
  if (L.boxes.p2) { const b = L.boxes.p2; head(b, f.labels.part2); box(b.x, b.y, b.w, b.h); by('p2').forEach((z, i) => { const p = cells(z); if (i) vl(b.x + i * CW / 8, b.y, b.h); tx(`${f.labels.q} ${i + 1}`, b.x + (i + 0.5) * CW / 8, b.y + 4, 3, 600, 'center'); tx(f.labels.yes, p(0, 0)[0], b.y + 9.6, 2.6, 400, 'center'); tx(f.labels.no, p(0, 1)[0], b.y + 9.6, 2.6, 400, 'center'); for (let r = 0; r < 4; r++) { tx('abcd'[r], p(r, 0)[0] - 4.2, p(r, 0)[1], 2.9, 600, 'right'); bub(p(r, 0)[0], p(r, 0)[1]); bub(p(r, 1)[0], p(r, 1)[1]) } }) }
  if (L.boxes.p3) { const b = L.boxes.p3; head(b, f.labels.part3); box(b.x, b.y, b.w, b.h); by('p3').forEach((z, i) => { const p = cells(z); if (i) vl(b.x + i * CW / 6, b.y, b.h); tx(`${f.labels.q} ${i + 1}`, b.x + (i + 0.5) * CW / 6, b.y + 3.6, 3, 600, 'center'); for (let q = 0; q < 4; q++) box(p(0, q)[0] - 2.7, b.y + 6.8, 5.4, 6.8); for (let r = 0; r < 12; r++) { tx('−,0123456789'[r], p(r, 0)[0] - 4.1, p(r, 0)[1], 3, 600, 'center'); for (let q = 0; q < 4; q++) if (!(r === 0 && q > 0) && !(r === 1 && (q === 0 || q === 3))) bub(p(r, q)[0], p(r, q)[1]) } }) }
}

/** PDF tối giản: mỗi trang một ảnh xám không mất nét. Không cần thư viện, in giống nhau trên mọi máy. */
export async function grayPdf(pages: { d: Uint8ClampedArray; w: number; h: number }[]): Promise<Uint8Array> {
  const enc = new TextEncoder(), out: Uint8Array[] = [], off: number[] = []; let len = 0
  const put = (x: string | Uint8Array) => { const u = typeof x === 'string' ? enc.encode(x) : x; out.push(u); len += u.length }
  const obj = (s: string, data?: Uint8Array) => { off.push(len); put(`${off.length} 0 obj\n${s}\n`); if (data) { put('stream\n'); put(data); put('\nendstream\n') } put('endobj\n') }
  put('%PDF-1.4\n'); const n = pages.length
  obj('<</Type/Catalog/Pages 2 0 R>>'); obj(`<</Type/Pages/Count ${n}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`)
  for (let i = 0; i < n; i++) {
    const p = pages[i], g = new Uint8Array(p.w * p.h); for (let a = 0, b = 0; a < g.length; a++, b += 4) g[a] = (p.d[b] * 77 + p.d[b + 1] * 150 + p.d[b + 2] * 29) >> 8
    const z = new Uint8Array(await new Response(new Blob([g]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()), body = enc.encode('q 595.28 0 0 841.89 0 0 cm /I Do Q')
    obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Contents ${4 + i * 3} 0 R/Resources<</XObject<</I ${5 + i * 3} 0 R>>>>>>`)
    obj(`<</Length ${body.length}>>`, body); obj(`<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode/Length ${z.length}>>`, z)
  }
  const x = len; put(`xref\n0 ${off.length + 1}\n0000000000 65535 f \n${off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${off.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`)
  const r = new Uint8Array(len); let o = 0; for (const u of out) { r.set(u, o); o += u.length } return r
}
