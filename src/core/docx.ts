import JSZip from 'jszip'
import { child, isW, kids, mk, parseXml, W, wval } from './xml'
import { convertMathInDoc } from './math'

export type QType = 'mc' | 'tf' | 'sa' | 'essay'
export interface Slot { label: Element[]; content: Element[]; extra: Element[]; para: Element; after: Element | null }
export interface Question {
  /** id ổn định: phần-số thứ tự trong đề gốc, ví dụ "1-0" */
  id: string; type: QType; idx: number; num: string
  blocks: Element[]; label: Element[]; slots: Slot[]
  answer: string; autoLock: boolean; seg: number; warn: Warn[]
  /** dòng đáp án / lời giải phải bỏ khi in đề */
  drop: Element[]
}
export type Warn = 'noAnswer' | 'manyAnswers' | 'fewOptions' | 'longAnswer' | 'allFalse' | 'badNumber'
/** Đoạn câu hỏi được trộn cùng nhau. mode: bit 1 = trộn câu, bit 2 = trộn đáp án */
export interface Segment { mode: number; questions: Question[] }
export interface Parsed { doc: Document; body: Element; segs: Segment[]; questions: Question[]; head: Element[]; drop: Element[] }
export interface Source { zip: JSZip; xml: string; numbering?: string; embeddings?: Map<string, Uint8Array> }

const Q_RE = /^\s*(?:C(?:â|a\u0302)u|Question|B(?:à|a\u0300)i)\s*(\d+)\s*(?:[.:)]|(?=\(|\[)|\s*$)/i
const PART_RE = /^\s*PH(?:Ầ|A\u0302\u0300|ầ|a\u0302\u0300)N\s+(IV|III|II|I|[1-4])(?![\p{L}\d])/iu
const GROUP_RE = /<\s*\/?\s*g\s*([0-3])?\s*>/i
const END_RE = /^[\s\-–—_.*]*(?:H(?:Ế|E\u0302\u0301)T|THE END|END)[\s\-–—_.*]*$/i
const SOL_RE = /^\s*(?:L(?:ờ|ơ\u0300)i gi(?:ả|a\u0309)i|H(?:ướ|ươ\u0301)ng d(?:ẫ|â\u0303)n gi(?:ả|a\u0309)i|HDG)\b/i
const ANS_RE = /^\s*(?:(?:Đ(?:á|a\u0301)p\s*(?:á|a\u0301)n|Ch(?:ọ|o\u0323)n|Answer|Key)\s*(?:đ(?:ú|u\u0301)ng)?\s*(?:l(?:à|a\u0300))?\s*[:.]?)\s*(.+?)\s*$/i
const SHARED_RE = /(?:c(?:â|a\u0302)u|questions?|from)\s*(\d+)\s*(?:đến|tới|và|to|and|,|-|–)\s*(?:c(?:â|a\u0302)u|question)?\s*(\d+)/i
const LOCK_RE = /(?:^|\s)(?:cả|tất cả|đều)\s.*(?:đáp án|phương án|đều|trên|ý|[A-D]\s*(?:và|,))|all of the above|none of the|both\s+[A-D]\s+and|(?:^|\s)[A-D]\s*(?:và|,)\s*[A-D](?:\s|\.|$)|không có (?:đáp án|phương án)/i

export async function openDocx(data: ArrayBuffer | Uint8Array): Promise<Source> {
  const zip = await JSZip.loadAsync(data)
  const f = zip.file('word/document.xml')
  if (!f) throw new Error('notDocx')
  const embeddings = new Map<string, Uint8Array>()
  const relFile = zip.file('word/_rels/document.xml.rels')
  if (relFile) {
    try {
      const rels = Array.from(parseXml(await relFile.async('string')).getElementsByTagNameNS('*', 'Relationship'))
      for (const r of rels) {
        const type = r.getAttribute('Type') ?? '', target = r.getAttribute('Target') ?? '', id = r.getAttribute('Id') ?? ''
        if (!id || (!/\/oleObject$/i.test(type) && !/embeddings\/oleObject/i.test(target))) continue
        const path = target.startsWith('/') ? target.slice(1) : 'word/' + target.replace(/^\.\//, '')
        const bin = zip.file(path)
        if (bin) embeddings.set(id, await bin.async('uint8array'))
      }
    } catch { /* bỏ qua nếu tệp rels không chuẩn */ }
  }
  return { zip, xml: await f.async('string'), numbering: await zip.file('word/numbering.xml')?.async('string'), embeddings: embeddings.size ? embeddings : undefined }
}

/* ---------- chuẩn hoá ---------- */
const unwrap = (e: Element, from: Element = e) => { while (from.firstChild) e.parentNode!.insertBefore(from.firstChild, e); e.remove() }

/** Bỏ dấu vết soạn thảo, tách mỗi run chỉ còn một mẩu nội dung để cắt ghép không mất định dạng. */
export function normalise(doc: Document, numbering?: string, embeddings?: Map<string, Uint8Array>) {
  const all = (n: string) => Array.from(doc.getElementsByTagNameNS(W, n))
  for (const n of ['proofErr', 'bookmarkStart', 'bookmarkEnd', 'lastRenderedPageBreak', 'del', 'moveFrom', 'commentRangeStart', 'commentRangeEnd', 'commentReference', 'permStart', 'permEnd']) all(n).forEach(e => e.remove())
  for (const n of ['rPrChange', 'pPrChange', 'sectPrChange', 'tblPrChange', 'tcPrChange', 'trPrChange']) all(n).forEach(e => e.remove())
  for (const n of ['ins', 'moveTo', 'smartTag', 'customXml']) all(n).forEach(e => { if (e.parentNode && !['rPr', 'trPr'].includes((e.parentNode as Element).localName)) unwrap(e) })
  all('sdt').forEach(e => { const c = child(e, 'sdtContent'); c ? unwrap(e, c) : e.remove() })
  if (numbering) inlineNumbers(doc, numbering)
  for (const r of all('r')) {
    const ks = kids(r), pr = ks.find(k => isW(k, 'rPr')), cs = ks.filter(k => k !== pr)
    if (cs.length < 2) continue
    let at: Node = r
    for (const c of cs.slice(1)) {
      const n = mk(doc, 'r'); if (pr) n.appendChild(pr.cloneNode(true)); n.appendChild(c)
      at.parentNode!.insertBefore(n, at.nextSibling); at = n
    }
  }
  convertMathInDoc(doc, embeddings)
}

/** "Câu 1.", "A." do Word tự đánh số được đổi thành chữ thật để không đảo nhầm. */
function inlineNumbers(doc: Document, xml: string) {
  let nd: Document
  try { nd = parseXml(xml) } catch { return }
  const abs = new Map<string, Element>(), nums = new Map<string, Element>()
  for (const e of kids(nd.documentElement)) {
    if (isW(e, 'abstractNum')) abs.set(wval(e, 'abstractNumId')!, e)
    if (isW(e, 'num')) { const a = abs.get(wval(child(e, 'abstractNumId'))!); if (a) nums.set(wval(e, 'numId')!, a) }
  }
  const count = new Map<string, number>()
  for (const np of Array.from(doc.getElementsByTagNameNS(W, 'numPr'))) {
    const pPr = np.parentNode as Element, p = pPr.parentNode as Element
    if (!isW(p, 'p')) continue
    const id = wval(child(np, 'numId')) ?? '', lv = wval(child(np, 'ilvl')) ?? '0', a = nums.get(id)
    const lvl = a && kids(a).find(k => isW(k, 'lvl') && wval(k, 'ilvl') === lv)
    if (!lvl) continue
    const fmt = wval(child(lvl, 'numFmt')) ?? 'decimal', text = wval(child(lvl, 'lvlText')) ?? ''
    const isQ = /^\s*(?:câu|question|bài)\s*%\d/i.test(text) && fmt === 'decimal'
    const isO = /^\s*%\d\s*[.)]\s*$/.test(text) && (fmt === 'upperLetter' || (fmt === 'lowerLetter' && text.includes(')')))
    if (!isQ && !isO) continue
    const key = id + ':' + lv, start = +(wval(child(lvl, 'start')) ?? 1), n = (count.get(key) ?? start - 1) + 1
    count.set(key, n)
    const s = isQ ? String(n) : String.fromCharCode((fmt === 'upperLetter' ? 65 : 97) + ((n - 1) % 4))
    np.remove()
    const r = mk(doc, 'r'), src = child(lvl, 'rPr') ?? child(pPr, 'rPr')
    if (src) r.appendChild(doc.importNode(src, true))
    const t = mk(doc, 't'); t.textContent = text.replace(/%\d/, s).trimEnd() + ' '; t.setAttribute('xml:space', 'preserve'); r.appendChild(t)
    p.insertBefore(r, pPr.nextSibling)
  }
}

/* ---------- chữ trong đoạn ---------- */
export const atoms = (p: Element) => kids(p).filter(k => k.localName !== 'pPr')
export function atomText(a: Element): string {
  if (a.localName !== 'r') return a.localName === 'hyperlink' ? kids(a).map(atomText).join('') : '\uFFFC'
  const c = kids(a).find(k => k.localName !== 'rPr')
  if (!c) return ''
  switch (c.localName) {
    case 't': return c.textContent ?? ''
    case 'tab': case 'ptab': return '\t'
    case 'br': case 'cr': return '\n'
    case 'noBreakHyphen': return '-'
    case 'drawing': case 'object': case 'pict': case 'AlternateContent': case 'sym': return '\uFFFC'
    default: return ''
  }
}
export const paraText = (p: Element) => atoms(p).map(atomText).join('')
const splitAt = (p: Element, pos: number) => {
  let o = 0
  for (const a of atoms(p)) {
    const t = atomText(a)
    if (pos > o && pos < o + t.length && a.localName === 'r') {
      const b = a.cloneNode(true) as Element, k = pos - o
      const ta = child(a, 't')!, tb = child(b, 't')!
      ta.textContent = t.slice(0, k); tb.textContent = t.slice(k)
      ta.setAttribute('xml:space', 'preserve'); tb.setAttribute('xml:space', 'preserve')
      p.insertBefore(b, a.nextSibling); return
    }
    o += t.length
  }
}
const range = (p: Element, s: number, e: number) => {
  splitAt(p, s); splitAt(p, e)
  let o = 0; const out: Element[] = []
  for (const a of atoms(p)) { const n = atomText(a).length; if (o >= s && o + n <= e && (n || (o > s && o < e))) out.push(a); o += n }
  return out
}
const parasIn = (b: Element): Element[] => b.localName === 'p' ? [b] : Array.from(b.getElementsByTagNameNS(W, 'p')).filter(p => !inBox(p, b))
const inBox = (p: Element, top: Element) => { for (let e = p.parentNode as Element; e && e !== top; e = e.parentNode as Element) if (e.localName === 'txbxContent') return true; return false }

/* ---------- định dạng dùng để đánh dấu đáp án ---------- */
const rp = (a: Element, n: string) => a.localName === 'r' ? child(child(a, 'rPr'), n) : undefined
const feats = {
  u: (a: Element) => { const v = rp(a, 'u'); return v && wval(v) !== 'none' ? 'u' : '' },
  hl: (a: Element) => { const v = rp(a, 'highlight'), s = rp(a, 'shd'), f = s && wval(s, 'fill'); return v && wval(v) !== 'none' ? 'h' : f && !/^(auto|ffffff)$/i.test(f) ? 'h' : '' },
  col: (a: Element) => { const v = wval(rp(a, 'color')) ?? ''; return /^(auto|0{6})?$/i.test(v) ? '' : v.toLowerCase() },
  b: (a: Element) => { const v = rp(a, 'b'); return v && !/^(0|false)$/.test(wval(v) ?? '') ? 'b' : '' },
}
const PROP = { u: ['u'], hl: ['highlight', 'shd'], col: ['color'], b: ['b', 'bCs'] } as const

interface Mark { para: Element; s: number; e: number; star: boolean }
/** Tìm chuỗi nhãn liên tiếp A. B. C. D. (hoặc a) b) c) d)). */
function findLabels(paras: Element[], lower: boolean, skip: number): Mark[] {
  const base = lower ? 97 : 65, texts = paras.map(paraText)
  const at = (letter: number, pi: number, from: number, loose: boolean): Mark | null => {
    const ch = String.fromCharCode(base + letter)
    const re = new RegExp(`(^|[\\s\\uFFFC])([*#]?)\\s?(${ch})\\s*${lower ? '[).]' : '[.):]'}`, 'g')
    for (let i = pi; i < paras.length; i++) {
      re.lastIndex = i === pi ? from : 0
      let m: RegExpExecArray | null
      while ((m = re.exec(texts[i]))) {
        const s = m.index + m[1].length, before = texts[i].slice(i === 0 ? skip : 0, s)
        const strong = !before.trim() || /\t\s*$|\s{2,}$|\n\s*$/.test(before) || !!m[2]
        const okLower = !lower || !before.trim() || /[\t\n]\s*$/.test(before)
        if (okLower && (strong || loose || marked(paras[i], s + m[2].length))) return { para: paras[i], s, e: m.index + m[0].length, star: !!m[2] }
        re.lastIndex = m.index + 1
      }
      from = 0
    }
    return null
  }
  const marked = (p: Element, pos: number) => { let o = 0; for (const a of atoms(p)) { const n = atomText(a).length; if (pos < o + n) return !!(feats.b(a) || feats.u(a) || feats.col(a)); o += n } return false }
  let best: Mark[] = []
  for (const loose of [false, true]) {
    let pi = 0, from = Math.max(0, skip - 1)
    for (let guard = 0; guard < 12; guard++) {
      const a = at(0, pi, from, loose); if (!a) break
      const seq = [a]
      for (let l = 1; l < 6; l++) { const p = seq[l - 1], n = at(l, paras.indexOf(p.para), p.e - 1, loose); if (!n) break; seq.push(n) }
      if (seq.length >= best.length) best = seq
      pi = paras.indexOf(a.para); from = a.e
    }
    if (best.length >= 4) break
  }
  return best
}

const ws = /^[\s]*$/
function buildSlots(q: Question, marks: Mark[], paras: Element[]) {
  // cắt từ cuối về đầu để vị trí phía trước không đổi
  const res: Slot[] = new Array(marks.length)
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i], nx = marks[i + 1], len = paraText(m.para).length
    const end = nx && nx.para === m.para ? nx.s : len
    const label = range(m.para, m.s, m.e)
    let content = range(m.para, m.e, end)
    let sep = ''; while (content.length && ws.test(atomText(content[0])) && !sep.includes('\uFFFC')) { sep += atomText(content[0]); label.push(content[0]); content = content.slice(1) }
    if (content.length) { const t = atomText(content[0]), k = t.length - t.trimStart().length; if (k) { const g = mk(m.para.ownerDocument!, 'r'), tt = mk(m.para.ownerDocument!, 't'); tt.textContent = ' '; tt.setAttribute('xml:space', 'preserve'); g.appendChild(tt); m.para.insertBefore(g, content[0]); label.push(g); child(content[0], 't')!.textContent = t.trimStart() } }
    while (content.length && ws.test(atomText(content[content.length - 1]))) content = content.slice(0, -1)
    if (content.length) { const l = content[content.length - 1], t = atomText(l), tr = t.trimEnd(); if (tr.length < t.length && child(l, 't') && l.localName === 'r') { const keep = l.cloneNode(true) as Element; child(keep, 't')!.textContent = t.slice(tr.length); child(keep, 't')!.setAttribute('xml:space', 'preserve'); child(l, 't')!.textContent = tr; m.para.insertBefore(keep, l.nextSibling) } }
    const lastEl = content.length ? content[content.length - 1] : label[label.length - 1]
    // các đoạn nằm giữa hai đáp án thuộc về đáp án phía trên
    const extra: Element[] = []
    if (nx && nx.para !== m.para && nx.para.parentNode === m.para.parentNode)
      for (let e = m.para.nextSibling; e && e !== nx.para; e = e.nextSibling) if (e.nodeType === 1) extra.push(e as Element)
    res[i] = { label, content, extra, para: m.para, after: (lastEl.nextSibling as Element) ?? null }
  }
  void paras
  q.slots = res
}

function readMarks(q: Question, marks: Mark[]) {
  const letter = (s: Slot) => s.label.find(a => /[A-Fa-f]/.test(atomText(a))) ?? s.label[0]
  const n = q.slots.length, hit: Record<string, number[]> = { star: marks.map((m, i) => m.star ? i : -1).filter(i => i >= 0) }
  for (const k of ['u', 'hl', 'col', 'b'] as const) {
    const v = q.slots.map(s => feats[k](letter(s)))
    const cnt = (x: string) => v.filter(y => y === x).length
    // nhãn nào cũng tô giống nhau thì đó là trang trí, không phải đánh dấu
    if (new Set(v).size > 1) {
      const common = [...new Set(v)].sort((a, b) => cnt(b) - cnt(a))[0]
      hit[k] = v.map((x, i) => (k === 'col' && q.type === 'mc' ? x !== common : !!x) ? i : -1).filter(i => i >= 0)
    } else hit[k] = q.type === 'tf' && k === 'u' && v[0] ? v.map((_, i) => i) : []
  }
  let used = ''
  if (q.type === 'mc') {
    for (const k of ['star', 'u', 'hl', 'col', 'b']) if (hit[k].length === 1) { used = k; q.answer = String.fromCharCode(65 + hit[k][0]); break }
    if (!used && ['star', 'u', 'hl', 'col'].some(k => hit[k].length > 1)) q.warn.push('manyAnswers')
  } else {
    for (const k of ['star', 'u', 'hl', 'col', 'b']) if (hit[k].length) { used = k; q.answer = Array.from({ length: n }, (_, i) => hit[k].includes(i) ? 'Đ' : 'S').join(''); break }
  }
  // xoá dấu đáp án để đề in ra không lộ
  for (const k of ['u', 'hl', 'col'] as const) if (hit[k].length) q.slots.forEach((s, i) => {
    s.label.forEach(a => PROP[k].forEach(p => rp(a, p)?.remove()))
    if (hit[k].includes(i) && s.content.length && s.content.filter(a => a.localName === 'r' && atomText(a).trim()).every(a => feats[k](a))) s.content.forEach(a => PROP[k].forEach(p => rp(a, p)?.remove()))
  })
  if (used === 'b') { const other = q.slots.findIndex((_, i) => !hit.b.includes(i)); if (other >= 0) q.slots.forEach(s => { s.label.forEach(a => PROP.b.forEach(p => rp(a, p)?.remove())); if (hit.b.includes(q.slots.indexOf(s))) s.content.forEach(a => PROP.b.forEach(p => rp(a, p)?.remove())) }) }
  q.slots.forEach(s => s.label.forEach(a => { const t = child(a, 't'); if (t && /[*#]/.test(t.textContent!)) t.textContent = t.textContent!.replace(/[*#]\s?/, '') }))
}

export const cleanNum = (s: string) => s.replace(/[−–—]/g, '-').replace(/\s/g, '').replace('.', ',').replace(/^\+/, '')
const NUM_RE = /^-?\d+(?:,\d+)?$/

/** Đọc cấu trúc đề. Hàm chạy tất định: cùng XML cho cùng kết quả, nên mỗi mã đề chỉ cần đọc lại bản sao. */
export function parseExam(src: Source): Parsed {
  const doc = parseXml(src.xml); normalise(doc, src.numbering, src.embeddings)
  const body = child(doc.documentElement, 'body')!
  const out: Parsed = { doc, body, segs: [], questions: [], head: [], drop: [] }
  let part = 0, seg: Segment = { mode: 3, questions: [] }, cur: Question | null = null, ended = false, mode = 3
  let left = 0 // số câu còn lại của cụm dùng chung ngữ liệu
  const pushSeg = (m: number) => { if (seg.questions.length) out.segs.push(seg); seg = { mode: m, questions: [] } }
  const blocks = kids(body).filter(k => k.localName !== 'sectPr')
  for (const b of blocks) {
    const text = isW(b, 'p') ? paraText(b) : ''
    let m: RegExpExecArray | null
    if (!ended && isW(b, 'p')) {
      if ((m = GROUP_RE.exec(text)) && text.replace(GROUP_RE, '').trim() === '') { mode = m[1] ? +m[1] : 3; pushSeg(mode); cur = null; left = 0; out.drop.push(b); continue }
      if ((m = PART_RE.exec(text))) { part = ({ I: 1, II: 2, III: 3, IV: 4 } as Record<string, number>)[m[1].toUpperCase()] ?? +m[1]; if (seg.questions.length) { mode = 3; pushSeg(3) } cur = null; left = 0; continue }
      if (out.questions.length && END_RE.test(text)) { ended = true; cur = null; continue }
      if ((m = Q_RE.exec(text))) {
        if (left === 0 && seg.questions.length && (seg as any).shared) pushSeg(mode)
        cur = { id: '', type: 'mc', idx: 0, num: m[1], blocks: [b], label: [], slots: [], answer: '', autoLock: false, seg: 0, warn: [], drop: [] }
        ;(cur as any).part = part; (cur as any).skip = m[0].length
        seg.questions.push(cur); out.questions.push(cur)
        if (left > 0) left--
        continue
      }
      // "Dùng thông tin sau cho câu 3 và câu 4": giữ cụm đứng yên, chỉ trộn bên trong
      if (cur && (m = SHARED_RE.exec(text)) && +m[1] === +cur.num + 1 && +m[2] > +m[1] && /thông tin|dữ kiện|đoạn|dùng|dựa|sau đây|read|following|mark/i.test(text)) {
        pushSeg(mode); (seg as any).shared = true; left = +m[2] - +m[1] + 1; cur = null; continue
      }
    }
    if (ended) continue
    if (cur) cur.blocks.push(b); else if (!out.questions.length) out.head.push(b)
  }
  pushSeg(3)
  const counts = { mc: 0, tf: 0, sa: 0, essay: 0 }
  out.segs.forEach((s, si) => s.questions.forEach(q => {
    q.seg = si; readQuestion(q, (q as any).part, (q as any).skip)
    q.idx = counts[q.type]++; q.id = `${{ mc: 1, tf: 2, sa: 3, essay: 4 }[q.type]}-${q.idx}`
  }))
  return out
}

function readQuestion(q: Question, part: number, skip: number) {
  let solution = false
  for (const b of q.blocks.slice(1)) { if (isW(b, 'p') && SOL_RE.test(paraText(b))) solution = true; if (solution) q.drop.push(b) }
  const live = q.blocks.filter(b => !q.drop.includes(b))
  let paras = live.flatMap(parasIn)
  // dòng "Đáp án: …" ở cuối câu
  let line = ''
  for (const p of paras.slice(1).reverse()) { const m = ANS_RE.exec(paraText(p)); if (m && p.parentNode === q.blocks[0].parentNode) { line = m[1].replace(/\.$/, ''); q.drop.push(p); break } }
  paras = paras.filter(p => !q.drop.includes(p))
  const mc = part === 2 || part === 3 || part === 4 ? [] : findLabels(paras, false, skip)
  const tf = mc.length >= 2 || part === 3 || part === 4 ? [] : findLabels(paras, true, 0)
  if (part === 1 || (!part && mc.length >= 2)) q.type = 'mc'
  else if (part === 2 || (!part && tf.length === 4)) q.type = 'tf'
  else if (part === 4) q.type = 'essay'
  else if (part === 3) q.type = 'sa'
  else q.type = line || findShort(paras) ? 'sa' : 'essay'
  const marks = q.type === 'mc' ? mc : q.type === 'tf' ? (tf.length ? tf : findLabels(paras, true, 0)) : []
  if (marks.length) { buildSlots(q, marks, paras); readMarks(q, marks) }
  if (q.type === 'mc') {
    if (marks.length !== 4) q.warn.push('fewOptions')
    const l = /^[*]?([A-F])\b/i.exec(line.trim()); if (!q.answer && l) { q.answer = l[1].toUpperCase(); q.warn = q.warn.filter(w => w !== 'manyAnswers') }
    if (!q.answer && !q.warn.includes('manyAnswers')) q.warn.push('noAnswer')
    q.autoLock = marks.length !== 4 || q.slots.some(s => LOCK_RE.test(slotText(s)))
  } else if (q.type === 'tf') {
    if (marks.length !== 4) { q.warn.push('fewOptions'); q.autoLock = true }
    const l = line.toUpperCase().replace(/D/g, 'Đ').replace(/T/g, 'Đ').replace(/F/g, 'S').match(/[ĐS]/g)
    if (!q.answer && l?.length === 4) q.answer = l.join('')
    if (!q.answer) { q.answer = 'SSSS'; q.warn.push('allFalse') }
  } else if (q.type === 'sa') {
    const f = findShort(paras)
    if (f) { q.answer = f.text; q.drop.push(f.para) } else if (line) q.answer = line
    q.answer = cleanNum(q.answer)
    if (!q.answer) q.warn.push('noAnswer')
    else if (!NUM_RE.test(q.answer)) q.warn.push('badNumber')
    else if (q.answer.length > 4) q.warn.push('longAnswer')
  }
  q.label = labelDigits(q.blocks[0])
}
function findShort(paras: Element[]) {
  for (const p of paras.slice(1).reverse()) { const m = /^\s*[*]?A\s*[.):]\s*(\S.*?)\s*$/.exec(paraText(p)); if (m && m[1].length < 20) return { para: p, text: m[1].replace(/\.$/, '') } }
  return null
}
/** Các mẩu chỉ chứa chữ số của nhãn "Câu 12." để đánh số lại. */
function labelDigits(p: Element) { const m = /^(\D*?)(\d+)/.exec(paraText(p))!; return range(p, m[1].length, m[1].length + m[2].length) }
export const slotText = (s: Slot) => s.content.map(atomText).join('')
