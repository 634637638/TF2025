const fs = require('fs').promises
const path = require('path')
const { getUploadsRoot, getUploadSubdir, getUploadUrl, getUploadPathFromUrl } = require('./upload-paths')

const log = require('./log')

function sanitizePhoneMediaPart(value, fallback = '') {
  const sanitized = String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '')

  return sanitized || fallback
}

function buildPhoneMediaDirectoryName({ serialNumber, inventoryTime, isNew = false } = {}) {
  const safeSerialNumber = sanitizePhoneMediaPart(serialNumber)
  const dateMatch = String(inventoryTime || '').match(/(\d{4})[-/]?(\d{1,2})[-/]?(\d{1,2})/)

  if (!safeSerialNumber) {
    throw new Error('手机缺少序列号，无法创建媒体目录')
  }
  if (!dateMatch) {
    throw new Error('手机缺少有效入库日期，无法创建媒体目录')
  }

  const safeInventoryDate = `${dateMatch[1]}${dateMatch[2].padStart(2, '0')}${dateMatch[3].padStart(2, '0')}`
  return `${Number(isNew) === 1 ? 'NEW-' : ''}${safeSerialNumber}-${safeInventoryDate}`
}

async function archivePhoneMediaUpload({ phoneId, file, mediaRoot = 'phones', database } = {}) {
  if (!file?.path || !file?.filename) {
    throw new Error('缺少待归档的手机媒体文件')
  }
  if (!database || typeof database.query !== 'function') {
    throw new Error('缺少数据库连接')
  }
  if (!['phones', 'videos'].includes(mediaRoot)) {
    throw new Error('不支持的手机媒体目录')
  }

  const [phones] = await database.query(
    'SELECT serial_number, inventory_time, is_new FROM phones WHERE id = ?',
    [phoneId]
  )
  if (phones.length === 0) {
    throw new Error('手机记录不存在')
  }

  const folderName = buildPhoneMediaDirectoryName({
    serialNumber: phones[0].serial_number,
    inventoryTime: phones[0].inventory_time,
    isNew: phones[0].is_new
  })
  const targetDirectory = getUploadSubdir(mediaRoot, folderName)
  const filename = path.basename(file.filename)
  const sourcePath = path.resolve(file.path)
  const targetPath = path.resolve(targetDirectory, filename)
  const uploadsRoot = path.resolve(getUploadsRoot())

  if (
    !sourcePath.startsWith(`${uploadsRoot}${path.sep}`) ||
    !targetPath.startsWith(`${uploadsRoot}${path.sep}`)
  ) {
    throw new Error('手机媒体路径超出上传目录')
  }

  if (sourcePath !== targetPath) {
    await fs.mkdir(targetDirectory, { recursive: true })
    const targetExists = await fs.access(targetPath).then(() => true).catch(() => false)
    if (targetExists) {
      throw new Error(`手机媒体目标文件已存在: ${targetPath}`)
    }
    await fs.rename(sourcePath, targetPath)
  }

  file.path = targetPath
  file.destination = targetDirectory
  return getUploadUrl(mediaRoot, folderName, filename)
}

// 仅在删除事务提交后调用。逐个文件清理，同目录其他设备的文件不能随目录删除。
async function removeDetachedPhoneMedia(media) {
  for (const { id, image_url: url } of media) {
    try {
      const match = /^\/uploads\/(phones|videos)\/(?:([^/\\?#%]+)\/)?([^/\\?#%]+)$/.exec(url)
      if (!match || match.includes('..') || match.includes('.')) continue
      const filename = getUploadPathFromUrl(url)
      const directory = path.dirname(filename)
      const root = await fs.realpath(getUploadsRoot())
      const expected = path.join(root, match[1], match[2] || '')
      if (await fs.realpath(directory) !== expected || !(await fs.lstat(filename)).isFile()) {
        log.warn('跳过异常手机媒体路径', { mediaId: id })
        continue
      }
      await fs.unlink(filename)
      if (match[2]) await fs.rmdir(directory).catch(error => {
        if (!['ENOTEMPTY', 'ENOENT', 'EEXIST'].includes(error.code)) throw error
      })
    } catch (error) {
      if (error.code !== 'ENOENT') log.warn('手机已删除，媒体清理失败', { mediaId: id, code: error.code })
    }
  }
}

module.exports = {
  removeDetachedPhoneMedia,
  sanitizePhoneMediaPart,
  buildPhoneMediaDirectoryName,
  archivePhoneMediaUpload
}
