import { describe, expect, it } from 'vitest'
import { answerSheets, ax2Qr, parseAnswerQr, parseAnswerTable, type5Qr } from '../src/core/answers'
import { parseCsv, readXlsx, writeXlsx } from '../src/core/xlsx'
import { autoScore, grade, maxScore } from '../src/core/score'

const AX2 = 'AX2~z5i7~1/1~1201-1202~DCAABBDADADCABCCCB.ĐSSĐĐSSSSĐSĐSSSĐ.3_0,22_1_1_2_4~1201.3d95884fg01a23habca8d600c75h6j7nfae2.1i3j2505.152403|1202.f31mhkd2cg09e77eb18g4jab9c2g546k3kgf.3f1l0d2c.351420'
const T5 = '{"success":true,"type":5,"1201":"BADBCDAAADADBCADDB#SĐSS_ĐSSS_SĐSĐ_ĐĐSS#0,22_4_1_2_3_1","1202":"BBBCCCDCDBDBBCCACA#SSĐS_SSSĐ_SĐĐS_SSĐĐ#1_4_0,22_2_1_3"}'
describe('định dạng của DaoTN / ScanTN', () => {
  it('giải AX2 ra đúng đáp án của QR type 5 cùng đợt', () => expect(parseAnswerQr(AX2)!.codes).toEqual(parseAnswerQr(T5)!.codes))
  it('ghi lại AX2 và type 5 giống từng ký tự', () => { const b = parseAnswerQr(AX2)!; expect(ax2Qr(b as any, 'z5i7')[0].text).toBe(AX2); expect(type5Qr(b.codes)[0].text).toBe(T5) })
  it('Excel đi một vòng không đổi', async () => { const b = parseAnswerQr(AX2)!; expect(parseAnswerTable(await readXlsx(await writeXlsx(answerSheets(b))))).toEqual(b) })
  it('chuỗi lạ không làm hỏng', () => { for (const s of ['', 'AX2~', '{', 'http://x', '{"a":1}']) expect(parseAnswerQr(s)).toBeNull() })
  it('CSV', () => expect(parseCsv('a;"b;c"\r\n1;2')).toEqual([['a', 'b;c'], ['1', '2']]))
})
describe('chấm điểm', () => {
  const s = { n1: 18, n2: 4, n3: 6 }, r = autoScore(s)
  it('thang mặc định tổng 10', () => { for (const x of [s, { n1: 12, n2: 4, n3: 6 }, { n1: 24, n2: 4, n3: 0 }, { n1: 40, n2: 0, n3: 0 }, { n1: 12, n2: 2, n3: 4 }, { n1: 0, n2: 0, n3: 5 }]) expect(maxScore(x, autoScore(x))).toBeCloseTo(10, 1) })
  it('bậc thang Phần II và so số Phần III', () => {
    const b = parseAnswerQr(T5)!, k = b.codes['1201']
    expect(grade({ code: '1201', ...k }, b.codes, s, r).total).toBe(10)
    const g = grade({ code: '1201', p1: k.p1.map(() => ''), p2: ['SĐSĐ', 'ĐSĐĐ', '----', 'SSĐĐ'], p3: ['0,220', '4,0', '', '', '', '-1'] }, b.codes, s, r)
    expect(g.s2).toBe(0.75); expect(g.right3).toBe(2)
  })
})
