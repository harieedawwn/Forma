import JSZip from 'jszip'
import { atoms, atomText, paraText, parseExam, type Parsed, type Source } from './docx'
import { keyOf, type Plan } from './shuffle'
import { child, esc, isW, kids, mk, parseXml, W, xmlString } from './xml'

export interface HeaderInfo { school: string; exam: string; subject: string; minutes: number }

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
      let at: Element = slot.label[slot.label.length - 1]
      for (const a of body[perm[i]]) { at.parentNode!.insertBefore(a, at.nextSibling); at = a }
      let pa: Element = slot.para
      for (const e of extra[perm[i]]) { pa.parentNode!.insertBefore(e, pa.nextSibling); pa = e }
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
  putCode(p, plan.code, header)
  return p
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
  let hit = false
  for (const b of p.head) if (fillCodeIn(b, code)) hit = true
  if (h) { const x = headerBlock(p.doc, h, code); p.body.insertBefore(x, p.body.firstChild); return }
  if (hit) return
  const para = parseXml(`<w:p xmlns:w="${W}"><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Mã đề ${esc(code)}</w:t></w:r></w:p>`)
  p.body.insertBefore(p.doc.importNode(para.documentElement, true), p.body.firstChild)
}
function fillCodeIn(b: Element, code: string) {
  if (!isW(b, 'p')) return fillCode(b, code)
  const wrap = b.ownerDocument!.createElementNS(W, 'w:body'); const par = b.parentNode!, nx = b.nextSibling
  wrap.appendChild(b); const r = fillCode(wrap, code); par.insertBefore(b, nx); return r
}
function headerBlock(doc: Document, h: HeaderInfo, code: string): Element {
  const cell = (w: number, lines: [string, boolean][]) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${lines.map(([t, b]) => `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="264" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${b ? '<w:b/>' : ''}<w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`).join('')}</w:tc>`
  const info = [h.subject && `Môn: ${h.subject}`, h.minutes && `Thời gian: ${h.minutes} phút`].filter(Boolean).join('   ')
  const x = parseXml(`<w:tbl xmlns:w="${W}"><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4300"/><w:gridCol w:w="5900"/></w:tblGrid><w:tr>${cell(4300, [[h.school.toUpperCase() || ' ', true], [code ? `Mã đề ${code}` : 'Đề gốc', true]])}${cell(5900, [[h.exam.toUpperCase(), true], [info || ' ', false]])}</w:tr><w:tr>${`<w:tc><w:tcPr><w:tcW w:w="10200" w:type="dxa"/><w:gridSpan w:val="2"/></w:tcPr><w:p><w:pPr><w:spacing w:before="120" w:after="120"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>Họ và tên: ............................................................  Lớp: ................  SBD: ................</w:t></w:r></w:p></w:tc>`}</w:tr></w:tbl>`)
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
    const d = parseXml(await src.zip.file(f)!.async('string')); fillCode(d.documentElement, plan.code); z.file(f, xmlString(d))
    if (/footer/.test(f)) footed = true
  }
  if (!footed) await addFooter(p, z, src, plan.code)
  z.file('word/document.xml', xmlString(p.doc))
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
/** Xuất đề gốc đã chuẩn hoá (công thức thống nhất OMML), tuỳ chọn giữ dấu đáp án. */
export async function buildOriginDocx(src: Source, opts?: { header?: HeaderInfo; keyFix?: Record<string, string>; markKey?: boolean }): Promise<Uint8Array> {
  const p = parseExam(src)
  if (opts?.markKey !== false) markOriginAnswers(p, opts?.keyFix)
  if (opts?.header) p.body.insertBefore(headerBlock(p.doc, opts.header, ''), p.body.firstChild)
  const z = new JSZip()
  await Promise.all(Object.values(src.zip.files).filter(f => !f.dir && f.name !== 'word/document.xml').map(async f => { z.file(f.name, await f.async('uint8array')) }))
  z.file('word/document.xml', xmlString(p.doc))
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
async function addFooter(p: Parsed, z: JSZip, src: Source, code: string) {
  const relF = 'word/_rels/document.xml.rels', rels = await src.zip.file(relF)?.async('string'), ct = await src.zip.file('[Content_Types].xml')?.async('string')
  if (!rels || !ct) return
  const fld = (n: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${n} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`
  z.file('word/footerForma.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr xmlns:w="${W}"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t xml:space="preserve">Mã đề ${esc(code)} - Trang </w:t></w:r>${fld('PAGE')}<w:r><w:t>/</w:t></w:r>${fld('NUMPAGES')}</w:p></w:ftr>`)
  z.file(relF, rels.replace('</Relationships>', `<Relationship Id="rIdForma1" Type="${REL}/footer" Target="footerForma.xml"/></Relationships>`))
  z.file('[Content_Types].xml', ct.replace('</Types>', '<Override PartName="/word/footerForma.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'))
  let sect = kids(p.body).find(k => k.localName === 'sectPr')
  if (!sect) { sect = mk(p.doc, 'sectPr'); p.body.appendChild(sect) }
  const ref = mk(p.doc, 'footerReference', { type: 'default' }); ref.setAttributeNS(REL, 'r:id', 'rIdForma1')
  sect.insertBefore(ref, sect.firstChild)
}
