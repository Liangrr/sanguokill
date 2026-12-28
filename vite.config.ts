import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 在开发服务和发布包中复用同一份原文，避免无扩展名的 LICENSE 被当作脚本。
const notices = new Map([
  ['LICENSE.txt', new URL('./LICENSE', import.meta.url)],
  ['NOTICE.txt', new URL('./NOTICE.txt', import.meta.url)]
])

function dependencyNotice(dir: string) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const file = readdirSync(dir).find(name => /^(licen[cs]e|copying)(\..*)?$/i.test(name))
  if (!file) throw new Error(`未找到 ${pkg.name} 的许可文件`)
  const license = readFileSync(join(dir, file), 'utf8').trim()
  return `${pkg.name} ${pkg.version} (${pkg.license})\n\n${license}\n`
}

export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'project-notices',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const file = notices.get(req.url?.split('?')[0].slice(1) ?? '')
          if (!file) return next()
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end(readFileSync(file))
        })
      },
      generateBundle(_, bundle) {
        for (const [fileName, file] of notices) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(file) })
        }
        // Socket.IO 等包的 ESM 子目录也有 package.json，但许可文件只在包根目录。
        const dirs = new Set<string>()
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk') continue
          for (const id of chunk.moduleIds) {
            if (id.startsWith('\0')) continue
            const dir = id.match(/^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]
            if (dir) dirs.add(dir)
          }
        }
        const source = [...dirs].map(dependencyNotice).sort().join('\n----------\n\n')
        this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-LICENSES.txt', source })
      }
    }
  ],
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/var/**', '**/server/**'] } },
  build: { target: ['es2020', 'safari14', 'chrome87'] }
})
