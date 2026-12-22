import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { applyPlan, buildDocx, buildOriginDocx, chooseMcLayout, headerBlock } from '../src/core/build'
import { openDocx, paraText, parseExam } from '../src/core/docx'
import { blocks as renderBlocks } from '../src/core/html'
import { buildDocxFromPdfBlocks, groupPdfTextItems } from '../src/core/pdfImport'
import { makePlans, originKey, resolveCodes } from '../src/core/shuffle'
import { child, kids, parseXml, W, wval } from '../src/core/xml'

async function makeSimpleDocx(bodyXml: string, footerXml?: string): Promise<Uint8Array> {
  const z = new JSZip()
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const S = 'http://schemas.openxmlformats.org'
  const R = `${S}/officeDocument/2006/relationships`
  const ftrOverride = footerXml
    ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
    : ''
  const ftrRel = footerXml
    ? `<Relationship Id="rIdFtr1" Type="${R}/footer" Target="footer1.xml"/>`
    : ''
  const ftrRef = footerXml ? '<w:footerReference w:type="default" r:id="rIdFtr1"/>' : ''
  z.file('[Content_Types].xml', `${H}<Types xmlns="${S}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${ftrOverride}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)
  z.file('_rels/.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`)
  z.file('word/_rels/document.xml.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships">${ftrRel}</Relationships>`)
  if (footerXml) z.file('word/footer1.xml', `${H}${footerXml}`)
  z.file('word/document.xml', `${H}<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${bodyXml}<w:sectPr>${ftrRef}</w:sectPr></w:body></w:document>`)
  return z.generateAsync({ type: 'uint8array' })
}

describe('Xuất đề trộn chuẩn Word: nhãn đen đậm, bố cục đáp án, tiêu đề BGD và chân trang', () => {
  it('xoá sạch màu đỏ/gạch chân/tô nền đáp án và ép mọi nhãn A–D, a–d luôn in đậm màu đen', async () => {
    const body = [
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>PHẦN I.</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu 1. </w:t></w:r><w:r><w:t>Đơn vị công suất?</w:t></w:r></w:p>',
      // Nhãn không đậm + đáp án D tô đỏ cả chữ cái, dấu chấm và nội dung + tô nền vàng
      '<w:p><w:r><w:t>A. </w:t></w:r><w:r><w:t>Jun</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>B. </w:t></w:r><w:r><w:t>Niutơn</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>C. </w:t></w:r><w:r><w:t>Vôn</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:color w:val="FF0000"/><w:u w:val="single"/><w:highlight w:val="yellow"/></w:rPr><w:t>D.</w:t></w:r><w:r><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t xml:space="preserve"> Oát</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>PHẦN II.</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu 1. </w:t></w:r><w:r><w:t>Nhận định:</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:color w:val="C00000"/><w:u w:val="single"/></w:rPr><w:t>a) </w:t></w:r><w:r><w:t>Đúng</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>b) </w:t></w:r><w:r><w:t>Sai</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>c) </w:t></w:r><w:r><w:t>Sai</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>d) </w:t></w:r><w:r><w:t>Sai</w:t></w:r></w:p>',
    ].join('')

    const src = await openDocx(await makeSimpleDocx(body))
    const p = parseExam(src)
    expect(originKey(p)).toEqual({ p1: ['D'], p2: ['ĐSSS'], p3: [] })

    const plan = makePlans(p, { count: 1, start: '1202', questions: false, options: true, lockQ: [], lockO: [], header: false }, 's1')[0]
    const outBytes = await buildDocx(src, plan)
    const outSrc = await openDocx(outBytes)
    const outParsed = parseExam(outSrc)

    // Đề xuất ra không rò rỉ đáp án, không còn màu đỏ/highlight/underline
    expect(outSrc.xml).not.toContain('FF0000')
    expect(outSrc.xml).not.toContain('C00000')
    expect(outSrc.xml).not.toContain('highlight')
    expect(outSrc.xml).not.toContain('<w:u ')
    expect(outParsed.questions[0].answer).toBe('')
    expect(outParsed.questions[1].answer).toBe('SSSS')
    expect(outParsed.questions[1].warn).toContain('allFalse')

    // Mọi nhãn A./B./C./D. và a)/b)/c)/d) đều có <w:b/> và màu đen 000000
    for (const q of outParsed.questions) {
      expect(q.slots.length).toBe(4)
      for (const sl of q.slots) {
        const labelRun = sl.label.find(r => r.localName === 'r' && /[A-Da-d]/.test(r.textContent ?? ''))!
        expect(labelRun).toBeTruthy()
        const pr = child(labelRun, 'rPr')
        expect(child(pr, 'b')).toBeTruthy()
        expect(wval(child(pr, 'color'))).toBe('000000')
      }
    }
  })

  it('tự động chia bố cục 4 cột / 2×2 / 1 cột theo độ dài phương án trắc nghiệm', async () => {
    const mcQ = (n: number, opts: [string, string, string, string]) => [
      `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu ${n}. </w:t></w:r><w:r><w:t>Câu hỏi ${n}</w:t></w:r></w:p>`,
      ...opts.map((o, i) => `<w:p><w:r><w:rPr><w:b/>${i === 0 ? '<w:u w:val="single"/>' : ''}</w:rPr><w:t>${'ABCD'[i]}. </w:t></w:r><w:r><w:t>${o}</w:t></w:r></w:p>`),
    ].join('')

    const body = [
      mcQ(1, ['1 s.', '2 s.', '3 s.', '4 s.']), // ngắn (<= 18) -> 4 cột (1 hàng)
      mcQ(2, ['Chuyển động thẳng biến đổi đều.', 'Chuyển động tròn đều quanh tâm.', 'Dao động điều hoà theo thời gian.', 'Rơi tự do không vận tốc ban đầu.']), // trung bình (<= 42) -> 2×2 (2 hàng)
      mcQ(3, ['Phương án rất dài vượt quá bốn mươi hai ký tự để kiểm tra chế độ một cột mỗi hàng.', 'Ngắn.', 'Ngắn.', 'Ngắn.']), // dài (> 42) -> 1 cột (4 hàng)
    ].join('')

    const src = await openDocx(await makeSimpleDocx(body))
    const p = parseExam(src)
    expect(p.questions.map(chooseMcLayout)).toEqual([4, 2, 1])

    const plan = makePlans(p, { count: 1, start: '101', questions: false, options: false, lockQ: [], lockO: [], header: false }, 's2')[0]
    applyPlan(p, plan)

    const paras = kids(p.body).filter(k => k.localName === 'p')
    // Q1: 1 stem + 1 option row (4 cols) = 2 paras
    // Q2: 1 stem + 2 option rows (2x2) = 3 paras
    // Q3: 1 stem + 4 option rows (1 col) = 5 paras
    expect(paras.length).toBe(2 + 3 + 5)
    expect(paraText(paras[1])).toContain('\tB. ')
    expect(paraText(paras[1])).toContain('\tD. ')
    expect(paraText(paras[3])).toContain('\tB. ')
    expect(paraText(paras[4])).toContain('\tD. ')
    expect(paraText(paras[6])).not.toContain('\t')
  })

  it('tạo khung tiêu đề chuẩn BGD (NUMPAGES, Họ tên/SBD, ô khung Mã đề) và chân trang căn phải không chèn Mã đề nổi', async () => {
    const existingHeadBody = [
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>SỞ GD&amp;ĐT — ĐỀ KIỂM TRA</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu 1. </w:t></w:r><w:r><w:t>1 + 1 = ?</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/><w:u w:val="single"/></w:rPr><w:t>A. </w:t></w:r><w:r><w:t>2</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>B. </w:t></w:r><w:r><w:t>3</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>C. </w:t></w:r><w:r><w:t>4</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>D. </w:t></w:r><w:r><w:t>5</w:t></w:r></w:p>',
    ].join('')

    // 1) Không bật auto header và đề đã có tiêu đề không chứa "Mã đề": KHÔNG chèn dòng "Mã đề" nổi lên đầu trang
    const srcNoHdr = await openDocx(await makeSimpleDocx(existingHeadBody))
    const p1 = parseExam(srcNoHdr)
    const plan1 = makePlans(p1, { count: 1, start: '1202', questions: false, options: false, lockQ: [], lockO: [], header: false }, 's3')[0]
    const bytes1 = await buildDocx(srcNoHdr, plan1)
    const z1 = await JSZip.loadAsync(bytes1)
    const doc1 = parseXml(await z1.file('word/document.xml')!.async('string'))
    const firstParaText = paraText(kids(child(doc1.documentElement, 'body')!)[0])
    expect(firstParaText).toContain('SỞ GD&ĐT')
    expect(firstParaText).not.toContain('Mã đề 1202')
    // Chân trang tự sinh căn phải theo mẫu "Trang {PAGE}/{NUMPAGES} - Mã đề 1202"
    const ftr1 = await z1.file('word/footerForma.xml')!.async('string')
    expect(ftr1).toContain('w:val="right"')
    expect(ftr1).toContain('Trang ')
    expect(ftr1).toContain('PAGE')
    expect(ftr1).toContain('NUMPAGES')
    expect(ftr1).toContain(' - Mã đề 1202')

    // 2) Đề đã có footer1.xml chỉ có "Trang 1/3" không có "Mã đề": tự nối thêm " - Mã đề 1202"
    const existFtr = `<w:ftr xmlns:w="${W}"><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t>Trang 1/3</w:t></w:r></w:p></w:ftr>`
    const srcWithFtr = await openDocx(await makeSimpleDocx(existingHeadBody, existFtr))
    const bytes2 = await buildDocx(srcWithFtr, plan1)
    const z2 = await JSZip.loadAsync(bytes2)
    const ftr2 = await z2.file('word/footer1.xml')!.async('string')
    expect(ftr2).toContain('Trang 1/3')
    expect(ftr2).toContain(' - Mã đề 1202')

    // 3) Khung tiêu đề chuẩn BGD khi bật header
    const doc = parseXml(`<w:document xmlns:w="${W}"><w:body/></w:document>`)
    const tbl = headerBlock(doc, {
      school: 'THPT Trần Quốc Toản — Đồng Tháp',
      examType: 'ĐỀ KIỂM TRA GIỮA KỲ I',
      exam: 'Kỳ thi thử tốt nghiệp THPT',
      subject: 'Vật lí',
      minutes: 50,
      pagesHint: 4,
    }, '1202')
    const xml = new XMLSerializer().serializeToString(tbl)
    expect(xml).toContain('THPT TRẦN QUỐC TOẢN — ĐỒNG THÁP')
    expect(xml).toContain('ĐỀ KIỂM TRA GIỮA KỲ I')
    expect(xml).toContain('NUMPAGES')
    expect(xml).toContain('KỲ THI THỬ TỐT NGHIỆP THPT')
    expect(xml).toContain('Môn thi: VẬT LÍ')
    expect(xml).toContain('Thời gian làm bài 50 phút, không kể thời gian phát đề')
    expect(xml).toContain('Họ, tên thí sinh:')
    expect(xml).toContain('Số báo danh:')
    expect(xml).toContain('Mã đề: 1202')
    expect(xml).toContain('<w:tcBorders>')
    // HTML preview hiển thị ô khung Mã đề và cột tỷ lệ chuẩn
    const preview = renderBlocks([tbl], new Map())
    expect(preview).toContain('class="d-cellbox"')
    expect(preview).toContain('<colgroup>')
    expect(preview.replace(/<[^>]+>/g, '')).toContain('(Đề thi có 4 trang)')

    // Đề gốc (code = '') dùng "Mã đề: ...." và hỗ trợ department + schoolYear
    const origBytes = await buildOriginDocx(srcNoHdr, {
      header: {
        department: 'Sở GD&ĐT Đồng Tháp',
        school: 'THPT Trần Quốc Toản',
        exam: 'Kiểm tra giữa kì',
        schoolYear: '2026-2027',
        subject: 'Toán',
        minutes: 90,
      },
    })
    const origSrc = await openDocx(origBytes)
    expect(origSrc.xml).toContain('SỞ GD&amp;ĐT ĐỒNG THÁP')
    expect(origSrc.xml).toContain('Năm học: 2026-2027')
    expect(origSrc.xml).toContain('Mã đề: ....')
  })

  it('xuất đề gốc vẫn chuẩn hoá nhãn đậm, chia 4/2/1 cột và giữ gạch chân xanh đáp án đúng', async () => {
    const body = [
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu 1. </w:t></w:r><w:r><w:t>Chọn đáp án đúng:</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>A. </w:t></w:r><w:r><w:t>1 m</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:color w:val="FF0000"/><w:u w:val="single"/></w:rPr><w:t>B. </w:t></w:r><w:r><w:t>2 m</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>C. </w:t></w:r><w:r><w:t>3 m</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>D. </w:t></w:r><w:r><w:t>4 m</w:t></w:r></w:p>',
    ].join('')
    const src = await openDocx(await makeSimpleDocx(body))
    const origBytes = await buildOriginDocx(src, { markKey: true })
    const origSrc = await openDocx(origBytes)
    const origParsed = parseExam(origSrc)
    // 4 đáp án ngắn được gom về 1 dòng 4 cột
    const paras = kids(origParsed.body).filter(k => k.localName === 'p')
    expect(paras.length).toBe(2)
    expect(paraText(paras[1])).toContain('\tB. ')
    expect(paraText(paras[1])).toContain('\tD. ')
    // Đáp án B được tô xanh 0B7A4B + gạch chân + đậm; màu đỏ FF0000 gốc đã sạch
    expect(origSrc.xml).not.toContain('FF0000')
    expect(origSrc.xml).toContain('0B7A4B')
    expect(originKey(origParsed).p1).toEqual(['B'])
    for (const sl of origParsed.questions[0].slots) {
      const lbl = sl.label.find(r => r.localName === 'r' && /[A-D]/.test(r.textContent ?? ''))!
      expect(child(child(lbl, 'rPr'), 'b')).toBeTruthy()
    }
  })

  it('hỗ trợ danh sách mã đề tuỳ chỉnh (customCodes) và tự bù nếu trùng hoặc sai định dạng', async () => {
    expect(resolveCodes({ start: '1201', count: 4, customCodes: ['101', '205', '205', 'bad'] })).toEqual(['101', '205', '1203', '1204'])

    const body = [
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu 1. </w:t></w:r><w:r><w:t>2 + 2 = ?</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/><w:u w:val="single"/></w:rPr><w:t>A. </w:t></w:r><w:r><w:t>4</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>B. </w:t></w:r><w:r><w:t>5</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>C. </w:t></w:r><w:r><w:t>6</w:t></w:r></w:p>',
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>D. </w:t></w:r><w:r><w:t>7</w:t></w:r></w:p>',
    ].join('')
    const p = parseExam(await openDocx(await makeSimpleDocx(body)))
    const plans = makePlans(p, {
      count: 3,
      start: '1201',
      customCodes: ['101', '202', '309'],
      questions: true,
      options: true,
      lockQ: [],
      lockO: [],
      header: false,
    }, 'seed-custom')
    expect(plans.map(pl => pl.code)).toEqual(['101', '202', '309'])
  })
})

describe('Nhập đề từ PDF chứa chữ (kèm ảnh nhúng)', () => {
  it('gom dòng theo (y, x), lọc chân trang lặp lại, nhúng ảnh PNG và đọc lại thành đề chuẩn', async () => {
    const rawItems = [
      { str: 'PHẦN I. Trắc nghiệm', transform: [1, 0, 0, 12, 72, 780], width: 120, height: 12, fontName: 'F1-Bold' },
      { str: 'Câu 1.', transform: [1, 0, 0, 12, 72, 750], width: 36, height: 12, fontName: 'F1-Bold' },
      { str: 'Vận tốc có đơn vị là gì?', transform: [1, 0, 0, 12, 114, 750], width: 140, height: 12, fontName: 'F1-Regular' },
      { str: 'A. m/s', transform: [1, 0, 0, 12, 72, 725], width: 40, height: 12, fontName: 'F1-Regular' },
      { str: 'B. m/s²', transform: [1, 0, 0, 12, 180, 725], width: 45, height: 12, fontName: 'F1-Regular' },
      { str: 'C. kg', transform: [1, 0, 0, 12, 290, 725], width: 35, height: 12, fontName: 'F1-Regular' },
      { str: 'D. N', transform: [1, 0, 0, 12, 400, 725], width: 30, height: 12, fontName: 'F1-Regular' },
      // Chân trang lặp lại ở mép dưới trang -> phải bị lọc bỏ
      { str: 'Trang 1/4 - Mã đề 101', transform: [1, 0, 0, 10, 420, 30], width: 110, height: 10, fontName: 'F1-Regular' },
    ]

    const lines = groupPdfTextItems(rawItems, undefined, 842)
    expect(lines.length).toBe(3)
    expect(lines.some(l => l.text.includes('Trang 1/4'))).toBe(false)
    expect(lines[1].runs[0].bold).toBe(true)
    expect(lines[2].text).toContain('\tB. m/s²')

    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
    const docxBytes = await buildDocxFromPdfBlocks([
      lines[0],
      lines[1],
      { kind: 'image', y: 738, data: fakePng, ext: 'png', widthPx: 200, heightPx: 120 },
      lines[2],
    ])

    const z = await JSZip.loadAsync(docxBytes)
    expect(await z.file('word/media/image1.png')!.async('uint8array')).toEqual(fakePng)
    expect(await z.file('word/_rels/document.xml.rels')!.async('string')).toContain('media/image1.png')
    expect(await z.file('[Content_Types].xml')!.async('string')).toContain('Extension="png"')

    const parsed = parseExam(await openDocx(docxBytes))
    expect(parsed.questions.length).toBe(1)
    expect(parsed.questions[0].type).toBe('mc')
    expect(parsed.questions[0].slots.length).toBe(4)
  })
})
