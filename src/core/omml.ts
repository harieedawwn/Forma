/** Công thức Word (OMML) sang MathML Core. Không dùng XSLT vì trình duyệt mới đã bỏ. */
import { child, esc, kids } from './xml'
const v = (e: Element | undefined) => e ? Array.from(e.attributes).find(a => a.localName === 'val')?.value ?? null : null
const row = (s: string) => `<mrow>${s}</mrow>`
const inner = (e: Element | undefined) => e ? kids(e).map(k => conv(k)).join('') : ''
const part = (e: Element, n: string) => row(inner(child(e, n)))
const ACC: Record<string, string> = { '\u0302': '^', '\u0303': '~', '\u0304': '¯', '\u0305': '¯', '\u0307': '˙', '\u0308': '¨', '\u20D7': '→', '\u20D6': '←', '\u0306': '˘', '\u030C': 'ˇ', '\u0301': '´', '\u0300': '`' }

function text(s: string, plain: boolean, bold = false): string {
  let o = ''
  for (const m of s.matchAll(/(\d+(?:[.,]\d+)*)|([\p{L}\u2200-\u220F∞]+)|(\s+)|(.)/gsu)) {
    if (m[1]) o += `<mn>${m[1]}</mn>`
    else if (m[2]) o += plain || (m[2].length > 1 && /[^\x00-\x7F]/.test(m[2]) && /[à-ỹđ]/i.test(m[2])) ? `<mtext>${esc(m[2])}</mtext>` : [...m[2]].map(c => c === '∞' ? '<mi mathvariant="normal">∞</mi>' : `<mi${bold ? ' mathvariant="bold"' : ''}>${esc(c)}</mi>`).join('')
    else if (m[3]) o += '<mspace width="0.25em"/>'
    else o += `<mo${/[()[\]{}|]/.test(m[4]) ? ' stretchy="false"' : ''}>${m[4] === '-' ? '−' : esc(m[4])}</mo>`
  }
  return o
}
function conv(e: Element, forcePlain = false): string {
  switch (e.localName) {
    case 'r': { const p = kids(e).find(k => k.localName === 'rPr' && k.namespaceURI === e.namespaceURI), st = v(child(p, 'sty')), plain = forcePlain || !!(p && (child(p, 'nor') || st === 'p')), bold = st === 'b'; return kids(e).filter(k => k.localName === 't').map(k => text(k.textContent ?? '', plain, bold)).join('') }
    case 'f': { const t = v(child(child(e, 'fPr'), 'type')); return t === 'lin' ? row(part(e, 'num') + '<mo>/</mo>' + part(e, 'den')) : `<mfrac${t === 'noBar' ? ' linethickness="0"' : ''}>${part(e, 'num')}${part(e, 'den')}</mfrac>` }
    case 'rad': { const d = child(e, 'deg'); return d && kids(d).some(k => k.localName !== 'ctrlPr') ? `<mroot>${part(e, 'e')}${part(e, 'deg')}</mroot>` : `<msqrt>${inner(child(e, 'e'))}</msqrt>` }
    case 'sSup': return `<msup>${part(e, 'e')}${part(e, 'sup')}</msup>`
    case 'sSub': return `<msub>${part(e, 'e')}${part(e, 'sub')}</msub>`
    case 'sSubSup': return `<msubsup>${part(e, 'e')}${part(e, 'sub')}${part(e, 'sup')}</msubsup>`
    case 'sPre': return `<mmultiscripts>${part(e, 'e')}<mprescripts/>${part(e, 'sub')}${part(e, 'sup')}</mmultiscripts>`
    case 'nary': {
      const p = child(e, 'naryPr'), c = v(child(p, 'chr')) ?? '∫', lim = v(child(p, 'limLoc')) ?? (/[∫∬∭∮]/.test(c) ? 'subSup' : 'undOvr'), o = `<mo>${esc(c)}</mo>`
      const s = child(e, 'sub'), t = child(e, 'sup'), hs = !!s && !/^(1|on|true)$/.test(v(child(p, 'subHide')) ?? '') && !!s.textContent, ht = !!t && !/^(1|on|true)$/.test(v(child(p, 'supHide')) ?? '') && !!t.textContent, [a, b, ab] = lim === 'undOvr' ? ['munder', 'mover', 'munderover'] : ['msub', 'msup', 'msubsup']
      return row((hs && ht ? `<${ab}>${o}${part(e, 'sub')}${part(e, 'sup')}</${ab}>` : hs ? `<${a}>${o}${part(e, 'sub')}</${a}>` : ht ? `<${b}>${o}${part(e, 'sup')}</${b}>` : o) + inner(child(e, 'e')))
    }
    case 'd': {
      const p = child(e, 'dPr'), g = (n: string, d: string) => { const x = child(p, n); return x ? v(x) ?? '' : d }, b = g('begChr', '('), z = g('endChr', ')'), s = g('sepChr', '|')
      return row((b ? `<mo stretchy="true" fence="true">${esc(b)}</mo>` : '') + kids(e).filter(k => k.localName === 'e').map(k => row(inner(k))).join(`<mo>${esc(s)}</mo>`) + (z ? `<mo stretchy="true" fence="true">${esc(z)}</mo>` : ''))
    }
    case 'acc': { const c = v(child(child(e, 'accPr'), 'chr')) ?? '\u0302'; return `<mover accent="true">${part(e, 'e')}<mo stretchy="${c === '\u20D7' ? 'true' : 'false'}">${ACC[c] ?? esc(c)}</mo></mover>` }
    case 'bar': return v(child(child(e, 'barPr'), 'pos')) === 'top' ? `<mover>${part(e, 'e')}<mo stretchy="true">¯</mo></mover>` : `<munder>${part(e, 'e')}<mo stretchy="true">_</mo></munder>`
    case 'groupChr': { const p = child(e, 'groupChrPr'), c = v(child(p, 'chr')) ?? '⏟', top = v(child(p, 'pos')) === 'top', t = top ? 'mover' : 'munder'; return `<${t}>${part(e, 'e')}<mo stretchy="true">${esc(c)}</mo></${t}>` }
    case 'limLow': return `<munder>${part(e, 'e')}${part(e, 'lim')}</munder>`
    case 'limUpp': return `<mover>${part(e, 'e')}${part(e, 'lim')}</mover>`
    case 'func': { const fn = child(e, 'fName'); return row(row(fn ? kids(fn).map(k => conv(k, true)).join('') : '') + '<mspace width="0.17em"/>' + part(e, 'e')) }
    case 'eqArr': return `<mtable displaystyle="true" columnalign="left">${kids(e).filter(k => k.localName === 'e').map(k => `<mtr><mtd style="text-align:left">${inner(k)}</mtd></mtr>`).join('')}</mtable>`
    case 'm': return `<mtable>${kids(e).filter(k => k.localName === 'mr').map(r => `<mtr>${kids(r).filter(k => k.localName === 'e').map(k => `<mtd>${inner(k)}</mtd>`).join('')}</mtr>`).join('')}</mtable>`
    case 'borderBox': case 'box': case 'phant': return part(e, 'e')
    case 'oMath': case 'oMathPara': case 'e': return inner(e)
    default: return e.localName.endsWith('Pr') ? '' : inner(e)
  }
}
export const ommlToMathml = (e: Element) => `<math${e.localName === 'oMathPara' ? ' display="block"' : ''}>${row(conv(e))}</math>`
