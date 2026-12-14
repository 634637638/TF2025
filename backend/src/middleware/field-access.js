'use strict'

const FieldAccessService = require('../services/field-access.service')
const writeFields = require('../config/field-write-mappings.json')

/** HTTP 拒绝响应留在中间件；字段判定委托同一个 service。 */
const createFieldAccessMiddleware = service => ({
  protectFields: fieldMap => async (req, res, next) => {
    try {
      const permissions = await service.getPermissions(req.user.id)
      req.fieldPermissions = permissions
      const denied = service.findDeniedWrite(req.body, fieldMap, permissions)
      if (denied) return res.status(403).json({
        success: false, message: '不能修改无编辑权限的字段', code: 'FIELD_PERMISSION_DENIED', field: denied
      })
      const json = res.json.bind(res)
      res.json = payload => json(service.maskPayload(payload, permissions))
      return next()
    } catch (error) { return next(error) }
  },
  rejectHiddenWrites: (fieldMap, input = req => req.body) => async (req, res, next) => {
    try {
      const field = await service.getDeniedWrite(req.user.id, input(req), fieldMap)
      if (!field) return next()
      return res.status(403).json({
        success: false, message: '不能修改无编辑权限的字段', code: 'FIELD_PERMISSION_DENIED', field
      })
    } catch (error) {
      return next(error)
    }
  },
  requireVisibleField: fieldId => async (req, res, next) => {
    try {
      if (await service.isVisible(req.user.id, fieldId)) return next()
      return res.status(403).json({
        success: false, message: '无权访问已隐藏的字段', code: 'FIELD_PERMISSION_DENIED', field: fieldId
      })
    } catch (error) {
      return next(error)
    }
  }
})

// 排序和状态切换可能没有对应的普通表单参数，按动作实际改动的字段验权。
createFieldAccessMiddleware.forModule = key => {
  const { moduleKey, fields } = writeFields[key]
  const service = new FieldAccessService({ moduleKey })
  const middleware = createFieldAccessMiddleware(service)
  const action = (...names) => {
    const body = Object.fromEntries(names.map(name => {
      if (!fields[name]) throw new Error('字段未登记 ' + key + '.' + name)
      return [name, true]
    }))
    return middleware.rejectHiddenWrites(fields, () => body)
  }
  return {
    write: middleware.rejectHiddenWrites(fields),
    action,
    ...(fields.status ? { toggle: action('status') } : {}),
    ...(fields.sort_order ? { reorder: action('sort_order') } : {})
  }
}

module.exports = createFieldAccessMiddleware
