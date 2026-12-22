/** Chuyển đổi công thức LaTeX và MathType (OLE/MTEF v3, v5) sang chuẩn thống nhất Word Equation OMML. */
import { child, isW, kids, mk, W } from './xml'

export const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_XMLNS = 'http://www.w3.org/2000/xmlns/'

/* ---------- tiện ích tạo nút OMML ---------- */
function mmk(doc: Document, name: string, attrs?: Record<string, string>): Element {
  const e = doc.createElementNS(M, 'm:' + name)
  if (attrs) for (const k in attrs) e.setAttributeNS(M, 'm:' + k, attrs[k])
  return e
}
const mChild = (e: Element | null | undefined, name: string): Element | undefined =>
  e ? kids(e).find(k => k.namespaceURI === M && k.localName === name) : undefined
function ensureMathNs(doc: Document) {
  const root = doc.documentElement
  if (root && !root.getAttribute('xmlns:m')) root.setAttributeNS(NS_XMLNS, 'xmlns:m', M)
  if (root && !root.getAttribute('xmlns:w')) root.setAttributeNS(NS_XMLNS, 'xmlns:w', W)
}
type RunStyle = 'normal' | 'plain' | 'upright' | 'bold'
function mRun(doc: Document, text: string, style: boolean | RunStyle = false): Element {
  const st: RunStyle = style === true ? 'plain' : style === false ? 'normal' : style
  const r = mmk(doc, 'r')
  if (st !== 'normal') {
    const pr = mmk(doc, 'rPr')
    if (st === 'plain') {
      pr.appendChild(mmk(doc, 'nor'))
      pr.appendChild(mmk(doc, 'sty', { val: 'p' }))
    } else if (st === 'upright') {
      pr.appendChild(mmk(doc, 'sty', { val: 'p' }))
    } else if (st === 'bold') {
      pr.appendChild(mmk(doc, 'sty', { val: 'b' }))
    }
    r.appendChild(pr)
  }
  const wPr = mk(doc, 'rPr')
  wPr.appendChild(mk(doc, 'rFonts', { ascii: 'Cambria Math', hAnsi: 'Cambria Math', eastAsia: 'Times New Roman', cs: 'Times New Roman' }))
  r.appendChild(wPr)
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
function mPre(doc: Document, base: Element[], sub?: Element[], sup?: Element[]): Element {
  const el = mmk(doc, 'sPre')
  el.appendChild(mBox(doc, 'sub', sub ?? []))
  el.appendChild(mBox(doc, 'sup', sup ?? []))
  el.appendChild(mBox(doc, 'e', base))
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
  to: '→', rightarrow: '→', longrightarrow: '→', gets: '←', leftarrow: '←', longleftarrow: '←', leftrightarrow: '↔',
  rightleftharpoons: '⇌', leftrightharpoons: '⇌',
  Rightarrow: '⇒', Longrightarrow: '⇒', implies: '⇒', Leftarrow: '⇐', Longleftarrow: '⇐', Leftrightarrow: '⇔', Longleftrightarrow: '⇔', iff: '⇔',
  uparrow: '↑', downarrow: '↓', mapsto: '↦',
  angle: '∠', perp: '⊥', parallel: '∥', triangle: '△', degree: '°', degrees: '°', prime: '′',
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
      if (c === 'ce') {
        const raw = readRawGroup().trim()
        const chem = parseChem(raw, doc)
        return chem.length === 1 ? chem[0] : chem.length ? mDel(doc, '', '', [chem]) : null
      }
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

  const nodes = applyKhtnConventions(parseSeq(), doc)
  return wrapOmml(doc, nodes, display)
}

/** Chuyển cú pháp hoá học \ce{...} (H2SO4, Fe^{2+}, N2 + 3H2 <=> 2NH3, H2 ^, 5' -> 3') sang OMML đứng. */
function parseChem(src: string, doc: Document): Element[] {
  const out: Element[] = []
  let i = 0
  while (i < src.length) {
    if (/\s/.test(src[i])) { i++; continue }
    if (src.startsWith('<=>', i) || src.startsWith('<->', i)) { out.push(mRun(doc, '⇌')); i += 3; continue }
    if (src.startsWith('->', i)) { out.push(mRun(doc, '→')); i += 2; continue }
    if (src.startsWith('<-', i)) { out.push(mRun(doc, '←')); i += 2; continue }
    if (src[i] === '^' && (i === 0 || /\s/.test(src[i - 1])) && (i + 1 === src.length || /\s/.test(src[i + 1]))) {
      out.push(mRun(doc, '↑')); i++; continue
    }
    if (src[i] === 'v' && i > 0 && /\s/.test(src[i - 1]) && (i + 1 === src.length || /\s/.test(src[i + 1]))) {
      out.push(mRun(doc, '↓')); i++; continue
    }
    if (src[i] === '^' || src[i] === '_') {
      const isSup = src[i++] === '^'
      let val = ''
      if (src[i] === '{') {
        const end = src.indexOf('}', i + 1)
        val = end > i ? src.slice(i + 1, end) : src.slice(i + 1)
        i = end > i ? end + 1 : src.length
      } else if (i < src.length) {
        val = src[i++]
      }
      const prev = out.pop()
      const scriptNode = mRun(doc, val.replace(/-/g, '−'))
      if (prev && prev.namespaceURI === M && prev.localName === 'sSub' && isSup) {
        const e = mChild(prev, 'e'), s = mChild(prev, 'sub')
        out.push(mScript(doc, e ? kids(e) : [], s ? kids(s) : [], [scriptNode]))
      } else {
        out.push(mScript(doc, prev ? [prev] : [mRun(doc, '')], isSup ? undefined : [scriptNode], isSup ? [scriptNode] : undefined))
      }
      continue
    }
    if (/[A-Z]/.test(src[i])) {
      let j = i + 1
      if (j < src.length && /[a-z]/.test(src[j])) j++
      const base = mRun(doc, src.slice(i, j), 'plain')
      i = j
      let sub = ''
      while (i < src.length && /\d/.test(src[i])) sub += src[i++]
      out.push(sub ? mScript(doc, [base], [mRun(doc, sub)]) : base)
      continue
    }
    if (/\d/.test(src[i])) {
      let j = i + 1
      while (j < src.length && /[\d.,]/.test(src[j])) j++
      let num: Element = mRun(doc, src.slice(i, j))
      i = j
      if (src[i] === "'") {
        let primes = ''
        while (src[i] === "'") { primes += '′'; i++ }
        num = mScript(doc, [num], undefined, [mRun(doc, primes)])
      }
      out.push(num)
      continue
    }
    if (src[i] === "'") { out.push(mRun(doc, '′')); i++; continue }
    out.push(mRun(doc, src[i] === '-' ? '−' : src[i]))
    i++
  }
  return out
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

/** Bảng ký tự font Symbol (MTEF v3, MTEF v5 NO_MTCODE và Windows Symbol PUA 0xF000–0xF0FF). */
const MTEF_SYM_ASCII: Record<number, string> = {
  0x22: '∀', 0x24: '∃', 0x27: '∋', 0x2a: '∗', 0x2d: '−', 0x40: '≅',
  0x41: 'Α', 0x42: 'Β', 0x43: 'Χ', 0x44: 'Δ', 0x45: 'Ε', 0x46: 'Φ', 0x47: 'Γ', 0x48: 'Η',
  0x49: 'Ι', 0x4a: 'ϑ', 0x4b: 'Κ', 0x4c: 'Λ', 0x4d: 'Μ', 0x4e: 'Ν', 0x4f: 'Ο', 0x50: 'Π',
  0x51: 'Θ', 0x52: 'Ρ', 0x53: 'Σ', 0x54: 'Τ', 0x55: 'Υ', 0x56: 'ς', 0x57: 'Ω', 0x58: 'Ξ',
  0x59: 'Ψ', 0x5a: 'Ζ', 0x5c: '∴', 0x5e: '⊥', 0x60: '‾',
  0x61: 'α', 0x62: 'β', 0x63: 'χ', 0x64: 'δ', 0x65: 'ε', 0x66: 'φ', 0x67: 'γ', 0x68: 'η',
  0x69: 'ι', 0x6a: 'ϕ', 0x6b: 'κ', 0x6c: 'λ', 0x6d: 'μ', 0x6e: 'ν', 0x6f: 'ο', 0x70: 'π',
  0x71: 'θ', 0x72: 'ρ', 0x73: 'σ', 0x74: 'τ', 0x75: 'υ', 0x76: 'ϖ', 0x77: 'ω', 0x78: 'ξ',
  0x79: 'ψ', 0x7a: 'ζ', 0x7e: '∼',
  0xa1: 'ϒ', 0xa2: '′', 0xa3: '≤', 0xa4: '⁄', 0xa5: '∞', 0xa6: 'ƒ',
  0xab: '↔', 0xac: '←', 0xad: '↑', 0xae: '→', 0xaf: '↓',
  0xb0: '°', 0xb1: '±', 0xb2: '″', 0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•',
  0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xbc: '…',
  0xc0: 'ℵ', 0xc1: 'ℑ', 0xc2: 'ℜ', 0xc3: '℘', 0xc4: '⊗', 0xc5: '⊕', 0xc6: '∅', 0xc7: '∩',
  0xc8: '∪', 0xc9: '⊃', 0xca: '⊇', 0xcb: '⊄', 0xcc: '⊂', 0xcd: '⊆', 0xce: '∈', 0xcf: '∉',
  0xd0: '∠', 0xd1: '∇', 0xd5: '∏', 0xd6: '√', 0xd7: '⋅', 0xd8: '¬', 0xd9: '∧', 0xda: '∨',
  0xdb: '⇔', 0xdc: '⇐', 0xdd: '⇑', 0xde: '⇒', 0xdf: '⇓',
  0xe1: '⟨', 0xe5: '∑', 0xf1: '⟩', 0xf2: '∫',
}

/** Bảng ký tự font MT Extra (Design Science): giữ đúng ℓ, ℏ, ∓, dấu chấm, v.v. */
const MT_EXTRA_MAP: Record<number, string> = {
  0x20: ' ', 0x3c: '≪', 0x3e: '≫', 0x43: '⋯', 0x44: '⋱', 0x46: '⌢', 0x4c: '…', 0x4d: '∓',
  0x55: '⋰', 0x56: '⋮', 0x66: '⌢', 0x68: 'ℏ', 0x6c: 'ℓ', 0x6d: '↦', 0x7e: '∼',
}

/** Mã PUA đặc trưng của MTCode (khoảng trắng MTEF và dấu ngoặc/chuẩn). */
const MTCODE_PUA: Record<number, string> = {
  0xe905: '‖', 0xe90b: '⟨', 0xe90c: '⟩',
  0xeb00: '', 0xeb01: '', 0xeb02: ' ', 0xeb03: ' ', 0xeb04: ' ', 0xeb05: '',
  0xef00: '', 0xef01: '', 0xef02: ' ', 0xef03: ' ', 0xef04: ' ', 0xef05: '', 0xef08: '',
}

const EMBELL_ACC: Record<number, string> = {
  2: '\u0307', 3: '\u0308', 4: '\u20DB', 8: '\u0303', 9: '\u0302', 10: '\u0338',
  11: '\u20D7', 12: '\u20D6', 13: '\u20E1', 14: '\u20D1', 15: '\u20D0', 19: '\u2322', 20: '\u0306',
}

const MATH_OP_CHARS = /^[=+\-−±∓×÷⋅∗≤≥≠≈≡≅∝<>→←↔⇌⇒⇐⇔]$/
const TRAILING_PUNCT = /^[,.;:!?]$/
const TALL_OMML = new Set(['f', 'rad', 'sSub', 'sSup', 'sSubSup', 'sPre', 'nary', 'eqArr', 'm'])
const REL_OP_RE = /[=<>≤≥≠≈≡→⇌⇒⇔]/

const CHEM_2 = new Set([
  'He', 'Li', 'Be', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'Cl', 'Ar', 'Ca', 'Sc', 'Ti', 'Cr', 'Mn', 'Fe',
  'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Zr', 'Nb', 'Mo', 'Tc',
  'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'Xe', 'Cs', 'Ba', 'La', 'Ce', 'Pt', 'Au',
  'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn', 'Fr', 'Ra', 'Ac', 'Th', 'Pa', 'Np', 'Pu', 'Am',
])
const CHEM_1 = new Set(['H', 'B', 'C', 'N', 'O', 'F', 'P', 'S', 'K', 'V', 'I', 'U'])
const CHARGE_RE = /^(?:\d*[+\-−]|[+\-−]\d*)$/
const UNIT_MULTI = /^(?:cm|mm|dm|km|nm|μm|pm|ms|μs|ns|min|mg|kg|Hz|kHz|MHz|GHz|rad|kJ|MJ|eV|keV|MeV|GeV|kW|MW|mW|kN|mN|mV|kV|mA|μA|nA|kΩ|MΩ|mC|μC|nC|pC|mF|μF|nF|pF|mH|μH|mT|μT|Wb|Pa|kPa|MPa|atm|mmHg|mol|mL|ml|°C|°F|°K)(?:\/(?:s|h|min|m|cm|km|mol|K|kg|L|l|g))?$/
const UNIT_COMPOUND = /^(?:m|cm|mm|km|dm|rad|J|kJ|W|N|V|A|C|g|kg|mol)\/(?:s|h|min|m|cm|km|mol|K|kg|L|l|g)$/
const UNIT_SINGLE = /^(?:m|s|h|g|l|L|J|W|N|V|A|K|C|F|H|T|S|Ω)$/
const UNIT_POWER_BASE = /^(?:m|cm|mm|dm|km|s|h|K|kg|mol)$/
const NUM_UNIT_RE = /^((?:.*[^0-9A-Za-z.,])?)(-?\d+(?:[.,]\d+)?)(\s*)(cm\/s|m\/s|km\/h|rad\/s|g\/mol|kJ\/mol|cm|mm|dm|km|nm|μm|ms|μs|ns|min|mg|kg|kHz|MHz|GHz|Hz|rad|kJ|MJ|keV|MeV|GeV|eV|kW|MW|mW|kN|mN|mV|kV|mA|μA|nA|kΩ|MΩ|mC|μC|nC|pC|mF|μF|nF|pF|mH|μH|mT|μT|Wb|kPa|MPa|Pa|atm|mmHg|mol|mL|ml|°C|°F|°K|Ω|[msghlLJWNVAKCFHTS])([,.;:!?]*)$/

const isMathRun = (el: Element) => el.namespaceURI === M && el.localName === 'r'
function runText(el: Element): string {
  const t = mChild(el, 't')
  return t?.textContent ?? ''
}
function setRunText(el: Element, s: string) {
  const t = mChild(el, 't')
  if (!t) return
  t.textContent = s
  if (/^\s|\s$/.test(s)) t.setAttribute('xml:space', 'preserve')
  else t.removeAttribute('xml:space')
}
function runStyleKey(el: Element): RunStyle {
  const pr = mChild(el, 'rPr')
  if (!pr) return 'normal'
  if (mChild(pr, 'nor')) return 'plain'
  const st = mChild(pr, 'sty')?.getAttributeNS(M, 'val') ?? mChild(pr, 'sty')?.getAttribute('m:val')
  if (st === 'b') return 'bold'
  if (st === 'p') return 'upright'
  return 'normal'
}
function setRunStyle(el: Element, style: RunStyle, doc: Document) {
  mChild(el, 'rPr')?.remove()
  if (style === 'normal') return
  const pr = mmk(doc, 'rPr')
  if (style === 'plain') {
    pr.appendChild(mmk(doc, 'nor'))
    pr.appendChild(mmk(doc, 'sty', { val: 'p' }))
  } else if (style === 'upright') {
    pr.appendChild(mmk(doc, 'sty', { val: 'p' }))
  } else if (style === 'bold') {
    pr.appendChild(mmk(doc, 'sty', { val: 'b' }))
  }
  el.insertBefore(pr, el.firstChild)
}
function hasTallOmml(nodes: Element[]): boolean {
  for (const n of nodes) {
    if (n.namespaceURI === M && TALL_OMML.has(n.localName)) return true
    if (n.getElementsByTagNameNS(M, 'f').length || n.getElementsByTagNameNS(M, 'rad').length) return true
  }
  return false
}
function containsTopRelOp(nodes: Element[]): boolean {
  return nodes.some(n => isMathRun(n) && REL_OP_RE.test(runText(n)))
}
const isSingleCharRun = (el: Element, ch: string) => isMathRun(el) && runText(el) === ch

function isChemSequence(s: string): boolean {
  if (!s || !/^[A-Za-z]+$/.test(s)) return false
  let i = 0
  while (i < s.length) {
    if (i + 2 <= s.length && CHEM_2.has(s.slice(i, i + 2))) { i += 2; continue }
    if (CHEM_1.has(s[i])) { i += 1; continue }
    return false
  }
  return true
}
function containsChem2(s: string): boolean {
  for (let i = 0; i + 2 <= s.length; i++) if (CHEM_2.has(s.slice(i, i + 2))) return true
  return false
}
function scriptBaseText(el: Element): string {
  const e = mChild(el, 'e')
  return e ? (e.textContent ?? '').trim() : ''
}
function markBaseStyle(el: Element, style: RunStyle, doc: Document) {
  if (isMathRun(el)) { setRunStyle(el, style, doc); return }
  const e = mChild(el, 'e')
  if (!e) return
  for (const k of kids(e)) if (isMathRun(k)) setRunStyle(k, style, doc)
}
function endsWithNumber(el: Element | undefined): boolean {
  if (!el) return false
  if (isMathRun(el)) return /\d\s*$/.test(runText(el))
  return el.namespaceURI === M && (el.localName === 'f' || el.localName === 'sSup') && /\d$/.test(el.textContent ?? '')
}

/**
 * Áp quy ước KHTN Việt Nam (Toán, Vật lí, Hóa học, Sinh học) lên danh sách nút OMML:
 * - Biến 1 chữ cái Latin độc lập luôn ở dạng nghiêng toán học (không <m:nor/>, không <m:sty m:val="p"/>).
 * - Đơn vị vật lí sau số, hàm toán học chuẩn (sin, cos, tan, log, ln...), công thức hóa học / ion / t° / hạt nhân giữ dạng đứng.
 */
function applyKhtnConventions(input: Element[], doc: Document): Element[] {
  // B1: Tách số + đơn vị viết liền trong cùng run (vd: "ℓ=35,0 cm", "v=10 m/s", "t=5 s", "27°C", "10 Ω")
  const nodes: Element[] = []
  const unitNodes = new Set<Element>()
  for (const el of input) {
    if (isMathRun(el) && runStyleKey(el) !== 'bold') {
      const m = NUM_UNIT_RE.exec(runText(el))
      if (m) {
        const [, pre, num, sp, unit, punct] = m
        const isSingle = UNIT_SINGLE.test(unit) && unit !== 'Ω'
        // Đơn vị 1 chữ cái (m, s, g, A, V, N, W, J...) chỉ nhận khi có khoảng trắng sau số để không nhầm 2m, 3x, 2A
        if (!isSingle || sp.length > 0) {
          nodes.push(mRun(doc, pre + num, 'normal'))
          const lead = unit.startsWith('°') ? (sp ? ' ' : '') : ' '
          const uRun = mRun(doc, lead + unit, 'plain')
          unitNodes.add(uRun)
          nodes.push(uRun)
          if (punct) nodes.push(mRun(doc, punct, 'normal'))
          continue
        }
      }
    }
    nodes.push(el)
  }

  // B1.5: Gom ký hiệu nguyên tố 2 chữ cái bị tách khi gắn điện tích / chỉ số (vd: "F" + "e^{2+}" -> "Fe^{2+}", "C" + "l_2" -> "Cl_2")
  for (let i = 0; i + 1 < nodes.length; i++) {
    const a = nodes[i], b = nodes[i + 1]
    if (!isMathRun(a) || b.namespaceURI !== M || !['sSup', 'sSub', 'sSubSup'].includes(b.localName)) continue
    const aTxt = runText(a).trim(), bBase = scriptBaseText(b)
    if (!/^[A-Z]$/.test(aTxt) || !/^[a-z]$/.test(bBase) || !CHEM_2.has(aTxt + bBase)) continue
    const supTxt = (mChild(b, 'sup')?.textContent ?? '').trim()
    const subTxt = (mChild(b, 'sub')?.textContent ?? '').trim()
    const isIon = !!supTxt && CHARGE_RE.test(supTxt)
    const isChemSub = !!subTxt && /^\d+$/.test(subTxt)
    if (!isIon && !isChemSub) continue
    const e = mChild(b, 'e')!
    while (e.firstChild) e.firstChild.remove()
    e.appendChild(mRun(doc, aTxt + bBase, 'plain'))
    nodes.splice(i, 1)
  }

  const chemNodes = new Set<Element>()
  const hasReactionArrow = nodes.some(n => isMathRun(n) && /[→⇌↑↓]/.test(runText(n)))

  // B2: Nhận diện hạt nhân (<m:sPre>), ion có điện tích, t° và công thức hóa học nhiều nguyên tố
  for (const el of nodes) {
    if (el.namespaceURI !== M) continue
    if (el.localName === 'sPre') {
      const base = scriptBaseText(el)
      if (isChemSequence(base)) { markBaseStyle(el, 'plain', doc); chemNodes.add(el) }
    } else if (el.localName === 'sSup' || el.localName === 'sSubSup') {
      const base = scriptBaseText(el)
      const supTxt = (mChild(el, 'sup')?.textContent ?? '').trim()
      if (base === 't' && (supTxt === '°' || supTxt === '∘')) {
        markBaseStyle(el, 'plain', doc); chemNodes.add(el)
      } else if (CHARGE_RE.test(supTxt) && isChemSequence(base)) {
        markBaseStyle(el, 'plain', doc); chemNodes.add(el)
      }
    }
  }

  // Quét chuỗi công thức hóa học liên tiếp (vd: H₂SO₄, CaCO₃, FeCl₂, CO₂, NH₃, NaOH, H₂↑)
  const chemInfo = (el: Element): { ok: boolean; hasSub: boolean; has2: boolean; tokens: number } => {
    if (isMathRun(el)) {
      const s = runText(el).trim()
      if (s && isChemSequence(s)) return { ok: true, hasSub: false, has2: containsChem2(s), tokens: s.length }
      return { ok: false, hasSub: false, has2: false, tokens: 0 }
    }
    if (el.namespaceURI === M && (el.localName === 'sSub' || el.localName === 'sSubSup')) {
      const base = scriptBaseText(el)
      const subTxt = (mChild(el, 'sub')?.textContent ?? '').trim()
      if (base && /^\d+$/.test(subTxt) && isChemSequence(base)) {
        return { ok: true, hasSub: true, has2: containsChem2(base), tokens: 1 }
      }
    }
    if (chemNodes.has(el)) return { ok: true, hasSub: true, has2: true, tokens: 1 }
    return { ok: false, hasSub: false, has2: false, tokens: 0 }
  }

  let ci = 0
  while (ci < nodes.length) {
    const info = chemInfo(nodes[ci])
    if (!info.ok) { ci++; continue }
    let cj = ci
    let anySub = false, any2 = false, count = 0
    while (cj < nodes.length) {
      const inf = chemInfo(nodes[cj])
      if (!inf.ok) break
      anySub ||= inf.hasSub
      any2 ||= inf.has2
      count++
      cj++
    }
    const segText = nodes.slice(ci, cj).map(n => isMathRun(n) ? runText(n).trim() : scriptBaseText(n)).join('')
    const isFormula = (any2 && (anySub || count >= 2 || hasReactionArrow || segText.length >= 2))
      || (anySub && count >= 2)
      || (anySub && hasReactionArrow)
      || (hasReactionArrow && count >= 1 && (any2 || anySub || segText.length >= 2))
    if (isFormula) {
      for (let k = ci; k < cj; k++) {
        markBaseStyle(nodes[k], 'plain', doc)
        chemNodes.add(nodes[k])
      }
    }
    ci = cj
  }

  // B3: Đơn vị vật lí đứng tách run ngay sau số (vd: "35,0" + " cm", "10" + " m/s", "5" + " s", "10" + " Ω", "10" + " m²")
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i]
    const prev = nodes[i - 1]
    if (isMathRun(el)) {
      const raw = runText(el), trimmed = raw.trim()
      if (!trimmed) continue
      const afterNum = endsWithNumber(prev)
      if (afterNum && (UNIT_MULTI.test(trimmed) || UNIT_COMPOUND.test(trimmed) || trimmed === 'Ω')) {
        setRunStyle(el, 'plain', doc)
        unitNodes.add(el)
        continue
      }
      if (afterNum && UNIT_SINGLE.test(trimmed) && (raw.startsWith(' ') || runStyleKey(el) === 'plain' || (prev && isMathRun(prev) && runText(prev).endsWith(' ')))) {
        setRunStyle(el, 'plain', doc)
        unitNodes.add(el)
        continue
      }
      // Đơn vị ghép bị tách qua dấu "/" (vd: "m" + "/" + "s")
      if (trimmed === '/' && i > 0 && i + 1 < nodes.length && unitNodes.has(nodes[i - 1])) {
        const nxt = nodes[i + 1]
        if (isMathRun(nxt) && (UNIT_SINGLE.test(runText(nxt).trim()) || UNIT_MULTI.test(runText(nxt).trim()))) {
          setRunStyle(nxt, 'plain', doc)
          unitNodes.add(nxt)
        } else if (nxt.namespaceURI === M && nxt.localName === 'sSup' && UNIT_POWER_BASE.test(scriptBaseText(nxt))) {
          markBaseStyle(nxt, 'plain', doc)
          unitNodes.add(nxt)
        }
      }
      // Hàm toán học chuẩn (sin, cos, tan, log, ln...) luôn đứng
      if (FUNCS.has(trimmed)) {
        setRunStyle(el, 'plain', doc)
        continue
      }
    } else if (el.namespaceURI === M && el.localName === 'sSup') {
      const base = scriptBaseText(el)
      if (endsWithNumber(prev) && UNIT_POWER_BASE.test(base) && prev && isMathRun(prev) && runText(prev).endsWith(' ')) {
        markBaseStyle(el, 'plain', doc)
        unitNodes.add(el)
      }
    }
  }

  // B4: Biến Latin 1 chữ cái độc lập (m, v, t, g, l, k, A, x, Q, T, I, U, R, B, e, ℓ...) phải là math-italic
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i]
    if (chemNodes.has(el) || unitNodes.has(el)) continue
    if (isMathRun(el)) {
      const st = runStyleKey(el)
      if (st === 'plain' || st === 'upright') {
        const trimmed = runText(el).trim()
        const prev = nodes[i - 1], next = nodes[i + 1]
        const nearUnitSlash = (prev && isMathRun(prev) && runText(prev).trim().endsWith('/') && i >= 2 && unitNodes.has(nodes[i - 2]))
          || (next && isMathRun(next) && runText(next).trim().startsWith('/') && endsWithNumber(prev))
        const beforeDeg = next && isMathRun(next) && runText(next).trim().startsWith('°')
        if (/^[A-Za-zℓ]$/.test(trimmed) && !nearUnitSlash && !beforeDeg) {
          setRunStyle(el, 'normal', doc)
        }
      }
    } else if (el.namespaceURI === M && (el.localName === 'sSub' || el.localName === 'sSup' || el.localName === 'sSubSup')) {
      const e = mChild(el, 'e')
      const baseKids = e ? kids(e) : []
      if (baseKids.length === 1 && isMathRun(baseKids[0])) {
        const st = runStyleKey(baseKids[0])
        if ((st === 'plain' || st === 'upright') && /^[A-Za-zℓ]$/.test(runText(baseKids[0]).trim())) {
          setRunStyle(baseKids[0], 'normal', doc)
        }
      }
    }
  }

  return nodes
}

/**
 * Chuẩn hoá danh sách nút OMML sinh từ MTEF:
 * 1) Ghép cặp dấu |...| và ‖...‖ (và ngoặc bao cấu trúc cao) thành <m:d> chuẩn Word.
 * 2) Gộp các <m:r> cùng kiểu liền kề.
 * 3) Dọn khoảng trắng thừa quanh dấu câu, ngoặc và toán tử để Word tự căn khoảng cách chuẩn.
 * 4) Áp quy ước KHTN (biến 1 chữ cái nghiêng, đơn vị/hàm/hóa học đứng).
 */
function normalizeOmmlList(raw: Element[], doc: Document): Element[] {
  // 1) Ghép dấu trị tuyệt đối / chuẩn |...| và ‖...‖ bị tách rời thành <m:d>
  let list = pairSymmetricFence(raw, '|', doc)
  list = pairSymmetricFence(list, '‖', doc)
  list = pairMatchedBrackets(list, '(', ')', doc)
  list = pairMatchedBrackets(list, '[', ']', doc)

  // 2) Gộp các <m:r> liền kề cùng kiểu
  const merged: Element[] = []
  for (const el of list) {
    const prev = merged[merged.length - 1]
    if (prev && isMathRun(prev) && isMathRun(el) && runStyleKey(prev) === runStyleKey(el)) {
      setRunText(prev, runText(prev) + runText(el))
    } else {
      merged.push(el)
    }
  }

  // 3) Dọn khoảng trắng trong từng run và giữa các run liền kề
  for (const el of merged) {
    if (!isMathRun(el)) continue
    let s = runText(el).replace(/\s+/g, ' ')
    if (runStyleKey(el) !== 'plain') {
      // Bỏ khoảng trắng trước dấu câu và ngoặc đóng
      s = s.replace(/\s+([,.;:!?)\]}])/g, '$1')
      // Bỏ khoảng trắng sau ngoặc mở
      s = s.replace(/([(\[{])\s+/g, '$1')
      // Bỏ khoảng trắng hai bên toán tử toán học chuẩn (Word tự căn khoảng cách toán tử)
      s = s.replace(/\s*([=+\-−±∓×÷⋅∗≤≥≠≈≡≅∝<>→←↔⇌⇒⇐⇔])\s*/g, '$1')
    } else {
      s = s.replace(/\s+([,.;:!?)\]}])/g, '$1')
    }
    setRunText(el, s)
  }

  // Dọn khoảng trắng ở biên giữa các nút khác nhau (vd: <m:sSub/> + " =" hoặc "α" + " ,")
  const out: Element[] = []
  for (let i = 0; i < merged.length; i++) {
    const el = merged[i]
    if (!isMathRun(el)) { out.push(el); continue }
    let s = runText(el)
    if (!s) continue

    const prev = out[out.length - 1]
    const next = merged[i + 1]
    const prevTxt = prev && isMathRun(prev) ? runText(prev) : ''
    const nextTxt = next && isMathRun(next) ? runText(next) : ''

    // Khoảng trắng ở đầu run đứng sau toán tử hoặc ngoặc mở
    if (s.startsWith(' ') && prev && isMathRun(prev) && (MATH_OP_CHARS.test(prevTxt.slice(-1)) || /[(\[{]$/.test(prevTxt))) {
      s = s.replace(/^ +/, '')
    }
    // Khoảng trắng ở cuối run đứng trước dấu câu, ngoặc đóng hoặc toán tử
    if (s.endsWith(' ') && next && isMathRun(next) && (TRAILING_PUNCT.test(nextTxt[0] ?? '') || /^[)\]}]/.test(nextTxt) || MATH_OP_CHARS.test(nextTxt[0] ?? ''))) {
      s = s.replace(/ +$/, '')
    }
    // Run chỉ chứa khoảng trắng đứng ngay trước dấu câu / toán tử / ngoặc đóng hoặc ngay sau toán tử / ngoặc mở
    if (s === ' ') {
      const dropBefore = !next || (isMathRun(next) && (TRAILING_PUNCT.test(nextTxt[0] ?? '') || /^[)\]}]/.test(nextTxt) || MATH_OP_CHARS.test(nextTxt[0] ?? '')))
      const dropAfter = !prev || (isMathRun(prev) && (MATH_OP_CHARS.test(prevTxt.slice(-1)) || /[(\[{]$/.test(prevTxt)))
      if (dropBefore || dropAfter) continue
    }
    if (!s) continue
    setRunText(el, s)
    out.push(el)
  }

  // Cắt khoảng trắng thừa ở hai đầu danh sách (đặc biệt trong <m:d><m:e> và <m:oMath>)
  while (out.length && isMathRun(out[0])) {
    const s = runText(out[0]).replace(/^ +/, '')
    if (!s) out.shift()
    else { setRunText(out[0], s); break }
  }
  while (out.length && isMathRun(out[out.length - 1])) {
    const s = runText(out[out.length - 1]).replace(/ +$/, '')
    if (!s) out.pop()
    else { setRunText(out[out.length - 1], s); break }
  }
  return applyKhtnConventions(out, doc)
}

function pairSymmetricFence(nodes: Element[], bar: string, doc: Document): Element[] {
  const idxs: number[] = []
  nodes.forEach((n, i) => { if (isSingleCharRun(n, bar)) idxs.push(i) })
  if (idxs.length < 2 || idxs.length % 2 !== 0) return nodes
  const out: Element[] = []
  let cur = 0
  for (let k = 0; k < idxs.length; k += 2) {
    const a = idxs[k], b = idxs[k + 1]
    const inner = nodes.slice(a + 1, b)
    if (!inner.length || containsTopRelOp(inner)) return nodes
    for (let i = cur; i < a; i++) out.push(nodes[i])
    out.push(mDel(doc, bar, bar, [normalizeOmmlList(inner, doc)]))
    cur = b + 1
  }
  for (let i = cur; i < nodes.length; i++) out.push(nodes[i])
  return out
}

function pairMatchedBrackets(nodes: Element[], open: string, close: string, doc: Document): Element[] {
  const out: Element[] = []
  let i = 0
  while (i < nodes.length) {
    if (isSingleCharRun(nodes[i], open)) {
      let depth = 1, j = i + 1
      while (j < nodes.length && depth > 0) {
        if (isSingleCharRun(nodes[j], open)) depth++
        else if (isSingleCharRun(nodes[j], close)) depth--
        if (depth > 0) j++
      }
      if (depth === 0 && j > i + 1) {
        const inner = nodes.slice(i + 1, j)
        if (hasTallOmml(inner)) {
          out.push(mDel(doc, open, close, [normalizeOmmlList(inner, doc)]))
          i = j + 1
          continue
        }
      }
    }
    out.push(nodes[i])
    i++
  }
  return out
}

/** Giải mã nhị phân MTEF v3/v5 thành <m:oMath>. Trả về null nếu gặp cấu trúc phức tạp không chắc chắn. */
export function mtefToOmml(data: Uint8Array, doc: Document): Element | null {
  if (data.length < 6) return null
  const ver = data[0]
  if (ver !== 3 && ver !== 5) return null
  let p = 5
  const u8 = () => (p < data.length ? data[p++] : -1)
  const u16 = () => { if (p + 2 > data.length) { p = data.length; return -1 } const v = data[p] | (data[p + 1] << 8); p += 2; return v }
  const readCstr = () => {
    let s = ''
    while (p < data.length && data[p] !== 0) s += String.fromCharCode(data[p++])
    if (p < data.length) p++
    return s
  }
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

  // Bảng font & encoding của MTEF v5 (1-based)
  const encDefs: string[] = ['', 'MTCode', 'Unknown', 'Symbol', 'MT Extra']
  const fontDefs: { enc: number; name: string }[] = []

  let aborted = false
  let depth = 0

  interface PendingPre { sub?: Element[]; sup?: Element[] }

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
      else if (em === 18) cur = mScript(doc, [cur], undefined, [mRun(doc, '‴')])
      else if (em === 17) cur = mBar(doc, [cur], 'top')
      else if (em === 28) cur = mBar(doc, [cur], 'bot')
      else if (EMBELL_ACC[em]) cur = mAcc(doc, [cur], EMBELL_ACC[em])
      else { aborted = true; return cur }
    }
    return cur
  }

  const decodeChar = (typeface: number, code: number, noMtCode: boolean): { ch: string; style: RunStyle } | null => {
    const fd = typeface < 0 ? fontDefs[-typeface - 1] : undefined
    const encName = fd ? (encDefs[fd.enc] ?? '') : ''
    const fontName = fd?.name ?? ''

    const isMtExtra = typeface === 11 || /mt\s*extra|euclid\s*extra/i.test(fontName) || /mt\s*extra/i.test(encName)
    const isSymbolFont = /symbol/i.test(fontName) || /^symbol$/i.test(encName)
    const isLegacySym = (ver === 3 || noMtCode) && (typeface === 4 || typeface === 5 || typeface === 6)

    let ch = ''
    if (code >= 0xf000 && code <= 0xf0ff) {
      const mapped = MTEF_SYM_ASCII[code & 0xff]
      if (!mapped) return null
      ch = mapped
    } else if (code in MTCODE_PUA) {
      ch = MTCODE_PUA[code]
    } else if (code >= 0xe000 && code <= 0xf8ff) {
      return null // PUA chưa rõ → giữ ảnh WMF/EMF gốc
    } else if (isMtExtra && code < 0x100) {
      const mapped = MT_EXTRA_MAP[code]
      if (!mapped) return null
      ch = mapped
    } else if ((isSymbolFont || isLegacySym) && code < 0x100) {
      ch = MTEF_SYM_ASCII[code] ?? String.fromCharCode(code)
    } else {
      ch = String.fromCharCode(code)
    }

    // Chuẩn hoá các ký tự khoảng trắng và đơn vị dễ lẫn
    if (ch === '\u00b5') ch = 'μ'
    else if (ch === '\u2126') ch = 'Ω'
    else if (/^[\u00a0\u2000-\u200a\u202f\u205f]$/.test(ch)) ch = ' '

    let style: RunStyle = 'normal'
    if (typeface === 1 || typeface === 2) {
      // Dấu câu hoặc toán tử trong run Text không ép <m:nor/> để tránh vỡ khoảng cách OMML
      style = (MATH_OP_CHARS.test(ch) || TRAILING_PUNCT.test(ch)) ? 'normal' : 'plain'
    } else if (typeface === 5) {
      style = /\p{L}/u.test(ch) ? 'upright' : 'normal'
    } else if (typeface === 8) {
      style = /\p{L}/u.test(ch) ? 'upright' : 'normal'
    } else if (typeface === 7) {
      style = 'bold'
    }
    return { ch, style }
  }

  const readTemplate = (selector: number, variation: number): {
    el: Element | null
    postfix?: 'sub' | 'sup' | 'subsup'
    prefix?: 'sub' | 'sup' | 'subsup'
    slots: Element[][]
  } => {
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
      } else if (rec === 4) {
        p = saved
        const sub = readOne()
        slots.push(sub ? [sub] : [])
      } else {
        // Ký tự trang trí của template (dấu ngoặc, thanh phân số, dấu căn, ký hiệu tích phân): đọc qua và bỏ
        p = saved
        readOne()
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
    if (sel === 26 || sel === 27) {
      const upp = sel === 27 && !!(variation & 1)
      const el = mmk(doc, upp ? 'limUpp' : 'limLow')
      el.appendChild(mBox(doc, 'e', slots[0] ?? []))
      el.appendChild(mBox(doc, 'lim', slots[1] ?? []))
      return { el, slots }
    }
    if (sel === 30) return { el: null, [variation & 1 ? 'prefix' : 'postfix']: 'sub', slots }
    if (sel === 31) return { el: null, [variation & 1 ? 'prefix' : 'postfix']: 'sup', slots }
    if (sel === 32) return { el: null, [variation & 1 ? 'prefix' : 'postfix']: 'subsup', slots }
    if (sel === 34) {
      const acc = (variation & 3) === 1 ? '\u20D6' : (variation & 3) === 3 ? '\u20E1' : '\u20D7'
      return { el: mAcc(doc, slots[0] ?? [], acc), slots }
    }
    if (sel === 35) return { el: mAcc(doc, slots[0] ?? [], '\u0303'), slots }
    if (sel === 36) return { el: mAcc(doc, slots[0] ?? [], '\u0302'), slots }
    aborted = true
    return { el: null, slots }
  }

  const readOne = (prev?: Element[], pendingPre?: PendingPre[]): Element | null => {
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
        let typeface = 0, code = -1, embells: number[] = [], noMtCode = false
        if (ver === 5) {
          const opt = u8()
          if (opt & 0x08) skipNudge()
          typeface = u8() - 128
          noMtCode = !!(opt & 0x20)
          if (!noMtCode) code = u16()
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
        const decoded = decodeChar(typeface, code, noMtCode)
        if (!decoded) { aborted = true; return null }
        if (!decoded.ch) return null
        return applyEmbells(mRun(doc, decoded.ch, decoded.style), embells)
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
        if (t.prefix && pendingPre) {
          const sub = t.prefix === 'sub' ? (t.slots[0] ?? []) : t.prefix === 'subsup' ? (t.slots[0] ?? []) : undefined
          const sup = t.prefix === 'sup' ? (t.slots[1]?.length ? t.slots[1] : t.slots[0] ?? []) : t.prefix === 'subsup' ? (t.slots[1] ?? []) : undefined
          pendingPre.push({ sub, sup })
          return null
        }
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

      // Bản ghi định dạng/metadata
      if (rec === 7) { skipRuler(); return null }
      if (rec === 8) { p += 2; return null }
      if (rec === 9) { const ls = u8(); if (ls === 100) p += 2; else if (ls === 101) p += 4; else p += 1; return null }
      if (rec >= 10 && rec <= 14) return null
      if (ver === 5) {
        if (rec === 15) { const c = u8(); if (c >= 128) u8(); return null }
        if (rec === 16) { const o = u8(); const model = o & 3; p += model === 1 ? 8 : 6; if (o & 4) skipCstr(); return null }
        if (rec === 17) { const enc = u8(); const name = readCstr(); fontDefs.push({ enc, name }); return null }
        if (rec === 18) { u8(); const ns = u8(); skipNibbles(ns); const nsp = u8(); skipNibbles(nsp); const nst = u8(); for (let i = 0; i < nst && p < data.length; i++) if (u8() !== 0) u8(); return null }
        if (rec === 19) { encDefs.push(readCstr()); return null }
      }
      aborted = true
      return null
    } finally {
      depth--
    }
  }

  const readList = (): Element[] => {
    const out: Element[] = []
    const pendingPre: PendingPre[] = []
    while (p < data.length && !aborted) {
      const saved = p, b = u8()
      if (b <= 0) break
      p = saved
      const el = readOne(out, pendingPre)
      if (!el) continue
      if (pendingPre.length) {
        const pre = pendingPre.shift()!
        const base: Element[] = [el]
        // Gom ký hiệu nguyên tố 2 chữ cái (vd: Pu, He, Ra, Th) vào cùng gốc <m:sPre>
        if (isMathRun(el) && /^[A-Z]$/.test(runText(el))) {
          const nextSaved = p, nb = u8()
          if (nb > 0) {
            p = nextSaved
            const nxt = readOne(undefined, undefined)
            if (nxt && isMathRun(nxt) && /^[a-z]$/.test(runText(nxt))) {
              base.push(nxt)
            } else {
              p = nextSaved
            }
          }
        }
        out.push(mPre(doc, normalizeOmmlList(base, doc), pre.sub, pre.sup))
      } else {
        out.push(el)
      }
    }
    for (const pre of pendingPre) out.push(mPre(doc, [mRun(doc, '')], pre.sub, pre.sup))
    return normalizeOmmlList(out, doc)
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
