/** Đọc phiếu: tìm 4 góc, nắn phẳng, đo độ đậm từng ô, suy ra câu trả lời. Thuần TypedArray, chạy trong worker. */
import type { Flag, Reading, Template, Zone } from './types'

export interface Gray { d: Uint8Array | Uint8ClampedArray; w: number; h: number }
type P = [number, number]

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const d = new Uint8Array(w * h)
  // kênh đỏ nặng hơn để phiếu in hồng / đỏ gần như biến mất, chỉ còn nét bút
  for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = (rgba[j] * 154 + rgba[j + 1] * 77 + rgba[j + 2] * 25) >> 8
  return { d, w, h }
}
function shrink(g: Gray, max: number): { g: Gray; k: number } {
  const k = Math.max(1, Math.max(g.w, g.h) / max); if (k < 1.15) return { g, k: 1 }
  const w = Math.floor(g.w / k), h = Math.floor(g.h / k), d = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) { const y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.floor((y + 1) * k)); for (let x = 0; x < w; x++) { const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.floor((x + 1) * k)); let s = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) s += g.d[v * g.w + u]; d[y * w + x] = s / ((y1 - y0) * (x1 - x0)) } }
  return { g: { d, w, h }, k }
}

interface Blob { x: number; y: number; s: number; fill: number }
/** Các đốm đen đặc gần vuông: ứng viên dấu góc. */
export function darkSquares(g: Gray): Blob[] {
  const { w, h, d } = g, I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += d[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s } }
  const R = Math.round(Math.min(w, h) / 11), b = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1); const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0)); if (d[y * w + x] < m * 0.66) b[y * w + x] = 1 } }
  const out: Blob[] = [], st = new Int32Array(w * h), mn = Math.min(w, h), lo = Math.max(4, mn * 0.009), hi = mn * 0.075
  for (let i = 0; i < b.length; i++) {
    if (b[i] !== 1) continue
    let n = 0, top = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; st[top++] = i; b[i] = 2
    while (top) { const j = st[--top], x = j % w, y = (j / w) | 0; n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x > 0 && b[j - 1] === 1) { b[j - 1] = 2; st[top++] = j - 1 } if (x < w - 1 && b[j + 1] === 1) { b[j + 1] = 2; st[top++] = j + 1 } if (y > 0 && b[j - w] === 1) { b[j - w] = 2; st[top++] = j - w } if (y < h - 1 && b[j + w] === 1) { b[j + w] = 2; st[top++] = j + w } }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, f = n / (bw * bh)
    if (bw < lo || bh < lo || bw > hi || bh > hi || bw / bh > 1.9 || bh / bw > 1.9 || f < 0.6) continue
    // quanh dấu góc phải là giấy trắng, nhờ vậy loại được mặt bàn tối và bóng đổ
    const cx = sx / n, cy = sy / n, S = Math.max(bw, bh), core = d[Math.round(cy) * w + Math.round(cx)]; let lit = 0, seen = 0
    for (let a = 0; a < 8; a++) { const u = Math.round(cx + Math.cos(a * 0.785) * S * 1.05), v = Math.round(cy + Math.sin(a * 0.785) * S * 1.05); if (u < 0 || v < 0 || u >= w || v >= h) continue; seen++; if (d[v * w + u] > core * 1.35 + 14) lit++ }
    if (seen < 5 || lit < seen - 1) continue
    out.push({ x: cx, y: cy, s: Math.sqrt(n), fill: f })
  }
  return out
}

/** Ma trận 3x3 đưa 4 điểm a sang 4 điểm b. */
export function homography(a: P[], b: P[]): Float64Array {
  const m: number[][] = []
  for (let i = 0; i < 4; i++) { const [x, y] = a[i], [u, v] = b[i]; m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]) }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r; [m[c], m[p]] = [m[p], m[c]]; const q = m[c][c] || 1e-12; for (let k = c; k < 9; k++) m[c][k] /= q; for (let r = 0; r < 8; r++) if (r !== c) { const f = m[r][c]; if (f) for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k] } }
  return Float64Array.from([...m.map(r => r[8]), 1])
}
export const apply = (H: Float64Array, x: number, y: number): P => { const z = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z] }

const convex = (q: P[]) => { const o = [q[0], q[1], q[3], q[2]]; let s = 0; for (let i = 0; i < 4; i++) { const a = o[i], b = o[(i + 1) % 4], c = o[(i + 2) % 4], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1) return false; if (!s) s = Math.sign(z); else if (Math.sign(z) !== s) return false } return s > 0 }
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Tứ giác hợp lí cho dấu góc, xếp theo độ hợp lí. */
function quads(g: Gray, t: Template): P[][] {
  const bs = darkSquares(g); if (bs.length < 4) return []
  const aspect = dist(t.marks[0], [t.marks[2][0], t.marks[0][1]]) * 0 + (t.marks[2][1] - t.marks[0][1]) * t.ratio / (t.marks[1][0] - t.marks[0][0])
  const dir: P[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
  const c = dir.map(([a, b]) => bs.slice().sort((p, q) => (q.x * a + q.y * b) - (p.x * a + p.y * b)).slice(0, 6))
  const out: { q: P[]; s: number }[] = []
  for (const a of c[0]) for (const b of c[1]) for (const e of c[2]) for (const f of c[3]) {
    const set = new Set([a, b, e, f]); if (set.size < 4) continue
    const sz = [a.s, b.s, e.s, f.s], mx = Math.max(...sz), mi = Math.min(...sz); if (mx / mi > 2.2) continue
    const q = [a, b, e, f].map(z => [z.x, z.y] as P); if (!convex(q)) continue
    const T = dist(q[0], q[1]), B = dist(q[2], q[3]), L = dist(q[0], q[2]), R = dist(q[1], q[3])
    if (Math.max(T, B) / Math.min(T, B) > 1.7 || Math.max(L, R) / Math.min(L, R) > 1.7) continue
    const r = (L + R) / (T + B), bad = Math.min(Math.abs(Math.log(r / aspect)), Math.abs(Math.log(r * aspect))); if (bad > 0.42) continue
    const rel = mx / ((T + B) / 2); if (rel > 0.09 || rel < 0.008) continue
    out.push({ q, s: (T + B) * (L + R) / (g.w * g.h * 4) - bad * 0.5 - (mx / mi - 1) * 0.12 + (a.fill + b.fill + e.fill + f.fill) * 0.02 })
  }
  return out.sort((a, b) => b.s - a.s).slice(0, 24).map(x => x.q)
}

const dead = (z: Zone, r: number, c: number) => z.type === 'decimal' && ((r === 0 && c > 0) || (r === 1 && (c === 0 || c === z.cols - 1)))
export const cell = (z: Zone, r: number, c: number): P => [z.x + (z.w * (c + 0.5)) / z.cols, z.y + (z.h * (r + 0.5)) / z.rows]
const RING = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)] as P)

/** Độ khớp: viền ô tô phải tối hơn khoảng trống giữa các ô. Dùng để chọn đúng góc và đúng chiều giấy. */
function fit(g: Gray, t: Template, H: Float64Array): number {
  let s = 0, n = 0
  const at = (x: number, y: number) => { const p = apply(H, x, y), u = Math.round(p[0]), v = Math.round(p[1]); return u < 1 || v < 1 || u >= g.w - 1 || v >= g.h - 1 ? -1 : g.d[v * g.w + u] }
  for (const z of t.zones) {
    const cw = z.w / z.cols, ch = z.h / z.rows, step = z.rows * z.cols > 60 ? 2 : 1
    for (let r = 0; r < z.rows; r += step) for (let c = 0; c < z.cols; c++) {
      if (dead(z, r, c)) continue
      const [x, y] = cell(z, r, c); let ring = 0, bg = 0, k = 0, b = 0
      for (const [a, e] of RING) { const q = at(x + a * t.r, y + e * t.r / t.ratio); if (q >= 0) { ring += q; k++ } }
      for (const [a, e] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = at(x + a * cw * 0.5, y + e * ch * 0.5); if (q >= 0) { bg += q; b++ } }
      if (k < 12 || !b) { n++; s -= 0.05; continue }
      bg /= b; s += Math.max(-0.12, Math.min(0.25, (bg - ring / k) / Math.max(40, bg))); n++
    }
  }
  return n ? s / n : 0
}

export interface Located { H: Float64Array; corners: P[]; score: number }
/** H đưa toạ độ chuẩn hoá của trang (0..1) về điểm ảnh gốc. */
export function locate(full: Gray, t: Template, quick = false): Located | null {
  const { g, k } = shrink(full, quick ? 560 : 1100)
  let best: Located | null = null
  // quay phiếu 0 / 180 / 90 / 270 độ
  const rot = [[0, 1, 2, 3], [3, 2, 1, 0], [1, 3, 0, 2], [2, 0, 3, 1]]
  for (const q of quads(g, t).slice(0, quick ? 4 : 24)) {
    const wide = dist(q[0], q[1]) > dist(q[0], q[2])
    const tall = (t.marks[2][1] - t.marks[0][1]) * t.ratio > t.marks[1][0] - t.marks[0][0]
    for (const o of wide === tall ? rot.slice(2) : rot.slice(0, 2)) {
      const c = o.map(i => q[i]), H = homography(t.marks, c), s = fit(g, t, H)
      if (!best || s > best.score) best = { H: homography(t.marks, c.map(p => [p[0] * k, p[1] * k] as P)), corners: c.map(p => [p[0] * k, p[1] * k] as P), score: s }
    }
    if (best && best.score > 0.16) break
  }
  return best && best.score > 0.022 ? best : null
}

/** Nắn phẳng về ảnh rộng W. */
export function warp(src: Uint8Array | Uint8ClampedArray, w: number, h: number, ch: 1 | 4, t: Template, H: Float64Array, W: number): { d: Uint8ClampedArray; w: number; h: number } {
  const Ht = Math.round(W * t.ratio), d = new Uint8ClampedArray(W * Ht * ch)
  for (let y = 0, o = 0; y < Ht; y++) for (let x = 0; x < W; x++, o += ch) {
    const X = (x + 0.5) / W, Y = (y + 0.5) / Ht, z = H[6] * X + H[7] * Y + H[8], u = (H[0] * X + H[1] * Y + H[2]) / z, v = (H[3] * X + H[4] * Y + H[5]) / z
    const x0 = Math.floor(u), y0 = Math.floor(v)
    if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) { for (let c = 0; c < ch; c++) d[o + c] = 255; continue }
    const fx = u - x0, fy = v - y0, i = (y0 * w + x0) * ch
    for (let c = 0; c < ch; c++) d[o + c] = (src[i + c] * (1 - fx) + src[i + ch + c] * fx) * (1 - fy) + (src[i + w * ch + c] * (1 - fx) + src[i + w * ch + ch + c] * fx) * fy
  }
  return { d, w: W, h: Ht }
}

/** Nền giấy ước lượng theo ô lưới để khử bóng đổ và chênh sáng. */
function background(g: Gray, step: number): (x: number, y: number) => number {
  const nx = Math.ceil(g.w / step) + 1, ny = Math.ceil(g.h / step) + 1, b = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const hst = new Uint32Array(256); let n = 0
    for (let y = Math.max(0, (j - 0.8) * step | 0); y < Math.min(g.h, (j + 0.8) * step); y += 2) for (let x = Math.max(0, (i - 0.8) * step | 0); x < Math.min(g.w, (i + 0.8) * step); x += 2) { hst[g.d[y * g.w + x] | 0]++; n++ }
    let c = 0, v = 255; for (; v > 0; v--) { c += hst[v]; if (c > n * 0.18) break }
    b[j * nx + i] = Math.max(30, v)
  }
  return (x, y) => { const u = x / step, v = y / step, i = Math.min(nx - 2, u | 0), j = Math.min(ny - 2, v | 0), fx = u - i, fy = v - j; return (b[j * nx + i] * (1 - fx) + b[j * nx + i + 1] * fx) * (1 - fy) + (b[(j + 1) * nx + i] * (1 - fx) + b[(j + 1) * nx + i + 1] * fx) * fy }
}

export interface Tuning { /** 0 = nhận cả nét nhạt, 1 = chỉ nhận nét đậm */ strict: number }
export interface ReadOut extends Reading { /** ô được coi là đã tô, theo vùng: chỉ số r*cols+c */ on: number[][] }

export function readSheet(page: Gray, t: Template, tune: Tuning = { strict: 0.5 }): ReadOut {
  const W = page.w, Hh = page.h, bg = background(page, W / 26), R = t.r * W, d = page.d
  const lum = (x: number, y: number) => { const u = Math.round(x), v = Math.round(y); return u < 0 || v < 0 || u >= W || v >= Hh ? 255 : d[v * W + u] }
  const scores = t.zones.map(z => {
    // giấy cong: dò lại độ lệch của từng vùng quanh vị trí lí thuyết
    let ox = 0, oy = 0, bs = -1e9
    const pts: P[] = []; for (let r = 0; r < z.rows; r++) for (let c = 0; c < z.cols; c++) if (!dead(z, r, c)) { const [x, y] = cell(z, r, c); pts.push([x * W, y * Hh]) }
    const id = z.role === 'sbd' || z.role === 'code', lim = Math.ceil(R * (id ? 0.4 : 0.62)), pull = id ? 1.1 : 0.35, some = pts.length > 50 ? pts.filter((_, i) => i % 2 === 0) : pts
    for (let dy = -lim; dy <= lim; dy += 1) for (let dx = -lim; dx <= lim; dx += 1) {
      let s = 0; for (const [x, y] of some) for (const [a, b] of RING) s -= lum(x + dx + a * R, y + dy + b * R)
      s = s / (some.length * 12) - pull * Math.hypot(dx, dy)
      if (s > bs) { bs = s; ox = dx; oy = dy }
    }
    const out = new Float32Array(z.rows * z.cols), q = Math.max(2, Math.round(R * 0.66))
    for (let r = 0; r < z.rows; r++) for (let c = 0; c < z.cols; c++) {
      if (dead(z, r, c)) { out[r * z.cols + c] = -1; continue }
      const [nx, ny] = cell(z, r, c), x = nx * W + ox, y = ny * Hh + oy, near = RING.map(([a, e]) => lum(x + a * R * 1.38, y + e * R * 1.38)).sort((a, e) => e - a)[2], b = Math.max(30, Math.min(bg(x, y), near * 1.03)); let s = 0, n = 0
      for (let v = -q; v <= q; v++) for (let u = -q; u <= q; u++) if (u * u + v * v <= q * q) { s += Math.max(0, 1 - lum(x + u, y + v) / b); n++ }
      out[r * z.cols + c] = s / n
    }
    // chữ số in sẵn trong ô làm ô trống vẫn hơi tối: trừ mức trống chung của vùng
    const v = [...out].filter(x => x >= 0).sort((a, b) => a - b), base = v[Math.floor(v.length * 0.4)] ?? 0
    return out.map(x => x < 0 ? -1 : Math.max(0, x - base))
  })
  const all = scores.flatMap(s => [...s]).filter(x => x >= 0).sort((a, b) => a - b)
  const strong = all.filter(x => x > 0.2), typical = strong.length ? strong[Math.floor(strong.length * 0.6)] : 0.5
  const T = Math.min(0.34, Math.max(0.1, typical * 0.42)) * (0.7 + tune.strict * 0.6), low = T * 0.42

  const res: ReadOut = { sbd: '', code: '', p1: Array(t.struct.n1).fill(''), p2: Array(t.struct.n2).fill('----'), p3: Array(t.struct.n3).fill(''), flags: [], on: [] }
  const flag = (part: Flag['part'], i: number, why: Flag['why']) => { if (!res.flags.some(f => f.part === part && f.i === i)) res.flags.push({ part, i, why }) }
  /** Chọn trong một nhóm ô chỉ được tô một. */
  const pick = (s: number[]): { on: number[]; why?: Flag['why'] } => {
    const o = s.map((v, i) => ({ v, i })).filter(x => x.v >= 0).sort((a, b) => b.v - a.v), a = o[0], b = o[1]
    if (!a || a.v < low) return { on: [] }
    if (a.v < T) return b && b.v > a.v * 0.75 ? { on: [] } : { on: [a.i], why: 'faint' }
    if (!b || b.v < Math.max(low, a.v * 0.36)) return { on: [a.i] }
    if (b.v > a.v * 0.62 && b.v > T * 0.9) return { on: o.filter(x => x.v > a.v * 0.62).map(x => x.i).sort((x, y) => x - y), why: 'multi' }
    return { on: [a.i], why: 'erase' }
  }
  t.zones.forEach((z, zi) => {
    const s = scores[zi], on: number[] = [], colS = (c: number) => Array.from({ length: z.rows }, (_, r) => s[r * z.cols + c])
    if (z.role === 'sbd' || z.role === 'code') {
      let str = ''
      for (let c = 0; c < z.cols; c++) { const p = pick(colS(c)); p.on.forEach(r => on.push(r * z.cols + c)); str += p.on.length === 1 ? p.on[0] : p.on.length ? '?' : '_'; if (p.why) flag(z.role, c, p.why) }
      if (z.role === 'sbd') { str = str.replace(/^_+|_+$/g, ''); if (!str) flag('sbd', 0, 'blank') } else if (str.includes('_')) flag('code', str.indexOf('_'), 'blank')
      if (str.includes('_') && z.role === 'sbd') flag('sbd', str.indexOf('_'), 'blank')
      res[z.role] = str
    } else if (z.role === 'p1') for (let r = 0; r < z.rows; r++) {
      const i = z.from + r; if (i >= t.struct.n1) break
      const p = pick([...s.slice(r * z.cols, (r + 1) * z.cols)]); p.on.forEach(c => on.push(r * z.cols + c)); res.p1[i] = p.on.map(c => 'ABCDEF'[c]).join(''); if (p.why) flag('p1', i, p.why)
    } else if (z.role === 'p2') {
      let v = ''; if (z.from >= t.struct.n2) { res.on.push(on); return }
      for (let r = 0; r < z.rows; r++) { const p = pick([s[r * z.cols], s[r * z.cols + 1]]); p.on.forEach(c => on.push(r * z.cols + c)); v += p.on.length > 1 ? '*' : p.on.length ? 'ĐS'[p.on[0]] : '-'; if (p.why) flag('p2', z.from, p.why) }
      res.p2[z.from] = v
    } else if (z.role === 'p3') {
      let v = '', gap = false; if (z.from >= t.struct.n3) { res.on.push(on); return }
      for (let c = 0; c < z.cols; c++) {
        const p = pick(colS(c)); p.on.forEach(r => on.push(r * z.cols + c)); if (p.why) flag('p3', z.from, p.why)
        const ch = p.on.length > 1 ? '?' : p.on.length ? '-,0123456789'[p.on[0]] : ''
        if (!ch && v) gap = true; else if (ch && gap) flag('p3', z.from, 'format'); v += ch
      }
      if (v && !/^-?\d+(,\d+)?$/.test(v)) flag('p3', z.from, 'format')
      res.p3[z.from] = v
    }
    res.on.push(on)
  })
  return res
}

/** Độ nét (phương sai Laplace) trong vùng giữa ảnh. */
export function sharpness(g: Gray): number {
  let s = 0, q = 0, n = 0
  for (let y = (g.h * 0.2) | 0; y < g.h * 0.8; y += 2) for (let x = (g.w * 0.2) | 0; x < g.w * 0.8; x += 2) { const i = y * g.w + x, l = 4 * g.d[i] - g.d[i - 1] - g.d[i + 1] - g.d[i - g.w] - g.d[i + g.w]; s += l; q += l * l; n++ }
  return q / n - (s / n) ** 2
}
