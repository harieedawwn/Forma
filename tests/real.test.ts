/** Chạy trên bộ đề thật nằm ngoài repo: FORMA_DOCX=/thu/muc npx vitest run tests/real.test.ts */
import { describe, expect, it } from 'vitest'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { openDocx, parseExam } from '../src/core/docx'
import { keyOf, makePlans, originKey, planKey } from '../src/core/shuffle'
import { buildDocx, lacksHeader } from '../src/core/build'

const dir = process.env.FORMA_DOCX
describe.skipIf(!dir)('đề thật', () => {
  for (const f of dir ? readdirSync(dir).filter(f => f.endsWith('.docx')) : []) it(f, async () => {
    const src = await openDocx(readFileSync(`${dir}/${f}`)), p = parseExam(src)
    const plans = makePlans(p, { count: 4, start: '1201', questions: true, options: true, lockQ: [], lockO: [], header: true }, f)
    const sig = (q: any) => q.blocks.map((b: Element) => b.textContent).join('').replace(/\s/g, '')
    const count = (s: string, t: string) => s.split(t).length - 1
    for (const plan of plans) {
      const { key, map } = planKey(p, plan)
      const out = await buildDocx(src, plan, lacksHeader(p) ? { school: 'Trường A', exam: 'Kiểm tra', subject: 'Vật lí', minutes: 45 } : undefined)
      mkdirSync('/tmp/out', { recursive: true }); writeFileSync(`/tmp/out/${f.replace('.docx', '')}-${plan.code}.docx`, out)
      const o = await openDocx(out), p2 = parseExam(o)
      expect(p2.questions.length).toBe(p.questions.length)
      // số câu liên tiếp như đề gốc
      expect(p2.questions.map(q => q.num)).toEqual(p.questions.map(q => q.num))
      // đề in ra không được lộ đáp án
      if (!p2.questions.every(q => q.type === 'tf' ? q.warn.includes('allFalse') : !q.answer)) throw new Error('lộ: ' + p2.questions.filter(q => q.answer && q.type !== 'tf').map(q => q.id + q.answer).join())
      // đáp án mới trỏ đúng nội dung đáp án cũ
      const sg = (s: any) => s ? s.content.map((a: Element) => new XMLSerializer().serializeToString(a).replace(/<w:rPr>.*?<\/w:rPr>|xmlns:\w+="[^"]*"|\s/g, '')).join('') : ''
      const text = (q: any, l: string) => sg(q.slots[l.charCodeAt(0) - 65])
      const m2 = p2.questions.filter(q => q.type === 'mc'), m1 = p.questions.filter(q => q.type === 'mc')
      m2.forEach((q, i) => { const g = m1[map.p1[i].q]; expect(text(q, key.p1[i])).toBe(text(g, keyOf(g))) })
      const t2 = p2.questions.filter(q => q.type === 'tf'), t1 = p.questions.filter(q => q.type === 'tf')
      t2.forEach((q, i) => q.slots.forEach((s, j) => { const g = t1[map.p2[i].q], k = g.slots.findIndex(x => sg(x) === sg(s)); expect(key.p2[i][j]).toBe(g.answer[k]) }))
      // không rơi mất ảnh, công thức, bảng
      const x = await o.zip.file('word/document.xml')!.async('string')
      for (const t of ['<m:oMath>', 'r:embed=', '<w:object', '<w:drawing']) expect(count(x, t)).toBe(count(src.xml, t))
      void sig
    }
    const a = plans.map(pl => planKey(p, pl).key.p1.join('')); expect(new Set(a).size).toBeGreaterThan(m(a) ? 1 : 0)
    void originKey
  })
  const m = (a: string[]) => a[0].length > 4
})
