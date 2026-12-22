import { expect, it } from 'vitest'
import { openDocx, parseExam } from '../src/core/docx'
import { sampleDocx } from '../src/core/sample'
import { makePlans, originKey, planKey } from '../src/core/shuffle'
import { buildDocx } from '../src/core/build'
import { fromPhieuJson, toPhieuJson } from '../src/core/detect'
import { Collector, gunzip, gzip, toFrames } from '../src/core/pack'
import templates from '../src/core/templates.json'
import vi from '../src/i18n/vi.json'
import slots from './placeholders.json'

it('đề mẫu: đọc, đảo, dựng lại', async () => {
  const src = await openDocx(await sampleDocx()), p = parseExam(src)
  expect(originKey(p)).toEqual({ p1: [...'BACBDD'], p2: ['ĐSĐS', 'ĐĐSĐ'], p3: ['60', '75', '4,9'] }); expect(p.questions.flatMap(q => q.warn)).toEqual([])
  expect(p.questions[5].autoLock).toBe(true)
  const q3Oms = Array.from(p.questions[2].blocks[0].getElementsByTagNameNS('http://schemas.openxmlformats.org/officeDocument/2006/math', 'oMath')).map(e => e.textContent)
  expect(q3Oms).toEqual(['m', 'v'])
  const o = { count: 4, start: '0101', questions: true, options: true, lockQ: ['1-0'], lockO: [], header: true }, a = makePlans(p, o, 'x')
  expect(a.map(x => x.code)).toEqual(['0101', '0102', '0103', '0104']); expect(makePlans(p, o, 'x')).toEqual(a); expect(a.every(x => x.order[0] === 0)).toBe(true)
  const outSrc = await openDocx(await buildDocx(src, a[1], { school: 'A & B', exam: 'Bài <1>', subject: 'Vật lí 10', minutes: 45 }))
  expect(outSrc.xml).toContain('Môn thi: VẬT LÍ 10')
  const out = parseExam(outSrc); expect(out.questions.length).toBe(11); expect(out.questions.filter(q => q.type === 'mc').every(q => !q.answer)).toBe(true); expect(planKey(p, a[1]).key.p1.length).toBe(6)
})
it('JSON của PhieuJSON đi một vòng không lệch', () => { for (const t of templates as any[]) { const b = fromPhieuJson(JSON.parse(JSON.stringify(toPhieuJson(t))), t.id)!; expect(b.struct).toEqual(t.struct); expect(b.zones.map(z => [z.role, z.from, z.rows, z.cols])).toEqual(t.zones.map((z: any) => [z.role, z.from, z.rows, z.cols])) } })
it('chuyển máy bằng QR, khung đến lộn xộn', async () => { const e: any = { v: 1, exams: [{ id: 'a', name: 'Đề', struct: {}, codes: {}, score: {}, opts: {} }], papers: [], classes: [], sheets: [] }, f = toFrames(await gzip(e), 20), c = new Collector(); f.reverse().forEach(x => expect(c.add(x)).toBe(true)); expect(c.done).toBe(true); expect((await gunzip(c.data())).exams[0].name).toBe('Đề') })
it('file chữ đủ khoá và đủ chỗ điền', () => { for (const [k, s] of Object.entries(slots)) { const v = (vi as any)[k]; expect(v, k).toBeTruthy(); expect([...v.matchAll(/\{(\w+)\}/g)].map((m: any) => m[1]).sort(), k).toEqual(s) } })
