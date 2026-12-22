// node tools/icons.mjs : vẽ biểu tượng và xuất mọi cỡ PNG vào public/
import sharp from 'sharp'
import { writeFileSync, mkdirSync } from 'fs'
const N = 512
/** Chữ F ghép từ 12 ô tô: ô đã tô nổi lên như nút phấn, ô trống lõm xuống mặt bảng. */
function art({ pad, radius, bg = true }) {
  const s = N - pad * 2, r = s * 0.112, gx = s * 0.262, gy = s * 0.232, cx = N / 2, cy = N / 2, out = []
  for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) {
    const X = (cx + (x - 1) * gx).toFixed(1), Y = (cy + (y - 1.5) * gy).toFixed(1), on = x === 0 || y === 0 || (y === 2 && x === 1)
    out.push(on
      ? `<ellipse cx="${X}" cy="${(+Y + r * 0.26).toFixed(1)}" rx="${(r * 1.0).toFixed(1)}" ry="${(r * 1.0).toFixed(1)}" fill="#0c2a21" opacity=".38"/><circle cx="${X}" cy="${Y}" r="${r.toFixed(1)}" fill="url(#side)"/><circle cx="${X}" cy="${(+Y - r * 0.09).toFixed(1)}" r="${(r * 0.93).toFixed(1)}" fill="url(#top)"/>`
      : `<circle cx="${X}" cy="${Y}" r="${(r * 0.86).toFixed(1)}" fill="url(#pit)"/><path d="M${(+X - r * 0.8).toFixed(1)} ${(+Y + r * 0.32).toFixed(1)}A${(r * 0.86).toFixed(1)} ${(r * 0.86).toFixed(1)} 0 0 0 ${(+X + r * 0.8).toFixed(1)} ${(+Y + r * 0.32).toFixed(1)}" fill="none" stroke="#6fae95" stroke-width="${(r * 0.09).toFixed(1)}" stroke-linecap="round" opacity=".75"/>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}"><defs><linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#33745f"/><stop offset="1" stop-color="#1b4a3b"/></linearGradient><linearGradient id="pit" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#113228"/><stop offset="1" stop-color="#235746"/></linearGradient><radialGradient id="top" cx=".38" cy=".28" r=".85"><stop stop-color="#fff"/><stop offset=".55" stop-color="#f6f3e6"/><stop offset="1" stop-color="#ddd6bd"/></radialGradient><linearGradient id="side" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#efe9d4"/><stop offset="1" stop-color="#b5aa86"/></linearGradient></defs>${bg ? `<rect width="${N}" height="${N}" rx="${radius}" fill="url(#tile)"/>${radius ? `<rect x="5" y="5" width="${N - 10}" height="${N - 10}" rx="${radius - 5}" fill="none" stroke="#8cc9b1" stroke-opacity=".35" stroke-width="5"/>` : ''}` : ''}${out.join('')}</svg>`
}
mkdirSync('public', { recursive: true }); mkdirSync('assets', { recursive: true })
const any = art({ pad: 52, radius: 116 }), full = art({ pad: 84, radius: 0 }), fg = art({ pad: 118, radius: 0, bg: false })
writeFileSync('public/icon.svg', any)
const png = (svg, size, f) => sharp(Buffer.from(svg), { density: 200 }).resize(size, size).png().toFile(f)
await Promise.all([png(any, 192, 'public/icon-192.png'), png(any, 512, 'public/icon-512.png'), png(full, 512, 'public/maskable-512.png'), png(full, 180, 'public/apple-touch-icon.png'), png(full, 1024, 'assets/icon-only.png'), png(fg, 1024, 'assets/icon-foreground.png'), png(any, 48, '/tmp/i48.png'), png(any, 32, '/tmp/i32.png')])
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#1f4d3f"/></svg>`
await sharp(Buffer.from(og)).composite([{ input: await sharp(Buffer.from(any)).resize(340, 340).toBuffer(), left: 430, top: 145 }]).png().toFile('public/og.png')
