// Regenerate browser icons from a single editable crest, including the ICO size directory.
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync} from 'node:fs'

const src = readFileSync('public/warhelm.svg','utf8')
const browser = await chromium.launch({channel:'chrome'})
try {
  const page = await browser.newPage()
  const sizes = [16, 32, 48, 180, 192, 512]
  const files = await page.evaluate(async ({src,sizes}) => {
    const image = new Image()
    // Let the SVG render directly to each canvas at its destination resolution.
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src.replace('width="64" height="64"',''))
    await image.decode()
    return sizes.map(n => {
      const c = document.createElement('canvas')
      c.width = c.height = n
      const ctx = c.getContext('2d')
      if(n >= 180) {
        // Leave a safe margin for system masks and supply an opaque background.
        ctx.fillStyle = '#0b1821'
        ctx.fillRect(0,0,n,n)
        ctx.drawImage(image,n*.05,n*.05,n*.9,n*.9)
      } else ctx.drawImage(image,0,0,n,n)
      return c.toDataURL('image/png').split(',')[1]
    })
  }, {src,sizes})
  const png = files.map(s => Buffer.from(s,'base64'))
  sizes.forEach((size,i) => {
    if(size!==48) writeFileSync('public/warhelm-'+size+'.png',png[i])
  })
  const entries = png.slice(0,3)
  const dir = Buffer.alloc(6 + 16*entries.length)
  dir.writeUInt16LE(1,2)
  dir.writeUInt16LE(entries.length,4)
  let offset = dir.length
  entries.forEach((buf,i) => {
    const k = 6 + i*16
    dir[k] = dir[k+1] = sizes[i]
    dir.writeUInt16LE(1,k+4)
    dir.writeUInt16LE(32,k+6)
    dir.writeUInt32LE(buf.length,k+8)
    dir.writeUInt32LE(offset,k+12)
    offset += buf.length
  })
  writeFileSync('public/favicon.ico',Buffer.concat([dir,...entries]))
} finally {
  await browser.close()
}
