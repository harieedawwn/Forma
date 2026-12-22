/** Chuyển đổi giữa đề Word (.docx) và Kho câu hỏi cá nhân, hỗ trợ công thức OMML và ảnh nhúng. */
import JSZip from 'jszip'
import type { BankGrade, BankMedia, BankQuestion, BankType } from './types'
import { atoms, atomText, cleanNum, openDocx, paraText, parseExam, type Question, type Source } from './docx'
import { blocks as renderBlocks } from './html'
import { convertMathInDoc, M } from './math'
import { wmfToSvg } from './wmf'
import { rng, shuffled, uid } from './rng'
import type { ExamPreset } from './presets'
import { child, esc, isW, kids, mk, parseXml, W, xmlString } from './xml'

export const BANK_GRADES = ['10', '11', '12'] as const
export const KHTN_SUBJECTS = ['Toán', 'Vật lí', 'Hóa học', 'Sinh học'] as const

const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_XMLNS = 'http://www.w3.org/2000/xmlns/'
const STD_NS: Record<string, string> = {
  w: W,
  m: M,
  r: NS_R,
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  v: 'urn:schemas-microsoft-com:vml',
  o: 'urn:schemas-microsoft-com:office:office',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
}
const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  wmf: 'image/x-wmf',
  emf: 'image/x-emf',
}
const Q_HEAD_RE = /^\s*(?:C(?:â|a\u0302)u|Question|B(?:à|a\u0300)i)\s*\d+\s*[.:)]?\s*/i
const Q_NUM_RE = /^(\s*(?:C(?:â|a\u0302)u|Question|B(?:à|a\u0300)i)\s*)(\d+)/i

export interface BankMeta {
  grade?: BankGrade
  subject: string
  chapter: string
  lesson: string
}

export interface ManualQuestionInput extends BankMeta {
  type: BankType
  stem: string
  options?: [string, string, string, string]
  answer: string
}

const b64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192))
  return btoa(s)
}

function collectNamespaces(el: Element): Record<string, string> {
  const ns: Record<string, string> = { ...STD_NS }
  for (const attr of Array.from(el.attributes)) {
    if (attr.name.startsWith('xmlns:')) ns[attr.name.slice(6)] = attr.value
  }
  return ns
}

function applyNamespaces(el: Element, ns: Record<string, string>) {
  for (const [k, v] of Object.entries(ns)) {
    if (!el.getAttribute(`xmlns:${k}`)) el.setAttributeNS(NS_XMLNS, `xmlns:${k}`, v)
  }
}

async function readSourceImages(src: Source): Promise<Map<string, BankMedia>> {
  const out = new Map<string, BankMedia>()
  const relFile = src.zip.file('word/_rels/document.xml.rels')
  if (!relFile) return out
  try {
    const rels = Array.from(parseXml(await relFile.async('string')).getElementsByTagNameNS('*', 'Relationship'))
    for (const r of rels) {
      const type = r.getAttribute('Type') ?? ''
      const target = r.getAttribute('Target') ?? ''
      const id = r.getAttribute('Id') ?? ''
      if (!id || !/\/image$/i.test(type)) continue
      const path = target.startsWith('/') ? target.slice(1) : 'word/' + target.replace(/^\.\//, '')
      const bin = src.zip.file(path)
      if (!bin) continue
      const ext = (target.split('.').pop() ?? 'png').toLowerCase()
      out.set(id, { ext, data: await bin.async('uint8array') })
    }
  } catch { /* bỏ qua nếu rels lỗi */ }
  return out
}

function remapMediaRefs(root: Element, mapRef: (oldId: string) => string | null) {
  for (const blip of Array.from(root.getElementsByTagNameNS('*', 'blip'))) {
    const old = blip.getAttributeNS(NS_R, 'embed') ?? blip.getAttribute('r:embed')
    if (!old) continue
    const next = mapRef(old)
    if (next) blip.setAttributeNS(NS_R, 'r:embed', next)
  }
  for (const vml of Array.from(root.getElementsByTagNameNS('*', 'imagedata'))) {
    const old = vml.getAttributeNS(NS_R, 'id') ?? vml.getAttribute('r:id')
    if (!old) continue
    const next = mapRef(old)
    if (next) vml.setAttributeNS(NS_R, 'r:id', next)
  }
}

function extractSearchText(els: Element[]): string {
  const parts: string[] = []
  for (const b of els) {
    const walk = (n: Node) => {
      if (n.nodeType !== 1) return
      const el = n as Element
      if ((el.namespaceURI === W && el.localName === 't') || (el.namespaceURI === M && el.localName === 't')) {
        if (el.textContent) parts.push(el.textContent)
        return
      }
      if (el.namespaceURI === W && (el.localName === 'tab' || el.localName === 'br' || el.localName === 'cr')) {
        parts.push(' ')
        return
      }
      for (const c of Array.from(el.childNodes)) walk(c)
      if (el.namespaceURI === W && (el.localName === 'p' || el.localName === 'tc')) parts.push(' ')
    }
    walk(b)
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

/** Xoá nhãn đầu dòng "Câu 12." trên bản sao dùng để xem trước trong kho. */
function stripLeadingQuestionLabel(para: Element) {
  const txt = paraText(para)
  const m = Q_HEAD_RE.exec(txt)
  if (!m) return
  let cut = m[0].length
  for (const a of atoms(para)) {
    if (cut <= 0) break
    const t = atomText(a)
    if (!t.length) continue
    if (t.length <= cut) {
      cut -= t.length
      a.remove()
    } else if (a.localName === 'r') {
      const te = child(a, 't')
      if (te) {
        te.textContent = t.slice(cut)
        te.setAttribute('xml:space', 'preserve')
      }
      cut = 0
    } else {
      break
    }
  }
}

function buildPreviewHtml(liveBlocks: Element[], mediaKeys: string[]): string {
  const clones = liveBlocks.map(b => b.cloneNode(true) as Element)
  if (clones.length && isW(clones[0], 'p')) stripLeadingQuestionLabel(clones[0])
  const imgMap = new Map<string, string>()
  for (const k of mediaKeys) imgMap.set(k, `forma-media://${k}`)
  return renderBlocks(clones, imgMap)
}

/** Đổi placeholder forma-media:// trong previewHtml thành data URL để hiển thị trên thẻ kho. */
export function resolvePreviewHtml(q: BankQuestion): string {
  if (!q.media || !q.previewHtml.includes('forma-media://')) return q.previewHtml
  return q.previewHtml.replace(/forma-media:\/\/([a-zA-Z0-9_-]+)/g, (_, key: string) => {
    const m = q.media?.[key]
    if (!m) return ''
    if (m.ext === 'wmf') {
      const svg = wmfToSvg(m.data)
      if (svg) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
      return ''
    }
    const mime = MIME[m.ext]
    if (!mime) return ''
    return `data:${mime};base64,${b64(m.data)}`
  })
}

function serializeBlocks(blocks: Element[], ns: Record<string, string>): string {
  const doc = parseXml(`<w:body xmlns:w="${W}"/>`)
  applyNamespaces(doc.documentElement, ns)
  for (const b of blocks) doc.documentElement.appendChild(doc.importNode(b, true))
  return new XMLSerializer().serializeToString(doc.documentElement)
}

/** Đọc file Word (.docx) thành danh sách câu hỏi kho (bỏ tự luận, giữ OMML và ảnh nhúng). */
export async function extractBankFromDocx(
  input: File | ArrayBuffer | Uint8Array,
  meta: BankMeta,
): Promise<BankQuestion[]> {
  let buf: ArrayBuffer | Uint8Array
  if ('arrayBuffer' in input) {
    if (/\.doc$/i.test(input.name)) throw new Error('oldDoc')
    buf = await input.arrayBuffer()
  } else {
    buf = input
  }
  const src = await openDocx(buf)
  const parsed = parseExam(src)
  const images = await readSourceImages(src)
  const ns = collectNamespaces(parsed.doc.documentElement)
  const now = Date.now()
  const subject = meta.subject.trim()
  const chapter = meta.chapter.trim()
  const lesson = meta.lesson.trim()

  const out: BankQuestion[] = []
  let seq = 0
  for (const q of parsed.questions) {
    if (q.type === 'essay') continue
    const live = q.blocks.filter(b => !q.drop.includes(b))
    if (!live.length) continue

    const wrapDoc = parseXml(`<w:body xmlns:w="${W}"/>`)
    applyNamespaces(wrapDoc.documentElement, ns)
    const cloned = live.map(b => {
      const c = wrapDoc.importNode(b, true) as Element
      wrapDoc.documentElement.appendChild(c)
      return c
    })

    const localMap = new Map<string, string>()
    const media: Record<string, BankMedia> = {}
    remapMediaRefs(wrapDoc.documentElement, oldId => {
      const existing = localMap.get(oldId)
      if (existing) return existing
      const bin = images.get(oldId)
      if (!bin) return null
      const key = `m${localMap.size + 1}`
      localMap.set(oldId, key)
      media[key] = bin
      return key
    })

    const mediaKeys = Object.keys(media)
    const blocksXml = new XMLSerializer().serializeToString(wrapDoc.documentElement)
    const previewHtml = buildPreviewHtml(cloned, mediaKeys)
    const searchText = extractSearchText(cloned)

    out.push({
      id: uid(),
      type: q.type,
      grade: meta.grade ?? '',
      subject,
      chapter,
      lesson,
      answer: q.answer,
      blocksXml,
      ...(mediaKeys.length ? { media } : {}),
      previewHtml,
      searchText,
      createdAt: now - seq++,
    })
  }
  return out
}

/** Đánh lại số "Câu N." ở đoạn đầu câu hỏi trong đề ghép từ kho. */
function renumberQuestion(firstBlock: Element, num: number) {
  if (!isW(firstBlock, 'p')) return
  const doc = firstBlock.ownerDocument!
  const txt = paraText(firstBlock)
  const m = Q_NUM_RE.exec(txt)
  if (m) {
    const start = m[1].length
    const end = start + m[2].length
    let off = 0
    let written = false
    for (const a of atoms(firstBlock)) {
      const t = atomText(a)
      const len = t.length
      if (off + len > start && off < end && a.localName === 'r') {
        const te = child(a, 't')
        if (te) {
          const from = Math.max(0, start - off)
          const to = Math.min(len, end - off)
          te.textContent = t.slice(0, from) + (written ? '' : String(num)) + t.slice(to)
          te.setAttribute('xml:space', 'preserve')
          written = true
        }
      }
      off += len
    }
    if (written) return
  }
  const r = mk(doc, 'r')
  const pr = mk(doc, 'rPr')
  pr.appendChild(mk(doc, 'b'))
  r.appendChild(pr)
  const te = mk(doc, 't')
  te.textContent = `Câu ${num}. `
  te.setAttribute('xml:space', 'preserve')
  r.appendChild(te)
  const pPr = child(firstBlock, 'pPr')
  firstBlock.insertBefore(r, pPr ? pPr.nextSibling : firstBlock.firstChild)
}

function makeHeadingPara(doc: Document, boldPrefix: string, rest: string): Element {
  const p = mk(doc, 'p')
  const pPr = mk(doc, 'pPr')
  pPr.appendChild(mk(doc, 'spacing', { before: '120', after: '60' }))
  p.appendChild(pPr)
  const r1 = mk(doc, 'r')
  const rPr = mk(doc, 'rPr')
  rPr.appendChild(mk(doc, 'b'))
  r1.appendChild(rPr)
  const t1 = mk(doc, 't')
  t1.textContent = boldPrefix
  t1.setAttribute('xml:space', 'preserve')
  r1.appendChild(t1)
  p.appendChild(r1)
  if (rest) {
    const r2 = mk(doc, 'r')
    const t2 = mk(doc, 't')
    t2.textContent = rest
    t2.setAttribute('xml:space', 'preserve')
    r2.appendChild(t2)
    p.appendChild(r2)
  }
  return p
}

function makeAnswerPara(doc: Document, answer: string): Element {
  const p = mk(doc, 'p')
  const r1 = mk(doc, 'r')
  const pr = mk(doc, 'rPr')
  pr.appendChild(mk(doc, 'b'))
  r1.appendChild(pr)
  const t1 = mk(doc, 't')
  t1.textContent = 'Đáp án: '
  t1.setAttribute('xml:space', 'preserve')
  r1.appendChild(t1)
  p.appendChild(r1)
  const r2 = mk(doc, 'r')
  const t2 = mk(doc, 't')
  t2.textContent = answer
  t2.setAttribute('xml:space', 'preserve')
  r2.appendChild(t2)
  p.appendChild(r2)
  return p
}

function underlineRuns(doc: Document, runs: Element[]) {
  for (const r of runs) {
    if (r.localName !== 'r') continue
    let pr = child(r, 'rPr')
    if (!pr) {
      pr = mk(doc, 'rPr')
      r.insertBefore(pr, r.firstChild)
    }
    child(pr, 'u')?.remove()
    pr.appendChild(mk(doc, 'u', { val: 'single' }))
  }
}

function clearUnderlineRuns(runs: Element[]) {
  for (const r of runs) {
    if (r.localName !== 'r') continue
    child(child(r, 'rPr'), 'u')?.remove()
  }
}

/** Ghép danh sách câu hỏi từ kho thành file Word (.docx) chuẩn 3 phần, sẵn sàng trộn và chấm trong Forma. */
export async function assembleDocxFromBank(
  questions: BankQuestion[],
  info: { name: string; subject: string; minutes: number },
): Promise<Uint8Array> {
  void info
  const mc = questions.filter(q => q.type === 'mc')
  const tf = questions.filter(q => q.type === 'tf')
  const sa = questions.filter(q => q.type === 'sa')

  const doc = parseXml(`<w:document xmlns:w="${W}" xmlns:m="${M}" xmlns:r="${NS_R}"><w:body/></w:document>`)
  applyNamespaces(doc.documentElement, STD_NS)
  const body = child(doc.documentElement, 'body')!

  const mediaEntries: { rId: string; target: string; ext: string; data: Uint8Array }[] = []
  const ordered: BankQuestion[] = []

  const appendPart = (list: BankQuestion[], heading: [string, string]) => {
    if (!list.length) return
    body.appendChild(makeHeadingPara(doc, heading[0], heading[1]))
    list.forEach((q, idx) => {
      const frag = parseXml(q.blocksXml)
      applyNamespaces(doc.documentElement, collectNamespaces(frag.documentElement))
      const imported = kids(frag.documentElement).map(el => doc.importNode(el, true) as Element)
      if (!imported.length) return

      renumberQuestion(imported[0], idx + 1)

      if (q.media) {
        const localToGlobal = new Map<string, string>()
        for (const el of imported) {
          remapMediaRefs(el, localKey => {
            const mapped = localToGlobal.get(localKey)
            if (mapped) return mapped
            const m = q.media?.[localKey]
            if (!m) return null
            const n = mediaEntries.length + 1
            const rId = `rIdImg${n}`
            const ext = m.ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png'
            const target = `media/image${n}.${ext}`
            localToGlobal.set(localKey, rId)
            mediaEntries.push({ rId, target, ext, data: m.data })
            return rId
          })
        }
      }

      for (const el of imported) body.appendChild(el)
      ordered.push(q)
    })
  }

  appendPart(mc, ['PHẦN I. ', `Thí sinh trả lời từ câu 1 đến câu ${mc.length}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.`])
  appendPart(tf, ['PHẦN II. ', `Thí sinh trả lời từ câu 1 đến câu ${tf.length}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.`])
  appendPart(sa, ['PHẦN III. ', `Thí sinh trả lời từ câu 1 đến câu ${sa.length}.`])

  body.appendChild(makeHeadingPara(doc, '--- HẾT ---', ''))
  const sect = parseXml(`<w:sectPr xmlns:w="${W}"><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="1134" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>`)
  body.appendChild(doc.importNode(sect.documentElement, true))

  // Áp dụng đánh dấu đáp án chuẩn để parseExam() đọc lại chính xác tuyệt đối không cảnh báo
  const parsed = parseExam({ zip: new JSZip(), xml: xmlString(doc) })
  const applyAnswer = (pq: Question, bq: BankQuestion) => {
    const ans = bq.answer.trim()
    if (!ans) return
    if (bq.type === 'mc' && /^[A-F]$/i.test(ans) && pq.slots.length >= 2) {
      const idx = 'ABCDEF'.indexOf(ans.toUpperCase())
      if (idx >= 0 && idx < pq.slots.length) {
        pq.slots.forEach(s => clearUnderlineRuns(s.label))
        underlineRuns(parsed.doc, pq.slots[idx].label)
        return
      }
    }
    if (bq.type === 'tf' && ans.length === 4 && ans.includes('Đ') && pq.slots.length === 4) {
      pq.slots.forEach(s => clearUnderlineRuns(s.label))
      for (let i = 0; i < 4; i++) {
        if (ans[i] === 'Đ') underlineRuns(parsed.doc, pq.slots[i].label)
      }
      return
    }
    const lastBlock = pq.blocks[pq.blocks.length - 1]
    if (lastBlock?.parentNode) {
      lastBlock.parentNode.insertBefore(makeAnswerPara(parsed.doc, ans), lastBlock.nextSibling)
    }
  }
  if (parsed.questions.length === ordered.length) {
    for (let i = 0; i < ordered.length; i++) applyAnswer(parsed.questions[i], ordered[i])
  }

  const z = new JSZip()
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const S = 'http://schemas.openxmlformats.org'
  const extDefaults = [...new Set(mediaEntries.map(m => m.ext))]
    .map(ext => `<Default Extension="${esc(ext)}" ContentType="${esc(MIME[ext] ?? 'application/octet-stream')}"/>`)
    .join('')
  z.file(
    '[Content_Types].xml',
    `${H}<Types xmlns="${S}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${extDefaults}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  )
  z.file(
    '_rels/.rels',
    `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${S}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  )
  const mediaRels = mediaEntries
    .map(m => `<Relationship Id="${esc(m.rId)}" Type="${NS_R}/image" Target="${esc(m.target)}"/>`)
    .join('')
  z.file(
    'word/_rels/document.xml.rels',
    `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/styles" Target="styles.xml"/>${mediaRels}</Relationships>`,
  )
  z.file(
    'word/styles.xml',
    `${H}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
  )
  for (const m of mediaEntries) z.file(`word/${m.target}`, m.data)
  z.file('word/document.xml', xmlString(parsed.doc))
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

/** Tạo một câu hỏi thủ công (hỗ trợ công thức LaTeX $...$ chuyển tự động sang OMML). */
export function createManualBankQuestion(input: ManualQuestionInput): BankQuestion {
  const doc = parseXml(`<w:document xmlns:w="${W}" xmlns:m="${M}"><w:body/></w:document>`)
  const body = child(doc.documentElement, 'body')!
  const addPara = (prefix: string | null, text: string) => {
    const p = mk(doc, 'p')
    const pPr = mk(doc, 'pPr')
    pPr.appendChild(mk(doc, 'spacing', { before: '40', after: '40' }))
    p.appendChild(pPr)
    if (prefix) {
      const r = mk(doc, 'r')
      const pr = mk(doc, 'rPr')
      pr.appendChild(mk(doc, 'b'))
      r.appendChild(pr)
      const te = mk(doc, 't')
      te.textContent = prefix
      te.setAttribute('xml:space', 'preserve')
      r.appendChild(te)
      p.appendChild(r)
    }
    const r = mk(doc, 'r')
    const te = mk(doc, 't')
    te.textContent = text
    te.setAttribute('xml:space', 'preserve')
    r.appendChild(te)
    p.appendChild(r)
    body.appendChild(p)
  }

  const lines = input.stem.trim().split(/\r?\n/)
  lines.forEach((line, i) => addPara(i === 0 ? 'Câu 1. ' : null, line))

  if (input.type === 'mc') {
    const opts = input.options ?? ['', '', '', '']
    opts.forEach((opt, i) => addPara(`${'ABCD'[i]}. `, opt.trim()))
  } else if (input.type === 'tf') {
    const opts = input.options ?? ['', '', '', '']
    opts.forEach((opt, i) => addPara(`${'abcd'[i]}) `, opt.trim()))
  }

  convertMathInDoc(doc)
  const blockList = kids(body)
  const ns = collectNamespaces(doc.documentElement)
  const blocksXml = serializeBlocks(blockList, ns)
  const previewHtml = buildPreviewHtml(blockList, [])
  const searchText = extractSearchText(blockList)

  const answer = normalizeBankAnswer(input.type, input.answer)

  return {
    id: uid(),
    type: input.type,
    grade: input.grade ?? '',
    subject: input.subject.trim(),
    chapter: input.chapter.trim(),
    lesson: input.lesson.trim(),
    answer,
    blocksXml,
    previewHtml,
    searchText,
    createdAt: Date.now(),
  }
}

function normalizeBankAnswer(type: BankType, raw: string): string {
  const answer = raw.trim()
  if (type === 'mc') return answer.toUpperCase().slice(0, 1)
  if (type === 'tf') return answer.toUpperCase().replace(/D/g, 'Đ').replace(/[^ĐS]/g, '').padEnd(4, 'S').slice(0, 4)
  return cleanNum(answer)
}

function blockPlainText(el: Element): string {
  const parts: string[] = []
  const walk = (n: Node) => {
    if (n.nodeType !== 1) return
    const cur = n as Element
    if ((cur.namespaceURI === W && cur.localName === 't') || (cur.namespaceURI === M && cur.localName === 't')) {
      if (cur.textContent) parts.push(cur.textContent)
      return
    }
    if (cur.namespaceURI === W && cur.localName === 'tab') { parts.push('\t'); return }
    if (cur.namespaceURI === W && (cur.localName === 'br' || cur.localName === 'cr')) { parts.push('\n'); return }
    for (const c of Array.from(cur.childNodes)) walk(c)
  }
  walk(el)
  return parts.join('').trim()
}

/** Tách nội dung chữ (đề bài + 4 phương án) từ blocksXml để điền sẵn vào hộp thoại Sửa câu hỏi. */
export function extractEditableBankFields(q: BankQuestion): { stem: string; options: [string, string, string, string] } {
  const options: [string, string, string, string] = ['', '', '', '']
  let rawLines: string[] = []
  try {
    const doc = parseXml(q.blocksXml)
    for (const b of kids(doc.documentElement)) {
      const txt = blockPlainText(b)
      if (!txt) continue
      for (const line of txt.split(/\r?\n/)) {
        const t = line.trim()
        if (t) rawLines.push(t)
      }
    }
  } catch {
    rawLines = q.searchText ? [q.searchText] : []
  }
  if (rawLines.length) rawLines[0] = rawLines[0].replace(Q_HEAD_RE, '').trim()
  rawLines = rawLines.filter(Boolean)

  if (q.type === 'sa') return { stem: rawLines.join('\n'), options }

  const optRe = q.type === 'mc' ? /^([A-D])\s*[.:)]\s*(.*)$/ : /^([a-d])\s*[).:]\s*(.*)$/
  const splitRe = q.type === 'mc' ? /(?:\t|\s{2,})(?=[A-D]\s*[.:)])/ : /(?:\t|\s{2,})(?=[a-d]\s*[).:])/
  const stemLines: string[] = []
  let inOpts = false
  let lastIdx = -1

  for (const line of rawLines) {
    const segs = line.split(splitRe).map(x => x.trim()).filter(Boolean)
    for (const seg of segs) {
      const m = optRe.exec(seg)
      if (m) {
        inOpts = true
        const idx = (q.type === 'mc' ? 'ABCD' : 'abcd').indexOf(m[1])
        if (idx >= 0) {
          options[idx] = m[2].trim()
          lastIdx = idx
        }
      } else if (!inOpts) {
        stemLines.push(seg)
      } else if (lastIdx >= 0) {
        options[lastIdx] = `${options[lastIdx]} ${seg}`.trim()
      }
    }
  }

  return { stem: stemLines.join('\n'), options }
}

/** Cập nhật câu hỏi trong kho: giữ nguyên blocksXml/ảnh gốc khi chỉ sửa phân loại hoặc đáp án. */
export function updateBankQuestion(orig: BankQuestion, input: ManualQuestionInput, contentChanged: boolean): BankQuestion {
  if (!contentChanged && input.type === orig.type) {
    return {
      ...orig,
      grade: input.grade ?? '',
      subject: input.subject.trim(),
      chapter: input.chapter.trim(),
      lesson: input.lesson.trim(),
      answer: normalizeBankAnswer(input.type, input.answer),
    }
  }
  const rebuilt = createManualBankQuestion(input)
  return {
    ...rebuilt,
    id: orig.id,
    createdAt: orig.createdAt,
  }
}

export interface MatrixCounts { mc: number; tf: number; sa: number }
export interface MatrixRowSpec {
  key: string
  chapter: string
  lesson: string
  avail: MatrixCounts
  want: MatrixCounts
}
export interface MatrixValidation {
  total: { mc: number; tf: number; sa: number; all: number }
  overflows: string[]
  presetDiff?: MatrixCounts
  valid: boolean
}

const MATRIX_KEY_SEP = '\u0000'
export const matrixRowKey = (chapter: string, lesson: string) => `${chapter.trim()}${MATRIX_KEY_SEP}${lesson.trim()}`

/** Gom câu hỏi đã lọc thành các dòng Chương → Bài cho Bảng ma trận đề. */
export function buildMatrixRows(items: BankQuestion[], prevWant?: Record<string, MatrixCounts>): MatrixRowSpec[] {
  const map = new Map<string, MatrixRowSpec>()
  for (const q of items) {
    const chapter = q.chapter.trim()
    const lesson = q.lesson.trim()
    const key = matrixRowKey(chapter, lesson)
    let row = map.get(key)
    if (!row) {
      const saved = prevWant?.[key]
      row = {
        key,
        chapter,
        lesson,
        avail: { mc: 0, tf: 0, sa: 0 },
        want: saved ? { mc: saved.mc, tf: saved.tf, sa: saved.sa } : { mc: 0, tf: 0, sa: 0 },
      }
      map.set(key, row)
    }
    row.avail[q.type]++
  }
  const cmp = (a: string, b: string) => {
    if (!a && b) return 1
    if (a && !b) return -1
    return a.localeCompare(b, 'vi', { numeric: true })
  }
  return Array.from(map.values()).sort((a, b) => cmp(a.chapter, b.chapter) || cmp(a.lesson, b.lesson))
}

/** Kiểm tra ma trận đề: phải có ít nhất 1 câu, không vượt kho, và đối chiếu chuẩn đề sẵn nếu chọn. */
export function validateMatrix(rows: MatrixRowSpec[], preset?: ExamPreset): MatrixValidation {
  const total = { mc: 0, tf: 0, sa: 0, all: 0 }
  const overflows: string[] = []
  for (const r of rows) {
    for (const part of ['mc', 'tf', 'sa'] as const) {
      const w = Math.max(0, Math.floor(Number.isFinite(r.want[part]) ? r.want[part] : 0))
      total[part] += w
      if (w > r.avail[part]) overflows.push(`${r.key}:${part}`)
    }
  }
  total.all = total.mc + total.tf + total.sa
  const presetDiff = preset
    ? { mc: total.mc - preset.struct.n1, tf: total.tf - preset.struct.n2, sa: total.sa - preset.struct.n3 }
    : undefined
  return { total, overflows, presetDiff, valid: total.all > 0 && overflows.length === 0 }
}

/** Bốc ngẫu nhiên đúng số lượng câu hỏi theo từng dòng Chương/Bài và từng phần của ma trận. */
export function drawQuestionsFromMatrix(items: BankQuestion[], rows: MatrixRowSpec[], seed = Date.now()): BankQuestion[] {
  const buckets = new Map<string, Record<BankType, BankQuestion[]>>()
  for (const q of items) {
    const key = matrixRowKey(q.chapter, q.lesson)
    let b = buckets.get(key)
    if (!b) { b = { mc: [], tf: [], sa: [] }; buckets.set(key, b) }
    b[q.type].push(q)
  }
  const r = rng(seed)
  const out: BankQuestion[] = []
  for (const part of ['mc', 'tf', 'sa'] as const) {
    for (const row of rows) {
      const want = Math.max(0, Math.floor(row.want[part] || 0))
      if (!want) continue
      const pool = buckets.get(row.key)?.[part] ?? []
      if (!pool.length) continue
      const pick = shuffled(pool, r).slice(0, Math.min(want, pool.length))
      out.push(...pick)
    }
  }
  return out
}
