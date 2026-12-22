import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { extractEquationNative, latexToOmml, M, mtefToOmml, oleToOmml } from '../src/core/math'
import { ommlToMathml } from '../src/core/omml'
import { openDocx, parseExam } from '../src/core/docx'
import { buildDocx, buildOriginDocx } from '../src/core/build'
import { makePlans, originKey } from '../src/core/shuffle'
import { parseXml, W, xmlString } from '../src/core/xml'

const emptyDoc = () => parseXml(`<w:document xmlns:w="${W}"><w:body/></w:document>`)

/** Tạo file OLE2/CFBF tối giản chứa luồng "Equation Native" với payload MTEF cho unit test. */
function makeOleWithMtef(mtef: Uint8Array): Uint8Array {
  const sec = 512
  // EQNOLEFILEHDR (28 byte) + MTEF
  const stream = new Uint8Array(28 + mtef.length)
  const sdv = new DataView(stream.buffer)
  sdv.setUint16(0, 28, true)
  sdv.setUint32(4, 0x00020000, true)
  sdv.setUint32(8, mtef.length, true)
  stream.set(mtef, 28)

  // Dùng regular sector (miniCutoff = 0) để gọn nhẹ:
  // Header (512) + Sector 0 (FAT) + Sector 1 (Directory) + Sector 2 (Equation Native)
  const totalSects = 3
  const buf = new Uint8Array(sec * (1 + totalSects))
  const dv = new DataView(buf.buffer)
  buf.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0)
  dv.setUint16(0x18, 0x003e, true)
  dv.setUint16(0x1a, 0x0003, true)
  dv.setUint16(0x1c, 0xfffe, true)
  dv.setUint16(0x1e, 9, true) // 512 byte
  dv.setUint16(0x20, 6, true) // 64 byte
  dv.setUint32(0x2c, 1, true) // 1 FAT sector
  dv.setUint32(0x30, 1, true) // firstDir = sector 1
  dv.setUint32(0x38, 0, true) // miniCutoff = 0 -> đọc thẳng từ FAT
  dv.setUint32(0x3c, 0xfffffffe, true)
  dv.setUint32(0x40, 0, true)
  dv.setUint32(0x44, 0xfffffffe, true)
  dv.setUint32(0x48, 0, true)
  dv.setUint32(0x4c, 0, true) // DIFAT[0] = sector 0
  for (let i = 1; i < 109; i++) dv.setUint32(0x4c + i * 4, 0xffffffff, true)

  // Sector 0: FAT
  const fatOff = sec
  dv.setUint32(fatOff + 0, 0xfffffffd, true) // FATSECT
  dv.setUint32(fatOff + 4, 0xfffffffe, true) // Dir END
  dv.setUint32(fatOff + 8, 0xfffffffe, true) // Stream END
  for (let i = 3; i < 128; i++) dv.setUint32(fatOff + i * 4, 0xffffffff, true)

  // Sector 1: Directory (Entry 0 = Root Entry, Entry 1 = Equation Native)
  const writeDir = (idx: number, name: string, type: number, start: number, size: number) => {
    const o = sec * 2 + idx * 128
    for (let i = 0; i < name.length; i++) dv.setUint16(o + i * 2, name.charCodeAt(i), true)
    dv.setUint16(o + name.length * 2, 0, true)
    dv.setUint16(o + 0x40, (name.length + 1) * 2, true)
    buf[o + 0x42] = type
    dv.setUint32(o + 0x74, start, true)
    dv.setUint32(o + 0x78, size, true)
  }
  writeDir(0, 'Root Entry', 5, 0xfffffffe, 0)
  writeDir(1, 'Equation Native', 2, 2, stream.length)

  // Sector 2: Stream data
  buf.set(stream, sec * 3)
  return buf
}

/** Tạo MTEF v5 tối giản cho phân số a/b. */
function makeMtefV5Frac(): Uint8Array {
  return new Uint8Array([
    5, 1, 1, 5, 0, // header: v5, Win, MathType 5.0
    0x4d, 0x54, 0x00, // applicationKey "MT\0"
    1, // inline
    // TMPL(3), opt=0, sel=14(FRACT), var=0, tmplOpt=0
    3, 0, 14, 0, 0,
    // LINE(1), opt=0, CHAR(2), opt=0, tf=128+3(Variable), 'a'(0x0061), END(0)
    1, 0, 2, 0, 131, 0x61, 0x00, 0,
    // LINE(1), opt=0, CHAR(2), opt=0, tf=128+3(Variable), 'b'(0x0062), END(0)
    1, 0, 2, 0, 131, 0x62, 0x00, 0,
    0, // END TMPL
    0, // END root
  ])
}

async function makeTestDocx(bodyXml: string, extraFiles?: Record<string, Uint8Array | string>, extraRels = ''): Promise<Uint8Array> {
  const z = new JSZip()
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const S = 'http://schemas.openxmlformats.org'
  z.file('[Content_Types].xml', `${H}<Types xmlns="${S}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)
  z.file('_rels/.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${S}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
  z.file('word/_rels/document.xml.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships">${extraRels}</Relationships>`)
  z.file('word/document.xml', `${H}<w:document xmlns:w="${W}" xmlns:m="${M}" xmlns:r="${S}/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><w:body>${bodyXml}<w:sectPr/></w:body></w:document>`)
  if (extraFiles) for (const [k, v] of Object.entries(extraFiles)) z.file(k, v)
  return z.generateAsync({ type: 'uint8array' })
}

describe('Chuyển đổi LaTeX sang OMML', () => {
  it('chuyển các cấu trúc Vật lí & Toán THPT sang OMML và MathML hợp lệ', () => {
    const doc = emptyDoc()
    const om = latexToOmml(String.raw`W_đ = \frac{1}{2}mv^2 + \sqrt[3]{\alpha\omega} \cdot \vec{v} + \overline{x} \pm \Delta \le \infty`, doc)!
    expect(om).toBeTruthy()
    expect(om.localName).toBe('oMath')
    expect(om.getElementsByTagNameNS(M, 'f').length).toBe(1)
    expect(om.getElementsByTagNameNS(M, 'rad').length).toBe(1)
    expect(om.getElementsByTagNameNS(M, 'sSub').length).toBe(1)
    expect(om.getElementsByTagNameNS(M, 'sSup').length).toBe(1)
    expect(om.getElementsByTagNameNS(M, 'acc').length).toBe(1)
    expect(om.getElementsByTagNameNS(M, 'bar').length).toBe(1)

    const ml = ommlToMathml(om)
    expect(ml).toContain('<mfrac>')
    expect(ml).toContain('<mroot>')
    expect(ml).toContain('<mi>W</mi>')
    expect(ml).toContain('<mi>đ</mi>')
    expect(ml).toContain('<mi>α</mi>')
    expect(ml).toContain('<mi>ω</mi>')
    expect(ml).toContain('<mi mathvariant="normal">∞</mi>')
    expect(ml).toContain('±')
    expect(ml).toContain('≤')
  })

  it('hỗ trợ hàm lượng giác, log, giới hạn, ngoặc co giãn và \\text', () => {
    const doc = emptyDoc()
    const om = latexToOmml(String.raw`\lim_{x \to 0} \frac{\sin x}{x} = 1, \left(\log_2 a\right) \text{ m/s}`, doc)!
    const ml = ommlToMathml(om)
    expect(ml).toContain('<mtext>lim</mtext>')
    expect(ml).toContain('<mtext>sin</mtext>')
    expect(ml).toContain('<mtext>log</mtext>')
    expect(ml).toContain('<mtext>m</mtext><mo>/</mo><mtext>s</mtext>')
    expect(ml).toContain('→')
    expect(ml).toContain('fence="true"')
  })

  it('hỗ trợ công thức display với oMathPara', () => {
    const doc = emptyDoc()
    const om = latexToOmml(String.raw`\frac{a+b}{c}`, doc, true)!
    expect(om.localName).toBe('oMathPara')
    expect(ommlToMathml(om)).toContain('display="block"')
  })
})

describe('MathType OLE (MTEF v5) và cơ chế giữ ảnh an toàn', () => {
  it('trích và chuyển MathType MTEF v5 phân số sang OMML', () => {
    const ole = makeOleWithMtef(makeMtefV5Frac())
    const mtef = extractEquationNative(ole)
    expect(mtef).toBeTruthy()
    const doc = emptyDoc()
    const om = oleToOmml(ole, doc)!
    expect(om).toBeTruthy()
    expect(om.localName).toBe('oMath')
    const ml = ommlToMathml(om)
    expect(ml).toContain('<mfrac>')
    expect(ml).toContain('<mi>a</mi>')
    expect(ml).toContain('<mi>b</mi>')
  })

  it('trả về null an toàn khi gặp MTEF hỏng hoặc template chưa hỗ trợ hoặc PUA lạ', () => {
    const doc = emptyDoc()
    expect(oleToOmml(new Uint8Array([1, 2, 3, 4]), doc)).toBeNull()
    // MTEF v5 với template lạ (selector = 99) -> phải từ chối để giữ ảnh WMF/EMF gốc
    const badMtef = new Uint8Array([5, 1, 1, 5, 0, 0, 1, 3, 0, 99, 0, 0, 0, 0])
    expect(mtefToOmml(badMtef, doc)).toBeNull()
    // Ký tự PUA không xác định (0xE123) -> giữ ảnh fallback
    const badPua = new Uint8Array([5, 1, 1, 5, 0, 0, 1, 2, 0, 131, 0x23, 0xe1, 0])
    expect(mtefToOmml(badPua, doc)).toBeNull()
  })

  it('giữ đúng ký tự MT Extra (ℓ, ℏ), Symbol PUA (α, °, Ω) và dọn khoảng trắng quanh toán tử, dấu phẩy', () => {
    const mtef = (body: number[]) => new Uint8Array([5, 1, 1, 5, 0, 0x4d, 0x54, 0, 1, ...body, 0])
    const cstr = (s: string) => [...s].map(c => c.charCodeAt(0)).concat(0)
    const fontDef = (enc: number, name: string) => [17, enc, ...cstr(name)]
    const ch16 = (tf: number, code: number) => [2, 0, 128 + tf, code & 0xff, (code >> 8) & 0xff]
    const chNoMt8 = (tf: number, fp: number) => [2, 0x24, 128 + tf, fp]
    const line = (body: number[]) => [1, 0, ...body, 0]

    const doc = emptyDoc()

    // 1) "ℓ = 35,0 cm" với FONT_DEF "MT Extra" (typeface = -1, NO_MTCODE fp=0x6C) và khoảng trắng quanh "="
    const ellEq = mtef([
      ...fontDef(4, 'MT Extra'),
      ...chNoMt8(-1, 0x6c), // ℓ từ MT Extra
      ...ch16(6, 0xef02), // thin space trước =
      ...ch16(6, 0x003d), // =
      ...ch16(6, 0xef02), // thin space sau =
      ...ch16(8, 0x0033), ...ch16(8, 0x0035), ...ch16(8, 0x002c), ...ch16(8, 0x0030), // 35,0
      ...ch16(1, 0x0020), ...ch16(1, 0x0063), ...ch16(1, 0x006d), // " cm"
    ])
    const omEll = mtefToOmml(ellEq, doc)!
    expect(omEll).toBeTruthy()
    const ellText = omEll.textContent ?? ''
    expect(ellText).toBe('ℓ=35,0 cm')
    expect(ellText).not.toContain('l=')

    // 2) "α ," có khoảng trắng thừa trước dấu phẩy + Windows Symbol PUA (° và Ω) + ℏ từ fnMTEXTRA (tf=11)
    const symEq = mtef([
      ...ch16(4, 0xf061), // α (Symbol PUA)
      ...ch16(6, 0xef02), // thin space thừa trước dấu phẩy
      ...ch16(1, 0x002c), // ,
      ...ch16(1, 0x0020),
      ...ch16(8, 0x0039), ...ch16(8, 0x0030), ...ch16(6, 0xf0b0), // 90°
      ...ch16(1, 0x0020),
      ...ch16(5, 0xf057), // Ω
      ...chNoMt8(11, 0x68), // ℏ (MT Extra)
    ])
    const omSym = mtefToOmml(symEq, doc)!
    expect(omSym).toBeTruthy()
    const symText = omSym.textContent ?? ''
    expect(symText).toContain('α,')
    expect(symText).not.toContain('α ,')
    expect(symText).toContain('90°')
    expect(symText).toContain('Ω')
    expect(symText).toContain('ℏ')

    // 3) "| e_c |= B ℓ v ." với dấu | tách rời và khoảng trắng thừa -> <m:d beg="|" end="|"> sạch + Bℓv.
    const absLoose = mtef([
      ...ch16(6, 0x007c), // |
      ...ch16(6, 0xef02), // space thừa bên trong |
      ...ch16(3, 0x0065), // e
      3, 0, 30, 0, 0, ...line(ch16(3, 0x0063)), 0, // _c
      ...ch16(6, 0xef02), // space thừa trước |
      ...ch16(6, 0x007c), // |
      ...ch16(6, 0x003d), // =
      ...ch16(6, 0xef02),
      ...ch16(3, 0x0042), // B
      ...ch16(6, 0xef01), // 1pt kerning nudge
      ...chNoMt8(11, 0x6c), // ℓ
      ...ch16(6, 0xef01),
      ...ch16(3, 0x0076), // v
      ...ch16(6, 0xef02), // space thừa trước dấu chấm
      ...ch16(1, 0x002e), // .
    ])
    const omAbs = mtefToOmml(absLoose, doc)!
    expect(omAbs).toBeTruthy()
    const dels = omAbs.getElementsByTagNameNS(M, 'd')
    expect(dels.length).toBe(1)
    expect(dels[0].getElementsByTagNameNS(M, 'begChr')[0].getAttributeNS(M, 'val')).toBe('|')
    expect(dels[0].getElementsByTagNameNS(M, 'endChr')[0].getAttributeNS(M, 'val')).toBe('|')
    expect(dels[0].textContent).toBe('ec')
    const absXml = new XMLSerializer().serializeToString(omAbs)
    expect(absXml).toContain('=Bℓv.')
    expect(absXml).not.toContain(' .')

    // 4) Template tmBAR (sel=4) có ký tự trang trí '|' trước slot LINE vẫn giữ đúng nội dung trong <m:d>
    const absTmpl = mtef([
      3, 0, 4, 3, 0, // TMPL tmBAR, var=3 (trái+phải)
      ...ch16(6, 0x007c), // ký tự trang trí '|'
      ...line([...ch16(3, 0x0078)]), // slot nội dung 'x'
      ...ch16(6, 0x007c), // ký tự trang trí '|'
      0,
    ])
    const omTmpl = mtefToOmml(absTmpl, doc)!
    expect(omTmpl).toBeTruthy()
    expect(omTmpl.getElementsByTagNameNS(M, 'd').length).toBe(1)
    expect(omTmpl.textContent).toBe('x')

    // 5) Ký hiệu hạt nhân ²³⁸₉₄Pu bằng prescript (sel=32, var=1 tvSU_PRECEDES) -> <m:sPre>
    const nuclear = mtef([
      3, 0, 32, 1, 0, // tmSUBSUP + tvSU_PRECEDES
      ...line([...ch16(8, 0x0039), ...ch16(8, 0x0034)]), // sub: 94
      ...line([...ch16(8, 0x0032), ...ch16(8, 0x0033), ...ch16(8, 0x0038)]), // sup: 238
      0,
      ...ch16(1, 0x0050), ...ch16(1, 0x0075), // Pu
    ])
    const omNuc = mtefToOmml(nuclear, doc)!
    expect(omNuc).toBeTruthy()
    const pre = omNuc.getElementsByTagNameNS(M, 'sPre')
    expect(pre.length).toBe(1)
    expect(pre[0].getElementsByTagNameNS(M, 'sub')[0].textContent).toBe('94')
    expect(pre[0].getElementsByTagNameNS(M, 'sup')[0].textContent).toBe('238')
    expect(pre[0].getElementsByTagNameNS(M, 'e')[0].textContent).toBe('Pu')
    expect(ommlToMathml(omNuc)).toContain('<mmultiscripts>')
  })

  it('tuân thủ quy ước KHTN: biến 1 chữ cái nghiêng, đơn vị/hàm/Hóa-Sinh đứng, và có <w:rPr> Cambria Math', () => {
    const mtef = (body: number[]) => new Uint8Array([5, 1, 1, 5, 0, 0x4d, 0x54, 0, 1, ...body, 0])
    const ch16 = (tf: number, code: number) => [2, 0, 128 + tf, code & 0xff, (code >> 8) & 0xff]
    const line = (body: number[]) => [1, 0, ...body, 0]
    const isUprightRun = (r: Element) => {
      const mPr = Array.from(r.childNodes).find((n): n is Element => n.nodeType === 1 && (n as Element).namespaceURI === M && (n as Element).localName === 'rPr')
      return !!(mPr && (mPr.getElementsByTagNameNS(M, 'nor').length || mPr.getElementsByTagNameNS(M, 'sty')[0]?.getAttributeNS(M, 'val') === 'p'))
    }
    const hasCambriaWPr = (r: Element) => {
      const wPr = Array.from(r.childNodes).find((n): n is Element => n.nodeType === 1 && (n as Element).namespaceURI === W && (n as Element).localName === 'rPr')
      const rf = wPr?.getElementsByTagNameNS(W, 'rFonts')[0]
      return rf?.getAttributeNS(W, 'ascii') === 'Cambria Math'
        && rf?.getAttributeNS(W, 'hAnsi') === 'Cambria Math'
        && rf?.getAttributeNS(W, 'eastAsia') === 'Times New Roman'
        && rf?.getAttributeNS(W, 'cs') === 'Times New Roman'
    }

    const doc = emptyDoc()

    // 1) Biến 1 chữ cái độc lập (m, v, t, g, l, k, A, x, Q, T, I, U, R, B, e, ℓ) kể cả nhập ở kiểu Text (tf=1) vẫn xuất nghiêng toán học + Cambria Math
    for (const sym of ['m', 'v', 't', 'g', 'l', 'k', 'A', 'x', 'Q', 'T', 'I', 'U', 'R', 'B', 'e', 'ℓ']) {
      const om = mtefToOmml(mtef(ch16(1, sym.charCodeAt(0))), doc)!
      const runs = Array.from(om.getElementsByTagNameNS(M, 'r'))
      expect(runs.length, sym).toBe(1)
      expect(isUprightRun(runs[0]), sym).toBe(false)
      expect(hasCambriaWPr(runs[0]), sym).toBe(true)
    }

    // 2) Đơn vị vật lí sau số (cm, m/s, rad/s, s, kg, Hz, Ω, °C, J, W, N, V, A) đứng; biến đứng trước "=" nghiêng
    const phys = mtefToOmml(mtef([
      ...ch16(1, 'v'.charCodeAt(0)), // v nhập bằng Text -> phải về nghiêng
      ...ch16(6, '='.charCodeAt(0)),
      ...ch16(8, '1'.charCodeAt(0)), ...ch16(8, '0'.charCodeAt(0)),
      ...ch16(3, ' '.charCodeAt(0)), ...ch16(3, 'm'.charCodeAt(0)), ...ch16(3, '/'.charCodeAt(0)), ...ch16(3, 's'.charCodeAt(0)), // m/s nhập bằng Variable -> phải về đứng
    ]), doc)!
    const physRuns = Array.from(phys.getElementsByTagNameNS(M, 'r'))
    expect(physRuns.every(hasCambriaWPr)).toBe(true)
    const vRun = physRuns.find(r => (r.textContent ?? '').includes('v'))!
    const unitRun = physRuns.find(r => (r.textContent ?? '').includes('m/s'))!
    expect(isUprightRun(vRun)).toBe(false)
    expect(isUprightRun(unitRun)).toBe(true)

    // Đơn vị 1 chữ cái sau số có dấu cách (t = 5 s) đứng, nhưng 2m (nhân đại số không dấu cách) giữ nghiêng
    const timeOm = mtefToOmml(mtef([
      ...ch16(3, 't'.charCodeAt(0)), ...ch16(6, '='.charCodeAt(0)),
      ...ch16(8, '5'.charCodeAt(0)), ...ch16(3, ' '.charCodeAt(0)), ...ch16(3, 's'.charCodeAt(0)),
    ]), doc)!
    const sRun = Array.from(timeOm.getElementsByTagNameNS(M, 'r')).find(r => r.textContent?.trim() === 's')!
    expect(isUprightRun(sRun)).toBe(true)

    const algOm = latexToOmml('W = 2mv^2', doc)!
    expect(Array.from(algOm.getElementsByTagNameNS(M, 'r')).every(r => !isUprightRun(r) && hasCambriaWPr(r))).toBe(true)

    // 3) Hóa học & Sinh học: H₂SO₄, Fe²⁺, mũi tên ⇌ / → / ↑ / ↓, t°, mạch ADN 5' → 3'
    const chemOm = latexToOmml(String.raw`\ce{H2SO4} + \ce{Fe^{2+}} \rightleftharpoons \ce{H2 ^}`, doc)!
    const chemRuns = Array.from(chemOm.getElementsByTagNameNS(M, 'r'))
    expect(chemRuns.every(hasCambriaWPr)).toBe(true)
    for (const elSym of ['H', 'S', 'O', 'Fe']) {
      const r = chemRuns.find(x => x.textContent === elSym)!
      expect(r, elSym).toBeTruthy()
      expect(isUprightRun(r), elSym).toBe(true)
    }
    expect(chemOm.textContent).toContain('⇌')
    expect(chemOm.textContent).toContain('↑')

    // Hóa học từ LaTeX thuần không dùng \ce (H_2SO_4 và Fe^{2+} và t^\circ) cũng tự chuẩn hóa đứng
    const rawChem = latexToOmml(String.raw`H_2SO_4,\ Fe^{2+},\ t^\circ`, doc)!
    const rawChemRuns = Array.from(rawChem.getElementsByTagNameNS(M, 'r'))
    expect(isUprightRun(rawChemRuns.find(r => r.textContent === 'H')!)).toBe(true)
    expect(isUprightRun(rawChemRuns.find(r => r.textContent === 'Fe')!)).toBe(true)
    expect(isUprightRun(rawChemRuns.find(r => r.textContent === 't')!)).toBe(true)

    // Sinh học: mạch ADN 5' → 3'
    const dnaOm = latexToOmml(String.raw`5' \to 3'`, doc)!
    expect(dnaOm.textContent).toBe('5′→3′')
    expect(Array.from(dnaOm.getElementsByTagNameNS(M, 'r')).every(hasCambriaWPr)).toBe(true)

    // Hàm toán học (sin, cos, tan, log, ln) trong MTEF Variable style vẫn xuất đứng
    const fnOm = mtefToOmml(mtef([
      ...ch16(3, 's'.charCodeAt(0)), ...ch16(3, 'i'.charCodeAt(0)), ...ch16(3, 'n'.charCodeAt(0)),
      3, 0, 1, 3, 0, ...line([ch16(3, 'x'.charCodeAt(0))].flat()), 0,
    ]), doc)!
    const sinRun = Array.from(fnOm.getElementsByTagNameNS(M, 'r')).find(r => r.textContent === 'sin')!
    expect(isUprightRun(sinRun)).toBe(true)
  })
})

describe('Tích hợp đa định dạng vào .docx và xuất thống nhất OMML', () => {
  it('đọc đề trộn LaTeX (tách run), OMML, MathType hợp lệ và MathType phức tạp; giữ ảnh khi lỗi', async () => {
    const goodOle = makeOleWithMtef(makeMtefV5Frac())
    const badOle = makeOleWithMtef(new Uint8Array([5, 1, 1, 5, 0, 0, 1, 3, 0, 99, 0, 0, 0, 0]))
    const S = 'http://schemas.openxmlformats.org'
    const rels = [
      `<Relationship Id="rIdOle1" Type="${S}/officeDocument/2006/relationships/oleObject" Target="embeddings/oleObject1.bin"/>`,
      `<Relationship Id="rIdOle2" Type="${S}/officeDocument/2006/relationships/oleObject" Target="embeddings/oleObject2.bin"/>`,
      `<Relationship Id="rIdImg1" Type="${S}/officeDocument/2006/relationships/image" Target="media/image1.wmf"/>`,
      `<Relationship Id="rIdImg2" Type="${S}/officeDocument/2006/relationships/image" Target="media/image2.wmf"/>`,
    ].join('')

    const body = [
      // Câu 1: LaTeX bị Word tách qua nhiều run + giữ nguyên tiền tệ $100 và $200
      `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu 1. </w:t></w:r><w:r><w:t xml:space="preserve">Tính $W_</w:t></w:r><w:r><w:t xml:space="preserve">đ = \\frac{1}{2}mv^2$ với giá $100 và $200.</w:t></w:r></w:p>`,
      // Đáp án A (gạch chân đúng, dùng \(...\)), B (MathType hợp lệ), C (MathType phức tạp -> fallback ảnh), D (OMML gốc)
      `<w:p><w:r><w:rPr><w:b/><w:u w:val="single"/></w:rPr><w:t>A. </w:t></w:r><w:r><w:t>\\(x^2 + 1\\)</w:t></w:r></w:p>`,
      `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>B. </w:t></w:r><w:r><w:object><v:shape style="width:12pt;height:18pt"><v:imagedata r:id="rIdImg1"/></v:shape><o:OLEObject Type="Embed" ProgID="Equation.DSMT4" r:id="rIdOle1"/></w:object></w:r></w:p>`,
      `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>C. </w:t></w:r><w:r><w:object><v:shape style="width:12pt;height:18pt"><v:imagedata r:id="rIdImg2"/></v:shape><o:OLEObject Type="Embed" ProgID="Equation.DSMT4" r:id="rIdOle2"/></w:object></w:r></w:p>`,
      `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>D. </w:t></w:r><m:oMath><m:r><m:t>E=mc</m:t></m:r></m:oMath></w:p>`,
    ].join('')

    const raw = await makeTestDocx(body, {
      'word/embeddings/oleObject1.bin': goodOle,
      'word/embeddings/oleObject2.bin': badOle,
      'word/media/image1.wmf': new Uint8Array([0]),
      'word/media/image2.wmf': new Uint8Array([0]),
    }, rels)

    const src = await openDocx(raw)
    const p = parseExam(src)
    expect(p.questions.length).toBe(1)
    expect(originKey(p).p1).toEqual(['A'])

    // 4 công thức đã về OMML (Câu 1 LaTeX + A LaTeX + B MathType + D OMML), còn C giữ ảnh WMF gốc
    const xml = xmlString(p.doc)
    expect(p.doc.getElementsByTagNameNS(M, 'oMath').length).toBe(4)
    expect(xml).toContain('$100 và $200')
    expect(xml).not.toContain('rIdOle1')
    expect(xml).toContain('rIdImg2') // fallback giữ nguyên ảnh cho MathType phức tạp

    // Round-trip xuất đề gốc và đề trộn đều giữ chuẩn OMML thống nhất
    const origBytes = await buildOriginDocx(src)
    const origParsed = parseExam(await openDocx(origBytes))
    expect(origParsed.doc.getElementsByTagNameNS(M, 'oMath').length).toBe(4)
    expect(originKey(origParsed).p1).toEqual(['A'])

    const plan = makePlans(p, { count: 1, start: '101', questions: false, options: true, lockQ: [], lockO: [], header: false }, 'seed')[0]
    const mixBytes = await buildDocx(src, plan)
    const mixParsed = parseExam(await openDocx(mixBytes))
    expect(mixParsed.doc.getElementsByTagNameNS(M, 'oMath').length).toBe(4)
  })
})
