/** Các chuẩn cấu trúc đề phổ biến theo chương trình GDPT 2018 THPT. */
import type { Exam, Struct } from './types'
import { autoScore } from './score'
import type { TKey } from '../i18n'

export interface ExamPreset {
  id: string
  label: TKey
  struct: Struct
  minutes: number
  sheet: string
}

export const PRESETS: readonly ExamPreset[] = [
  { id: 'thpt-khtn', label: 'preset.thptKhtn', struct: { n1: 18, n2: 4, n3: 6 }, minutes: 50, sheet: 'auto' },
  { id: 'thpt-toan', label: 'preset.thptToan', struct: { n1: 12, n2: 4, n3: 6 }, minutes: 90, sheet: 'auto' },
  { id: 'mid-final', label: 'preset.midFinal', struct: { n1: 12, n2: 2, n3: 4 }, minutes: 45, sheet: 'auto' },
  { id: 'min-15', label: 'preset.min15', struct: { n1: 10, n2: 0, n3: 0 }, minutes: 15, sheet: 'auto' },
  { id: 'hsg', label: 'preset.hsg', struct: { n1: 40, n2: 8, n3: 6 }, minutes: 90, sheet: 'auto' },
]

export const matchPreset = (e: Pick<Exam, 'struct' | 'minutes'>): ExamPreset | undefined =>
  PRESETS.find(p => p.struct.n1 === e.struct.n1 && p.struct.n2 === e.struct.n2 && p.struct.n3 === e.struct.n3 && p.minutes === e.minutes)

export function applyPreset(e: Exam, preset: ExamPreset): Exam {
  // đề lấy từ file: số câu do file quyết định, chuẩn chỉ đặt thời gian và thang điểm
  if (e.docName) return { ...e, minutes: preset.minutes, score: autoScore(e.struct) }
  const struct = { ...preset.struct }
  return { ...e, struct, minutes: preset.minutes, score: autoScore(struct), sheet: preset.sheet }
}
