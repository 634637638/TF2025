'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const directory = path.resolve(__dirname, '../backups/.schema-migrations')

async function save(file, identity, state) {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })
  const handle = await fs.open(file, 'wx', 0o600)
  try {
    await handle.writeFile(JSON.stringify({ identity, state, checksum: hash([identity, state]) }))
    await handle.sync()
  } finally { await handle.close() }
  if (hash(await load(file, identity)) !== hash(state)) throw new Error('备份回读失败')
}

async function load(file, identity) {
  const backup = JSON.parse(await fs.readFile(file, 'utf8'))
  if (identity !== backup.identity || hash([identity, backup.state]) !== backup.checksum) {
    throw new Error('备份校验失败或目标库不一致')
  }
  return backup.state
}

function backupPath(name) {
  if (!/^[a-zA-Z0-9_-]+\.json$/.test(name || '')) throw new Error('备份文件名无效')
  return path.join(directory, name)
}

module.exports = { hash, save, load, backupPath }
