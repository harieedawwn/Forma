/** Trao đổi đáp án: QR AX2, QR type 5 (ScanTN, TNMaker), bảng Excel. */
import type { CodeMap, Key, MapItem } from './types'
import type { Cell, Sheet } from './xlsx'
import { cleanNum } from './docx'

const A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
export const PERMS: number[][] = []
for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) if (a !== b && b !== c && a !== c) PERMS.push([a, b, c, 6 - a - b - c])
const pIdx = (p: number[]) => PERMS.findIndex(x => x.every((v, i) => v === p[i]))
export interface Bundle { codes: Record<string, Key>; maps?: Record<string, CodeMap>; origin?: Key }

export const keyLine = (k: Key) => `${k.p1.map(x => x || '_').join('')}#${k.p2.join('_')}#${k.p3.join('_')}`
const parseLine = (s: string): Key => { const [a = '', b = '', c = ''] = s.split('#'); return { p1: [...a.replace(/\s/g, '')].map(x => /[A-D]/.test(x) ? x : ''), p2: b ? b.split('_').map(normTF) : [], p3: c ? c.split('_').map(cleanNum) : [] } }
export const normTF = (s: string) => [...s.toUpperCase().normalize('NFC')].map(c => 'ĐDT1'.includes(c) ? 'Đ' : 'SF0'.includes(c) ? 'S' : '').join('')

const chunk = <T>(a: T[], size: (n: T[]) => boolean) => { const out: T[][] = [[]]; for (const x of a) { const l = out[out.length - 1]; if (l.length && !size([...l, x])) out.push([x]); else l.push(x) } return out }

export function type5Qr(codes: Record<string, Key>, max = 900): { name: string; text: string }[] {
  const make = (cs: string[]) => { const o = cs.map(c => `${JSON.stringify(c)}:${JSON.stringify(keyLine(codes[c]))}`); return `{"success":true,"type":5,${o.join(',')}}` }
  return chunk(Object.keys(codes), n => new TextEncoder().encode(make(n)).length <= max).filter(c => c.length).map(c => ({ name: `${c[0]}-${c[c.length - 1]}`, text: make(c) }))
}
export function ax2Qr(b: Required<Bundle>, batch: string, max = 900): { name: string; text: string }[] {
  const it = (m: MapItem[], perm: boolean) => m.map(x => A62[x.q] + (perm ? A62[pIdx(x.perm)] : '')).join('')
  const o = b.origin, head = `${o.p1.map(x => x || '_').join('')}.${o.p2.join('')}.${o.p3.join('_')}`
  const one = (c: string) => `${c}.${it(b.maps[c].p1, true)}.${it(b.maps[c].p2, true)}.${it(b.maps[c].p3, false)}`
  const make = (cs: string[], i: number, n: number) => `AX2~${batch}~${i}/${n}~${cs[0]}-${cs[cs.length - 1]}~${head}~${cs.map(one).join('|')}`
  const parts = chunk(Object.keys(b.codes), n => new TextEncoder().encode(make(n, 99, 99)).length <= max)
  return parts.map((c, i) => ({ name: `${c[0]}-${c[c.length - 1]}`, text: make(c, i + 1, parts.length) }))
}

function fromMap(o: Key, m: CodeMap): Key {
  return {
    p1: m.p1.map(x => { const a = o.p1[x.q]; return a ? 'ABCD'[x.perm.indexOf(a.charCodeAt(0) - 65)] ?? '' : '' }),
    p2: m.p2.map(x => x.perm.map(j => o.p2[x.q]?.[j] ?? 'S').join('')), p3: m.p3.map(x => o.p3[x.q] ?? ''),
  }
}
export function parseAnswerQr(text: string): Bundle | null {
  text = text.trim()
  try {
    if (text.startsWith('AX2~')) {
      const [, , , , head, body] = text.split('~'), [a, b, c] = head.split('.')
      const origin: Key = { p1: [...a].map(x => x === '_' ? '' : x), p2: b.match(/.{4}/g) ?? [], p3: c ? c.split('_') : [] }
      const codes: Record<string, Key> = {}, maps: Record<string, CodeMap> = {}
      for (const row of body.split('|')) {
        const [code, p1 = '', p2 = '', p3 = ''] = row.split('.'), two = (s: string) => (s.match(/../g) ?? []).map(x => ({ q: A62.indexOf(x[0]), perm: PERMS[A62.indexOf(x[1])] ?? [0, 1, 2, 3] }))
        maps[code] = { p1: two(p1), p2: two(p2), p3: [...p3].map(x => ({ q: A62.indexOf(x), perm: [0, 1, 2, 3] })) }; codes[code] = fromMap(origin, maps[code])
      }
      return { codes, maps, origin }
    }
    if (text.startsWith('{')) {
      const o = JSON.parse(text), codes: Record<string, Key> = {}
      for (const k of Object.keys(o)) if (/^\d{2,6}$/.test(k) && typeof o[k] === 'string') codes[k] = parseLine(o[k])
      return Object.keys(codes).length ? { codes } : null
    }
  } catch { /* không phải QR đáp án */ }
  return null
}

const LET = 'ABCD', low = 'abcd'
export function answerSheets(b: Bundle): Sheet[] {
  const cs = Object.keys(b.codes), ks = cs.map(c => b.codes[c]), rows: Cell[][] = [['Câu\\Mã Đề', ...cs]]
  for (const p of ['p1', 'p2', 'p3'] as const) for (let i = 0; i < Math.max(0, ...ks.map(k => k[p].length)); i++) rows.push([i + 1, ...ks.map(k => k[p][i] ?? '')])
  const out: Sheet[] = [{ name: 'Trống', rows: [], head: 0 }, { name: 'Mã đề', rows, widths: [12, ...cs.map(() => 9)] }]
  if (b.maps && b.origin) {
    const o = b.origin, m: Cell[][] = [['ma_de', 'phan', 'cau_ma_de', 'cau_goc', 'hoan_vi_y', 'dap_an_ma_de', 'dap_an_goc']]
    for (const c of cs) (['p1', 'p2', 'p3'] as const).forEach((p, pi) => b.maps![c][p].forEach((x, i) => m.push([c, String(pi + 1), String(i + 1), String(x.q + 1), pi < 2 ? x.perm.map(j => (pi ? low : LET)[j]).join('') : '', b.codes[c][p][i], o[p][x.q]])))
    out.push({ name: 'Đề gốc', rows: m, widths: [9, 7, 11, 9, 11, 14, 12] })
  }
  return out
}

/** Nhận bảng "Câu | 1201 | 1202 …" (cột là mã đề) hoặc bảng xoay ngang (dòng là mã đề). */
export function parseAnswerTable(sheets: { name: string; rows: string[][] }[]): Bundle | null {
  const org = sheets.find(s => s.rows[0]?.includes('cau_goc'))
  const main = sheets.map(s => s.rows.filter(r => r.some(Boolean))).filter(r => r.length > 1 && !r[0].includes('cau_goc'))
  const isCode = (s: string) => /^\d{2,6}$/.test(s)
  const put = (k: Key, v: string) => {
    const u = v.trim().toUpperCase().normalize('NFC'); if (!u) return
    if (/^[A-D]$/.test(u)) k.p1.push(u)
    else if (/^[ĐDSTF][\s,;-]*[ĐDSTF][\s,;-]*[ĐDSTF][\s,;-]*[ĐDSTF]$/.test(u)) k.p2.push(normTF(u))
    else if (/^[−-]?\d/.test(u)) k.p3.push(cleanNum(u.length > 6 && u.includes('.') ? String(+(+u).toFixed(6)) : u))
  }
  for (const rows of main) {
    const codes: Record<string, Key> = {}
    const hy = rows.findIndex(r => r.slice(1).filter(isCode).length >= 1 && !/^\d{1,2}$/.test(r[0] ?? ''))
    if (hy >= 0 && rows[hy].slice(1).some(c => c.length >= 3)) rows[hy].forEach((c, x) => { if (x && isCode(c)) { const k: Key = { p1: [], p2: [], p3: [] }; rows.slice(hy + 1).forEach(r => put(k, r[x] ?? '')); if (k.p1.length + k.p2.length + k.p3.length) codes[c] = k } })
    if (!Object.keys(codes).length) for (const r of rows) { const x = r.findIndex(c => /^\d{3,6}$/.test(c)); if (x < 0) continue; const k: Key = { p1: [], p2: [], p3: [] }; r.slice(x + 1).forEach(v => /^[A-D]{5,}$/i.test(v) ? k.p1.push(...v.toUpperCase()) : put(k, v)); if (k.p1.length + k.p2.length + k.p3.length) codes[r[x]] = k }
    if (!Object.keys(codes).length) continue
    if (!org) return { codes }
    const h = org.rows[0], ix = (n: string) => h.indexOf(n), maps: Record<string, CodeMap> = {}, origin: Key = { p1: [], p2: [], p3: [] }
    for (const r of org.rows.slice(1)) {
      const p = (['p1', 'p2', 'p3'] as const)[+r[ix('phan')] - 1], c = r[ix('ma_de')]; if (!p || !c) continue
      const q = +r[ix('cau_goc')] - 1, pm = [...(r[ix('hoan_vi_y')] ?? '').toLowerCase()].map(x => x.charCodeAt(0) - 97)
      ;(maps[c] ??= { p1: [], p2: [], p3: [] })[p][+r[ix('cau_ma_de')] - 1] = { q, perm: pm.length === 4 ? pm : [0, 1, 2, 3] }; origin[p][q] = p === 'p3' ? cleanNum(r[ix('dap_an_goc')]) : r[ix('dap_an_goc')]
    }
    return { codes, maps, origin }
  }
  return null
}
/** Gõ tay: "ABCD BCDA" · "ĐSĐS SSĐĐ" · "3,5; -2; 10" */
export const typeP1 = (s: string) => [...s.toUpperCase()].filter(c => /[A-D]/.test(c))
export const typeP2 = (s: string) => normTF(s).match(/.{1,4}/g) ?? []
export const typeP3 = (s: string) => s.split(/[;\s\n]+/).filter(Boolean).map(cleanNum)
