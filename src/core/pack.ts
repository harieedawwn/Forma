/** Chuyển bài giữa hai máy: file .forma hoặc chuỗi QR chạy liên tục, không cần mạng. */
import type { BankMedia, BankQuestion, ClassRoom, Exam, Paper, Template } from './types'
import { hash } from './rng'
import { gz, ungz } from './zip'
import { cleanHtml } from './clean'
export interface Pack { v: 1; exams: Exam[]; papers: Paper[]; classes: ClassRoom[]; sheets: Template[]; bank?: BankQuestion[]; /** file Word gốc theo id bài, chỉ có trong bản sao lưu */ docs?: Record<string, Uint8Array> }

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
const un64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const encodeBank = (items?: BankQuestion[]) => items?.map(q => q.media ? {
  ...q,
  media: Object.fromEntries(Object.entries(q.media).map(([k, v]) => [k, { ext: v.ext, data: b64(v.data) }])),
} : q)
const decodeMedia = (raw: unknown): Record<string, BankMedia> | undefined => {
  if (!raw || typeof raw !== 'object') return undefined
  const out: Record<string, BankMedia> = {}
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    if (!v || typeof v.ext !== 'string') continue
    if (typeof v.data === 'string') out[k] = { ext: v.ext, data: un64(v.data) }
    else if (v.data instanceof Uint8Array) out[k] = { ext: v.ext, data: v.data }
    else if (Array.isArray(v.data)) out[k] = { ext: v.ext, data: new Uint8Array(v.data) }
  }
  return Object.keys(out).length ? out : undefined
}
export const gzip = (o: unknown) => {
  const p = o as any, payload = p && typeof p === 'object' ? { ...p, ...(p.bank ? { bank: encodeBank(p.bank) } : {}), ...(p.docs ? { docs: Object.fromEntries(Object.entries(p.docs as Record<string, Uint8Array>).map(([k, v]) => [k, b64(v)])) } : {}) } : o
  return gz(new TextEncoder().encode(JSON.stringify(payload)))
}
export async function gunzip(u: Uint8Array): Promise<Pack> {
  const p = JSON.parse(new TextDecoder().decode(await ungz(u)))
  if (p?.v !== 1 || !Array.isArray(p.exams)) throw new Error('badPack')
  const str = (x: unknown) => typeof x === 'string'
  p.exams = p.exams.filter((e: Exam) => str(e?.id) && str(e?.name) && e.struct && e.codes && e.score && e.opts)
  p.papers = (p.papers ?? []).filter((x: Paper) => str(x?.id) && str(x?.examId) && Array.isArray(x.p1) && Array.isArray(x.p2) && Array.isArray(x.p3)).map((x: Paper) => ({ ...x, flags: x.flags ?? [] }))
  p.classes = (p.classes ?? []).filter((c: ClassRoom) => str(c?.id) && Array.isArray(c.students)); p.sheets = (p.sheets ?? []).filter((s: Template) => str(s?.id) && Array.isArray(s.zones))
  p.docs = p.docs && typeof p.docs === 'object' ? Object.fromEntries(Object.entries(p.docs).filter(([, v]) => str(v)).map(([k, v]) => [k, un64(v as string)])) : undefined
  if (Array.isArray(p.bank)) {
    p.bank = p.bank
      .filter((q: any) => str(q?.id) && ['mc', 'tf', 'sa'].includes(q?.type) && str(q?.blocksXml))
      .map((q: any): BankQuestion => ({
        id: q.id, type: q.type,
        grade: q.grade === '10' || q.grade === '11' || q.grade === '12' ? q.grade : '',
        subject: str(q.subject) ? q.subject : '', chapter: str(q.chapter) ? q.chapter : '',
        lesson: str(q.lesson) ? q.lesson : '', answer: str(q.answer) ? q.answer : '',
        blocksXml: q.blocksXml, media: decodeMedia(q.media),
        previewHtml: str(q.previewHtml) ? cleanHtml(q.previewHtml) : '', searchText: str(q.searchText) ? q.searchText : '',
        createdAt: typeof q.createdAt === 'number' ? q.createdAt : Date.now(),
      }))
  }
  return p
}
export function toFrames(u: Uint8Array, size = 420): string[] {
  const s = b64(u), id = hash(s).toString(36), n = Math.ceil(s.length / size)
  return Array.from({ length: n }, (_, i) => `FORMA1~${id}~${i}~${n}~${s.slice(i * size, (i + 1) * size)}`)
}
/** Gom khung QR theo thứ tự bất kì. */
export class Collector {
  id = ''; n = 0; parts = new Map<number, string>()
  add(text: string): boolean { const m = /^FORMA1~(\w+)~(\d+)~(\d+)~([A-Za-z0-9+/=]+)$/.exec(text); if (!m) return false; if (m[1] !== this.id) { this.id = m[1]; this.n = +m[3]; this.parts.clear() } this.parts.set(+m[2], m[4]); return true }
  get done() { return this.n > 0 && this.parts.size === this.n }
  data() { const s = Array.from({ length: this.n }, (_, i) => this.parts.get(i)).join(''); if (hash(s).toString(36) !== this.id) throw new Error('badPack'); return un64(s) }
}
