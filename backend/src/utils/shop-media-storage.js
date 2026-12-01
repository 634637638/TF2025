const fs = require('fs').promises
const path = require('path')
const { randomBytes } = require('crypto')
const log = require('./log')
const {
  getUploadsRoot,
  getUploadSubdir,
  getUploadUrl,
  getRelativeUploadPathFromUrl
} = require('./upload-paths')

const SHOP_ASSET_PERMISSIONS = Object.freeze({
  h5_banners: Object.freeze(['h5-banners:create', 'h5-banners:edit']),
  h5_config: Object.freeze(['h5-config:edit'])
})
const SHOP_ASSET_MODULES = new Set(Object.keys(SHOP_ASSET_PERMISSIONS))
const SHOP_CONFIG_IMAGE_KEYS = new Set(['shop_logo', 'wechat_qrcode', 'alipay_qrcode', 'other_qrcode'])
const SHOP_ASSET_STAGING = 'asset-staging'
const SHOP_ASSET_DRAFT_TTL_MS = 2 * 60 * 60 * 1000
const SHOP_ASSET_DRAFT_NAME = /^draft_(\d+)_(\d+)_([a-f0-9]{16})\.(jpe?g|png|gif|webp|ico)$/

function sanitizeShopMediaPart(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '')
}

function buildShopTemplateDirectoryName({ brandName, modelName, colorName } = {}) {
  const parts = [brandName, modelName, colorName].map(sanitizeShopMediaPart)
  if (parts.some(part => !part)) {
    throw new Error('商品模板缺少品牌、型号或颜色，无法创建媒体目录')
  }
  return parts.join('-')
}

async function moveUploadedShopFile(file, targetSegments, filename = file?.filename) {
  if (!file?.path || !file?.filename) {
    throw new Error('缺少待归档的商城媒体文件')
  }

  const uploadsRoot = path.resolve(getUploadsRoot())
  const sourcePath = path.resolve(file.path)
  const targetDirectory = getUploadSubdir('shop', ...targetSegments)
  const targetFilename = path.basename(filename)
  const targetPath = path.resolve(targetDirectory, targetFilename)
  if (
    !sourcePath.startsWith(`${uploadsRoot}${path.sep}`) ||
    !targetPath.startsWith(`${uploadsRoot}${path.sep}`)
  ) {
    throw new Error('商城媒体路径超出上传目录')
  }

  if (sourcePath !== targetPath) {
    await fs.mkdir(targetDirectory, { recursive: true })
    const targetExists = await fs.access(targetPath).then(() => true).catch(() => false)
    if (targetExists) {
      throw new Error(`商城媒体目标文件已存在: ${targetPath}`)
    }
    await fs.rename(sourcePath, targetPath)
  }

  file.filename = targetFilename
  file.path = targetPath
  file.destination = targetDirectory
  return getUploadUrl('shop', ...targetSegments, targetFilename)
}

function parseShopAssetDraft(relativePath) {
  const [directory, staging, moduleName, filename, ...extra] = relativePath.split('/')
  if (directory !== 'shop' || staging !== SHOP_ASSET_STAGING || !SHOP_ASSET_MODULES.has(moduleName) || extra.length) return null
  const match = SHOP_ASSET_DRAFT_NAME.exec(filename || '')
  if (!match) return null
  const [, ownerId, timestamp, nonce, extension] = match
  return { moduleName, filename, ownerId: Number(ownerId), timestamp: Number(timestamp), finalName: `shop-${timestamp}-${nonce}.${extension}` }
}

async function stageShopAssetUpload({ file, moduleName, ownerId }) {
  const userId = Number(ownerId)
  if (!SHOP_ASSET_MODULES.has(moduleName) || !Number.isSafeInteger(userId) || userId <= 0) {
    throw Object.assign(new Error('缺少有效的商城图片模块或上传用户'), { statusCode: 400 })
  }
  const extension = path.extname(file.filename).toLowerCase()
  const filename = `draft_${userId}_${Date.now()}_${randomBytes(8).toString('hex')}${extension}`
  return moveUploadedShopFile(file, [SHOP_ASSET_STAGING, moduleName], filename)
}

async function withShopAssetDrafts({ moduleName, ownerId, urls }, save) {
  const moved = []
  const savedUrls = new Map()
  const promotedByPath = new Map()
  try {
    for (const url of new Set(urls)) {
      const relativePath = getRelativeUploadPathFromUrl(url)
      if (!relativePath.startsWith(`shop/${SHOP_ASSET_STAGING}/`)) continue
      const draft = parseShopAssetDraft(relativePath)
      if (!draft || draft.moduleName !== moduleName || draft.ownerId !== Number(ownerId)) {
        throw Object.assign(new Error('只能保存本模块中自己上传的临时图片'), { statusCode: 403 })
      }
      if (promotedByPath.has(relativePath)) {
        savedUrls.set(url, promotedByPath.get(relativePath))
        continue
      }
      const source = getUploadSubdir('shop', SHOP_ASSET_STAGING, moduleName, draft.filename)
      const target = getUploadSubdir('shop', moduleName, draft.finalName)
      try {
        await fs.mkdir(path.dirname(target), { recursive: true })
        await fs.rename(source, target)
      } catch (error) {
        if (error.code === 'ENOENT') {
          throw Object.assign(new Error('临时图片已失效，请重新上传'), { statusCode: 409 })
        }
        throw error
      }
      moved.push({ source, target })
      const savedUrl = getUploadUrl('shop', moduleName, draft.finalName)
      promotedByPath.set(relativePath, savedUrl)
      savedUrls.set(url, savedUrl)
    }
    return await save(savedUrls)
  } catch (error) {
    for (const { source, target } of moved.reverse()) {
      try {
        await fs.mkdir(path.dirname(source), { recursive: true })
        await fs.rename(target, source)
      } catch (rollbackError) {
        log.error('恢复商城临时图片失败:', rollbackError.message)
      }
    }
    throw error
  }
}

async function cleanupExpiredShopAssetDrafts() {
  for (const moduleName of SHOP_ASSET_MODULES) {
    const directory = getUploadSubdir('shop', SHOP_ASSET_STAGING, moduleName)
    const entries = await fs.readdir(directory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    for (const entry of entries) {
      const draft = parseShopAssetDraft(`shop/${SHOP_ASSET_STAGING}/${moduleName}/${entry.name}`)
      if (!entry.isFile() || !draft || Date.now() - draft.timestamp <= SHOP_ASSET_DRAFT_TTL_MS) continue
      await fs.unlink(path.join(directory, entry.name)).catch(error => {
        if (error.code !== 'ENOENT') throw error
      })
    }
  }
}

async function getShopTemplateDirectoryName(database, templateId) {
  const [templates] = await database.query(
    `SELECT b.name AS brand_name, m.name AS model_name, c.name AS color_name
     FROM H5_newtemplates t
     LEFT JOIN brands b ON b.id = t.brand_id
     LEFT JOIN models m ON m.id = t.model_id
     LEFT JOIN colors c ON c.id = t.color_id
     WHERE t.id = ?`,
    [templateId]
  )
  if (templates.length === 0) {
    throw new Error('商品模板不存在')
  }

  return buildShopTemplateDirectoryName({
    brandName: templates[0].brand_name,
    modelName: templates[0].model_name,
    colorName: templates[0].color_name
  })
}

async function archiveShopTemplateUpload({ file, templateId, database } = {}) {
  if (!database || typeof database.query !== 'function') {
    throw new Error('缺少数据库连接')
  }
  const directoryName = await getShopTemplateDirectoryName(database, templateId)
  return moveUploadedShopFile(file, ['h5_newimages', directoryName])
}

async function stageShopTemplateUpload({ file, templateId, database } = {}) {
  if (!database || typeof database.query !== 'function') {
    throw new Error('缺少数据库连接')
  }
  const [templates] = await database.query(
    'SELECT id FROM H5_newtemplates WHERE id = ?',
    [templateId]
  )
  if (templates.length === 0) {
    throw new Error('商品模板不存在')
  }
  return moveUploadedShopFile(file, ['template-staging', String(templateId)])
}

async function relocateShopTemplateMedia({ templateId, database } = {}) {
  if (!database || typeof database.query !== 'function') {
    throw new Error('缺少数据库连接')
  }

  const directoryName = await getShopTemplateDirectoryName(database, templateId)
  const targetDirectory = getUploadSubdir('shop', 'h5_newimages', directoryName)
  const uploadsRoot = path.resolve(getUploadsRoot())
  const [images] = await database.query(
    "SELECT id, image_url FROM h5_newimages WHERE template_id = ? AND image_url LIKE '%/uploads/shop/%'",
    [templateId]
  )
  const movedFiles = []

  const rollback = async () => {
    for (const moved of [...movedFiles].reverse()) {
      const targetExists = await fs.access(moved.targetPath).then(() => true).catch(() => false)
      const sourceExists = await fs.access(moved.sourcePath).then(() => true).catch(() => false)
      if (targetExists && !sourceExists) {
        await fs.mkdir(path.dirname(moved.sourcePath), { recursive: true })
        await fs.rename(moved.targetPath, moved.sourcePath)
      }
    }
  }

  try {
    for (const image of images) {
      const relativePath = getRelativeUploadPathFromUrl(image.image_url).replace(/\\/g, '/')
      if (!relativePath.startsWith('shop/')) continue

      const filename = path.basename(relativePath)
      const sourcePath = path.resolve(uploadsRoot, ...relativePath.split('/'))
      const targetPath = path.resolve(targetDirectory, filename)
      if (sourcePath === targetPath) continue

      const sourceExists = await fs.access(sourcePath).then(() => true).catch(() => false)
      if (!sourceExists) {
        throw new Error(`商品模板媒体文件不存在: ${sourcePath}`)
      }
      const targetExists = await fs.access(targetPath).then(() => true).catch(() => false)
      if (targetExists) {
        throw new Error(`商品模板媒体目标文件已存在: ${targetPath}`)
      }

      await fs.mkdir(targetDirectory, { recursive: true })
      await fs.rename(sourcePath, targetPath)
      movedFiles.push({ sourcePath, targetPath })
      await database.query(
        'UPDATE h5_newimages SET image_url = ? WHERE id = ? AND template_id = ?',
        [getUploadUrl('shop', 'h5_newimages', directoryName, filename), image.id, templateId]
      )
    }
  } catch (error) {
    await rollback().catch(rollbackError => {
      error.message += `；商品模板媒体回滚失败: ${rollbackError.message}`
    })
    throw error
  }

  return {
    rollback,
    cleanup: async () => {
      const protectedDirectories = new Set([
        path.resolve(getUploadSubdir('shop')),
        path.resolve(getUploadSubdir('shop', 'h5_newimages')),
        path.resolve(targetDirectory)
      ])
      const oldDirectories = new Set(movedFiles.map(file => path.dirname(file.sourcePath)))
      for (const oldDirectory of oldDirectories) {
        if (protectedDirectories.has(path.resolve(oldDirectory))) continue
        const entries = await fs.readdir(oldDirectory).catch(() => [])
        if (entries.length === 0) await fs.rmdir(oldDirectory).catch(() => {})
      }
    }
  }
}

module.exports = {
  SHOP_ASSET_MODULES,
  SHOP_ASSET_PERMISSIONS,
  SHOP_CONFIG_IMAGE_KEYS,
  sanitizeShopMediaPart,
  buildShopTemplateDirectoryName,
  parseShopAssetDraft,
  stageShopAssetUpload,
  withShopAssetDrafts,
  cleanupExpiredShopAssetDrafts,
  archiveShopTemplateUpload,
  stageShopTemplateUpload,
  getShopTemplateDirectoryName,
  relocateShopTemplateMedia
}
