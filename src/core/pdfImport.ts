/** Chuyển file đề PDF chứa chữ (kèm hình ảnh nhúng) sang file Word (.docx) chuẩn để trộn và chấm trong Forma. */
import JSZip from 'jszip'
import { openPdf } from './scan'
import { esc, W } from './xml'

export interface PdfRawTextItem {
  str: string
  transform: number[]
  width: number
  height: number
  fontName?: string
  hasEOL?: boolean
}

export interface PdfTextRun {
  text: string
  bold?: boolean
}

export interface PdfTextBlock {
  kind: 'text'
  y: number
  text: string
  runs: PdfTextRun[]
}

export interface PdfImageBlock {
  kind: 'image'
  y: number
  data: Uint8Array
  ext: 'png' | 'jpg'
  widthPx: number
  heightPx: number
}

export type PdfBlock = PdfTextBlock | PdfImageBlock

const FOOTER_RE = [
  /^\s*trang\s*\d+\s*(?:\/\s*\d+)?(?:\s*[-–—|]\s*m(?:ã|a\u0303)\s*đ(?:ề|ê\u0300).*)?\s*$/i,
  /^\s*m(?:ã|a\u0303)\s*đ(?:ề|ê\u0300)(?:\s*thi)?\s*\d*\s*[-–—|]\s*trang\s*\d+(?:\s*\/\s*\d+)?\s*$/i,
  /^\s*page\s*\d+(?:\s*(?:\/|of)\s*\d+)?\s*$/i,
  /^\s*[-–—]*\s*\d{1,3}\s*[-–—]*\s*$/,
]
const Q_HINT_RE = /(?:c(?:â|a\u0302)u|question|b(?:à|a\u0300)i)\s*\d+/i

function isBoldFont(fontName?: string, styles?: Record<string, { fontFamily?: string }>): boolean {
  const f = fontName ?? ''
  const fam = styles?.[f]?.fontFamily ?? ''
  return /bold|black|heavy|demi|semibold|[,-]b$/i.test(f) || /bold|black|heavy/i.test(fam)
}

function isPageFooter(text: string, y: number, pageHeight: number): boolean {
  const atEdge = y < pageHeight * 0.09 || y > pageHeight * 0.94
  if (!atEdge) return false
  return FOOTER_RE.some(re => re.test(text))
}

/** Gom các mảnh chữ PDF cùng dòng theo toạ độ (y, x), giữ dấu in đậm và bỏ chân trang đánh số lặp lại. */
export function groupPdfTextItems(
  items: PdfRawTextItem[],
  styles?: Record<string, { fontFamily?: string }>,
  pageHeight = 842,
): PdfTextBlock[] {
  interface Span { str: string; x: number; y: number; w: number; h: number; bold: boolean }
  const spans: Span[] = []
  for (const it of items) {
    if (!it || typeof it.str !== 'string' || !it.str) continue
    const tr = it.transform ?? [1, 0, 0, 1, 0, 0]
    const h = Math.max(8, Math.abs(it.height || tr[3] || tr[0] || 11))
    spans.push({
      str: it.str,
      x: tr[4] ?? 0,
      y: tr[5] ?? 0,
      w: Math.max(0, it.width ?? 0),
      h,
      bold: isBoldFont(it.fontName, styles),
    })
  }
  if (!spans.length) return []

  // Sắp từ trên xuống dưới (y giảm dần trong hệ toạ độ PDF), rồi trái sang phải
  spans.sort((a, b) => b.y - a.y || a.x - b.x)

  const lines: { y: number; h: number; spans: Span[] }[] = []
  for (const sp of spans) {
    const last = lines[lines.length - 1]
    const tol = Math.max(3, Math.min(sp.h, last?.h ?? sp.h) * 0.45)
    if (last && Math.abs(last.y - sp.y) <= tol) {
      last.spans.push(sp)
    } else {
      lines.push({ y: sp.y, h: sp.h, spans: [sp] })
    }
  }

  const out: PdfTextBlock[] = []
  for (const ln of lines) {
    ln.spans.sort((a, b) => a.x - b.x)
    const runs: PdfTextRun[] = []
    let prevEnd = -Infinity
    let prevH = ln.h
    const pushRun = (text: string, bold: boolean) => {
      if (!text) return
      const prev = runs[runs.length - 1]
      if (prev && !!prev.bold === bold) prev.text += text
      else runs.push({ text, bold })
    }
    for (const sp of ln.spans) {
      if (prevEnd > -Infinity) {
        const gap = sp.x - prevEnd
        const curText = runs[runs.length - 1]?.text ?? ''
        const alreadySpaced = /\s$/.test(curText) || /^\s/.test(sp.str)
        if (gap > prevH * 2.2) pushRun('\t', false)
        else if (gap > prevH * 0.18 && !alreadySpaced) pushRun(' ', false)
      }
      pushRun(sp.str, sp.bold)
      prevEnd = sp.x + sp.w
      prevH = sp.h
    }

    const fullText = runs.map(r => r.text).join('').replace(/\u00a0/g, ' ').trim()
    if (!fullText) continue
    if (isPageFooter(fullText, ln.y, pageHeight)) continue
    out.push({ kind: 'text', y: ln.y, text: fullText, runs })
  }
  return out
}

const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'
const MAX_IMG_W_EMU = 5580000 // ~15.5 cm
const MAX_IMG_H_EMU = 5000000 // ~13.9 cm

/** Đóng gói danh sách dòng chữ và ảnh từ PDF thành file Word (.docx) chuẩn. */
export async function buildDocxFromPdfBlocks(blocks: PdfBlock[]): Promise<Uint8Array> {
  const media: { rId: string; target: string; ext: 'png' | 'jpg'; data: Uint8Array }[] = []
  const bodyParts: string[] = []
  let imgId = 0

  for (const b of blocks) {
    if (b.kind === 'text') {
      const runsXml = b.runs.map(r => {
        const parts = r.text.split('\t')
        return parts.map((seg, i) => {
          const tabXml = i > 0 ? '<w:r><w:tab/></w:r>' : ''
          if (!seg) return tabXml
          return `${tabXml}<w:r>${r.bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(seg)}</w:t></w:r>`
        }).join('')
      }).join('')
      const hasTab = b.runs.some(r => r.text.includes('\t'))
      const tabsXml = hasTab
        ? '<w:tabs><w:tab w:val="left" w:pos="2400"/><w:tab w:val="left" w:pos="4800"/><w:tab w:val="left" w:pos="7200"/></w:tabs>'
        : ''
      bodyParts.push(`<w:p><w:pPr>${tabsXml}<w:spacing w:before="40" w:after="40"/></w:pPr>${runsXml}</w:p>`)
    } else {
      const n = ++imgId
      const rId = `rIdImg${n}`
      const target = `media/image${n}.${b.ext}`
      media.push({ rId, target, ext: b.ext, data: b.data })
      let cx = Math.max(1, Math.round(b.widthPx * 9525))
      let cy = Math.max(1, Math.round(b.heightPx * 9525))
      if (cx > MAX_IMG_W_EMU) { const k = MAX_IMG_W_EMU / cx; cx = MAX_IMG_W_EMU; cy = Math.round(cy * k) }
      if (cy > MAX_IMG_H_EMU) { const k = MAX_IMG_H_EMU / cy; cy = MAX_IMG_H_EMU; cx = Math.round(cx * k) }
      bodyParts.push(
        `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="60" w:after="60"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Image ${n}"/><a:graphic><a:graphicData uri="${NS_PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.${b.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
      )
    }
  }

  const z = new JSZip()
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const S = 'http://schemas.openxmlformats.org'
  const exts = [...new Set(media.map(m => m.ext))]
  const extDefaults = exts
    .map(e => `<Default Extension="${e}" ContentType="${e === 'jpg' ? 'image/jpeg' : 'image/png'}"/>`)
    .join('')
  z.file(
    '[Content_Types].xml',
    `${H}<Types xmlns="${S}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${extDefaults}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  )
  z.file(
    '_rels/.rels',
    `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="word/document.xml"/></Relationships>`,
  )
  const mediaRels = media
    .map(m => `<Relationship Id="${m.rId}" Type="${NS_R}/image" Target="${m.target}"/>`)
    .join('')
  z.file(
    'word/_rels/document.xml.rels',
    `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/styles" Target="styles.xml"/>${mediaRels}</Relationships>`,
  )
  z.file(
    'word/styles.xml',
    `${H}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
  )
  for (const m of media) z.file(`word/${m.target}`, m.data)
  z.file(
    'word/document.xml',
    `${H}<w:document xmlns:w="${W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}"><w:body>${bodyParts.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="1134" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  )
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

type Mat = [number, number, number, number, number, number]
const mulMat = (m1: Mat, m2: Mat): Mat => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
]

async function resolvePdfObj(page: any, name: string): Promise<any> {
  const pick = (store: any) => new Promise<any>(resolve => {
    if (!store) return resolve(null)
    if (store.has?.(name)) {
      try { return resolve(store.get(name)) } catch { return resolve(null) }
    }
    let done = false
    const timer = setTimeout(() => { if (!done) { done = true; resolve(null) } }, 150)
    try {
      store.get(name, (obj: any) => {
        if (!done) { done = true; clearTimeout(timer); resolve(obj) }
      })
    } catch {
      if (!done) { done = true; clearTimeout(timer); resolve(null) }
    }
  })
  return (await pick(page.objs)) ?? (await pick(page.commonObjs))
}

async function pdfImageToPng(img: any): Promise<{ data: Uint8Array; widthPx: number; heightPx: number } | null> {
  if (!img || typeof document === 'undefined') return null
  const w = img.width ?? img.bitmap?.width ?? 0
  const h = img.height ?? img.bitmap?.height ?? 0
  if (w < 24 || h < 24) return null
  if (w / h > 25 || h / w > 25) return null

  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return null

  if (img.bitmap) {
    ctx.drawImage(img.bitmap, 0, 0, w, h)
  } else if (img.data) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const src: Uint8Array | Uint8ClampedArray = img.data
    const kind = img.kind ?? (src.length === w * h * 4 ? 3 : src.length === w * h * 3 ? 2 : 1)
    if (kind === 3 && src.length >= w * h * 4) {
      rgba.set(src.subarray(0, w * h * 4))
    } else if (kind === 2 && src.length >= w * h * 3) {
      for (let i = 0, j = 0; i < w * h * 3; i += 3, j += 4) {
        rgba[j] = src[i]; rgba[j + 1] = src[i + 1]; rgba[j + 2] = src[i + 2]; rgba[j + 3] = 255
      }
    } else if (kind === 1) {
      // 1-bit monochrome bitmap
      const rowBytes = Math.ceil(w / 8)
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const byte = src[y * rowBytes + (x >> 3)] ?? 255
          const v = (byte & (0x80 >> (x & 7))) ? 255 : 0
          const j = (y * w + x) * 4
          rgba[j] = v; rgba[j + 1] = v; rgba[j + 2] = v; rgba[j + 3] = 255
        }
      }
    } else {
      return null
    }
    ctx.putImageData(new ImageData(rgba, w, h), 0, 0)
  } else {
    return null
  }

  const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png'))
  c.width = 0
  if (!blob) return null
  return { data: new Uint8Array(await blob.arrayBuffer()), widthPx: w, heightPx: h }
}

async function extractPageImages(page: any, OPS: any): Promise<PdfImageBlock[]> {
  if (typeof document === 'undefined' || !OPS) return []
  const opList = await page.getOperatorList()
  const stack: Mat[] = []
  let ctm: Mat = [1, 0, 0, 1, 0, 0]
  const found: { y: number; obj?: any; name?: string; dispW: number; dispH: number }[] = []

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i]
    const args = opList.argsArray[i]
    if (fn === OPS.save) {
      stack.push(ctm.slice() as Mat)
    } else if (fn === OPS.restore) {
      ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0]
    } else if (fn === OPS.transform && args?.length >= 6) {
      ctm = mulMat(ctm, args as Mat)
    } else if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) {
      const dispW = Math.hypot(ctm[0], ctm[1])
      const dispH = Math.hypot(ctm[2], ctm[3])
      if (dispW >= 20 && dispH >= 20) {
        found.push({ y: ctm[5] + Math.max(0, ctm[3]), name: args[0], dispW, dispH })
      }
    } else if (fn === OPS.paintInlineImageXObject) {
      const dispW = Math.hypot(ctm[0], ctm[1])
      const dispH = Math.hypot(ctm[2], ctm[3])
      if (dispW >= 20 && dispH >= 20) {
        found.push({ y: ctm[5] + Math.max(0, ctm[3]), obj: args[0], dispW, dispH })
      }
    }
  }

  const out: PdfImageBlock[] = []
  for (const item of found) {
    try {
      const imgObj = item.obj ?? (item.name ? await resolvePdfObj(page, item.name) : null)
      const png = await pdfImageToPng(imgObj)
      if (!png) continue
      // Ưu tiên kích thước hiển thị trên trang PDF (tính theo 96/72 px)
      const scale = 96 / 72
      out.push({
        kind: 'image',
        y: item.y,
        data: png.data,
        ext: 'png',
        widthPx: Math.round(item.dispW * scale) || png.widthPx,
        heightPx: Math.round(item.dispH * scale) || png.heightPx,
      })
    } catch { /* bỏ qua một ảnh lỗi không chặn cả đề */ }
  }
  return out
}

/** Đọc file PDF chứa chữ (và ảnh nhúng) thành buffer .docx. Ném lỗi 'scannedPdf' nếu là PDF ảnh quét. */
export async function pdfToDocx(data: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const buf = data instanceof Uint8Array
    ? (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer)
    : data
  const [pdf, lib] = await Promise.all([
    openPdf(buf),
    import('pdfjs-dist/legacy/build/pdf.min.mjs'),
  ])

  const allBlocks: PdfBlock[] = []
  let totalChars = 0
  let hasQuestion = false

  for (let pno = 1; pno <= pdf.numPages; pno++) {
    const page = await pdf.getPage(pno)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const textBlocks = groupPdfTextItems(tc.items as unknown as PdfRawTextItem[], tc.styles as any, vp.height)
    for (const tb of textBlocks) {
      totalChars += tb.text.replace(/\s+/g, '').length
      if (!hasQuestion && Q_HINT_RE.test(tb.text)) hasQuestion = true
    }

    let imgBlocks: PdfImageBlock[] = []
    try {
      imgBlocks = await extractPageImages(page, lib.OPS)
    } catch { /* giữ nguyên phần chữ nếu trích ảnh gặp lỗi */ }

    const merged: PdfBlock[] = [...textBlocks, ...imgBlocks].sort((a, b) => b.y - a.y)
    allBlocks.push(...merged)
    page.cleanup()
  }

  // Phát hiện PDF ảnh quét (quá ít chữ trích xuất được)
  if (totalChars < 40 || (pdf.numPages > 0 && totalChars / pdf.numPages < 15 && !hasQuestion)) {
    throw new Error('scannedPdf')
  }

  return buildDocxFromPdfBlocks(allBlocks)
}
