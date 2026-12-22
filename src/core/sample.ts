/** Đề mẫu Vật lí 10 dựng ngay trong app: đủ ba phần, có công thức Word và một câu phải khoá đáp án. */
import JSZip from 'jszip'
import { esc, W } from './xml'
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
const run = (s: string, o = '') => `<w:r><w:rPr>${o}</w:rPr><w:t xml:space="preserve">${esc(s)}</w:t></w:r>`, B = '<w:b/>', U = '<w:b/><w:u w:val="single"/>'
const p = (x: string, tabs = false) => `<w:p><w:pPr>${tabs ? '<w:tabs><w:tab w:val="left" w:pos="2552"/><w:tab w:val="left" w:pos="5104"/><w:tab w:val="left" w:pos="7656"/></w:tabs>' : ''}<w:spacing w:before="40" w:after="40"/></w:pPr>${x}</w:p>`
const mr = (s: string) => `<m:r><m:t>${s}</m:t></m:r>`, sup = (a: string, b: string) => `<m:sSup><m:e>${mr(a)}</m:e><m:sup>${mr(b)}</m:sup></m:sSup>`, om = (s: string) => `<m:oMath>${s}</m:oMath>`
const half = `<m:f><m:num>${mr('1')}</m:num><m:den>${mr('2')}</m:den></m:f>`, wd = `<m:sSub><m:e>${mr('W')}</m:e><m:sub>${mr('đ')}</m:sub></m:sSub>${mr('=')}`
type Opt = string | { m: string }
const mc = (n: number, q: string | { raw: string }, os: Opt[], ok: number, inline = true) => { const c = os.map((o, i) => run('ABCD'[i], i === ok ? U : B) + run('. ', B) + (typeof o === 'string' ? run(o) : om(o.m) + run('.'))); return p(run(`Câu ${n}. `, B) + (typeof q === 'string' ? run(q) : q.raw)) + (inline ? p(c.join('<w:r><w:tab/></w:r>'), true) : c.map(x => p(x)).join('')) }
const tf = (n: number, q: string, os: [string, boolean][]) => p(run(`Câu ${n}. `, B) + run(q)) + os.map(([s, y], i) => p(run('abcd'[i], y ? U : B) + run(') ', B) + run(s))).join('')
const sa = (n: number, q: string, a: string) => p(run(`Câu ${n}. `, B) + run(q)) + p(run('Đáp án: ', B) + run(a))
export async function sampleDocx(): Promise<Uint8Array> {
  const body = [
    p(run('PHẦN I. ', B) + run('Thí sinh trả lời từ câu 1 đến câu 6. Mỗi câu hỏi thí sinh chỉ chọn một phương án.')),
    mc(1, 'Đại lượng nào sau đây là đại lượng vectơ?', ['Tốc độ.', 'Vận tốc.', 'Quãng đường.', 'Thời gian.'], 1),
    mc(2, 'Trong hệ SI, đơn vị của công suất là', ['oát (W).', 'jun (J).', 'niutơn (N).', 'paxcan (Pa).'], 0),
    mc(3, { raw: run('Vật có khối lượng ') + om(mr('m')) + run(' chuyển động với tốc độ ') + om(mr('v')) + run('. Động năng của vật là') }, [{ m: wd + mr('mv') }, { m: wd + mr('m') + sup('v', '2') }, { m: wd + half + mr('m') + sup('v', '2') }, { m: wd + mr('2m') + sup('v', '2') }], 2),
    mc(4, 'Thả một vật rơi tự do từ độ cao 20 m. Lấy g = 10 m/s², thời gian rơi của vật là', ['1 s.', '2 s.', '3 s.', '4 s.'], 1),
    mc(5, 'Lực ma sát trượt tác dụng lên một vật đang trượt trên mặt sàn đứng yên', ['cùng hướng với vận tốc của vật.', 'vuông góc với mặt sàn.', 'hướng thẳng đứng xuống dưới.', 'ngược hướng với vận tốc của vật.'], 3, false),
    mc(6, 'Phát biểu nào sau đây đúng?', ['Mọi vật có khối lượng đều có quán tính.', 'Vật có khối lượng càng lớn thì quán tính càng lớn.', 'Vật đứng yên không có quán tính.', 'Cả A và B đều đúng.'], 3, false),
    p(run('PHẦN II. ', B) + run('Thí sinh trả lời từ câu 1 đến câu 2. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.')),
    tf(1, 'Một ô tô bắt đầu chuyển động thẳng nhanh dần đều từ trạng thái nghỉ, sau 10 s đạt tốc độ 20 m/s.', [['Gia tốc của ô tô là 2 m/s².', true], ['Quãng đường ô tô đi được trong 10 s đầu là 200 m.', false], ['Tốc độ của ô tô tại thời điểm t = 5 s là 10 m/s.', true], ['Đồ thị vận tốc - thời gian của ô tô là một đường cong.', false]]),
    tf(2, 'Thả rơi tự do một vật có khối lượng 2 kg từ độ cao 5 m so với mặt đất. Chọn mốc thế năng tại mặt đất, lấy g = 10 m/s².', [['Thế năng ban đầu của vật là 100 J.', true], ['Động năng của vật ngay trước khi chạm đất là 100 J.', true], ['Tốc độ của vật ngay trước khi chạm đất là 5 m/s.', false], ['Cơ năng của vật được bảo toàn trong khi rơi.', true]]),
    p(run('PHẦN III. ', B) + run('Thí sinh trả lời từ câu 1 đến câu 3.')),
    sa(1, 'Một xe máy đi được 90 km trong 1,5 giờ. Tốc độ trung bình của xe là bao nhiêu km/h?', '60'),
    sa(2, 'Kéo một vật bằng lực 25 N không đổi, cùng hướng với độ dịch chuyển. Vật đi được 3 m. Công của lực kéo là bao nhiêu jun?', '75'),
    sa(3, 'Thả một vật rơi tự do không vận tốc đầu, lấy g = 9,8 m/s². Sau 0,5 s, tốc độ của vật là bao nhiêu m/s?', '4,9'),
    p(run('--- HẾT ---', B)),
  ].join('')
  const z = new JSZip(), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', S = 'http://schemas.openxmlformats.org'
  z.file('[Content_Types].xml', `${H}<Types xmlns="${S}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`)
  z.file('_rels/.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${S}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
  z.file('word/_rels/document.xml.rels', `${H}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${S}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  z.file('word/styles.xml', `${H}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`)
  z.file('word/document.xml', `${H}<w:document xmlns:w="${W}" xmlns:m="${M}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="1134" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>`)
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
