const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs').promises
const os = require('os')
const path = require('path')
const {
  buildShopTemplateDirectoryName,
  stageShopAssetUpload,
  withShopAssetDrafts,
  cleanupExpiredShopAssetDrafts,
  archiveShopTemplateUpload
} = require('../src/utils/shop-media-storage')

const withUploadsRoot = async callback => {
  const previousUploadPath = process.env.UPLOAD_PATH
  const uploadsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tf2025-shop-media-'))
  process.env.UPLOAD_PATH = uploadsRoot
  try {
    await callback(uploadsRoot)
  } finally {
    if (previousUploadPath === undefined) delete process.env.UPLOAD_PATH
    else process.env.UPLOAD_PATH = previousUploadPath
    await fs.rm(uploadsRoot, { recursive: true, force: true })
  }
}

test('shop template directory uses brand, model and color', () => {
  assert.equal(
    buildShopTemplateDirectoryName({
      brandName: '苹果',
      modelName: '17promax',
      colorName: '橙色'
    }),
    '苹果-17promax-橙色'
  )
})

test('shop assets and template media are archived by business module', async () => {
  await withUploadsRoot(async uploadsRoot => {
    const shopRoot = path.join(uploadsRoot, 'shop')
    await fs.mkdir(shopRoot, { recursive: true })

    const bannerFile = {
      filename: 'banner.jpg',
      path: path.join(shopRoot, 'banner.jpg')
    }
    await fs.writeFile(bannerFile.path, 'banner')
    const draft = await stageShopAssetUpload({ file: bannerFile, moduleName: 'h5_banners', ownerId: 42 })
    assert.match(draft, /^\/uploads\/shop\/asset-staging\/h5_banners\/draft_42_\d+_[\da-f]+\.jpg$/)
    await fs.access(bannerFile.path)
    const args = { moduleName: 'h5_banners', ownerId: 42, urls: [draft, draft] }
    await assert.rejects(withShopAssetDrafts({ ...args, ownerId: 7 }, () => assert.fail()), { statusCode: 403 })
    await assert.rejects(withShopAssetDrafts({ ...args, moduleName: 'h5_config' }, () => assert.fail()), { statusCode: 403 })
    await assert.rejects(withShopAssetDrafts(args, () => { throw new Error('保存失败') }), /保存失败/)
    await fs.access(bannerFile.path)
    const stale = path.join(path.dirname(bannerFile.path), 'draft_42_1_0123456789abcdef.jpg')
    await fs.writeFile(stale, 'old draft')
    await cleanupExpiredShopAssetDrafts()
    await assert.rejects(fs.access(stale), { code: 'ENOENT' })

    const saved = await withShopAssetDrafts(args, urls => urls.get(draft))
    assert.match(saved, /^\/uploads\/shop\/h5_banners\/shop-\d+-[\da-f]+\.jpg$/)
    assert.equal(await fs.readFile(path.join(uploadsRoot, saved.slice('/uploads/'.length)), 'utf8'), 'banner')
    await assert.rejects(fs.access(bannerFile.path), { code: 'ENOENT' })
    await assert.rejects(withShopAssetDrafts(args, () => assert.fail()), { statusCode: 409 })

    const templateFile = {
      filename: 'product.jpg',
      path: path.join(shopRoot, 'product.jpg')
    }
    await fs.writeFile(templateFile.path, 'product')
    const database = {
      query: async () => [[{
        brand_name: '苹果',
        model_name: '17promax',
        color_name: '橙色'
      }]]
    }
    assert.equal(
      await archiveShopTemplateUpload({ file: templateFile, templateId: 1, database }),
      '/uploads/shop/h5_newimages/苹果-17promax-橙色/product.jpg'
    )
    await fs.access(templateFile.path)
  })
})
