import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import {
  assembleDocxFromBank, buildMatrixRows, createManualBankQuestion, drawQuestionsFromMatrix,
  extractBankFromDocx, extractEditableBankFields, resolvePreviewHtml, updateBankQuestion, validateMatrix,
} from '../src/core/bank'
import { openDocx, parseExam } from '../src/core/docx'
import { buildDocx } from '../src/core/build'
import { gunzip, gzip } from '../src/core/pack'
import { PRESETS } from '../src/core/presets'
import { sampleDocx } from '../src/core/sample'
import { makePlans, originKey } from '../src/core/shuffle'
import { M } from '../src/core/math'
import { W } from '../src/core/xml'

async function makeDocxWithImage(stem: string, pngBytes: Uint8Array): Promise<Uint8Array> {
  const z = new JSZip()
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const S = 'http://schemas.openxmlformats.org'
  const R = `${S}/officeDocument/2006/relationships`
  z.file('[Content_Types].xml', `${H}<Types xmlns="${S}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)
  z.file('_rels/.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`)
  z.file('word/_rels/document.xml.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId5" Type="${R}/image" Target="media/image1.png"/></Relationships>`)
  z.file('word/media/image1.png', pngBytes)
  z.file('word/document.xml', `${H}<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Câu 1. </w:t></w:r><w:r><w:t>${stem}</w:t></w:r><w:r><w:drawing><wp:inline><wp:extent cx="952500" cy="952500"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId5"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:p><w:r><w:rPr><w:b/><w:u w:val="single"/></w:rPr><w:t>A. </w:t></w:r><w:r><w:t>Đúng</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>B. </w:t></w:r><w:r><w:t>Sai 1</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>C. </w:t></w:r><w:r><w:t>Sai 2</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>D. </w:t></w:r><w:r><w:t>Sai 3</w:t></w:r></w:p></w:body></w:document>`)
  return z.generateAsync({ type: 'uint8array' })
}

describe('Kho câu hỏi (Personal Question Bank)', () => {
  it('trích xuất đề mẫu sang kho, ghép lại thành .docx và đọc lại đủ 3 phần, đáp án, OMML', async () => {
    const items = await extractBankFromDocx(await sampleDocx(), {
      grade: '10',
      subject: 'Vật lí',
      chapter: 'Chương 1. Động học',
      lesson: 'Bài 1. Chuyển động',
    })
    expect(items.length).toBe(11)
    expect(items[0].grade).toBe('10')
    const mc = items.filter(q => q.type === 'mc')
    const tf = items.filter(q => q.type === 'tf')
    const sa = items.filter(q => q.type === 'sa')
    expect([mc.length, tf.length, sa.length]).toEqual([6, 2, 3])
    expect(mc.map(q => q.answer).join('')).toBe('BACBDD')
    expect(tf.map(q => q.answer)).toEqual(['ĐSĐS', 'ĐĐSĐ'])
    expect(sa.map(q => q.answer)).toEqual(['60', '75', '4,9'])
    // Câu 3 có công thức OMML động năng
    expect(mc[2].blocksXml).toContain('oMath')
    expect(mc[2].previewHtml).toContain('<math')
    expect(mc[2].searchText).toContain('Động năng')
    expect(mc[0].chapter).toBe('Chương 1. Động học')
    expect(mc[0].lesson).toBe('Bài 1. Chuyển động')

    // Chọn một tập con đủ 3 phần (có cả câu OMML) và ghép thành đề mới
    const selected = [mc[0], mc[2], mc[3], tf[0], tf[1], sa[0], sa[2]]
    const docxBytes = await assembleDocxFromBank(selected, {
      name: 'Kiểm tra giữa kì',
      subject: 'Vật lí 10',
      minutes: 45,
    })

    const src = await openDocx(docxBytes)
    const parsed = parseExam(src)
    expect(parsed.questions.length).toBe(7)
    expect(parsed.questions.flatMap(q => q.warn)).toEqual([])
    expect(originKey(parsed)).toEqual({
      p1: ['B', 'C', 'B'],
      p2: ['ĐSĐS', 'ĐĐSĐ'],
      p3: ['60', '4,9'],
    })
    // Đánh số lại từ 1 trong mỗi phần
    expect(parsed.questions.filter(q => q.type === 'mc').map(q => q.num)).toEqual(['1', '2', '3'])
    expect(parsed.questions.filter(q => q.type === 'tf').map(q => q.num)).toEqual(['1', '2'])
    expect(parsed.questions.filter(q => q.type === 'sa').map(q => q.num)).toEqual(['1', '2'])
    // Công thức OMML còn nguyên vẹn sau khi ghép và đọc lại
    expect(parsed.doc.getElementsByTagNameNS(M, 'oMath').length).toBeGreaterThanOrEqual(4)

    // Đề ghép từ kho trộn mã đề và xuất ra Word bình thường
    const plans = makePlans(parsed, { count: 2, start: '101', questions: true, options: true, lockQ: [], lockO: [], header: true }, 'bank-seed')
    const shuffledDoc = parseExam(await openDocx(await buildDocx(src, plans[0], { school: 'THPT', exam: 'Đề từ kho', subject: 'Vật lí 10', minutes: 45 })))
    expect(shuffledDoc.questions.length).toBe(7)
    expect(shuffledDoc.questions.filter(q => q.type === 'mc').every(q => !q.answer)).toBe(true)
  })

  it('tạo câu hỏi thủ công có LaTeX $...$ sang OMML và ghép đề đọc lại chính xác kể cả Đúng–Sai SSSS', async () => {
    const q1 = createManualBankQuestion({
      type: 'mc',
      subject: 'Vật lí 10',
      chapter: 'Chương 2',
      lesson: 'Bài 2',
      stem: 'Tính động năng với công thức $W = \\frac{1}{2}mv^2$ khi $m = 2\\text{ kg}$?',
      options: ['$v^2$', '$2v^2$', '$\\frac{1}{2}v^2$', '$4v^2$'],
      answer: 'a',
    })
    const q2 = createManualBankQuestion({
      type: 'tf',
      subject: 'Vật lí 10',
      chapter: 'Chương 2',
      lesson: 'Bài 2',
      stem: 'Xét chuyển động $v = v_0 + at$.',
      options: ['Ý 1', 'Ý 2', 'Ý 3', 'Ý 4'],
      answer: 'SSSS',
    })
    const q3 = createManualBankQuestion({
      type: 'sa',
      subject: 'Vật lí 10',
      chapter: 'Chương 2',
      lesson: 'Bài 2',
      stem: 'Tính $g \\cdot t$ với $g = 9,8$ và $t = 0,5$.',
      answer: '4.9',
    })

    expect(q1.blocksXml).toContain('oMath')
    expect(q1.previewHtml).toContain('<math')
    expect(q3.answer).toBe('4,9')

    const bytes = await assembleDocxFromBank([q1, q2, q3], { name: 'Đề thủ công', subject: 'Vật lí 10', minutes: 15 })
    const parsed = parseExam(await openDocx(bytes))
    expect(parsed.questions.flatMap(q => q.warn)).toEqual([])
    expect(originKey(parsed)).toEqual({ p1: ['A'], p2: ['SSSS'], p3: ['4,9'] })
    expect(parsed.doc.getElementsByTagNameNS(M, 'oMath').length).toBeGreaterThanOrEqual(8)
  })

  it('ánh xạ lại r:id ảnh nhúng không trùng khi ghép câu từ nhiều file Word khác nhau và sao lưu .forma', async () => {
    const imgA = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])
    const imgB = new Uint8Array([137, 80, 78, 71, 9, 8, 7, 6])
    const [qa] = await extractBankFromDocx(await makeDocxWithImage('Hình A', imgA), { subject: 'Lí', chapter: 'C1', lesson: 'B1' })
    const [qb] = await extractBankFromDocx(await makeDocxWithImage('Hình B', imgB), { subject: 'Lí', chapter: 'C1', lesson: 'B2' })

    expect(Object.keys(qa.media ?? {})).toEqual(['m1'])
    expect(Object.keys(qb.media ?? {})).toEqual(['m1'])
    expect(resolvePreviewHtml(qa)).toContain('data:image/png;base64,')

    const assembled = await assembleDocxFromBank([qa, qb], { name: 'Đề có hình', subject: 'Lí', minutes: 30 })
    const zip = await JSZip.loadAsync(assembled)
    const rels = await zip.file('word/_rels/document.xml.rels')!.async('string')
    const ct = await zip.file('[Content_Types].xml')!.async('string')
    expect(rels).toContain('Id="rIdImg1"')
    expect(rels).toContain('Id="rIdImg2"')
    expect(ct).toContain('Extension="png"')
    expect(await zip.file('word/media/image1.png')!.async('uint8array')).toEqual(imgA)
    expect(await zip.file('word/media/image2.png')!.async('uint8array')).toEqual(imgB)

    const parsed = parseExam(await openDocx(assembled))
    expect(parsed.questions.length).toBe(2)
    expect(originKey(parsed).p1).toEqual(['A', 'A'])

    // Sao lưu & khôi phục .forma bảo toàn ảnh trong kho
    const packed = await gzip({ v: 1, exams: [], papers: [], classes: [], sheets: [], bank: [qa, qb] })
    const restored = await gunzip(packed)
    expect(restored.bank?.length).toBe(2)
    expect(restored.bank?.[0].media?.m1.data).toEqual(imgA)
    expect(restored.bank?.[1].media?.m1.data).toEqual(imgB)
  })

  it('Bảng ma trận đề: gom Chương/Bài, kiểm tra tràn kho & lệch chuẩn, rút đúng số câu từng dòng', async () => {
    const mk = (type: 'mc' | 'tf' | 'sa', chapter: string, lesson: string, n: number) =>
      Array.from({ length: n }, (_, i) => createManualBankQuestion({
        type,
        grade: '10',
        subject: 'Vật lí',
        chapter,
        lesson,
        stem: `${chapter} ${lesson} ${type} #${i + 1}`,
        options: type === 'sa' ? undefined : ['1', '2', '3', '4'],
        answer: type === 'mc' ? 'A' : type === 'tf' ? 'ĐSĐS' : String(i + 1),
      }))

    const pool = [
      ...mk('mc', 'Chương 1', 'Bài 1', 4),
      ...mk('tf', 'Chương 1', 'Bài 1', 2),
      ...mk('mc', 'Chương 2', 'Bài 2', 3),
      ...mk('sa', 'Chương 2', 'Bài 2', 2),
    ]

    const rows = buildMatrixRows(pool)
    expect(rows.length).toBe(2)
    expect(rows[0].avail).toEqual({ mc: 4, tf: 2, sa: 0 })
    expect(rows[1].avail).toEqual({ mc: 3, tf: 0, sa: 2 })

    // Trống -> không hợp lệ
    const emptyCheck = validateMatrix(rows)
    expect(emptyCheck.valid).toBe(false)
    expect(emptyCheck.total.all).toBe(0)

    // Vượt kho -> báo overflows & không hợp lệ
    rows[0].want = { mc: 5, tf: 1, sa: 0 }
    const overCheck = validateMatrix(rows)
    expect(overCheck.valid).toBe(false)
    expect(overCheck.overflows).toEqual([`${rows[0].key}:mc`])

    // Hợp lệ & đối chiếu chuẩn THPT KHTN (18-4-6)
    rows[0].want = { mc: 2, tf: 1, sa: 0 }
    rows[1].want = { mc: 2, tf: 0, sa: 2 }
    const khtn = PRESETS.find(p => p.id === 'thpt-khtn')!
    const okCheck = validateMatrix(rows, khtn)
    expect(okCheck.valid).toBe(true)
    expect(okCheck.total).toEqual({ mc: 4, tf: 1, sa: 2, all: 7 })
    expect(okCheck.presetDiff).toEqual({ mc: 4 - 18, tf: 1 - 4, sa: 2 - 6 })

    // Bốc ngẫu nhiên đúng số câu mỗi Chương/Bài và phần
    const drawn = drawQuestionsFromMatrix(pool, rows, 42)
    expect(drawn.length).toBe(7)
    expect(drawn.filter(q => q.chapter === 'Chương 1' && q.type === 'mc').length).toBe(2)
    expect(drawn.filter(q => q.chapter === 'Chương 1' && q.type === 'tf').length).toBe(1)
    expect(drawn.filter(q => q.chapter === 'Chương 2' && q.type === 'mc').length).toBe(2)
    expect(drawn.filter(q => q.chapter === 'Chương 2' && q.type === 'sa').length).toBe(2)
    // Không trùng câu hỏi
    expect(new Set(drawn.map(q => q.id)).size).toBe(7)
  })

  it('Sửa câu hỏi trong kho: tách đề/phương án, giữ nguyên blocksXml/ảnh khi chỉ sửa phân loại & đáp án, cập nhật OMML khi sửa nội dung', async () => {
    const img = new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8])
    const [orig] = await extractBankFromDocx(await makeDocxWithImage('Mạch điện gồm tụ $C$', img), {
      grade: '11',
      subject: 'Vật lí',
      chapter: 'Chương 1',
      lesson: 'Bài 1',
    })

    const fields = extractEditableBankFields(orig)
    expect(fields.stem).toContain('Mạch điện')
    expect(fields.options).toEqual(['Đúng', 'Sai 1', 'Sai 2', 'Sai 3'])

    // Chỉ sửa phân loại + đáp án -> giữ nguyên blocksXml, previewHtml, media, id, createdAt
    const metaOnly = updateBankQuestion(orig, {
      type: orig.type,
      grade: '12',
      subject: 'Vật lí',
      chapter: 'Chương 2',
      lesson: 'Bài 3',
      stem: fields.stem,
      options: fields.options,
      answer: 'C',
    }, false)
    expect(metaOnly.id).toBe(orig.id)
    expect(metaOnly.createdAt).toBe(orig.createdAt)
    expect(metaOnly.grade).toBe('12')
    expect(metaOnly.chapter).toBe('Chương 2')
    expect(metaOnly.lesson).toBe('Bài 3')
    expect(metaOnly.answer).toBe('C')
    expect(metaOnly.blocksXml).toBe(orig.blocksXml)
    expect(metaOnly.previewHtml).toBe(orig.previewHtml)
    expect(metaOnly.media).toBe(orig.media)

    // Sửa nội dung + công thức LaTeX -> giữ id/createdAt, tái tạo OMML & previewHtml
    const edited = updateBankQuestion(orig, {
      type: 'mc',
      grade: '11',
      subject: 'Vật lí',
      chapter: 'Chương 1',
      lesson: 'Bài 1',
      stem: 'Điện dung tụ điện $C = \\frac{Q}{U}$ có đơn vị là gì?',
      options: ['Fara (F)', 'Vôn (V)', 'Ampe (A)', 'Ôm (Ω)'],
      answer: 'A',
    }, true)
    expect(edited.id).toBe(orig.id)
    expect(edited.createdAt).toBe(orig.createdAt)
    expect(edited.blocksXml).toContain('oMath')
    expect(edited.previewHtml).toContain('<math')
    expect(edited.searchText).toContain('Fara')
  })
})
