/** Đề Word sang HTML để xem trước và in PDF. */
import { child, esc, isW, kids, parseXml, W, wval } from './xml'
import { ommlToMathml } from './omml'
import { wmfToSvg } from './wmf'
import type { Source } from './docx'

export type Images = Map<string, string>
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' }
const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer

/** Ảnh trong đề theo r:id. WMF/EMF (công thức MathType) được vẽ lại thành SVG. */
export async function loadImages(src: Source): Promise<Images> {
  const out: Images = new Map(), f = src.zip.file('word/_rels/document.xml.rels'); if (!f) return out
  const rels = Array.from(parseXml(await f.async('string')).getElementsByTagNameNS('*', 'Relationship'))
  for (const r of rels) {
    const t = r.getAttribute('Target') ?? ''; if (!/\/image$/.test(r.getAttribute('Type') ?? '')) continue
    const file = src.zip.file(t.startsWith('/') ? t.slice(1) : 'word/' + t), ext = t.split('.').pop()!.toLowerCase(); if (!file) continue
    const data = await file.async('uint8array')
    try {
      if (MIME[ext]) out.set(r.getAttribute('Id')!, URL.createObjectURL(new Blob([buf(data)], { type: MIME[ext] })))
      else if (ext === 'wmf' || ext === 'emf') { const s = await metafile(data, ext); if (s) out.set(r.getAttribute('Id')!, URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' }))) }
    } catch { /* thiếu một ảnh không được chặn cả đề */ }
  }
  return out
}
async function metafile(data: Uint8Array, ext: 'wmf' | 'emf'): Promise<string | null> {
  if (ext === 'wmf') return wmfToSvg(data)
  const m: any = await import('rtf.js/dist/EMFJS.bundle.min.js'), lib = m.default ?? m; lib.loggingEnabled?.(false)
  const d = new DataView(data.buffer, data.byteOffset), w = Math.abs(d.getInt32(16, true) - d.getInt32(8, true)) + 1, h = Math.abs(d.getInt32(20, true) - d.getInt32(12, true)) + 1
  const el: SVGElement = new lib.Renderer(buf(data)).render({ width: w + 'px', height: h + 'px', wExt: w, hExt: h, xExt: w, yExt: h, mapMode: 8 })
  el.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  return new XMLSerializer().serializeToString(el)
}

const on = (e: Element | undefined) => !!e && !/^(0|false|none|off)$/.test(wval(e) ?? '')
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rid = (e: Element, n: string) => e.getAttributeNS(NS_R, n) ?? e.getAttribute('r:' + n) ?? ''
const px = (emu: number) => Math.round(emu / 9525)

function image(c: Element, img: Images): string {
  const blip = c.getElementsByTagNameNS('*', 'blip')[0], vml = c.getElementsByTagNameNS('*', 'imagedata')[0]
  const url = blip ? img.get(rid(blip, 'embed')) : vml ? img.get(rid(vml, 'id')) : undefined
  let st = ''
  const ext = c.getElementsByTagNameNS('*', 'extent')[0]
  if (ext) st = `width:${px(+(ext.getAttribute('cx') ?? 0))}px;aspect-ratio:${+(ext.getAttribute('cx') ?? 0) || 1}/${+(ext.getAttribute('cy') ?? 0) || 1}`
  else if (vml) { const s = (vml.parentNode as Element).getAttribute('style') ?? '', w = /width:([\d.]+)(pt|in|px)/.exec(s), h = /height:([\d.]+)(pt|in|px)/.exec(s); if (w && h) st = `width:${w[1]}${w[2]};height:${h[1]}${h[2]}` }
  const box = !url ? c.getElementsByTagNameNS(W, 'txbxContent')[0] : undefined
  if (box) return `<span class="d-box">${kids(box).map(k => isW(k, 'p') ? inline(k, img) + '<br>' : '').join('')}</span>`
  const float = c.getElementsByTagNameNS('*', 'anchor').length ? ' class="d-float"' : ''
  return url ? `<img src="${url}" alt="" style="${st}"${float}>` : '<span class="d-miss"></span>'
}
function run(r: Element, img: Images): string {
  let s = ''
  for (const c of kids(r)) switch (c.localName) {
    case 't': s += esc(c.textContent ?? ''); break
    case 'tab': s += '\t'; break
    case 'br': case 'cr': s += wval(c, 'type') === 'page' ? '' : '<br>'; break
    case 'noBreakHyphen': s += '‑'; break
    case 'sym': { const k = parseInt(wval(c, 'char') ?? '0', 16) & 0xff; s += SYM[k] ?? '•'; break }
    case 'drawing': case 'pict': case 'object': case 'AlternateContent': s += image(c.localName === 'AlternateContent' ? child(c, 'Choice') ?? c : c, img)
  }
  if (!s) return ''
  const p = child(r, 'rPr'); if (!p) return s
  const va = wval(child(p, 'vertAlign')), u = child(p, 'u'), col = wval(child(p, 'color')), st: string[] = []
  if (on(child(p, 'b'))) s = `<b>${s}</b>`
  if (on(child(p, 'i'))) s = `<i>${s}</i>`
  if (u && on(u)) s = `<u>${s}</u>`
  if (va === 'superscript') s = `<sup>${s}</sup>`; else if (va === 'subscript') s = `<sub>${s}</sub>`
  if (col && /^[0-9a-f]{6}$/i.test(col) && !/^0{6}$/.test(col)) st.push(`color:#${col}`)
  if (on(child(p, 'caps'))) st.push('text-transform:uppercase')
  return st.length ? `<span style="${st.join(';')}">${s}</span>` : s
}
const SYM: Record<number, string> = { 0x61: 'α', 0x62: 'β', 0x67: 'γ', 0x64: 'δ', 0x6c: 'λ', 0x6d: 'μ', 0x70: 'π', 0x72: 'ρ', 0x73: 'σ', 0x77: 'ω', 0x6a: 'φ', 0x71: 'θ', 0x44: 'Δ', 0x57: 'Ω', 0xb0: '°', 0xb1: '±', 0xb4: '×', 0xb8: '÷', 0xb9: '≠', 0xa3: '≤', 0xb3: '≥', 0xae: '→', 0xde: '⇒', 0xdb: '⇔', 0xa5: '∞', 0xd6: '√', 0xce: '∈', 0xcf: '∉', 0xc7: '∩', 0xc8: '∪' }
const inline = (p: Element, img: Images): string => kids(p).map(k => k.localName === 'r' ? run(k, img) : k.localName === 'oMath' || k.localName === 'oMathPara' ? ommlToMathml(k) : k.localName === 'hyperlink' ? inline(k, img) : '').join('')

function para(p: Element, img: Images): string {
  const pp = child(p, 'pPr'), st: string[] = [], jc = wval(child(pp, 'jc'))
  if (jc && /^(both|end|right|center)$/.test(jc)) st.push(`text-align:${jc === 'both' ? 'justify' : jc === 'end' ? 'right' : jc}`)
  const tabs = kids(child(pp, 'tabs') ?? p).filter(t => t.localName === 'tab' && wval(t) !== 'clear').map(t => +(wval(t, 'pos') ?? 0)).filter(x => x > 400).sort((a, b) => a - b)
  if (tabs.length) st.push(`tab-size:${((tabs.length > 1 ? tabs[1] - tabs[0] : tabs[0]) / 56.7).toFixed(1)}mm`)
  const ind = child(pp, 'ind'), l = +(wval(ind, 'left') ?? 0); if (l > 0) st.push(`margin-left:${Math.min(l, 1500) / 56.7}mm`)
  const h = inline(p, img)
  const id = p.getAttribute('fq')
  return `<p${id ? ` id="q-${esc(id)}"` : ''}${st.length ? ` style="${st.join(';')}"` : ''}>${child(pp, 'numPr') ? '– ' : ''}${h || '&nbsp;'}</p>`
}
function table(t: Element, img: Images): string {
  const b = child(child(t, 'tblPr'), 'tblBorders'), st = wval(child(child(t, 'tblPr'), 'tblStyle')), lined = b ? kids(b).some(k => !/^(none|nil)$/.test(wval(k) ?? '')) : (!!st && !/^TableNormal/.test(st)) || Array.from(t.getElementsByTagNameNS(W, 'tcBorders')).some(c => kids(c).some(k => !/^(none|nil)$/.test(wval(k) ?? '')))
  const tg = child(t, 'tblGrid'), grid = tg ? kids(tg).filter(k => k.localName === 'gridCol').map(k => +(wval(k, 'w') ?? 0)) : []
  const totalW = grid.reduce((a, x) => a + x, 0)
  const cols = totalW > 0 ? `<colgroup>${grid.map(w => `<col style="width:${(w * 100 / totalW).toFixed(2)}%">`).join('')}</colgroup>` : ''
  return `<table class="${lined ? 'd-line' : ''}">${cols}${kids(t).filter(k => k.localName === 'tr').map(r => `<tr>${kids(r).filter(k => k.localName === 'tc').map(c => {
    const p = child(c, 'tcPr'), s = wval(child(p, 'gridSpan')), vm = child(p, 'vMerge'); if (vm && wval(vm) !== 'restart') return '<td class="d-vm"></td>'
    const cb = child(p, 'tcBorders'), boxed = !lined && !!cb && kids(cb).some(k => !/^(none|nil)$/.test(wval(k) ?? ''))
    return `<td${s && +s > 1 ? ` colspan="${Math.min(60, +s)}"` : ''}${boxed ? ' class="d-cellbox"' : ''}>${blocks(kids(c), img)}</td>`
  }).join('')}</tr>`).join('')}</table>`
}
export const blocks = (bs: Element[], img: Images) => bs.map(b => isW(b, 'p') ? para(b, img) : isW(b, 'tbl') ? table(b, img) : '').join('')
