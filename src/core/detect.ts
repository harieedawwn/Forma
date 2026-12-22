/** Tự tìm vùng tô trên một phiếu trống: gom các lòng ô tròn thành lưới rồi đoán vai trò. */
import type { Struct, Template, Zone } from './types'
import type { Gray } from './omr'
import { darkSquares } from './omr'

interface C { x: number; y: number; d: number }
/** Lọc khớp vành tròn: viền phải tối hơn cả phía trong lẫn phía ngoài, đều khắp mọi hướng. Chịu được nét in mảnh hoặc đứt. */
function circles(src: Gray): C[] {
  const { w, h } = src, g = new Uint8Array(w * h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; g[i] = (src.d[i] * 4 + src.d[i - 1] * 2 + src.d[i + 1] * 2 + src.d[i - w] * 2 + src.d[i + w] * 2 + src.d[i - w - 1] + src.d[i - w + 1] + src.d[i + w - 1] + src.d[i + w + 1]) >> 4 }
  const N = 16, ringAt = (r: number) => Array.from({ length: N }, (_, k) => Math.round(Math.sin(k * 2 * Math.PI / N) * r) * w + Math.round(Math.cos(k * 2 * Math.PI / N) * r)), buf = new Float32Array(N)
  const score = (i: number, on: number[], inn: number[], out: number[]) => {
    for (let k = 0; k < N; k++) buf[k] = Math.min(g[i + inn[k]], g[i + out[k]]) - g[i + on[k]]
    // điểm = phần tư thấp nhất, nên một đường thẳng cắt ngang không giả làm vòng tròn được
    let a = 1e9, b = 1e9, c = 1e9, d = 1e9; for (let k = 0; k < N; k++) { const v = buf[k]; if (v < a) { d = c; c = b; b = a; a = v } else if (v < b) { d = c; c = b; b = v } else if (v < c) { d = c; c = v } else if (v < d) d = v }
    return d
  }
  const scan = (r: number, step: number, x0 = 0, y0 = 0, x1 = w, y1 = h) => {
    const on = ringAt(r), inn = ringAt(r * 0.68), out = ringAt(r * 1.34), m = Math.ceil(r * 1.4) + 1
    const sx = Math.max(m, x0), sy = Math.max(m, y0), ex = Math.min(w - m, x1), ey = Math.min(h - m, y1)
    const c: { x: number; y: number; s: number }[] = []
    for (let y = sy; y < ey; y += step) for (let x = sx; x < ex; x += step) { const i = y * w + x; if (Math.min(g[i + inn[0]], g[i + out[0]]) - g[i + on[0]] < 3 && Math.min(g[i + inn[4]], g[i + out[4]]) - g[i + on[4]] < 3 && Math.min(g[i + inn[8]], g[i + out[8]]) - g[i + on[8]] < 3) continue; const s = score(i, on, inn, out); if (s > 4) c.push({ x, y, s }) }
    c.sort((a, b) => b.s - a.s); const keep: typeof c = [], used = new Uint8Array(w * h), R = Math.round(r * 1.2)
    for (const p of c) { if (used[p.y * w + p.x]) continue; keep.push(p); for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const q = (p.y + v) * w + p.x + u; if (q >= 0 && q < used.length) used[q] = 1 } }
    return keep
  }
  let best = 0, br = 0
  for (let r = w * 0.0065; r < w * 0.0135; r += w * 0.0006) { const k = scan(r, 1), t = k.slice(0, 400).reduce((a, c) => a + Math.min(c.s, 60), 0); if (t > best) { best = t; br = r } }
  if (!br) return []
  const k = scan(br, 1), top = k.slice(0, Math.max(10, k.length >> 2)), th = Math.max(5, (top[top.length >> 1]?.s ?? 0) * 0.3)
  let out: C[] = k.filter(c => c.s > th).map(c => ({ x: c.x, y: c.y, d: br * 2 }))

  // Vùng SBD / Mã đề góc trên phải đôi khi có ô tròn nhỏ hơn phần câu hỏi
  const rx0 = Math.floor(w * 0.45), ry1 = Math.floor(h * 0.36)
  const inRoi = (p: { x: number; y: number }) => p.x >= rx0 && p.y < ry1
  const roiBase = k.filter(c => inRoi(c) && c.s > th).slice(0, 160).reduce((a, c) => a + Math.min(c.s, 60), 0)
  let hBest = 0, hr = 0, hk: { x: number; y: number; s: number }[] = []
  for (let r = Math.max(w * 0.0048, br * 0.72); r < br * 0.94; r += w * 0.0005) {
    const c = scan(r, 1, rx0, 0, w, ry1), t = c.slice(0, 160).reduce((a, p) => a + Math.min(p.s, 60), 0)
    if (t > hBest) { hBest = t; hr = r; hk = c }
  }
  if (hr && hk.length >= 18 && (hBest > roiBase * 1.12 || (out.filter(inRoi).length < 30 && hBest > 150))) {
    const hTop = hk.slice(0, Math.max(8, hk.length >> 2)), hTh = Math.max(4.5, Math.min(th * 0.85, (hTop[hTop.length >> 1]?.s ?? 0) * 0.28))
    const extra = hk.filter(c => c.s > hTh).map(c => ({ x: c.x, y: c.y, d: hr * 2 }))
    if (extra.length > out.filter(inRoi).length || hBest > roiBase * 1.12) out = [...out.filter(c => !inRoi(c)), ...extra]
  }
  return out
}
const uniq = (v: number[], tol: number) => { const s = v.slice().sort((a, b) => a - b), o: number[][] = []; for (const x of s) { const l = o[o.length - 1]; if (l && x - l[l.length - 1] < tol) l.push(x); else o.push([x]) } return o.map(g => ({ v: g.reduce((a, b) => a + b, 0) / g.length, n: g.length })) }
const uniform = (v: number[]) => {
  if (v.length < 3) return false
  const gs = v.slice(1).map((x, i) => x - v[i]), md = gs.slice().sort((a, b) => a - b)[gs.length >> 1]
  return md > 0 && gs.every(x => x > md * 0.78 && x < md * 1.25)
}
function rowRingScore(src: Gray, xs: number[], y: number, r: number): number {
  const { w, h, d } = src, m = Math.ceil(r * 1.4) + 1
  if (y < m || y >= h - m) return -1e9
  const N = 12
  let sum = 0
  for (const x of xs) {
    if (x < m || x >= w - m) return -1e9
    let s = 0
    for (let k = 0; k < N; k++) {
      const ca = Math.cos(k * 2 * Math.PI / N), sa = Math.sin(k * 2 * Math.PI / N)
      const on = d[Math.round(y + sa * r) * w + Math.round(x + ca * r)]
      const inn = d[Math.round(y + sa * r * 0.65) * w + Math.round(x + ca * r * 0.65)]
      const out = d[Math.round(y + sa * r * 1.35) * w + Math.round(x + ca * r * 1.35)]
      s += Math.min(inn, out) - on
    }
    sum += s / N
  }
  return sum / Math.max(1, xs.length)
}

export function detect(g: Gray): { zones: Zone[]; r: number; marks: [number, number][] } {
  const cs = circles(g), d = cs.length ? cs[cs.length >> 1].d : 0, seen = new Set<C>(), groups: C[][] = []
  // nối các ô gần nhau: ngang dưới 3,7 lần đường kính, dọc dưới 2,3 lần
  for (const c of cs) { if (seen.has(c)) continue; const q = [c], grp: C[] = []; seen.add(c); while (q.length) { const a = q.pop()!; grp.push(a); for (const b of cs) if (!seen.has(b)) { const dm = (a.d + b.d) * 0.5, dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y); if (Math.max(a.d, b.d) <= Math.min(a.d, b.d) * 1.45 && ((dy < dm * 0.38 && dx < dm * 3.7) || (dx < dm * 0.38 && dy < dm * 2.3))) { seen.add(b); q.push(b) } } } if (grp.length >= 6) groups.push(grp) }
  type G = { xs: number[]; ys: number[]; d: number }
  const grids: G[] = []
  const split = (grp: C[]) => {
    if (grp.length < 6) return
    const gd = grp.map(c => c.d).sort((a, b) => a - b)[grp.length >> 1]
    const need = (a: { v: number; n: number }[], m: number) => a.filter(x => x.n >= m).map(x => x.v)
    const xs = need(uniq(grp.map(c => c.x), gd * 0.5), 3), ys = need(uniq(grp.map(c => c.y), gd * 0.5), 1); if (xs.length < 2 || ys.length < 3) return
    const cut = (v: number[]) => { const gs = v.slice(1).map((x, i) => x - v[i]), mn = Math.min(...gs); const i = gs.findIndex(x => x > mn * 1.45); return i < 0 ? null : (v[i] + v[i + 1]) / 2 }
    const cx = cut(xs); if (cx !== null) { split(grp.filter(c => c.x < cx)); split(grp.filter(c => c.x > cx)); return }
    const cy = cut(ys); if (cy !== null) { split(grp.filter(c => c.y < cy)); split(grp.filter(c => c.y > cy)); return }
    // cột số thứ tự in sẵn trong vòng tròn nằm lệch hơn một chút: không phải ô tô
    if ((ys.length === 9 || ys.length === 10) && xs.length > 3) { const gs = xs.slice(1).map((x, i) => x - xs[i]), md = gs.slice().sort((a, b) => a - b)[gs.length >> 1]; if (gs[0] > md * 1.08) xs.shift(); if (gs[gs.length - 1] > md * 1.08) xs.pop() }
    // dấu trừ chỉ có một ô nên hay bị rơi ra: bù lại hàng đầu
    if (ys.length === 11 && xs.length === 4) ys.unshift(2 * ys[0] - ys[1])
    grids.push({ xs, ys, d: gd })
  }
  groups.forEach(split)
  const W = g.w, H = g.h, out: Zone[] = []
  const add = (name: string, type: Zone['type'], role: Zone['role'], from: number, xs: number[], ys: number[]) => { const sx = (xs[xs.length - 1] - xs[0]) / (xs.length - 1), sy = (ys[ys.length - 1] - ys[0]) / (ys.length - 1); out.push({ name, type, role, from, x: (xs[0] - sx / 2) / W, y: (ys[0] - sy / 2) / H, w: sx * xs.length / W, h: sy * ys.length / H, rows: ys.length, cols: xs.length }) }
  const byPos = (a: G, b: G) => Math.abs(a.ys[0] - b.ys[0]) > Math.max(d, a.d, b.d) * 3 ? a.ys[0] - b.ys[0] : a.xs[0] - b.xs[0]
  const isDigitRows = (z: G) => z.ys.length === 10 || (z.ys.length === 9 && uniform(z.ys))
  const inHeader = (z: G) => z.ys[0] < H * 0.30 && z.xs[0] > W * 0.42
  const fixDigitRows = (z: G, ref?: G): number[] => {
    if (z.ys.length === 10) return z.ys
    const sy = (z.ys[z.ys.length - 1] - z.ys[0]) / (z.ys.length - 1)
    const yTop = z.ys[0] - sy, yBot = z.ys[z.ys.length - 1] + sy
    if (ref && ref.ys.length === 10) {
      if (Math.abs(z.ys[0] - ref.ys[0]) < sy * 0.45 && yBot < H - z.d * 0.4) return [...z.ys, yBot]
      if (Math.abs(z.ys[z.ys.length - 1] - ref.ys[ref.ys.length - 1]) < sy * 0.45 && yTop > z.d * 0.4) return [yTop, ...z.ys]
    }
    const sTop = rowRingScore(g, z.xs, yTop, z.d * 0.5), sBot = rowRingScore(g, z.xs, yBot, z.d * 0.5)
    return sBot > sTop ? [...z.ys, yBot] : [yTop, ...z.ys]
  }

  const headerIds = grids.filter(z => isDigitRows(z) && inHeader(z) && z.xs.length >= 2 && z.xs.length <= 10).sort(byPos)
  const wideIds = grids.filter(z => isDigitRows(z) && z.xs.length >= 5 && z.xs.length <= 10).sort(byPos)
  const sbd = headerIds.find(z => z.xs.length >= 5) ?? (headerIds.length >= 2 ? headerIds[0] : wideIds[0])
  const code = (sbd
    ? grids.filter(z => z !== sbd && isDigitRows(z) && z.xs.length >= 2 && z.xs.length <= 6 && Math.abs(z.ys[0] - sbd.ys[0]) < Math.max(d, sbd.d, z.d) * 3).sort(byPos)[0]
    : undefined)
    ?? headerIds.filter(z => z !== sbd && z.xs.length >= 2 && z.xs.length <= 6 && z.xs[0] > W * 0.55).sort((a, b) => b.xs[0] - a.xs[0])[0]
  const sbdYs = sbd ? fixDigitRows(sbd, code?.ys.length === 10 ? code : undefined) : null
  const codeYs = code ? fixDigitRows(code, sbd?.ys.length === 10 ? sbd : undefined) : null
  if (sbd && sbdYs) add('Số báo danh', 'digits', 'sbd', 0, sbd.xs, sbdYs)
  if (code && codeYs) add('Mã đề', 'digits', 'code', 0, code.xs, codeYs)

  const rest = grids.filter(z => z !== sbd && z !== code).sort(byPos); let n1 = 0, n2 = 0, n3 = 0
  for (const z of rest) {
    if (z.ys.length === 4 && z.xs.length % 2 === 0 && z.xs.length <= 8) for (let i = 0; i < z.xs.length; i += 2) { add(`P2: ${n2 + 1}`, 'yesno', 'p2', n2, z.xs.slice(i, i + 2), z.ys); n2++ }
    else if (z.ys.length === 12 && z.xs.length === 4) { add(`P3: ${n3 + 1}`, 'decimal', 'p3', n3, z.xs, z.ys); n3++ }
    else if (z.xs.length === 4) { add(`P1: ${n1 + 1}-${n1 + z.ys.length}`, 'choices', 'p1', n1, z.xs, z.ys); n1 += z.ys.length }
  }
  const sq = darkSquares(g), dir = [[-1, -1], [1, -1], [-1, 1], [1, 1]], marks = dir.map(([a, b]) => { const c = sq.slice().sort((p, q) => (q.x * a + q.y * b) - (p.x * a + p.y * b))[0]; return (c ? [c.x / W, c.y / H] : [a < 0 ? 0.03 : 0.97, b < 0 ? 0.02 : 0.98]) as [number, number] })
  return { zones: out, r: d ? d * 0.5 / W + 0.0006 : 0.0085, marks }
}
export const structOf = (z: Zone[]): Struct => ({ n1: Math.max(0, ...z.filter(x => x.role === 'p1').map(x => x.from + x.rows)), n2: Math.max(0, ...z.filter(x => x.role === 'p2').map(x => x.from + 1)), n3: Math.max(0, ...z.filter(x => x.role === 'p3').map(x => x.from + 1)) })
export const finish = (t: Template): Template => ({ ...t, struct: structOf(t.zones), sbdDigits: t.zones.find(z => z.role === 'sbd')?.cols ?? 0, codeDigits: t.zones.find(z => z.role === 'code')?.cols ?? 0 })

/* ---------- định dạng PhieuJSON 1.1 ---------- */
const rowL: Record<Zone['type'], (n: number, f: number) => string[]> = { digits: n => Array.from({ length: n }, (_, i) => String(i)), choices: (n, f) => Array.from({ length: n }, (_, i) => String(f + i + 1)), yesno: () => ['a', 'b', 'c', 'd'], decimal: () => ['−', ',', ...'0123456789'], custom: () => [] }
const colL: Record<Zone['type'], (n: number) => string[]> = { digits: n => Array.from({ length: n }, (_, i) => `C${i + 1}`), choices: () => ['A', 'B', 'C', 'D'], yesno: () => ['Đúng', 'Sai'], decimal: () => [1, 2, 3, 4].map(i => `Ký tự ${i}`), custom: () => [] }
const f6 = (n: number) => +n.toFixed(6)
export function toPhieuJson(t: Template): unknown {
  const w = 2000
  return { version: '1.1', sheetName: t.name, createdAt: new Date().toISOString(), template: { sourceType: 'image', fileName: `${t.name}.png`, page: 1, mimeType: 'image/jpeg', width: w, height: Math.round(w * t.ratio), dataUrl: t.image ?? '' }, totalZones: t.zones.length,
    zones: t.zones.map((z, i) => ({ id: `zone_${i + 1}`, name: z.role === 'code' ? 'Mã đề thi' : z.name, type: z.type, x: f6(z.x), y: f6(z.y), width: f6(z.w), height: f6(z.h), rows: z.rows, cols: z.cols, rowLabels: rowL[z.type](z.rows, z.from), colLabels: colL[z.type](z.cols), threshold: 0.4 })), forma: { marks: t.marks, r: t.r } }
}
export function fromPhieuJson(j: any, id: string): Template | null {
  if (!Array.isArray(j?.zones) || !j.template) return null
  const ok = (v: unknown) => typeof v === 'number' && isFinite(v), count = { p2: 0, p3: 0 }
  const zones: Zone[] = j.zones.filter((z: any) => ok(z.x) && ok(z.y) && ok(z.width) && ok(z.height) && z.rows > 0 && z.rows <= 60 && z.cols > 0 && z.cols <= 12).map((z: any): Zone => {
    const n = String(z.name ?? ''), m = /P\s*([123])\D+(\d+)/i.exec(n), role: Zone['role'] = z.type === 'digits' ? (/m[ãa]\s*đ/i.test(n) || (z.cols <= 4 && !/b[áa]o/i.test(n)) ? 'code' : 'sbd') : z.type === 'choices' ? 'p1' : z.type === 'yesno' ? 'p2' : z.type === 'decimal' ? 'p3' : 'none'
    const first = parseInt(z.rowLabels?.[0], 10), from = role === 'p1' ? (isNaN(first) ? (m ? +m[2] - 1 : 0) : first - 1) : role === 'p2' ? (m ? +m[2] - 1 : count.p2) : role === 'p3' ? (m ? +m[2] - 1 : count.p3) : 0
    if (role === 'p2') count.p2++; if (role === 'p3') count.p3++
    return { name: n, type: z.type, role, from, x: z.x, y: z.y, w: z.width, h: z.height, rows: z.rows, cols: z.cols }
  })
  if (!zones.length) return null
  const ratio = j.template.height > 0 && j.template.width > 0 ? j.template.height / j.template.width : 1.414, img = j.template.dataUrl
  const m = j.forma?.marks, good = Array.isArray(m) && m.length === 4 && m.flat().every(ok)
  return finish({ id, name: String(j.sheetName ?? 'Phiếu').slice(0, 80), ratio, marks: good ? m : [], r: ok(j.forma?.r) ? j.forma.r : 0.0085, zones, struct: { n1: 0, n2: 0, n3: 0 }, sbdDigits: 0, codeDigits: 0, image: typeof img === 'string' && /^data:image\/(png|jpe?g|webp);base64,/.test(img) ? img : undefined })
}
