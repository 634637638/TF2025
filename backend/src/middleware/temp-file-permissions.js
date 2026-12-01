const path = require('path')
const ApiResponse = require('../utils/response')
const { requireAnyPermission } = require('./unified-auth')
const { getRelativeUploadPathFromUrl } = require('../utils/upload-paths')
const { SHOP_ASSET_PERMISSIONS, parseShopAssetDraft } = require('../utils/shop-media-storage')

const TEMP_DIRECTORY_PERMISSIONS = Object.freeze({
  guide: ['guide:upload']
})

const createTempFilePermissionGuard = ({
  permissionFactory = requireAnyPermission,
  getRelativePath = getRelativeUploadPathFromUrl
} = {}) => (req, res, next) => {
  const files = Array.isArray(req.body?.files) ? req.body.files : []
  const scopes = new Set()

  for (const fileUrl of files) {
    let relativePath
    try {
      relativePath = getRelativePath(fileUrl)
    } catch {
      return ApiResponse.error(res, '无效的临时文件地址', 400)
    }
    const directory = relativePath.split('/')[0]
    if (directory === 'shop') {
      const draft = parseShopAssetDraft(relativePath)
      if (!draft || draft.ownerId !== Number(req.user?.id)) {
        return ApiResponse.error(res, '只能清理本人上传的商城临时图片', 403)
      }
      scopes.add(SHOP_ASSET_PERMISSIONS[draft.moduleName])
      continue
    }
    if (!Object.hasOwn(TEMP_DIRECTORY_PERMISSIONS, directory)) {
      return ApiResponse.error(res, '该目录不允许通过临时文件接口删除', 403)
    }

    const expectedPrefix = `draft_${Number(req.user?.id)}_`
    if (directory === 'guide' && !path.basename(relativePath).startsWith(expectedPrefix)) {
      return ApiResponse.error(res, '导航正式文件不允许通过临时接口删除', 403)
    }
    scopes.add(TEMP_DIRECTORY_PERMISSIONS[directory])
  }

  const permissionGroups = [...scopes]
  const verifyNextGroup = index => {
    if (index >= permissionGroups.length) return next()
    return permissionFactory(permissionGroups[index])(req, res, () => verifyNextGroup(index + 1))
  }

  return verifyNextGroup(0)
}

module.exports = createTempFilePermissionGuard
module.exports.createTempFilePermissionGuard = createTempFilePermissionGuard
module.exports.TEMP_DIRECTORY_PERMISSIONS = TEMP_DIRECTORY_PERMISSIONS
