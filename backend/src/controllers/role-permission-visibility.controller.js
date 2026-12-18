'use strict'

const log = require('../utils/log')
const PermissionMenuService = require('../services/permission-menu.service')
const PermissionMenuUpdateService = require('../services/permission-menu-update.service')

class RolePermissionVisibilityController {
  constructor({ reader = new PermissionMenuService(), writer = new PermissionMenuUpdateService(), logger = log } = {}) {
    this.reader = reader
    this.writer = writer
    this.logger = logger
  }

  async getVisibility(req, res) {
    const roleId = req.params.role_id
    try {
      const permissions = await this.reader.getByRole(roleId)
      return res.json({
        success: true,
        message: '获取权限可见性状态成功',
        data: {
          role_id: roleId,
          permissions: permissions.map(permission => ({
            module_key: permission.module_key,
            permission_type: 'menu_view',
            visible: Boolean(permission.menu_visible)
          }))
        }
      })
    } catch (error) {
      this.logger.error('获取权限可见性状态失败:', error)
      return res.status(500).json({
        success: false,
        message: '获取权限可见性状态失败'
      })
    }
  }

  async toggleVisibility(req, res) {
    const roleId = req.body?.role_id
    const moduleKey = req.body?.module_key
    const permissionType = req.body?.permission_type
    const { visible } = req.body || {}
    if (!roleId || !moduleKey || permissionType !== 'menu_view' || typeof visible !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: '仅支持 menu_view，请提供角色、模块及布尔显示值'
      })
    }

    try {
      await this.writer.update(roleId, [{ module_key: moduleKey, menu_visible: visible }], req, { single: true })
      return res.json({
        success: true,
        message: `成功${visible ? '启用' : '禁用'}权限 ${moduleKey}:${permissionType} 的可见性`,
        data: { role_id: roleId, module_key: moduleKey, permission_type: permissionType, visible }
      })
    } catch (error) {
      if ([400, 404].includes(error.status)) return res.status(error.status).json({ success: false, message: error.message })
      this.logger.error('切换权限可见性失败:', error)
      return res.status(500).json({
        success: false,
        message: '切换权限可见性失败'
      })
    }
  }
}

module.exports = RolePermissionVisibilityController
