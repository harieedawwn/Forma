import type { CodeMap, Key, ShuffleOpts } from './types'
import type { Parsed, Question } from './docx'
import { hash, rng, shuffled } from './rng'

/** Thứ tự mới của một mã đề: order[k] = chỉ số (trong parsed.questions) của câu nằm ở vị trí k. */
export interface Plan { code: string; order: number[]; perms: Record<string, number[]> }
const ID4 = [0, 1, 2, 3]

export function codeList(start: string, count: number): string[] {
  const n = Math.max(0, Math.min(parseInt(start, 10) || 0, 1e6 - count)) // không vượt quá 6 chữ số
  return Array.from({ length: count }, (_, i) => String(n + i).padStart(start.length, '0'))
}

/** Danh sách mã đề hiệu lực: ưu tiên customCodes hợp lệ (2–6 chữ số, không trùng), tự bù tuần tự nếu thiếu/lỗi. */
export function resolveCodes(o: Pick<ShuffleOpts, 'start' | 'count' | 'customCodes'>): string[] {
  const fallback = codeList(o.start, o.count)
  if (!o.customCodes?.length) return fallback
  const out: string[] = []
  const used = new Set<string>()
  const pad = Math.max(2, o.start.length)
  let seq = parseInt(o.start, 10) || 0
  const nextSeq = () => {
    while (true) {
      const c = String(seq++).padStart(pad, '0')
      if (!used.has(c)) return c
    }
  }
  for (let i = 0; i < o.count; i++) {
    const raw = (o.customCodes[i] ?? '').trim()
    const cand = /^\d{2,6}$/.test(raw) && !used.has(raw) ? raw : (!used.has(fallback[i]) ? fallback[i] : nextSeq())
    used.add(cand)
    out.push(cand)
  }
  return out
}

function planOnce(p: Parsed, o: ShuffleOpts, r: () => number): Omit<Plan, 'code'> {
  const order = p.questions.map((_, i) => i), perms: Record<string, number[]> = {}, at = new Map(p.questions.map((q, i) => [q, i]))
  for (const s of p.segs) {
    // chỉ trộn các câu cùng loại với nhau để số thứ tự trên phiếu không lệch phần
    for (const type of ['mc', 'tf', 'sa'] as const) {
      const free = s.questions.filter(q => q.type === type && !o.lockQ.includes(q.id)).map(q => at.get(q)!)
      if (o.questions && s.mode & 1) shuffled(free, r).forEach((v, i) => { order[free[i]] = v })
    }
  }
  for (const q of p.questions) {
    const n = q.slots.length, id = Array.from({ length: n }, (_, i) => i)
    const ok = n > 1 && o.options && (p.segs[q.seg].mode & 2) && !q.autoLock && !o.lockO.includes(q.id)
    perms[q.id] = ok ? shuffled(id, r) : id
  }
  return { order, perms }
}

export const keyOf = (q: Question, fix?: Record<string, string>) => fix?.[q.id] ?? q.answer
export function originKey(p: Parsed, fix?: Record<string, string>): Key {
  const g = (t: string) => p.questions.filter(q => q.type === t).map(q => keyOf(q, fix))
  return { p1: g('mc'), p2: g('tf'), p3: g('sa') }
}
export function planKey(p: Parsed, plan: Plan, fix?: Record<string, string>): { key: Key; map: CodeMap } {
  const key: Key = { p1: [], p2: [], p3: [] }, map: CodeMap = { p1: [], p2: [], p3: [] }
  for (const i of plan.order) {
    const q = p.questions[i], perm = plan.perms[q.id], a = keyOf(q, fix)
    if (q.type === 'mc') { const g = a.charCodeAt(0) - 65, k = perm.indexOf(g); key.p1.push(a ? String.fromCharCode(65 + (k < 0 ? g : k)) : ''); map.p1.push({ q: q.idx, perm }) }
    else if (q.type === 'tf') { key.p2.push(perm.length === 4 ? perm.map(j => a[j] ?? 'S').join('') : a); map.p2.push({ q: q.idx, perm: perm.length === 4 ? perm : ID4 }) }
    else if (q.type === 'sa') { key.p3.push(a); map.p3.push({ q: q.idx, perm: ID4 }) }
  }
  return { key, map }
}

/** Thử nhiều phương án, giữ phương án ít trùng nhất với các mã đã có (cùng câu cùng chỗ, cùng đáp án cùng chỗ). */
export function makePlans(p: Parsed, o: ShuffleOpts, seed: string): Plan[] {
  const out: Plan[] = [], ans: string[] = []
  for (const code of resolveCodes(o)) {
    let best: Plan | null = null, bs = Infinity, ba = ''
    const r = rng(hash(seed + code))
    for (let t = 0; t < 12; t++) {
      const c: Plan = { code, ...planOnce(p, o, r) }, a = planKey(p, c).key.p1.join('')
      let s = 0
      for (let j = Math.max(0, out.length - 8); j < out.length; j++) {
        for (let k = 0; k < c.order.length; k++) if (c.order[k] === out[j].order[k]) s += 1
        for (let k = 0; k < a.length; k++) if (a[k] === ans[j][k]) s += 0.6
      }
      // tránh dãy đáp án giống nhau quá dài
      for (const m of a.matchAll(/(.)\1{3,}/g)) s += m[0].length
      if (s < bs) { bs = s; best = c; ba = a }
    }
    out.push(best!); ans.push(ba)
  }
  return out
}
