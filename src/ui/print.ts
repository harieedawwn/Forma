let old = 0
/** Đưa nội dung vào vùng chỉ hiện khi in rồi gọi hộp thoại in. */
export async function printHtml(html: string, run: () => Promise<void>, edge = false) {
  document.getElementById('print')?.remove(); clearTimeout(old)
  const d = document.createElement('div'); d.id = 'print'; d.innerHTML = (edge ? '<style>@page{size:A4;margin:0}</style>' : '') + html; document.body.append(d); document.documentElement.classList.add('printing')
  await Promise.all(Array.from(d.querySelectorAll('img')).map(i => i.decode().catch(() => {})))
  await run()
  // iPhone trả về ngay khi hộp thoại in vừa mở, nên chỉ dọn sau một phút
  old = window.setTimeout(() => { d.remove(); document.documentElement.classList.remove('printing') }, 60000)
}
