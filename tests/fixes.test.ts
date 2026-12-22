import { describe, expect, it } from 'vitest'
import { cell, type Gray } from '../src/core/omr'
import { detect } from '../src/core/detect'
import templates from '../src/core/templates.json'
import type { Template } from '../src/core/types'
import { applyPreset, matchPreset, PRESETS } from '../src/core/presets'
import { autoScore, maxScore } from '../src/core/score'
import type { Exam } from '../src/core/types'

/** Vẽ ảnh xám tổng hợp của phiếu trắng để kiểm thử detect(). */
function renderBlankSheet(
  t: Template,
  opts?: { headerScale?: number; dropSbd?: boolean; dropRow?: { role: 'sbd' | 'code'; row: number } },
  w = 1000,
): Gray {
  const h = Math.round(w * t.ratio)
  const d = new Uint8Array(w * h).fill(245)
  // 4 dấu góc đen
  for (const [mx, my] of t.marks) {
    const cx = Math.round(mx * w), cy = Math.round(my * h), hs = Math.round(w * 0.013)
    for (let y = Math.max(0, cy - hs); y <= Math.min(h - 1, cy + hs); y++)
      for (let x = Math.max(0, cx - hs); x <= Math.min(w - 1, cx + hs); x++) d[y * w + x] = 20
  }
  const baseR = t.r * w
  for (const z of t.zones) {
    if (opts?.dropSbd && z.role === 'sbd') continue
    const isId = z.role === 'sbd' || z.role === 'code'
    const R = isId && opts?.headerScale ? baseR * opts.headerScale : baseR
    for (let r = 0; r < z.rows; r++) {
      if (opts?.dropRow && opts.dropRow.role === z.role && opts.dropRow.row === r) continue
      for (let c = 0; c < z.cols; c++) {
        if (z.type === 'decimal' && ((r === 0 && c > 0) || (r === 1 && (c === 0 || c === z.cols - 1)))) continue
        const [ux, uy] = cell(z, r, c)
        const cx = ux * w, cy = uy * h, pad = Math.ceil(R + 3)
        for (let y = Math.max(0, Math.floor(cy - pad)); y <= Math.min(h - 1, Math.ceil(cy + pad)); y++) {
          for (let x = Math.max(0, Math.floor(cx - pad)); x <= Math.min(w - 1, Math.ceil(cx + pad)); x++) {
            const dist = Math.hypot(x - cx, y - cy)
            if (Math.abs(dist - R) < 1.35) d[y * w + x] = 65
          }
        }
      }
    }
  }
  return { d, w, h }
}

describe('Tự nhận vùng tô trên phiếu BGD', () => {
  const bgd = (templates as unknown as Template[]).find(x => x.id === 'bgd4')!

  it('nhận đủ SBD, Mã đề, P1, P2, P3 khi ô SBD/Mã đề nhỏ hơn phần câu hỏi', () => {
    const res = detect(renderBlankSheet(bgd, { headerScale: 0.78 }))
    const sbd = res.zones.find(z => z.role === 'sbd')
    const code = res.zones.find(z => z.role === 'code')
    expect(sbd).toBeTruthy()
    expect(sbd!.rows).toBe(10)
    expect(sbd!.cols).toBe(8)
    expect(code).toBeTruthy()
    expect(code!.rows).toBe(10)
    expect(code!.cols).toBe(4)
  })

  it('vẫn nhận ra Mã đề ngay cả khi SBD bị thiếu', () => {
    const res = detect(renderBlankSheet(bgd, { dropSbd: true }))
    expect(res.zones.find(z => z.role === 'sbd')).toBeUndefined()
    const code = res.zones.find(z => z.role === 'code')
    expect(code).toBeTruthy()
    expect(code!.rows).toBe(10)
    expect(code!.cols).toBe(4)
  })

  it('ngoại suy lưới 9 hàng (thiếu hàng đầu/cuối) về đủ 10 hàng cho SBD và Mã đề', () => {
    const resTop = detect(renderBlankSheet(bgd, { dropRow: { role: 'code', row: 0 } }))
    const codeTop = resTop.zones.find(z => z.role === 'code')
    expect(codeTop).toBeTruthy()
    expect(codeTop!.rows).toBe(10)
    expect(codeTop!.cols).toBe(4)

    const resBot = detect(renderBlankSheet(bgd, { dropRow: { role: 'sbd', row: 9 } }))
    const sbdBot = resBot.zones.find(z => z.role === 'sbd')
    expect(sbdBot).toBeTruthy()
    expect(sbdBot!.rows).toBe(10)
    expect(sbdBot!.cols).toBe(8)
  })
})

describe('Chuẩn đề sẵn GDPT 2018', () => {
  it('đủ 5 chuẩn, áp dụng cập nhật cấu trúc, thời gian, thang điểm tổng 10 và mẫu phiếu', () => {
    expect(PRESETS.length).toBe(5)
    const base: Exam = {
      id: 'e1', name: 'Test', subject: '', minutes: 50, at: 0,
      struct: { n1: 12, n2: 4, n3: 6 }, score: autoScore({ n1: 12, n2: 4, n3: 6 }),
      codes: {}, sheet: 'bgd4', sbdDigits: 6, codeDigits: 4,
      opts: { count: 4, start: '1201', questions: true, options: true, lockQ: [], lockO: [], header: true },
    }
    for (const p of PRESETS) {
      const next = applyPreset(base, p)
      expect(next.struct).toEqual(p.struct)
      expect(next.minutes).toBe(p.minutes)
      expect(next.sheet).toBe('auto')
      expect(matchPreset(next)?.id).toBe(p.id)
      expect(maxScore(next.struct, next.score)).toBeCloseTo(10, 1)
    }
  })
})
