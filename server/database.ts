// 本机及离线包使用 Node 24 自带的 SQLite，直接读取 WAL 中尚未合并的事务。
// 仅对原先的旧版打包环境加载 sql.js，避免 Node 在启动时导入 .wasm。
async function nativeDriver() {
  const {DatabaseSync} = await import('node:sqlite')
  return class NativeDatabase extends DatabaseSync {
    exportTo(dest:string) {
      this.prepare('VACUUM INTO ?').run(dest)
    }
  }
}
export const DatabaseSync = Number(process.versions.node.split('.')[0]) >= 24
  ? await nativeDriver()
  : (await import('./sqlite.ts')).DatabaseSync
export type DatabaseSync = InstanceType<typeof DatabaseSync>
