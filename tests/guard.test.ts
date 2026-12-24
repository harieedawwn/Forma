import { expect, it } from 'vitest'
import { cleanHtml } from '../src/core/clean'
import { clean } from '../src/core/platform'
import { gunzip, gzip } from '../src/core/pack'
import { codeList } from '../src/core/shuffle'
import { applyPreset, PRESETS } from '../src/core/presets'
import { fixExam, newExam } from '../src/store/state'

it('tên file dài hoặc lạ không mất đuôi', () => {
  expect(clean('Đề kiểm tra '.repeat(20) + '.zip')).toMatch(/^Đề.*\.zip$/); expect([...clean('a'.repeat(300) + '.docx')].length).toBeLessThan(90)
  expect(clean('KT 15/10: lớp "10A1"?.xlsx')).toBe('KT 15 10 lớp 10A1.xlsx'); expect(clean('...')).toBe('Forma'); expect(clean('???.pdf')).toBe('Forma.pdf')
})
it('HTML từ file lạ không chạy được mã', () => {
  const h = cleanHtml('<p onclick="x()">Câu <b>1</b><img src=x onerror=alert(1)><img src="forma-media://m1"><script>1</script><a href="javascript:x">a</a><math><mi>x</mi></math></p><iframe src=x></iframe>')
  expect(h).not.toMatch(/onclick|onerror|script|iframe|src="x"/); expect(h).toContain('forma-media://m1'); expect(h).toContain('<mi>x</mi>')
})
it('bản ghi hỏng được bù chứ không làm sập', () => {
  expect(fixExam(null)).toBeNull(); const e = fixExam({ id: 'a', codes: { 101: null }, opts: { count: -5, start: 'x' }, score: { p1: 'NaN' } })!
  expect(e.codes['101']).toEqual({ p1: [], p2: [], p3: [] }); expect(e.opts).toMatchObject({ count: 4, start: '1201', lockQ: [] }); expect(e.score.p2.length).toBe(4)
  const ok = newExam('Đề'); expect(fixExam(ok)).toEqual(ok)
})
it('sao lưu giữ được file Word', async () => { const u = new Uint8Array([80, 75, 1, 255, 0]), p = await gunzip(await gzip({ v: 1, exams: [], docs: { a: u } })); expect(p.docs!.a).toEqual(u) })
it('mã đề không vượt 6 chữ số, không trùng', () => { const c = codeList('999999', 5); expect(new Set(c).size).toBe(5); expect(c.every(x => x.length === 6)).toBe(true) })
it('chuẩn đề không đổi số câu của đề có file', () => { const e = { ...newExam('x'), docName: 'a.docx', struct: { n1: 6, n2: 2, n3: 3 } }; expect(applyPreset(e, PRESETS[0]).struct).toEqual(e.struct) })
