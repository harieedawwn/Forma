export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
export const parseXml = (s: string): Document => {
  const d = new DOMParser().parseFromString(s, 'application/xml')
  if (d.getElementsByTagName('parsererror').length) throw new Error('XML')
  return d
}
export const xmlString = (d: Document): string => {
  const s = new XMLSerializer().serializeToString(d)
  return s.startsWith('<?xml') ? s : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s
}
export const kids = (e: Element): Element[] => Array.from(e.childNodes).filter(n => n.nodeType === 1) as Element[]
export const isW = (n: Node | null | undefined, name: string): n is Element =>
  !!n && n.nodeType === 1 && (n as Element).localName === name && (n as Element).namespaceURI === W
export const child = (e: Element | null | undefined, name: string): Element | undefined =>
  e ? kids(e).find(k => k.localName === name) : undefined
export const wval = (e: Element | undefined, a = 'val'): string | null => (e ? e.getAttributeNS(W, a) ?? e.getAttribute('w:' + a) : null)
export const mk = (d: Document, name: string, attrs: Record<string, string> = {}): Element => {
  const e = d.createElementNS(W, 'w:' + name)
  for (const k in attrs) e.setAttributeNS(W, 'w:' + k, attrs[k])
  return e
}
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
