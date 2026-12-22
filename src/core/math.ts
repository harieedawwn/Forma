/** Chuyển đổi công thức LaTeX và MathType (OLE/MTEF v3, v5) sang chuẩn thống nhất Word Equation OMML. */
import { child, isW, kids, W } from './xml'

export const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_XMLNS = 'http://www.w3.org/2000/xmlns/'

/* ---------- tiện ích tạo nút OMML ---------- */
function mmk(doc: Document, name: string, attrs?: Record<string, string>): Element {
  const e = doc.createElementNS(M, 'm:' + name)
  if (attrs) for (const k in attrs) e.setAttributeNS(M, 'm:' + k, attrs[k])
  return e
}
function ensureMathNs(doc: Document) {
  const root = doc.documentElement
  if (root && !root.getAttribute('xmlns:m')) root.setAttributeNS(NS_XMLNS, 'xmlns:m', M)
}
function mRun(doc: Document, text: string, plain = false): Element {
  const r = mmk(doc, 'r')
  if (plain) {
    const pr = mmk(doc, 'rPr')
    pr.appendChild(mmk(doc, 'nor'))
    pr.appendChild(mmk(doc, 'sty', { val: 'p' }))
    r.appendChild(pr)
  }
  const t = mmk(doc, 't')
  if (/^\s|\s$/.test(text)) t.setAttribute('xml:space', 'preserve')
  t.textContent = text
  r.appendChild(t)
  return r
}
function mBox(doc: Document, name: string, nodes: Element[]): Element {
  const e = mmk(doc, name)
  for (const n of nodes) e.appendChild(n)
  return e
}
function mFrac(doc: Document, num: Element[], den: Element[], lin = false): Element {
  const f = mmk(doc, 'f')
  if (lin) { const pr = mmk(doc, 'fPr'); pr.appendChild(mmk(doc, 'type', { val: 'lin' })); f.appendChild(pr) }
  f.appendChild(mBox(doc, 'num', num))
  f.appendChild(mBox(doc, 'den', den))
  return f
}
function mRad(doc: Document, body: Element[], deg?: Element[]): Element {
  const rad = mmk(doc, 'rad')
  if (!deg || !deg.length) {
    const pr = mmk(doc, 'radPr'); pr.appendChild(mmk(doc, 'degHide', { val: '1' })); rad.appendChild(pr)
    rad.appendChild(mmk(doc, 'deg'))
  } else {
    rad.appendChild(mBox(doc, 'deg', deg))
  }
  rad.appendChild(mBox(doc, 'e', body))
  return rad
}
function mScript(doc: Document, base: Element[], sub?: Element[], sup?: Element[]): Element {
  const hs = !!sub?.length, hp = !!sup?.length
  if (hs && hp) {
    const el = mmk(doc, 'sSubSup')
    el.appendChild(mBox(doc, 'e', base)); el.appendChild(mBox(doc, 'sub', sub!)); el.appendChild(mBox(doc, 'sup', sup!))
    return el
  }
  if (hs) {
    const el = mmk(doc, 'sSub')
    el.appendChild(mBox(doc, 'e', base)); el.appendChild(mBox(doc, 'sub', sub!))
    return el
  }
  const el = mmk(doc, 'sSup')
  el.appendChild(mBox(doc, 'e', base)); el.appendChild(mBox(doc, 'sup', sup ?? []))
  return el
}
function mAcc(doc: Document, body: Element[], chr: string): Element {
  const el = mmk(doc, 'acc'), pr = mmk(doc, 'accPr')
  pr.appendChild(mmk(doc, 'chr', { val: chr })); el.appendChild(pr)
  el.appendChild(mBox(doc, 'e', body))
  return el
}
function mBar(doc: Document, body: Element[], pos: 'top' | 'bot'): Element {
  const el = mmk(doc, 'bar'), pr = mmk(doc, 'barPr')
  pr.appendChild(mmk(doc, 'pos', { val: pos })); el.appendChild(pr)
  el.appendChild(mBox(doc, 'e', body))
  return el
}
function mDel(doc: Document, beg: string, end: string, items: Element[][], sep = ''): Element {
  const el = mmk(doc, 'd'), pr = mmk(doc, 'dPr')
  pr.appendChild(mmk(doc, 'begChr', { val: beg }))
  if (sep) pr.appendChild(mmk(doc, 'sepChr', { val: sep }))
  pr.appendChild(mmk(doc, 'endChr', { val: end }))
  el.appendChild(pr)
  for (const it of items) el.appendChild(mBox(doc, 'e', it))
  return el
}
function mNary(doc: Document, chr: string, sub?: Element[], sup?: Element[], body?: Element[]): Element {
  const el = mmk(doc, 'nary'), pr = mmk(doc, 'naryPr')
  pr.appendChild(mmk(doc, 'chr', { val: chr }))
  pr.appendChild(mmk(doc, 'limLoc', { val: /[∫∬∭∮]/.test(chr) ? 'subSup' : 'undOvr' }))
  if (!sub?.length) pr.appendChild(mmk(doc, 'subHide', { val: '1' }))
  if (!sup?.length) pr.appendChild(mmk(doc, 'supHide', { val: '1' }))
  el.appendChild(pr)
  el.appendChild(mBox(doc, 'sub', sub ?? []))
  el.appendChild(mBox(doc, 'sup', sup ?? []))
  el.appendChild(mBox(doc, 'e', body ?? []))
  return el
}
function mMatrix(doc: Document, rows: Element[][][]): Element {
  const m = mmk(doc, 'm')
  for (const row of rows) {
    const mr = mmk(doc, 'mr')
    for (const cell of row) mr.appendChild(mBox(doc, 'e', cell))
    m.appendChild(mr)
  }
  return m
}
function wrapOmml(doc: Document, nodes: Element[], display = false): Element | null {
  if (!nodes.length) return null
  ensureMathNs(doc)
  const om = mBox(doc, 'oMath', nodes)
  if (!display) return om
  const para = mmk(doc, 'oMathPara')
  para.appendChild(om)
  return para
}

/* ==========================================================================
 *  Phần 1: LaTeX -> OMML
 * ========================================================================== */
const SYMS: Record<string, string> = {
  // Hy Lạp thường & hoa
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ',
  rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  // Toán tử, quan hệ, mũi tên, ký hiệu Vật lí / Toán THPT
  cdot: '⋅', times: '×', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '★', circ: '∘', bullet: '•',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡',
  sim: '∼', simeq: '≃', cong: '≅', propto: '∝', ll: '≪', gg: '≫',
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
  to: '→', rightarrow: '→', gets: '←', leftarrow: '←', leftrightarrow: '↔',
  Rightarrow: '⇒', implies: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔',
  uparrow: '↑', downarrow: '↓', mapsto: '↦',
  angle: '∠', perp: '⊥', parallel: '∥', triangle: '△', degree: '°', prime: '′',
  ldots: '…', dots: '…', cdots: '⋯', therefore: '∴', because: '∵',
  hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
  mid: '|', vert: '|', Vert: '‖', backslash: '\\',
}
const FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min',
  'sup', 'inf', 'det', 'gcd', 'mod', 'deg', 'arg', 'dim', 'hom', 'ker',
])
const NARY: Record<string, string> = {
  sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮',
  bigcup: '⋃', bigcap: '⋂',
}
const ACCENTS: Record<string, string> = {
  vec: '\u20D7', overrightarrow: '\u20D7', overleftarrow: '\u20D6',
  hat: '\u0302', widehat: '\u0302', tilde: '\u0303', widetilde: '\u0303',
  bar: '\u0304', dot: '\u0307', ddot: '\u0308', check: '\u030C', acute: '\u0301', grave: '\u0300',
}
const BB: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' }
const TEXT_CMDS = new Set(['text', 'textrm', 'mathrm', 'operatorname', 'textbf', 'mathbf', 'rm', 'mbox', 'hbox'])
const SKIP_CMDS = new Set(['displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'limits', 'nolimits', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'biggl', 'biggr', 'Biggl', 'Biggr'])
const ENV_DELIM: Record<string, [string, string]> = {
  pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''],
}

interface Tok { k: 'cmd' | 'lbrace' | 'rbrace' | 'lbrack' | 'rbrack' | 'sup' | 'sub' | 'amp' | 'nl' | 'txt'; v: string; pos: number; end: number }

function tokenizeLatex(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }
    if (ch === '\\') {
      const start = i++
      if (i >= src.length) break
      if (src[i] === '\\') { out.push({ k: 'nl', v: '\\\\', pos: start, end: ++i }); continue }
      if (/[a-zA-Z]/.test(src[i])) {
        let j = i; while (j < src.length && /[a-zA-Z]/.test(src[j])) j++
        out.push({ k: 'cmd', v: src.slice(i, j), pos: start, end: j }); i = j; continue
      }
      out.push({ k: 'cmd', v: src[i], pos: start, end: ++i }); continue
    }
    if (ch === '{') { out.push({ k: 'lbrace', v: ch, pos: i, end: ++i }); continue }
    if (ch === '}') { out.push({ k: 'rbrace', v: ch, pos: i, end: ++i }); continue }
    if (ch === '[') { out.push({ k: 'lbrack', v: ch, pos: i, end: ++i }); continue }
    if (ch === ']') { out.push({ k: 'rbrack', v: ch, pos: i, end: ++i }); continue }
    if (ch === '^') { out.push({ k: 'sup', v: ch, pos: i, end: ++i }); continue }
    if (ch === '_') { out.push({ k: 'sub', v: ch, pos: i, end: ++i }); continue }
    if (ch === '&') { out.push({ k: 'amp', v: ch, pos: i, end: ++i }); continue }
    if (/\d/.test(ch)) {
      let j = i + 1; while (j < src.length && /\d/.test(src[j])) j++
      out.push({ k: 'txt', v: src.slice(i, j), pos: i, end: j }); i = j; continue
    }
    out.push({ k: 'txt', v: ch, pos: i, end: ++i })
  }
  return out
}

export function latexToOmml(latex: string, doc: Document, display = false): Element | null {
  const src = latex.trim()
  if (!src) return null
  const toks = tokenizeLatex(src)
  if (!toks.length) return null
  let pos = 0

  const peek = () => toks[pos]
  const next = () => toks[pos++]

  /** Đọc nội dung gốc bên trong { ... } giữ nguyên khoảng trắng cho \text{...}. */
  const readRawGroup = (): string => {
    const t = peek()
    if (!t) return ''
    if (t.k !== 'lbrace') { pos++; return t.v }
    const startIdx = t.end
    let depth = 1, i = startIdx
    while (i < src.length && depth > 0) {
      if (src[i] === '\\' && i + 1 < src.length) { i += 2; continue }
      if (src[i] === '{') depth++
      else if (src[i] === '}') depth--
      if (depth > 0) i++
    }
    const raw = src.slice(startIdx, i)
    const endIdx = Math.min(src.length, i + 1)
    while (pos < toks.length && toks[pos].pos < endIdx) pos++
    return raw.replace(/\\([{}_%&$# ])/g, '$1')
  }

  const readDelim = (): string => {
    const t = next()
    if (!t) return ''
    if (t.k === 'txt' && t.v === '.') return ''
    if (t.k === 'cmd') {
      if (t.v === '{' || t.v === '}') return t.v
      if (t.v === '|') return '‖'
      return SYMS[t.v] ?? t.v
    }
    return t.v
  }

  const parseGroup = (): Element[] => {
    const t = peek()
    if (!t) return []
    if (t.k === 'lbrace') {
      pos++
      const res = parseSeq(tk => tk.k === 'rbrace')
      if (peek()?.k === 'rbrace') pos++
      return res
    }
    const a = parseAtom()
    return a ? [a] : []
  }

  const parseOptBracket = (): Element[] | undefined => {
    if (peek()?.k !== 'lbrack') return undefined
    pos++
    const res = parseSeq(tk => tk.k === 'rbrack')
    if (peek()?.k === 'rbrack') pos++
    return res
  }

  const parseEnv = (name: string): Element | null => {
    const rows: Element[][][] = []
    let row: Element[][] = [], cell: Element[] = []
    while (pos < toks.length) {
      const t = peek()!
      if (t.k === 'cmd' && t.v === 'end') {
        pos++
        readRawGroup()
        break
      }
      if (t.k === 'amp') { pos++; row.push(cell); cell = []; continue }
      if (t.k === 'nl') { pos++; row.push(cell); rows.push(row); row = []; cell = []; continue }
      const el = parseItem()
      if (el) cell.push(el)
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row) }
    if (!rows.length) return null
    const maxCols = Math.max(...rows.map(r => r.length))
    if ((name === 'aligned' || name === 'align' || name === 'align*' || name === 'gather' || name === 'gather*') && maxCols <= 1) {
      const eq = mmk(doc, 'eqArr')
      for (const r of rows) eq.appendChild(mBox(doc, 'e', r[0] ?? []))
      return eq
    }
    const mat = mMatrix(doc, rows)
    const del = ENV_DELIM[name]
    return del ? mDel(doc, del[0], del[1], [[mat]]) : mat
  }

  const parseAtom = (): Element | null => {
    const t = peek()
    if (!t) return null
    if (t.k === 'lbrace') {
      const g = parseGroup()
      return g.length === 1 ? g[0] : g.length ? mDel(doc, '', '', [g]) : null
    }
    if (t.k === 'lbrack' || t.k === 'rbrack' || t.k === 'txt') {
      pos++
      return mRun(doc, t.v === "'" ? '′' : t.v)
    }
    if (t.k === 'cmd') {
      pos++
      const c = t.v
      if (SKIP_CMDS.has(c)) return parseAtom()
      if (c === 'frac' || c === 'dfrac' || c === 'tfrac' || c === 'cfrac') {
        const num = parseGroup(), den = parseGroup()
        return mFrac(doc, num, den)
      }
      if (c === 'sqrt') {
        const deg = parseOptBracket()
        const body = parseGroup()
        return mRad(doc, body, deg)
      }
      if (c === 'overline') return mBar(doc, parseGroup(), 'top')
      if (c === 'underline') return mBar(doc, parseGroup(), 'bot')
      if (c === 'underbrace' || c === 'overbrace') {
        const el = mmk(doc, 'groupChr'), pr = mmk(doc, 'groupChrPr')
        pr.appendChild(mmk(doc, 'chr', { val: c === 'overbrace' ? '⏞' : '⏟' }))
        pr.appendChild(mmk(doc, 'pos', { val: c === 'overbrace' ? 'top' : 'bot' }))
        el.appendChild(pr); el.appendChild(mBox(doc, 'e', parseGroup()))
        return el
      }
      if (ACCENTS[c]) return mAcc(doc, parseGroup(), ACCENTS[c])
      if (TEXT_CMDS.has(c)) {
        const raw = readRawGroup()
        return raw ? mRun(doc, raw, true) : null
      }
      if (c === 'mathbb') {
        const raw = readRawGroup().trim()
        return mRun(doc, [...raw].map(ch => BB[ch] ?? ch).join(''), true)
      }
      if (c === 'mathit' || c === 'boldsymbol' || c === 'bm') {
        const g = parseGroup()
        return g.length === 1 ? g[0] : g.length ? mDel(doc, '', '', [g]) : null
      }
      if (c === 'left') {
        const beg = readDelim()
        const body = parseSeq(tk => tk.k === 'cmd' && tk.v === 'right')
        let end = ''
        if (peek()?.k === 'cmd' && peek()!.v === 'right') { pos++; end = readDelim() }
        return mDel(doc, beg, end, [body])
      }
      if (c === 'begin') {
        const name = readRawGroup().trim()
        if (name === 'array') readRawGroup() // bỏ đặc tả cột {cc}
        return parseEnv(name)
      }
      if (NARY[c]) {
        let sub: Element[] | undefined, sup: Element[] | undefined
        while (peek() && (peek()!.k === 'sub' || peek()!.k === 'sup' || (peek()!.k === 'cmd' && SKIP_CMDS.has(peek()!.v)))) {
          const tk = next()!
          if (tk.k === 'sub') sub = parseGroup()
          else if (tk.k === 'sup') sup = parseGroup()
        }
        return mNary(doc, NARY[c], sub, sup)
      }
      if (c === 'lim') {
        if (peek()?.k === 'sub') {
          pos++
          const lim = parseGroup(), el = mmk(doc, 'limLow')
          el.appendChild(mBox(doc, 'e', [mRun(doc, 'lim', true)]))
          el.appendChild(mBox(doc, 'lim', lim))
          return el
        }
        return mRun(doc, 'lim', true)
      }
      if (FUNCS.has(c)) return mRun(doc, c, true)
      if (SYMS[c]) return mRun(doc, SYMS[c])
      if (c === '{' || c === '}' || c === '%' || c === '$' || c === '&' || c === '#' || c === '_') return mRun(doc, c)
      if (c === '|') return mRun(doc, '‖')
      if (c === ',' || c === ';' || c === ':' || c === ' ' || c === 'quad' || c === 'qquad') return mRun(doc, ' ', true)
      if (c === '!') return null
      // lệnh không nhận diện: vẫn giữ tên để không mất thông tin
      return mRun(doc, c, true)
    }
    pos++
    return null
  }

  const parseItem = (): Element | null => {
    let base: Element[]
    if (peek()?.k === 'lbrace') {
      base = parseGroup()
      if (!base.length) return null
    } else {
      const a = parseAtom()
      if (!a) return null
      base = [a]
    }
    // dấu phẩy trên (f', x'') và chỉ số dưới/trên
    let sub: Element[] | undefined, sup: Element[] | undefined
    while (peek() && (peek()!.k === 'sub' || peek()!.k === 'sup' || (peek()!.k === 'txt' && peek()!.v === "'"))) {
      const tk = next()!
      if (tk.k === 'sub') sub = parseGroup()
      else if (tk.k === 'sup') { const g = parseGroup(); sup = sup ? [...sup, ...g] : g }
      else sup = sup ? [...sup, mRun(doc, '′')] : [mRun(doc, '′')]
    }
    if (sub || sup) return mScript(doc, base, sub, sup)
    return base.length === 1 ? base[0] : mDel(doc, '', '', [base])
  }

  const parseSeq = (stop?: (t: Tok) => boolean): Element[] => {
    const out: Element[] = []
    while (pos < toks.length) {
      const t = peek()!
      if (stop?.(t)) break
      if (t.k === 'rbrace' || (t.k === 'cmd' && (t.v === 'right' || t.v === 'end'))) break
      if (t.k === 'lbrace') {
        const g = parseGroup()
        let sub: Element[] | undefined, sup: Element[] | undefined
        while (peek() && (peek()!.k === 'sub' || peek()!.k === 'sup' || (peek()!.k === 'txt' && peek()!.v === "'"))) {
          const tk = next()!
          if (tk.k === 'sub') sub = parseGroup()
          else if (tk.k === 'sup') { const x = parseGroup(); sup = sup ? [...sup, ...x] : x }
          else sup = sup ? [...sup, mRun(doc, '′')] : [mRun(doc, '′')]
        }
        if (sub || sup) out.push(mScript(doc, g, sub, sup))
        else out.push(...g)
        continue
      }
      const el = parseItem()
      if (el) out.push(el)
    }
    return out
  }

  const nodes = parseSeq()
  return wrapOmml(doc, nodes, display)
}

/* ==========================================================================
 *  Phần 2: OLE2 (CFBF) + MathType MTEF v3 / v5 -> OMML
 * ========================================================================== */
const CFBF_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const END_OF_CHAIN = 0xfffffffe
const FREE_SECT = 0xffffffff

/** Trích luồng "Equation Native" từ file nhúng OLE2 (oleObject*.bin). */
export function extractEquationNative(ole: Uint8Array): Uint8Array | null {
  if (ole.length < 512) return null
  for (let i = 0; i < 8; i++) if (ole[i] !== CFBF_MAGIC[i]) return null
  const dv = new DataView(ole.buffer, ole.byteOffset, ole.byteLength)
  const u16 = (o: number) => dv.getUint16(o, true)
  const u32 = (o: number) => dv.getUint32(o, true)

  const secShift = u16(0x1e), miniShift = u16(0x20)
  if (secShift < 9 || secShift > 12 || miniShift < 4 || miniShift > secShift) return null
  const secSize = 1 << secShift, miniSize = 1 << miniShift
  const firstDir = u32(0x30), miniCutoff = u32(0x38), firstMiniFat = u32(0x3c), nMiniFat = u32(0x40)
  const firstDifat = u32(0x44), nDifat = u32(0x48)
  const secOff = (s: number) => (s + 1) * secSize
  const maxSects = Math.floor(ole.length / secSize)

  // Đọc danh sách sector của FAT từ DIFAT
  const fatSects: number[] = []
  for (let i = 0; i < 109; i++) { const s = u32(0x4c + i * 4); if (s < maxSects) fatSects.push(s) }
  let dSec = firstDifat
  for (let k = 0; k < nDifat && dSec < maxSects; k++) {
    const off = secOff(dSec), per = (secSize >> 2) - 1
    if (off + secSize > ole.length) break
    for (let i = 0; i < per; i++) { const s = u32(off + i * 4); if (s < maxSects) fatSects.push(s) }
    dSec = u32(off + per * 4)
  }
  const fat: number[] = []
  for (const s of fatSects) {
    const off = secOff(s); if (off + secSize > ole.length) return null
    for (let i = 0; i < secSize; i += 4) fat.push(u32(off + i))
  }

  const readChain = (start: number, table: number[], size: number, baseData: Uint8Array, chunk: number, headerOffset: number): Uint8Array | null => {
    const chunks: Uint8Array[] = [], seen = new Set<number>()
    let cur = start, total = 0
    while (cur !== END_OF_CHAIN && cur !== FREE_SECT && cur < table.length && !seen.has(cur)) {
      seen.add(cur)
      const off = headerOffset + cur * chunk
      if (off < 0 || off >= baseData.length) break
      const slice = baseData.subarray(off, Math.min(baseData.length, off + chunk))
      chunks.push(slice); total += slice.length
      if (size > 0 && total >= size) break
      cur = table[cur]
    }
    const outLen = size > 0 ? Math.min(size, total) : total
    const out = new Uint8Array(outLen)
    let p = 0
    for (const c of chunks) {
      const take = Math.min(c.length, outLen - p)
      out.set(c.subarray(0, take), p); p += take
      if (p >= outLen) break
    }
    return out
  }

  const dirData = readChain(firstDir, fat, 0, ole, secSize, secSize)
  if (!dirData || dirData.length < 128) return null
  const ddv = new DataView(dirData.buffer, dirData.byteOffset, dirData.byteLength)

  let rootStart = FREE_SECT, rootSize = 0
  let eqStart = FREE_SECT, eqSize = 0
  for (let off = 0; off + 128 <= dirData.length; off += 128) {
    const type = dirData[off + 0x42]
    if (type !== 2 && type !== 5) continue
    const nameLen = Math.min(64, ddv.getUint16(off + 0x40, true))
    let name = ''
    for (let i = 0; i + 1 < nameLen; i += 2) {
      const code = ddv.getUint16(off + i, true)
      if (code === 0) break
      name += String.fromCharCode(code)
    }
    const start = ddv.getUint32(off + 0x74, true), size = ddv.getUint32(off + 0x78, true)
    if (type === 5) { rootStart = start; rootSize = size }
    else if (name.toLowerCase() === 'equation native') { eqStart = start; eqSize = size }
  }
  if (eqStart === FREE_SECT || eqSize < 33) return null

  let stream: Uint8Array | null
  if (eqSize < miniCutoff) {
    const miniStream = readChain(rootStart, fat, rootSize, ole, secSize, secSize)
    const miniFatRaw = nMiniFat ? readChain(firstMiniFat, fat, nMiniFat * secSize, ole, secSize, secSize) : null
    if (!miniStream || !miniFatRaw) return null
    const mdv = new DataView(miniFatRaw.buffer, miniFatRaw.byteOffset, miniFatRaw.byteLength)
    const miniFat: number[] = []
    for (let i = 0; i + 4 <= miniFatRaw.length; i += 4) miniFat.push(mdv.getUint32(i, true))
    stream = readChain(eqStart, miniFat, eqSize, miniStream, miniSize, 0)
  } else {
    stream = readChain(eqStart, fat, eqSize, ole, secSize, secSize)
  }
  if (!stream || stream.length < 33) return null

  const sdv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength)
  const cbHdr = sdv.getUint16(0, true)
  const mtefLen = sdv.getUint32(8, true)
  if (cbHdr < 12 || cbHdr >= stream.length) return null
  const end = mtefLen > 0 ? Math.min(stream.length, cbHdr + mtefLen) : stream.length
  return stream.subarray(cbHdr, end)
}

const MTEF_SYM_ASCII: Record<number, string> = {
  0x2d: '−', 0x2a: '∗', 0x61: 'α', 0x62: 'β', 0x63: 'χ', 0x64: 'δ', 0x65: 'ε', 0x66: 'φ',
  0x67: 'γ', 0x68: 'η', 0x69: 'ι', 0x6a: 'ϕ', 0x6b: 'κ', 0x6c: 'λ', 0x6d: 'μ', 0x6e: 'ν',
  0x6f: 'ο', 0x70: 'π', 0x71: 'θ', 0x72: 'ρ', 0x73: 'σ', 0x74: 'τ', 0x75: 'υ', 0x76: 'ϖ',
  0x77: 'ω', 0x78: 'ξ', 0x79: 'ψ', 0x7a: 'ζ', 0x41: 'Α', 0x42: 'Β', 0x43: 'Χ', 0x44: 'Δ',
  0x45: 'Ε', 0x46: 'Φ', 0x47: 'Γ', 0x48: 'Η', 0x49: 'Ι', 0x4b: 'Κ', 0x4c: 'Λ', 0x4d: 'Μ',
  0x4e: 'Ν', 0x4f: 'Ο', 0x50: 'Π', 0x51: 'Θ', 0x52: 'Ρ', 0x53: 'Σ', 0x54: 'Τ', 0x55: 'Υ',
  0x57: 'Ω', 0x58: 'Ξ', 0x59: 'Ψ', 0x5a: 'Ζ', 0xa3: '≤', 0xa5: '∞', 0xab: '↔', 0xac: '←',
  0xad: '↑', 0xae: '→', 0xaf: '↓', 0xb0: '°', 0xb1: '±', 0xb3: '≥', 0xb4: '×', 0xb6: '∂',
  0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xc6: '∅', 0xc7: '∩', 0xc8: '∪', 0xcc: '⊂',
  0xcd: '⊆', 0xce: '∈', 0xcf: '∉', 0xd0: '∠', 0xd1: '∇', 0xd6: '√', 0xd7: '⋅', 0xdb: '⇔',
  0xdc: '⇐', 0xde: '⇒',
}
const EMBELL_ACC: Record<number, string> = {
  2: '\u0307', 3: '\u0308', 8: '\u0303', 9: '\u0302', 11: '\u20D7', 12: '\u20D6', 17: '\u0304',
}

/** Giải mã nhị phân MTEF v3/v5 thành <m:oMath>. Trả về null nếu gặp cấu trúc phức tạp không chắc chắn. */
export function mtefToOmml(data: Uint8Array, doc: Document): Element | null {
  if (data.length < 6) return null
  const ver = data[0]
  if (ver !== 3 && ver !== 5) return null
  let p = 5
  const u8 = () => (p < data.length ? data[p++] : -1)
  const u16 = () => { if (p + 2 > data.length) { p = data.length; return -1 } const v = data[p] | (data[p + 1] << 8); p += 2; return v }
  const skipCstr = () => { while (p < data.length && data[p] !== 0) p++; if (p < data.length) p++ }
  const skipNudge = () => {
    const dx = u8(), dy = u8()
    if (dx === 0x80 && dy === 0x80) p += 4
  }
  const skipRuler = () => {
    const n = u8(); if (n < 0) return
    p += n * 3
  }
  const skipNibbles = (count: number) => {
    for (let k = 0; k < count && p < data.length; k++) {
      while (p < data.length) {
        const b = data[p++]
        if ((b >> 4) === 0x0f || (b & 0x0f) === 0x0f) break
      }
    }
  }

  if (ver === 5) {
    skipCstr() // applicationKey
    u8() // equationOptions
  }

  let aborted = false
  let depth = 0

  const readEmbells = (): number[] => {
    const out: number[] = []
    while (p < data.length && !aborted) {
      const b = u8()
      if (b <= 0) break
      if (ver === 5) {
        if (b !== 6) { aborted = true; break }
        const opt = u8(); if (opt & 0x08) skipNudge()
        const em = u8(); if (em >= 0) out.push(em)
      } else {
        const t = b & 0x0f, f = b & 0xf0
        if (t !== 6) { aborted = true; break }
        if (f & 0x80) skipNudge()
        const em = u8(); if (em >= 0) out.push(em)
      }
    }
    return out
  }

  const readLine = (isNull: boolean): Element[] => {
    if (isNull) return []
    return readList()
  }

  const applyEmbells = (el: Element, embells: number[]): Element => {
    let cur = el
    for (const em of embells) {
      if (em === 5) cur = mScript(doc, [cur], undefined, [mRun(doc, '′')])
      else if (em === 6) cur = mScript(doc, [cur], undefined, [mRun(doc, '″')])
      else if (em === 17) cur = mBar(doc, [cur], 'top')
      else if (EMBELL_ACC[em]) cur = mAcc(doc, [cur], EMBELL_ACC[em])
      else { aborted = true; return cur }
    }
    return cur
  }

  const readTemplate = (selector: number, variation: number): { el: Element | null; postfix?: 'sub' | 'sup' | 'subsup'; slots: Element[][] } => {
    const slots: Element[][] = []
    while (p < data.length && !aborted) {
      const saved = p, b = u8()
      if (b <= 0) break
      const rec = ver === 5 ? b : b & 0x0f
      if (rec === 1) {
        if (ver === 5) {
          const opt = u8()
          if (opt & 0x08) skipNudge()
          if (opt & 0x04) p += 2
          if (opt & 0x02) { if (u8() === 7) skipRuler() }
          slots.push(readLine(!!(opt & 0x01)))
        } else {
          const f = b & 0xf0
          if (f & 0x80) skipNudge()
          if (f & 0x20) p += 2
          if (f & 0x40) { if ((u8() & 0x0f) === 7) skipRuler() }
          slots.push(readLine(!!(f & 0x10)))
        }
      } else {
        // Ký tự hoặc đối tượng phụ (vd dấu ngoặc trang trí trong template): bỏ qua phần tử đơn
        p = saved
        const sub = readOne()
        if (sub && slots.length === 0) slots.push([sub])
      }
    }
    if (aborted) return { el: null, slots }

    // Chuẩn hoá selector v3 sang bảng v5
    const sel = ver === 3 && selector >= 10 ? selector + 3 : selector
    const FENCES: Record<number, [string, string]> = {
      0: ['⟨', '⟩'], 1: ['(', ')'], 2: ['{', '}'], 3: ['[', ']'], 4: ['|', '|'], 5: ['‖', '‖'],
      6: ['⌊', '⌋'], 7: ['⌈', '⌉'], 8: ['[', '['], 9: [']', ']'], 10: [']', '['], 11: ['[', ')'], 12: ['(', ']'],
    }
    if (FENCES[sel]) {
      const [beg, end] = FENCES[sel]
      // variation bit 0 = trái, bit 1 = phải (nếu = 0 hiểu là cả hai)
      const hasL = !variation || !!(variation & 1), hasR = !variation || !!(variation & 2)
      return { el: mDel(doc, hasL ? beg : '', hasR ? end : '', [slots[0] ?? []]), slots }
    }
    if (sel === 13) return { el: mRad(doc, slots[0] ?? [], variation & 1 ? slots[1] : undefined), slots }
    if (sel === 14) return { el: mFrac(doc, slots[0] ?? [], slots[1] ?? [], !!(variation & 2)), slots }
    if (sel === 15) return { el: mBar(doc, slots[0] ?? [], 'bot'), slots }
    if (sel === 16) return { el: mBar(doc, slots[0] ?? [], 'top'), slots }
    if (sel >= 18 && sel <= 23) {
      const ch = sel === 18 ? (variation & 8 ? '∭' : variation & 4 ? '∬' : variation & 16 ? '∮' : '∫')
        : sel === 19 ? '∑' : sel === 20 ? '∏' : sel === 21 ? '∐' : sel === 22 ? '⋃' : '⋂'
      return { el: mNary(doc, ch, slots[1], slots[2], slots[0]), slots }
    }
    if (sel === 26) {
      const el = mmk(doc, 'limLow')
      el.appendChild(mBox(doc, 'e', slots[0] ?? []))
      el.appendChild(mBox(doc, 'lim', slots[1] ?? []))
      return { el, slots }
    }
    if (sel === 30) return { el: null, postfix: 'sub', slots }
    if (sel === 31) return { el: null, postfix: 'sup', slots }
    if (sel === 32) return { el: null, postfix: 'subsup', slots }
    if (sel === 34) return { el: mAcc(doc, slots[0] ?? [], '\u20D7'), slots }
    if (sel === 35) return { el: mAcc(doc, slots[0] ?? [], '\u0303'), slots }
    if (sel === 36) return { el: mAcc(doc, slots[0] ?? [], '\u0302'), slots }
    aborted = true
    return { el: null, slots }
  }

  const readOne = (prev?: Element[]): Element | null => {
    if (p >= data.length || aborted || ++depth > 64) { aborted = true; return null }
    try {
      const b = u8()
      if (b <= 0) return null
      const rec = ver === 5 ? b : b & 0x0f
      if (ver === 5 && b >= 100) { aborted = true; return null }

      if (rec === 1) { // LINE
        if (ver === 5) {
          const opt = u8()
          if (opt & 0x08) skipNudge()
          if (opt & 0x04) p += 2
          if (opt & 0x02) { if (u8() === 7) skipRuler() }
          const items = readLine(!!(opt & 0x01))
          return items.length === 1 ? items[0] : items.length ? mDel(doc, '', '', [items]) : null
        }
        const f = b & 0xf0
        if (f & 0x80) skipNudge()
        if (f & 0x20) p += 2
        if (f & 0x40) { if ((u8() & 0x0f) === 7) skipRuler() }
        const items = readLine(!!(f & 0x10))
        return items.length === 1 ? items[0] : items.length ? mDel(doc, '', '', [items]) : null
      }

      if (rec === 2) { // CHAR
        let typeface = 0, code = -1, embells: number[] = []
        if (ver === 5) {
          const opt = u8()
          if (opt & 0x08) skipNudge()
          typeface = u8() - 128
          if (!(opt & 0x20)) code = u16()
          if (opt & 0x04) { const fp = u8(); if (code < 0) code = fp }
          if (opt & 0x10) { const fp = u16(); if (code < 0) code = fp }
          if (opt & 0x01) embells = readEmbells()
        } else {
          const f = b & 0xf0
          if (f & 0x80) skipNudge()
          typeface = u8() - 128
          code = u16()
          if (f & 0x40) embells = readEmbells()
        }
        if (code < 0 || aborted) { aborted = true; return null }
        let ch = ''
        if (ver === 3 && (typeface === 4 || typeface === 5 || typeface === 6)) ch = MTEF_SYM_ASCII[code] ?? String.fromCharCode(code)
        else if (code >= 0xe000 && code <= 0xf8ff) { aborted = true; return null } // ký tự riêng chưa ánh xạ → giữ ảnh gốc
        else ch = String.fromCharCode(code)
        const plain = typeface === 1 || typeface === 2 || typeface === 7 // Text / Function / Number
        return applyEmbells(mRun(doc, ch, plain), embells)
      }

      if (rec === 3) { // TMPL
        let sel = 0, varv = 0
        if (ver === 5) {
          const opt = u8()
          if (opt & 0x08) skipNudge()
          sel = u8()
          const v1 = u8()
          varv = v1 & 0x80 ? (v1 & 0x7f) | (u8() << 8) : v1
          u8() // tmplOptions
        } else {
          if (b & 0x80) skipNudge()
          sel = u8(); varv = u8(); u8()
        }
        const t = readTemplate(sel, varv)
        if (aborted) return null
        if (t.postfix) {
          const base = prev?.length ? [prev.pop()!] : [mRun(doc, '')]
          const sub = t.postfix === 'sub' ? (t.slots[0] ?? []) : t.postfix === 'subsup' ? (t.slots[0] ?? []) : undefined
          const sup = t.postfix === 'sup' ? (t.slots[1]?.length ? t.slots[1] : t.slots[0] ?? []) : t.postfix === 'subsup' ? (t.slots[1] ?? []) : undefined
          return mScript(doc, base, sub, sup)
        }
        return t.el
      }

      if (rec === 4) { // PILE
        const opt = ver === 5 ? u8() : b & 0xf0
        if (ver === 5 ? opt & 0x08 : opt & 0x80) skipNudge()
        p += 2 // halign, valign
        if (ver === 5 ? opt & 0x02 : opt & 0x40) { if ((u8() & 0x0f) === 7) skipRuler() }
        const eq = mmk(doc, 'eqArr')
        while (p < data.length && !aborted) {
          const saved = p, x = u8()
          if (x <= 0) break
          p = saved
          const ln = readOne()
          if (ln) eq.appendChild(mBox(doc, 'e', [ln]))
        }
        return eq
      }

      if (rec === 5) { // MATRIX
        const opt = ver === 5 ? u8() : b & 0xf0
        if (ver === 5 ? opt & 0x08 : opt & 0x80) skipNudge()
        p += 3 // valign, h_just, v_just
        const rows = u8(), cols = u8()
        if (rows <= 0 || cols <= 0 || rows > 20 || cols > 20) { aborted = true; return null }
        p += Math.ceil((rows + 1) / 4) + Math.ceil((cols + 1) / 4)
        const cells: Element[][] = []
        while (p < data.length && !aborted) {
          const saved = p, x = u8()
          if (x <= 0) break
          p = saved
          const ln = readOne()
          cells.push(ln ? [ln] : [])
        }
        if (cells.length !== rows * cols) { aborted = true; return null }
        const grid: Element[][][] = []
        for (let r = 0; r < rows; r++) grid.push(cells.slice(r * cols, (r + 1) * cols))
        return mMatrix(doc, grid)
      }

      // Bản ghi định dạng/metadata không tạo nội dung hiển thị
      if (rec === 7) { skipRuler(); return null }
      if (rec === 8) { p += 2; return null }
      if (rec === 9) { const ls = u8(); if (ls === 100) p += 2; else if (ls === 101) p += 4; else p += 1; return null }
      if (rec >= 10 && rec <= 14) return null
      if (ver === 5) {
        if (rec === 15) { const c = u8(); if (c >= 128) u8(); return null }
        if (rec === 16) { const o = u8(); const model = o & 3; p += model === 1 ? 8 : 6; if (o & 4) skipCstr(); return null }
        if (rec === 17) { u8(); skipCstr(); return null }
        if (rec === 18) { u8(); const ns = u8(); skipNibbles(ns); const nsp = u8(); skipNibbles(nsp); const nst = u8(); for (let i = 0; i < nst && p < data.length; i++) if (u8() !== 0) u8(); return null }
        if (rec === 19) { skipCstr(); return null }
      }
      aborted = true
      return null
    } finally {
      depth--
    }
  }

  const readList = (): Element[] => {
    const out: Element[] = []
    while (p < data.length && !aborted) {
      const saved = p, b = u8()
      if (b <= 0) break
      p = saved
      const el = readOne(out)
      if (el) out.push(el)
    }
    return out
  }

  const nodes = readList()
  if (aborted || !nodes.length) return null
  return wrapOmml(doc, nodes, false)
}

export function oleToOmml(ole: Uint8Array, doc: Document): Element | null {
  try {
    const mtef = extractEquationNative(ole)
    return mtef ? mtefToOmml(mtef, doc) : null
  } catch {
    return null
  }
}

/* ==========================================================================
 *  Phần 3: Chuẩn hoá toàn bộ công thức trong Word Document sang OMML thống nhất
 * ========================================================================== */
const rid = (e: Element, n: string) => e.getAttributeNS(NS_R, n) ?? e.getAttribute('r:' + n) ?? ''

function convertMathTypeInDoc(doc: Document, embeddings: Map<string, Uint8Array>) {
  if (!embeddings.size) return
  const objs = Array.from(doc.getElementsByTagNameNS(W, 'object'))
  for (const obj of objs) {
    const oleEl = Array.from(obj.getElementsByTagNameNS('*', 'OLEObject'))[0]
    if (!oleEl) continue
    const prog = oleEl.getAttribute('ProgID') ?? ''
    if (!/^Equation\./i.test(prog)) continue
    const bin = embeddings.get(rid(oleEl, 'id'))
    if (!bin) continue
    const omml = oleToOmml(bin, doc)
    if (!omml) continue // giữ nguyên ảnh WMF/EMF gốc nếu không giải mã sạch
    let cur: Element | null = obj.parentNode as Element | null
    while (cur && (cur.localName === 'Choice' || cur.localName === 'Fallback' || cur.localName === 'AlternateContent')) {
      cur = cur.parentNode as Element | null
    }
    if (cur && isW(cur, 'r') && cur.parentNode && kids(cur).filter(k => k.localName !== 'rPr').length === 1) {
      cur.parentNode.replaceChild(omml, cur)
    }
  }
}

interface Match { start: number; end: number; expr: string; display: boolean }

const MATH_HINT = /[\\^_=+\-*/<>|()[\]{}α-ωΑ-Ω±×÷≤≥≠≈∞√∫∑∏]/
function findLatexMatches(s: string): Match[] {
  const out: Match[] = []
  let i = 0
  while (i < s.length) {
    if (s[i] === '\\' && i + 1 < s.length) {
      const n = s[i + 1]
      if (n === '(' || n === '[') {
        const close = n === '(' ? '\\)' : '\\]'
        const end = s.indexOf(close, i + 2)
        if (end > i + 2) {
          out.push({ start: i, end: end + 2, expr: s.slice(i + 2, end), display: n === '[' })
          i = end + 2; continue
        }
      }
      if (n === '$') { i += 2; continue }
    }
    if (s[i] === '$' && (i === 0 || s[i - 1] !== '\\')) {
      if (s[i + 1] === '$') {
        const end = s.indexOf('$$', i + 2)
        if (end > i + 2) {
          out.push({ start: i, end: end + 2, expr: s.slice(i + 2, end), display: true })
          i = end + 2; continue
        }
      } else {
        let j = i + 1, end = -1
        while (j < s.length) {
          if (s[j] === '\\' && j + 1 < s.length) { j += 2; continue }
          if (s[j] === '$') {
            if (s[j + 1] === '$') break
            end = j; break
          }
          j++
        }
        if (end > i + 1) {
          const inner = s.slice(i + 1, end)
          const okEdge = !/^\s/.test(inner) && !/\s$/.test(inner)
          const looksProse = !MATH_HINT.test(inner) && /[à-ỹđ]/i.test(inner) && /\s+\S+\s+/.test(inner)
          if (okEdge && !looksProse) {
            out.push({ start: i, end: end + 1, expr: inner, display: false })
            i = end + 1; continue
          }
        }
      }
    }
    i++
  }
  return out
}

const isPureTextRun = (e: Element) => {
  if (!isW(e, 'r')) return false
  const ks = kids(e).filter(k => k.localName !== 'rPr')
  return ks.length === 1 && isW(ks[0], 't')
}

function convertLatexInDoc(doc: Document) {
  const paras = Array.from(doc.getElementsByTagNameNS(W, 'p'))
  for (const p of paras) {
    // gom các chuỗi <w:r> thuần chữ liên tiếp để xử lý cả công thức bị Word tách qua nhiều run
    const segs: Element[][] = []
    let cur: Element[] = []
    for (const k of kids(p)) {
      if (isPureTextRun(k)) cur.push(k)
      else { if (cur.length) { segs.push(cur); cur = [] } }
    }
    if (cur.length) segs.push(cur)
    if (!segs.length) continue

    const onlyOneSeg = segs.length === 1 && kids(p).every(k => k.localName === 'pPr' || isPureTextRun(k))
    for (const seg of segs) {
      const spans: { el: Element; t: Element; text: string; start: number; end: number }[] = []
      let off = 0
      for (const r of seg) {
        const t = child(r, 't')!, text = t.textContent ?? ''
        spans.push({ el: r, t, text, start: off, end: off + text.length })
        off += text.length
      }
      const full = spans.map(x => x.text).join('')
      if (!full.includes('$') && !full.includes('\\(') && !full.includes('\\[')) continue
      const matches = findLatexMatches(full)
      if (!matches.length) continue

      // thay từ cuối về đầu để giữ nguyên chỉ số
      for (let mi = matches.length - 1; mi >= 0; mi--) {
        const m = matches[mi]
        const standalone = m.display && onlyOneSeg && matches.length === 1 && !full.slice(0, m.start).trim() && !full.slice(m.end).trim()
        const omml = latexToOmml(m.expr, doc, standalone)
        if (!omml) continue

        const firstIdx = spans.findIndex(x => x.end > m.start)
        let lastIdx = firstIdx
        while (lastIdx + 1 < spans.length && spans[lastIdx + 1].start < m.end) lastIdx++
        if (firstIdx < 0) continue

        const first = spans[firstIdx], last = spans[lastIdx]
        const pre = first.text.slice(0, Math.max(0, m.start - first.start))
        const suf = last.text.slice(Math.max(0, m.end - last.start))

        // tạo nút hậu tố nếu còn chữ phía sau trong cùng run cuối
        const anchor = last.el.nextSibling
        let sufRun: Element | null = null
        if (suf) {
          sufRun = last.el.cloneNode(true) as Element
          const st = child(sufRun, 't')!
          st.textContent = suf
          st.setAttribute('xml:space', 'preserve')
        }

        // xoá các run giữa
        for (let k = firstIdx + 1; k <= lastIdx; k++) spans[k].el.remove()
        if (lastIdx > firstIdx) spans.splice(firstIdx + 1, lastIdx - firstIdx)

        if (pre) {
          first.t.textContent = pre
          first.t.setAttribute('xml:space', 'preserve')
          first.text = pre
          first.end = first.start + pre.length
          p.insertBefore(omml, anchor)
        } else {
          p.insertBefore(omml, first.el)
          first.el.remove()
          spans.splice(firstIdx, 1)
        }
        if (sufRun) p.insertBefore(sufRun, anchor)
      }
    }
  }
}

/** Chuẩn hoá tất cả công thức (MathType OLE + LaTeX chữ thường) trong Document về OMML thống nhất. */
export function convertMathInDoc(doc: Document, embeddings?: Map<string, Uint8Array>) {
  if (embeddings?.size) convertMathTypeInDoc(doc, embeddings)
  convertLatexInDoc(doc)
}
