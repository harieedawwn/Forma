/** Chuyển bài giữa hai máy: file .forma hoặc chuỗi QR chạy liên tục, không cần mạng. */
import type { ClassRoom, Exam, Paper, Template } from './types'
import { hash } from './rng'
export interface Pack { v: 1; exams: Exam[]; papers: Paper[]; classes: ClassRoom[]; sheets: Template[] }

const pipe = async (u: Uint8Array, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Response(u as BodyInit).body!.pipeThrough(s as any)).arrayBuffer())
export const gzip = (o: unknown) => pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('gzip'))
export async function gunzip(u: Uint8Array): Promise<Pack> {
  const p = JSON.parse(new TextDecoder().decode(await pipe(u, new DecompressionStream('gzip'))))
  if (p?.v !== 1 || !Array.isArray(p.exams)) throw new Error('badPack')
  const str = (x: unknown) => typeof x === 'string'
  p.exams = p.exams.filter((e: Exam) => str(e?.id) && str(e?.name) && e.struct && e.codes && e.score && e.opts)
  p.papers = (p.papers ?? []).filter((x: Paper) => str(x?.id) && str(x?.examId) && Array.isArray(x.p1) && Array.isArray(x.p2) && Array.isArray(x.p3)).map((x: Paper) => ({ ...x, flags: x.flags ?? [] }))
  p.classes = (p.classes ?? []).filter((c: ClassRoom) => str(c?.id) && Array.isArray(c.students)); p.sheets = (p.sheets ?? []).filter((s: Template) => str(s?.id) && Array.isArray(s.zones))
  return p
}
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
const un64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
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
