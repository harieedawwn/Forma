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

  it('trả về null an toàn khi gặp MTEF hỏng hoặc template chưa hỗ trợ', () => {
    const doc = emptyDoc()
    expect(oleToOmml(new Uint8Array([1, 2, 3, 4]), doc)).toBeNull()
    // MTEF v5 với template lạ (selector = 99) -> phải từ chối để giữ ảnh WMF/EMF gốc
    const badMtef = new Uint8Array([5, 1, 1, 5, 0, 0, 1, 3, 0, 99, 0, 0, 0, 0])
    expect(mtefToOmml(badMtef, doc)).toBeNull()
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
