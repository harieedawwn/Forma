/** Bỏ mọi thứ chạy được trong HTML đến từ file người khác gửi; giữ chữ, bảng, ảnh và công thức. */
const DROP = 'script,iframe,object,embed,link,meta,base,style,form,input,button,textarea,select,video,audio,foreignObject,animate,set,use'
export function cleanHtml(html: string): string {
  if (!html) return ''
  const d = new DOMParser().parseFromString(html, 'text/html')
  d.querySelectorAll(DROP).forEach(e => e.remove())
  d.body.querySelectorAll('*').forEach(e => { for (const a of Array.from(e.attributes)) {
    const n = a.name.toLowerCase()
    if (n.startsWith('on') || n === 'srcdoc' || n === 'srcset' || ((n === 'src' || n.endsWith('href')) && !/^\s*(?:forma-media:\/\/|data:image\/|blob:)/i.test(a.value)) || (n === 'style' && /url\(|expression|position\s*:/i.test(a.value))) e.removeAttribute(a.name)
  } })
  return d.body.innerHTML
}
