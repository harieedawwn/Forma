import JSZip from 'jszip'
import { esc, parseXml } from './xml'
export type Cell = string | number | null | undefined
export interface Sheet { name: string; rows: Cell[][]; widths?: number[]; head?: number }

const col = (i: number) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s }
const X = 'http://schemas.openxmlformats.org', H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

export async function writeXlsx(sheets: Sheet[]): Promise<Uint8Array> {
  const z = new JSZip()
  z.file('[Content_Types].xml', `${H}<Types xmlns="${X}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)
  z.file('_rels/.rels', `${H}<Relationships xmlns="${X}/package/2006/relationships"><Relationship Id="rId1" Type="${X}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  z.file('xl/workbook.xml', `${H}<workbook xmlns="${X}/spreadsheetml/2006/main" xmlns:r="${X}/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`)
  z.file('xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${X}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${X}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdS" Type="${X}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  z.file('xl/styles.xml', `${H}<styleSheet xmlns="${X}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEBE3"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFBFC8C3"/></left><right style="thin"><color rgb="FFBFC8C3"/></right><top style="thin"><color rgb="FFBFC8C3"/></top><bottom style="thin"><color rgb="FFBFC8C3"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" borderId="1" applyBorder="1"/><xf xfId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs></styleSheet>`)
  sheets.forEach((s, i) => {
    const head = s.head ?? 1
    const rows = s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => {
      const ref = col(x) + (y + 1), st = y < head ? 2 : 1
      if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${st}"/>`
      return typeof v === 'number' && isFinite(v) ? `<c r="${ref}" s="${st}"><v>${v}</v></c>` : `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`
    }).join('')}</row>`).join('')
    z.file(`xl/worksheets/sheet${i + 1}.xml`, `${H}<worksheet xmlns="${X}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${head && s.rows.length ? `<pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews>${s.widths ? `<cols>${s.widths.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${rows}</sheetData></worksheet>`)
  })
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

export async function readXlsx(data: ArrayBuffer | Uint8Array): Promise<{ name: string; rows: string[][] }[]> {
  const z = await JSZip.loadAsync(data), get = async (n: string) => { const f = z.file(n); return f ? parseXml(await f.async('string')) : null }
  const wb = await get('xl/workbook.xml'), rel = await get('xl/_rels/workbook.xml.rels'), ss = await get('xl/sharedStrings.xml')
  if (!wb || !rel) throw new Error('notXlsx')
  const T = (e: Element) => Array.from(e.getElementsByTagNameNS('*', 't')).filter(t => (t.parentNode as Element).localName !== 'rPh').map(t => t.textContent).join('')
  const shared = ss ? Array.from(ss.getElementsByTagNameNS('*', 'si')).map(T) : []
  const target = new Map(Array.from(rel.getElementsByTagNameNS('*', 'Relationship')).map(r => [r.getAttribute('Id')!, r.getAttribute('Target')!]))
  const out: { name: string; rows: string[][] }[] = []
  for (const s of Array.from(wb.getElementsByTagNameNS('*', 'sheet'))) {
    const id = Array.from(s.attributes).find(a => a.localName === 'id' && a.value.length && a.name.includes(':'))?.value ?? ''
    const t = target.get(id) ?? ''; const d = await get(t.startsWith('/') ? t.slice(1) : 'xl/' + t)
    if (!d) continue
    const rows: string[][] = []
    let auto = 0
    for (const r of Array.from(d.getElementsByTagNameNS('*', 'row'))) {
      const y = +(r.getAttribute('r') ?? auto + 1) - 1; auto = y + 1; if (y > 20000) break
      const row: string[] = []; let ax = 0
      for (const c of Array.from(r.getElementsByTagNameNS('*', 'c'))) {
        const m = /^([A-Z]+)/.exec(c.getAttribute('r') ?? ''); const x = m ? [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : ax; ax = x + 1
        const ty = c.getAttribute('t'), v = c.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? ''
        row[x] = ty === 's' ? shared[+v] ?? '' : ty === 'inlineStr' ? T(c) : v
      }
      rows[y] = Array.from(row, v => (v ?? '').trim())
    }
    out.push({ name: s.getAttribute('name') ?? '', rows: Array.from(rows, r => r ?? []) })
  }
  return out
}
export const parseCsv = (s: string): string[][] => {
  const first = s.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? '', d = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: string[][] = [[]]; let cur = '', q = false; s = s.replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c }
    else if (c === '"' && !cur) q = true
    else if (c === d) { rows[rows.length - 1].push(cur.trim()); cur = '' }
    else if (c === '\n') { rows[rows.length - 1].push(cur.trim()); cur = ''; rows.push([]) }
    else if (c !== '\r') cur += c
  }
  rows[rows.length - 1].push(cur.trim())
  return rows.filter(r => r.some(Boolean))
}
