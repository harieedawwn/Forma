import type { ClassRoom, Exam, Key, Paper, ScoreRule, Struct, Student } from './types'
export const autoScore = (s: Struct): ScoreRule => {
  const p2: ScoreRule['p2'] = [0.1, 0.25, 0.5, 1], has = (s.n1 ? 1 : 0) + (s.n2 ? 1 : 0) + (s.n3 ? 1 : 0)
  if (!has) return { p1: 0.25, p2, p3: 0.25 }
  let left = 10 - s.n2
  if (s.n1 && s.n3) { const p3 = (left - s.n1 * 0.25) / s.n3; if (p3 > 0 && p3 <= 1) return { p1: 0.25, p2, p3: r4(p3) }; return { p1: r4(left / (s.n1 + s.n3)), p2, p3: r4(left / (s.n1 + s.n3)) } }
  if (left < 0) left = 0
  return { p1: s.n1 ? r4(left / s.n1) : 0.25, p2, p3: s.n3 ? r4(left / s.n3) : 0.25 }
}
const r4 = (n: number) => Math.round(n * 1e4) / 1e4
export const maxScore = (s: Struct, r: ScoreRule) => r2(s.n1 * r.p1 + s.n2 * r.p2[3] + s.n3 * r.p3)
export const r2 = (n: number) => Math.round((n + 1e-9) * 100) / 100
export const num = (s: string) => { const v = parseFloat(s.replace(',', '.')); return /^-?\d+(,\d+)?$/.test(s) ? v : NaN }
export const sameNum = (a: string, b: string) => { const x = num(a), y = num(b); return !isNaN(x) && !isNaN(y) && Math.abs(x - y) < 1e-9 }

export interface Result { ok: boolean; total: number; s1: number; s2: number; s3: number; p1: boolean[]; p2: boolean[][]; p3: boolean[]; right1: number; right3: number }
export function grade(p: Pick<Paper, 'code' | 'p1' | 'p2' | 'p3'>, codes: Record<string, Key>, struct: Struct, r: ScoreRule): Result {
  const k = findCode(codes, p.code)
  const res: Result = { ok: !!k, total: 0, s1: 0, s2: 0, s3: 0, p1: [], p2: [], p3: [], right1: 0, right3: 0 }
  if (!k) return res
  for (let i = 0; i < struct.n1; i++) { const y = !!k.p1[i] && p.p1[i] === k.p1[i]; res.p1.push(y); if (y) res.right1++ }
  for (let i = 0; i < struct.n2; i++) { const a = p.p2[i] ?? '----', y = [0, 1, 2, 3].map(j => !!k.p2[i] && a[j] === k.p2[i][j]), n = y.filter(Boolean).length; res.p2.push(y); if (n) res.s2 += r.p2[n - 1] }
  for (let i = 0; i < struct.n3; i++) { const y = sameNum(p.p3[i] ?? '', k.p3[i] ?? ''); res.p3.push(y); if (y) res.right3++ }
  res.s1 = r2(res.right1 * r.p1); res.s2 = r2(res.s2); res.s3 = r2(res.right3 * r.p3)
  res.total = r2(res.right1 * r.p1 + res.s2 + res.right3 * r.p3)
  return res
}
export const findCode = (codes: Record<string, Key>, c: string) => codes[c] ?? codes[Object.keys(codes).find(k => c && +k === +c) ?? '']
export const findStudent = (cls: ClassRoom | undefined, sbd: string): Student | undefined => {
  if (!cls || !/^\d+$/.test(sbd)) return
  return cls.students.find(s => s.sbd === sbd) ?? cls.students.find(s => +s.sbd === +sbd)
}

export interface ItemStat { part: 1 | 2 | 3; q: number; sub?: number; n: number; right: number; p: number; d: number; answer: string; picks: Record<string, number> }
/** Độ khó P và độ phân biệt D (nhóm 27% cao và thấp), quy về đề gốc khi có bảng ánh xạ. */
export function itemStats(exam: Exam, papers: Paper[]): ItemStat[] {
  const rows = papers.map(p => ({ p, r: grade(p, exam.codes, exam.struct, exam.score), code: Object.keys(exam.codes).find(k => k === p.code || +k === +p.code) })).filter(x => x.r.ok).sort((a, b) => b.r.total - a.r.total)
  const g = Math.max(1, Math.round(rows.length * 0.27)), out = new Map<string, ItemStat & { hi: number; lo: number; nh: number; nl: number }>()
  const useMap = !!exam.maps && !!exam.origin
  rows.forEach((x, ri) => {
    const m = useMap ? exam.maps![x.code!] : undefined, hi = ri < g, lo = ri >= rows.length - g
    const add = (part: 1 | 2 | 3, i: number, y: boolean, pick: string, ans: string, sub?: number) => {
      const key = `${part}-${i}-${sub ?? ""}`
      let s = out.get(key); if (!s) out.set(key, s = { part, q: i, sub, n: 0, right: 0, p: 0, d: 0, answer: ans, picks: {}, hi: 0, lo: 0, nh: 0, nl: 0 })
      s.n++; if (y) s.right++; if (hi) { s.nh++; if (y) s.hi++ } if (lo) { s.nl++; if (y) s.lo++ }
      s.picks[pick || '–'] = (s.picks[pick || '–'] ?? 0) + 1
    }
    x.r.p1.forEach((y, i) => { const mi = m?.p1[i], a = x.p.p1[i]; add(1, mi?.q ?? i, y, mi && a?.length === 1 ? 'ABCD'[mi.perm[a.charCodeAt(0) - 65]] : a, useMap ? exam.origin!.p1[mi?.q ?? i] : exam.codes[x.code!].p1[i]) })
    x.r.p2.forEach((ys, i) => ys.forEach((y, j) => { const mi = m?.p2[i]; add(2, mi?.q ?? i, y, (x.p.p2[i] ?? '----')[j].replace('-', ''), useMap ? exam.origin!.p2[mi?.q ?? i]?.[mi?.perm[j] ?? j] ?? '' : exam.codes[x.code!].p2[i]?.[j] ?? '', mi?.perm[j] ?? j) }))
    x.r.p3.forEach((y, i) => { const mi = m?.p3[i]; add(3, mi?.q ?? i, y, x.p.p3[i], useMap ? exam.origin!.p3[mi?.q ?? i] : exam.codes[x.code!].p3[i]) })
  })
  return [...out.values()].map(s => ({ ...s, p: s.right / s.n, d: s.nh && s.nl ? s.hi / s.nh - s.lo / s.nl : 0 })).sort((a, b) => a.part - b.part || a.q - b.q || (a.sub ?? 0) - (b.sub ?? 0))
}
