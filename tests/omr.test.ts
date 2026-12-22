import { expect, it } from 'vitest'
import { apply, cell, homography, locate, readSheet, warp, type Gray } from '../src/core/omr'
import { formaTemplate } from '../src/core/sheet'
import templates from '../src/core/templates.json'
import type { Template } from '../src/core/types'

/** "Chụp" một phiếu đã tô: vẽ trong hệ toạ độ trang rồi chiếu nghiêng lên mặt bàn xám. */
function photo(t: Template, on: (zone: number, r: number, c: number) => number, corners: [number, number][], w = 1200, h = 1600): Gray {
  const H = homography(corners, [[0, 0], [1, 0], [0, 1], [1, 1]]), d = new Uint8Array(w * h).fill(120), R = t.r, dots = t.zones.flatMap((z, zi) => Array.from({ length: z.rows * z.cols }, (_, k) => { const r = Math.floor(k / z.cols), c = k % z.cols, [x, y] = cell(z, r, c); return { x, y, v: on(zi, r, c) } }))
  const grid = new Map<number, typeof dots>(); for (const q of dots) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = (Math.floor(q.y * 60) + a) * 100 + Math.floor(q.x * 40) + b; grid.set(k, [...(grid.get(k) ?? []), q]) }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [u, v] = apply(H, x, y); if (u < 0 || v < 0 || u > 1 || v > 1) continue
    let g = 235 - 60 * u // sáng lệch một bên
    if (t.marks.some(m => Math.abs(m[0] - u) < 0.0135 && Math.abs(m[1] - v) * t.ratio < 0.0135)) g = 25
    else for (const q of grid.get(Math.floor(v * 60) * 100 + Math.floor(u * 40)) ?? []) { const e = Math.hypot(q.x - u, (q.y - v) * t.ratio); if (e < R * 0.9 && q.v) g *= 1 - q.v; else if (Math.abs(e - R) < 0.0011) g *= 0.5 }
    d[y * w + x] = g
  }
  return { d, w, h }
}
const flat: [number, number][] = [[90, 70], [1130, 40], [60, 1530], [1160, 1560]]
const read = (t: Template, g: Gray) => { const l = locate(g, t); expect(l).toBeTruthy(); return readSheet(warp(g.d, g.w, g.h, 1, t, l!.H, 1200), t) }

for (const t of [formaTemplate({ n1: 18, n2: 4, n3: 6 }, 6, 4), ...(templates as unknown as Template[]).filter(x => x.id !== 'hsg')]) it(`đọc đúng phiếu ${t.name}`, () => {
  const ans = (zi: number, r: number, c: number) => { const z = t.zones[zi]; if (z.role === 'sbd' || z.role === 'code') return r === (c * 3 + 1) % 10 ? 0.6 : 0; if (z.role === 'p1') return c === (r + zi) % 4 ? 0.6 : 0; if (z.role === 'p2') return c === (r >> 1) ? 0.6 : 0; return ['1,5', '-2', '40', '0,25'][z.from % 4].split('').some((ch, i) => i === c && '-,0123456789'[r] === ch) ? 0.6 : 0 }
  for (const c of [flat, [...flat].reverse() as typeof flat]) {
    const r = read(t, photo(t, ans, c)); expect(r.flags).toEqual([])
    expect(r.code).toBe('1470'); expect(r.p2.every(x => x === 'ĐĐSS')).toBe(true); expect(r.p3.slice(0, 4)).toEqual(['1,5', '-2', '40', '0,25'])
    t.zones.forEach((z, zi) => { if (z.role === 'p1') for (let q = 0; q < z.rows; q++) expect(r.p1[z.from + q]).toBe('ABCD'[(q + zi) % 4]) })
  }
})
it('gắn cờ ô tô nhạt, tô hai ô, tẩy chưa sạch; không gắn cờ ô bỏ trống', () => {
  const t = formaTemplate({ n1: 10, n2: 0, n3: 0 }, 3, 3), row: Record<number, number[]> = { 0: [0.6, 0, 0, 0], 1: [0.6, 0.6, 0, 0], 2: [0, 0.13, 0, 0], 3: [0.6, 0.28, 0, 0], 4: [0, 0, 0, 0] }
  const r = read(t, photo(t, (zi, a, c) => t.zones[zi].role === 'p1' ? row[a]?.[c] ?? (c === 3 ? 0.6 : 0) : a === c ? 0.6 : 0, flat))
  expect(r.p1.slice(0, 5)).toEqual(['A', 'AB', 'B', 'A', '']); expect(r.flags.map(f => f.i + f.why)).toEqual(['1multi', '2faint', '3erase'])
})
it('ảnh không có phiếu thì trả về rỗng', () => { const d = new Uint8Array(800 * 600).map((_, i) => (i * 7919) % 200 + 20); expect(locate({ d, w: 800, h: 600 }, formaTemplate({ n1: 10, n2: 0, n3: 0 }, 3, 3))).toBeNull() })
