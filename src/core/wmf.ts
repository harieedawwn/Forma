/** Vẽ công thức MathType (ảnh WMF) thành SVG. Chỉ hiểu các lệnh mà MathType và Word dùng: chữ, nét, đa giác. */
import { esc } from './xml'
const SY: Record<string, string> = Object.fromEntries(('a α b β c χ d δ e ε f φ g γ h η i ι j ϕ k κ l λ m μ n ν o ο p π q θ r ρ s σ t τ u υ v ϖ w ω x ξ y ψ z ζ A Α B Β C Χ D Δ E Ε F Φ G Γ H Η I Ι J ϑ K Κ L Λ M Μ N Ν O Ο P Π Q Θ R Ρ S Σ T Τ U Υ V ς W Ω X Ξ Y Ψ Z Ζ - − * ∗ $ ∃ " ∀ @ ≅ ^ ⊥ \\ ∴ \' ∍').split(' ').reduce<[string, string][]>((o, c, i, a) => (i % 2 || o.push([c, a[i + 1]]), o), []))
const HI: Record<number, string> = { 0xa1: 'ϒ', 0xa2: '′', 0xa3: '≤', 0xa4: '⁄', 0xa5: '∞', 0xab: '↔', 0xac: '←', 0xad: '↑', 0xae: '→', 0xaf: '↓', 0xb0: '°', 0xb1: '±', 0xb2: '″', 0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•', 0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xbc: '…', 0xc4: '⊗', 0xc5: '⊕', 0xc6: '∅', 0xc7: '∩', 0xc8: '∪', 0xc9: '⊃', 0xca: '⊇', 0xcb: '⊄', 0xcc: '⊂', 0xcd: '⊆', 0xce: '∈', 0xcf: '∉', 0xd0: '∠', 0xd1: '∇', 0xd5: '∏', 0xd6: '√', 0xd7: '⋅', 0xd8: '¬', 0xd9: '∧', 0xda: '∨', 0xdb: '⇔', 0xdc: '⇐', 0xdd: '⇑', 0xde: '⇒', 0xdf: '⇓', 0xe1: '⟨', 0xe5: '∑', 0xe6: '⎛', 0xe7: '⎜', 0xe8: '⎝', 0xe9: '⎡', 0xea: '⎢', 0xeb: '⎣', 0xec: '⎧', 0xed: '⎨', 0xee: '⎩', 0xef: '⎪', 0xf1: '⟩', 0xf2: '∫', 0xf3: '⌠', 0xf4: '⎮', 0xf5: '⌡', 0xf6: '⎞', 0xf7: '⎟', 0xf8: '⎠', 0xf9: '⎤', 0xfa: '⎥', 0xfb: '⎦', 0xfc: '⎫', 0xfd: '⎬', 0xfe: '⎭' }
const MX: Record<string, string> = { o: '∘', l: 'ℓ', h: 'ℏ', K: '…', L: '⋯', M: '⋮', O: '⋱', N: '⋰', '@': '≐', a: '⌢', I: '∩', U: '∪', m: '∓', '^': '⊥', P: '∥', Q: '≜' }

interface Font { t: 'f'; size: number; name: string; it: boolean; bold: boolean }
interface Pen { t: 'p'; w: number; c: string; none: boolean }
interface Brush { t: 'b'; c: string; none: boolean }
export function wmfToSvg(u: Uint8Array): string | null {
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength), i16 = (p: number) => v.getInt16(p, true), u16 = (p: number) => v.getUint16(p, true)
  let p = 0, ox = 0, oy = 0, w = 0, h = 0
  if (v.getUint32(0, true) === 0x9ac6cdd7) { ox = i16(6); oy = i16(8); w = i16(10) - ox; h = i16(12) - oy; p = 22 }
  p += u16(p + 2) * 2
  const color = (q: number) => '#' + [u[q], u[q + 1], u[q + 2]].map(x => x.toString(16).padStart(2, '0')).join(''), objs: (Font | Pen | Brush | { t: '' } | null)[] = [], put = (o: Font | Pen | Brush | { t: '' }) => { const i = objs.indexOf(null); if (i >= 0) objs[i] = o; else objs.push(o) }
  let f: Font = { t: 'f', size: 300, name: 'Times New Roman', it: false, bold: false }, pen: Pen = { t: 'p', w: 1, c: '#000', none: false }, br: Brush = { t: 'b', c: '#fff', none: true }, tc = '#000', al = 0, cx = 0, cy = 0; const out: string[] = []
  const stroke = () => pen.none ? 'stroke="none"' : `stroke="${pen.c}" stroke-width="${Math.max(pen.w, h / 60, 1)}"`, fill = () => br.none ? 'none' : br.c
  const text = (x: number, y: number, b: Uint8Array, dx: number[]) => {
    if (al & 1) { x = cx; y = cy }
    const sym = /symbol/i.test(f.name), mx = /mt extra/i.test(f.name), total = dx.reduce((a, c) => a + c, 0)
    if ((al & 6) === 2) x -= total; else if ((al & 6) === 6) x -= total / 2
    if (!(al & 8)) y += f.size * 0.89 // canh theo đỉnh chữ
    let gx = x; const xs: string[] = [], cs: string[] = []
    b.forEach((c, i) => {
      const ch = String.fromCharCode(c), adv = dx[i] ?? f.size * 0.5
      // mũi tên vectơ của MT Extra: u là thân, r là đầu
      if (mx && (ch === 'u' || ch === 'r' || ch === 's')) { const Y = y - f.size * 0.1, e = gx + (ch === 'r' ? Math.min(adv, f.size * 0.3) : adv), k = f.size * 0.08; out.push(`<path d="M${gx} ${Y}H${e}${ch === 'r' ? `M${e - k * 1.7} ${Y - k}L${e} ${Y}L${e - k * 1.7} ${Y + k}` : ''}" fill="none" stroke="${tc}" stroke-width="${f.size * 0.045}"/>`) }
      else if (c > 31) { xs.push(gx.toFixed(0)); cs.push(sym ? (HI[c] ?? SY[ch] ?? ch) : mx ? MX[ch] ?? ch : c >= 0x80 ? new TextDecoder('windows-1252').decode(new Uint8Array([c])) : ch) }
      gx += adv
    })
    if (cs.length) out.push(`<text x="${xs.join(' ')}" y="${y.toFixed(0)}" font-size="${f.size.toFixed(0)}" font-family="${sym || mx ? "'Cambria Math','STIX Two Math','Times New Roman',serif" : `'${esc(f.name.replace(/'/g, ''))}','Times New Roman',serif`}"${f.it ? ' font-style="italic"' : ''}${f.bold ? ' font-weight="bold"' : ''} fill="${tc}" xml:space="preserve">${esc(cs.join(''))}</text>`)
    if (al & 1) cx = gx
  }
  const pts = (q: number, n: number) => Array.from({ length: n }, (_, i) => `${i16(q + i * 4)},${i16(q + i * 4 + 2)}`).join(' ')
  while (p + 6 <= u.length) {
    const len = v.getUint32(p, true) * 2, fn = u16(p + 4), a = p + 6; if (len < 6 || fn === 0) break
    switch (fn) {
      case 0x020b: oy = i16(a); ox = i16(a + 2); break
      case 0x020c: h = Math.abs(i16(a)); w = Math.abs(i16(a + 2)); break
      case 0x02fb: { const z = i16(a); let n = ''; for (let k = a + 18; k < Math.min(p + len, a + 50) && u[k]; k++) n += String.fromCharCode(u[k]); put({ t: 'f', size: z < 0 ? -z : z / 1.15 || 300, name: n, it: u[a + 10] !== 0, bold: i16(a + 8) >= 600 }); break }
      case 0x02fa: put({ t: 'p', none: u16(a) === 5, w: i16(a + 2), c: color(a + 6) }); break
      case 0x02fc: put({ t: 'b', none: u16(a) === 1, c: color(a + 2) }); break
      case 0x00f7: case 0x01f9: case 0x06ff: case 0x0142: put({ t: '' }); break
      case 0x012d: { const o = objs[u16(a)]; if (o?.t === 'f') f = o as Font; if (o?.t === 'p') pen = o as Pen; if (o?.t === 'b') br = o as Brush; break }
      case 0x01f0: objs[u16(a)] = null; break
      case 0x012e: al = u16(a); break
      case 0x0209: tc = color(a); break
      case 0x0214: cy = i16(a); cx = i16(a + 2); break
      case 0x0213: { const y = i16(a), x = i16(a + 2); out.push(`<path d="M${cx} ${cy}L${x} ${y}" ${stroke()}/>`); cx = x; cy = y; break }
      case 0x0521: { const n = i16(a), s = a + 2, e = s + n + (n & 1); text(i16(e + 2), i16(e), u.subarray(s, s + n), []); break }
      case 0x0a32: { const y = i16(a), x = i16(a + 2), n = i16(a + 4), o = u16(a + 6), s = a + 8 + (o & 6 ? 8 : 0), d = s + n + (n & 1), dx: number[] = []; for (let k = 0; k < n && d + k * 2 + 2 <= p + len; k++) dx.push(i16(d + k * 2)); text(x, y, u.subarray(s, s + n), dx); break }
      case 0x0324: out.push(`<polygon points="${pts(a + 2, i16(a))}" fill="${fill()}" ${stroke()}/>`); break
      case 0x0325: out.push(`<polyline points="${pts(a + 2, i16(a))}" fill="none" ${stroke()}/>`); break
      case 0x0538: { const n = u16(a); let q = a + 2 + n * 2, d = ''; for (let k = 0; k < n; k++) { const m = u16(a + 2 + k * 2); d += `M${pts(q, m).replace(/ /g, 'L')}Z`; q += m * 4 } out.push(`<path d="${d}" fill="${fill()}" fill-rule="evenodd" ${stroke()}/>`); break }
      case 0x041b: out.push(`<rect x="${i16(a + 6)}" y="${i16(a + 4)}" width="${i16(a + 2) - i16(a + 6)}" height="${i16(a) - i16(a + 4)}" fill="${fill()}" ${stroke()}/>`); break
      case 0x0418: { const b = i16(a), r = i16(a + 2), t = i16(a + 4), l = i16(a + 6); out.push(`<ellipse cx="${(l + r) / 2}" cy="${(t + b) / 2}" rx="${(r - l) / 2}" ry="${(b - t) / 2}" fill="${fill()}" ${stroke()}/>`); break }
    }
    p += len
  }
  return out.length && w > 0 && h > 0 ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ox} ${oy} ${w} ${h}" width="${w}" height="${h}">${out.join('')}</svg>` : null
}
