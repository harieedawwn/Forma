import JSZip from 'jszip'
import { atoms, atomText, paraText, parseExam, type Parsed, type Question, type Slot, type Source } from './docx'
import { M } from './math'
import { keyOf, type Plan } from './shuffle'
import { child, esc, isW, kids, mk, parseXml, W, xmlString } from './xml'

export interface HeaderInfo {
  department?: string
  school: string
  examType?: string
  exam: string
  schoolYear?: string
  subject: string
  minutes: number
  pagesHint?: number
}

const DEFAULT_EXAM_TYPE = 'ĐỀ THI CHÍNH THỨC'
const ANSWER_PROPS = ['color', 'u', 'highlight', 'shd'] as const
const FONT_TNR = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>'

/** Áp thứ tự mới lên một bản vừa đọc. Trả về chính Parsed đó, DOM đã đổi. */
export function applyPlan(p: Parsed, plan: Plan, header?: HeaderInfo): Parsed {
  const nums = p.questions.map(q => q.num)
  for (const q of p.questions) q.drop.forEach(d => d.remove())
  p.drop.forEach(d => d.remove())
  // đáp án
  for (const q of p.questions) {
    const perm = plan.perms[q.id]
    if (!perm || perm.every((v, i) => v === i)) continue
    const s = q.slots, body = s.map(x => x.content), extra = s.map(x => x.extra)
    body.flat().forEach(a => a.remove()); extra.flat().forEach(a => a.remove())
    s.forEach((slot, i) => {
      const nextContent = body[perm[i]], nextExtra = extra[perm[i]]
      let at: Element = slot.label[slot.label.length - 1]
      for (const a of nextContent) { at.parentNode!.insertBefore(a, at.nextSibling); at = a }
      let pa: Element = slot.para
      for (const e of nextExtra) { pa.parentNode!.insertBefore(e, pa.nextSibling); pa = e }
      slot.content = nextContent
      slot.extra = nextExtra
    })
  }
  // câu hỏi: đặt mốc tại từng chỗ rồi dời khối
  const spots = p.questions.map(q => { const m = p.doc.createComment('q'); q.blocks[0].parentNode!.insertBefore(m, q.blocks[0]); return m })
  plan.order.forEach((qi, k) => {
    const q = p.questions[qi]
    for (const b of q.blocks) if (b.parentNode) spots[k].parentNode!.insertBefore(b, spots[k])
    q.label.forEach((a, j) => { child(a, 't')!.textContent = j ? '' : nums[k] })
  })
  spots.forEach(s => s.remove())

  normalizeOptionLabels(p)
  reflowMcOptions(p)
  putCode(p, plan.code, header)
  return p
}

/** Xoá sạch dấu đáp án (màu, gạch chân, tô nền) và ép nhãn A./B./C./D. & a)/b)/c)/d) luôn in đậm màu đen. */
function normalizeOptionLabels(p: Parsed) {
  for (const q of p.questions) {
    if ((q.type !== 'mc' && q.type !== 'tf') || !q.slots.length) continue
    // Kiểm tra màu chữ rò rỉ trong nội dung đáp án đúng (chỉ 1 phương án có màu khác đen)
    const contentCols = q.slots.map(sl => {
      const textRuns = sl.content.filter(a => a.localName === 'r' && atomText(a).trim())
      if (!textRuns.length) return ''
      const cols = textRuns.map(r => (child(child(r, 'rPr'), 'color')?.getAttributeNS(W, 'val') ?? child(child(r, 'rPr'), 'color')?.getAttribute('w:val') ?? '').toLowerCase())
      return cols.every(c => c && c === cols[0] && !/^(auto|0{6})$/.test(c)) ? cols[0] : ''
    })
    const coloredSlots = contentCols.filter(Boolean).length

    for (let si = 0; si < q.slots.length; si++) {
      const sl = q.slots[si]
      for (const r of sl.label) {
        if (r.localName !== 'r') continue
        let pr = child(r, 'rPr')
        if (!pr) { pr = mk(p.doc, 'rPr'); r.insertBefore(pr, r.firstChild) }
        for (const prop of ANSWER_PROPS) child(pr, prop)?.remove()
        child(pr, 'b')?.remove()
        child(pr, 'bCs')?.remove()
        pr.appendChild(mk(p.doc, 'b'))
        pr.appendChild(mk(p.doc, 'color', { val: '000000' }))
      }
      // Gỡ tô nền / gạch chân / màu chữ đáp án bị rò trong nội dung phương án
      for (const a of sl.content) {
        if (a.localName !== 'r') continue
        const pr = child(a, 'rPr')
        if (!pr) continue
        child(pr, 'highlight')?.remove()
        child(pr, 'shd')?.remove()
        if (coloredSlots > 0 && coloredSlots < q.slots.length && contentCols[si]) {
          child(pr, 'color')?.remove()
        }
      }
    }
  }
}

/** Ước lượng bề rộng hiển thị (tính theo ký tự) của một nút OMML. */
function ommlWidth(el: Element): number {
  const n = el.localName
  if (n === 't') return (el.textContent ?? '').length
  if (n === 'f') {
    const num = child(el, 'num'), den = child(el, 'den')
    return Math.max(num ? ommlWidth(num) : 1, den ? ommlWidth(den) : 1) + 1
  }
  if (n === 'rad') {
    const body = child(el, 'e')
    return (body ? ommlWidth(body) : 1) + 2
  }
  if (n === 'sSub' || n === 'sSup' || n === 'sSubSup' || n === 'sPre') {
    const e = child(el, 'e'), sub = child(el, 'sub'), sup = child(el, 'sup')
    return (e ? ommlWidth(e) : 1) + Math.ceil(Math.max(sub ? ommlWidth(sub) : 0, sup ? ommlWidth(sup) : 0) * 0.7)
  }
  return kids(el).reduce((s, k) => s + (k.localName.endsWith('Pr') ? 0 : ommlWidth(k)), 0)
}

function slotNeedsOwnLine(sl: Slot): boolean {
  if (sl.extra.length > 0) return true
  for (const a of sl.content) {
    if (a.getElementsByTagNameNS(W, 'br').length || a.getElementsByTagNameNS(W, 'cr').length) return true
    if (a.getElementsByTagNameNS(W, 'tbl').length) return true
    const hasDrawing = a.getElementsByTagNameNS(W, 'drawing').length || a.getElementsByTagNameNS(W, 'pict').length || a.getElementsByTagNameNS(W, 'object').length
    if (hasDrawing) {
      const ext = a.getElementsByTagNameNS('*', 'extent')[0]
      const cx = +(ext?.getAttribute('cx') ?? 0)
      // Hình ảnh rộng hơn ~1.8 cm hoặc không rõ kích thước → đặt 1 phương án/dòng
      if (!cx || cx > 650000) return true
    }
  }
  return false
}

function slotVisualWidth(sl: Slot): number {
  let w = 0
  for (const a of sl.content) {
    if (a.namespaceURI === M && (a.localName === 'oMath' || a.localName === 'oMathPara')) {
      w += Math.max(2, ommlWidth(a))
    } else if (a.localName === 'r') {
      const txt = atomText(a)
      w += txt === '\uFFFC' ? 5 : txt.replace(/\t/g, ' ').length
    } else {
      w += atomText(a).length
    }
  }
  return w
}

/** Trả về số cột bố cục cho câu trắc nghiệm 4 phương án: 4 (1 hàng), 2 (2×2), hoặc 1 (4 hàng). */
export function chooseMcLayout(q: Question): 1 | 2 | 4 {
  if (q.type !== 'mc' || q.slots.length !== 4) return 1
  if (q.slots.some(slotNeedsOwnLine)) return 1
  const maxW = Math.max(...q.slots.map(slotVisualWidth))
  if (maxW <= 18) return 4
  if (maxW <= 42) return 2
  return 1
}

function trimSlotAtoms(atomsList: Element[]): Element[] {
  const out = atomsList.slice()
  while (out.length && isTabOrSpaceOnly(out[out.length - 1])) out.pop()
  return out
}
function isTabOrSpaceOnly(a: Element): boolean {
  if (a.localName !== 'r') return false
  const ks = kids(a).filter(k => k.localName !== 'rPr')
  if (!ks.length) return true
  return ks.every(k => k.localName === 'tab' || k.localName === 'ptab' || (k.localName === 't' && !(k.textContent ?? '').trim()))
}

function buildOptionPara(doc: Document, templatePara: Element, tabPositions: number[], slotGroups: Slot[]): Element {
  const p = mk(doc, 'p')
  const pPr = mk(doc, 'pPr')
  const srcPr = child(templatePara, 'pPr')
  const sp = child(srcPr, 'spacing')
  pPr.appendChild(sp ? sp.cloneNode(true) : mk(doc, 'spacing', { before: '40', after: '40' }))
  if (tabPositions.length) {
    const tabs = mk(doc, 'tabs')
    for (const pos of tabPositions) tabs.appendChild(mk(doc, 'tab', { val: 'left', pos: String(pos) }))
    pPr.appendChild(tabs)
  }
  p.appendChild(pPr)

  slotGroups.forEach((sl, idx) => {
    if (idx > 0) {
      const tr = mk(doc, 'r')
      tr.appendChild(mk(doc, 'tab'))
      p.appendChild(tr)
    }
    const labelRuns = trimSlotAtoms(sl.label)
    for (const a of labelRuns) p.appendChild(a)
    // Đảm bảo có đúng 1 dấu cách sau nhãn A. / B. / C. / D.
    const lastLabel = labelRuns[labelRuns.length - 1]
    const lastText = lastLabel ? child(lastLabel, 't') : undefined
    if (lastText && !/\s$/.test(lastText.textContent ?? '')) {
      lastText.textContent = (lastText.textContent ?? '') + ' '
      lastText.setAttribute('xml:space', 'preserve')
    }
    for (const a of trimSlotAtoms(sl.content)) p.appendChild(a)
  })
  return p
}

/** Tự động sắp xếp 4 phương án A, B, C, D theo độ dài (4 cột / 2×2 / 1 cột) trên đề trộn. */
function reflowMcOptions(p: Parsed) {
  for (const q of p.questions) {
    if (q.type !== 'mc' || q.slots.length !== 4) continue
    const oldParas = [...new Set(q.slots.map(s => s.para))]
    // Chỉ sắp lại khi các phương án nằm trực tiếp trong body và tách khỏi dòng dẫn câu hỏi
    if (oldParas.some(pa => pa.parentNode !== p.body || pa === q.blocks[0])) continue

    const cols = chooseMcLayout(q)
    const anchor = oldParas[0]
    const basePara = oldParas[0]
    const created: Element[] = []

    if (cols === 4) {
      created.push(buildOptionPara(p.doc, basePara, [2400, 4800, 7200], q.slots))
    } else if (cols === 2) {
      created.push(buildOptionPara(p.doc, basePara, [4800], [q.slots[0], q.slots[1]]))
      created.push(buildOptionPara(p.doc, basePara, [4800], [q.slots[2], q.slots[3]]))
    } else {
      for (const sl of q.slots) {
        const para = buildOptionPara(p.doc, sl.para, [], [sl])
        created.push(para)
        for (const ex of sl.extra) created.push(ex)
      }
    }

    for (const el of created) p.body.insertBefore(el, anchor)
    for (const old of oldParas) if (old.parentNode === p.body && !created.includes(old)) old.remove()
  }
}

const CODE_RE = /(m(?:ã|a\u0303)\s*đ(?:ề|ê\u0300)(?:\s*thi)?\s*:?\s*)([\d.…_\s]*)$/i
const CODE_ANY = /(m(?:ã|a\u0303)\s*đ(?:ề|ê\u0300)(?:\s*thi)?\s*:?\s*)([\d.…_]{2,})/i
function fillCode(root: Element, code: string): boolean {
  let hit = false
  for (const para of Array.from(root.getElementsByTagNameNS(W, 'p'))) {
    const t = paraText(para), m = CODE_ANY.exec(t) ?? CODE_RE.exec(t)
    if (!m || t.length > 200) continue
    const s = m.index + m[1].length, e = s + m[2].length
    let o = 0, done = false, last: Element | null = null
    for (const a of atoms(para)) {
      const tx = atomText(a), n = tx.length, c = child(a, 't')
      if (o < s && n && c) last = a
      if (o + n > s && o < e && c) { const from = Math.max(0, s - o), to = Math.min(n, e - o); c.textContent = tx.slice(0, from) + (done ? '' : code) + tx.slice(to); done = true }
      o += n
    }
    if (!done && last) { const c = child(last, 't')!; c.textContent = c.textContent!.trimEnd() + ' ' + code; c.setAttribute('xml:space', 'preserve'); done = true }
    hit ||= done
  }
  return hit
}

function putCode(p: Parsed, code: string, h?: HeaderInfo) {
  for (const b of p.head) fillCodeIn(b, code)
  if (h) { const x = headerBlock(p.doc, h, code); p.body.insertBefore(x, p.body.firstChild) }
}
function fillCodeIn(b: Element, code: string) {
  if (!isW(b, 'p')) return fillCode(b, code)
  const wrap = b.ownerDocument!.createElementNS(W, 'w:body'); const par = b.parentNode!, nx = b.nextSibling
  wrap.appendChild(b); const r = fillCode(wrap, code); par.insertBefore(b, nx); return r
}

const wordField = (name: string, fallback: string, rPr = '') =>
  `<w:r>${rPr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rPr}<w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r>${rPr}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${rPr}<w:t>${esc(fallback)}</w:t></w:r><w:r>${rPr}<w:fldChar w:fldCharType="end"/></w:r>`

/** Khung tiêu đề chuẩn Bộ GD&ĐT (Times New Roman 12pt): cột trường/loại đề/số trang + cột tên đề/môn/thời gian + hàng Họ tên/SBD và ô khung Mã đề. */
export function headerBlock(doc: Document, h: HeaderInfo, code: string): Element {
  const rPr = (style: '' | 'b' | 'i') => `<w:rPr>${FONT_TNR}${style === 'b' ? '<w:b/>' : style === 'i' ? '<w:i/>' : ''}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>`
  const line = (content: string, jc: 'center' | 'left' = 'center', spacing = 'w:before="0" w:after="20" w:line="264" w:lineRule="auto"') =>
    `<w:p><w:pPr><w:spacing ${spacing}/><w:jc w:val="${jc}"/></w:pPr>${content}</w:p>`
  const txt = (s: string, style: '' | 'b' | 'i' = '') => `<w:r>${rPr(style)}<w:t xml:space="preserve">${esc(s)}</w:t></w:r>`

  const dept = (h.department || '').trim().toUpperCase()
  const org = (h.school || '').trim().toUpperCase() || ' '
  const examType = (h.examType || DEFAULT_EXAM_TYPE).trim().toUpperCase()
  const pages = String(h.pagesHint ?? 1)
  const examTitle = (h.exam || '').trim().toUpperCase() || ' '
  const year = (h.schoolYear || '').trim()
  const subj = (h.subject || '').trim()
  const timeLine = h.minutes ? `Thời gian làm bài ${h.minutes} phút, không kể thời gian phát đề` : ' '

  const leftTop = [
    ...(dept ? [line(txt(dept, ''))] : []),
    line(txt(org, 'b')),
    line(txt(examType, 'b')),
    line(txt('(Đề thi có ', 'i') + wordField('NUMPAGES', pages, rPr('i')) + txt(' trang)', 'i')),
  ].join('')

  const rightTop = [
    line(txt(examTitle, 'b')),
    ...(year ? [line(txt(`Năm học: ${year}`, 'b'))] : []),
    line(txt(subj ? `Môn thi: ${subj.toUpperCase()}` : ' ', 'b')),
    line(txt(timeLine, 'i')),
  ].join('')

  const studentInfo = [
    line(txt('Họ, tên thí sinh: ....................................................................', ''), 'left', 'w:before="100" w:after="40"'),
    line(txt('Số báo danh: ........................................................................', ''), 'left', 'w:before="20" w:after="100"'),
  ].join('')

  const codeBox = line(txt(`Mã đề: ${code || '....'}`, 'b'), 'center', 'w:before="60" w:after="60"')
  const noBorders = '<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>'
  const boxBorders = '<w:tcBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="8" w:space="0" w:color="000000"/></w:tcBorders>'

  const x = parseXml(`<w:tbl xmlns:w="${W}"><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/>${noBorders}</w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="3400"/><w:gridCol w:w="2300"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>${leftTop}</w:tc><w:tc><w:tcPr><w:tcW w:w="5700" w:type="dxa"/><w:gridSpan w:val="2"/></w:tcPr>${rightTop}</w:tc></w:tr><w:tr><w:tc><w:tcPr><w:tcW w:w="7900" w:type="dxa"/><w:gridSpan w:val="2"/><w:vAlign w:val="center"/></w:tcPr>${studentInfo}</w:tc><w:tc><w:tcPr><w:tcW w:w="2300" w:type="dxa"/>${boxBorders}<w:vAlign w:val="center"/></w:tcPr>${codeBox}</w:tc></w:tr></w:tbl>`)
  return doc.importNode(x.documentElement, true)
}

/** Đề chưa có phần tiêu đề thì app tự thêm. */
export const lacksHeader = (p: Parsed) => !p.head.some(b => b.localName === 'tbl' || (isW(b, 'p') && paraText(b).trim()))

/** Đánh dấu đáp án đúng trên đề gốc bằng gạch chân màu xanh. */
export function markOriginAnswers(p: Parsed, keyFix?: Record<string, string>) {
  for (const q of p.questions) {
    const a = keyOf(q, keyFix)
    q.slots.forEach((sl, i) => {
      if (q.type === 'mc' ? a === 'ABCDEF'[i] : a[i] === 'Đ') {
        sl.label.forEach(r => {
          if (r.localName !== 'r') return
          let pr = child(r, 'rPr')
          if (!pr) { pr = mk(p.doc, 'rPr'); r.insertBefore(pr, r.firstChild) }
          child(pr, 'color')?.remove(); pr.appendChild(mk(p.doc, 'color', { val: '0B7A4B' }))
          child(pr, 'u')?.remove(); pr.appendChild(mk(p.doc, 'u', { val: 'single' }))
        })
      }
    })
  }
}

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export async function buildDocx(src: Source, plan: Plan, header?: HeaderInfo): Promise<Uint8Array> {
  const p = applyPlan(parseExam(src), plan, header)
  const z = new JSZip()
  await Promise.all(Object.values(src.zip.files).filter(f => !f.dir && f.name !== 'word/document.xml').map(async f => { z.file(f.name, await f.async('uint8array')) }))
  // mã đề ở đầu trang / chân trang có sẵn
  let footed = false
  for (const f of Object.keys(src.zip.files).filter(n => /^word\/(header|footer)\d*\.xml$/.test(n))) {
    const d = parseXml(await src.zip.file(f)!.async('string'))
    const hit = fillCode(d.documentElement, plan.code)
    if (/footer/.test(f)) {
      footed = true
      if (!hit) appendCodeToFooter(d, plan.code)
    }
    z.file(f, xmlString(d))
  }
  if (!footed) await addFooter(p, z, src, plan.code)
  z.file('word/document.xml', xmlString(p.doc))
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
/** Xuất đề gốc đã chuẩn hoá (công thức thống nhất OMML), tuỳ chọn giữ dấu đáp án. */
export async function buildOriginDocx(src: Source, opts?: { header?: HeaderInfo; keyFix?: Record<string, string>; markKey?: boolean }): Promise<Uint8Array> {
  const p = parseExam(src)
  normalizeOptionLabels(p)
  reflowMcOptions(p)
  if (opts?.markKey !== false) markOriginAnswers(p, opts?.keyFix)
  if (opts?.header) p.body.insertBefore(headerBlock(p.doc, opts.header, ''), p.body.firstChild)
  const z = new JSZip()
  await Promise.all(Object.values(src.zip.files).filter(f => !f.dir && f.name !== 'word/document.xml').map(async f => { z.file(f.name, await f.async('uint8array')) }))
  z.file('word/document.xml', xmlString(p.doc))
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

function appendCodeToFooter(d: Document, code: string) {
  const paras = Array.from(d.getElementsByTagNameNS(W, 'p'))
  const target = paras.find(pa => /trang/i.test(paraText(pa))) ?? paras.reverse().find(pa => paraText(pa).trim())
  const rPr = `<w:rPr>${FONT_TNR}<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>`
  if (target) {
    const runDoc = parseXml(`<w:r xmlns:w="${W}">${rPr}<w:t xml:space="preserve"> - Mã đề ${esc(code)}</w:t></w:r>`)
    target.appendChild(d.importNode(runDoc.documentElement, true))
    return
  }
  const ftrPara = parseXml(`<w:p xmlns:w="${W}"><w:pPr><w:jc w:val="right"/></w:pPr><w:r>${rPr}<w:t xml:space="preserve">Trang </w:t></w:r>${wordField('PAGE', '1', rPr)}<w:r>${rPr}<w:t>/</w:t></w:r>${wordField('NUMPAGES', '1', rPr)}<w:r>${rPr}<w:t xml:space="preserve"> - Mã đề ${esc(code)}</w:t></w:r></w:p>`)
  d.documentElement.appendChild(d.importNode(ftrPara.documentElement, true))
}

async function addFooter(p: Parsed, z: JSZip, src: Source, code: string) {
  const relF = 'word/_rels/document.xml.rels', rels = await src.zip.file(relF)?.async('string'), ct = await src.zip.file('[Content_Types].xml')?.async('string')
  if (!rels || !ct) return
  const rPr = `<w:rPr>${FONT_TNR}<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>`
  z.file('word/footerForma.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr xmlns:w="${W}"><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r>${rPr}<w:t xml:space="preserve">Trang </w:t></w:r>${wordField('PAGE', '1', rPr)}<w:r>${rPr}<w:t>/</w:t></w:r>${wordField('NUMPAGES', '1', rPr)}<w:r>${rPr}<w:t xml:space="preserve"> - Mã đề ${esc(code)}</w:t></w:r></w:p></w:ftr>`)
  z.file(relF, rels.replace('</Relationships>', `<Relationship Id="rIdForma1" Type="${REL}/footer" Target="footerForma.xml"/></Relationships>`))
  z.file('[Content_Types].xml', ct.replace('</Types>', '<Override PartName="/word/footerForma.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'))
  let sect = kids(p.body).find(k => k.localName === 'sectPr')
  if (!sect) { sect = mk(p.doc, 'sectPr'); p.body.appendChild(sect) }
  const ref = mk(p.doc, 'footerReference', { type: 'default' }); ref.setAttributeNS(REL, 'r:id', 'rIdForma1')
  sect.insertBefore(ref, sect.firstChild)
}
