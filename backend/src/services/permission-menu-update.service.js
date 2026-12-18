'use strict'

const { getDatabase } = require('../config/database')
const { permissionCache } = require('../config/redis')
const RolePermissionsService = require('./role-permissions.service')
const { getRoleMenuVisibility } = require('./access-control.service')
const PermissionChangeAuditService = require('./permission-change-audit.service')
const PermissionLogsService = require('./permission-logs.service')
const { normalizeManagedModuleKey } = require('../utils/managed-permission-modules')
const PermissionMenuUpdateRepository = require('../repositories/permission-menu-update.repository')

const visibleRows = visibility => Object.entries(visibility)
  .filter(([, visible]) => visible)
  .map(([moduleKey]) => ({ module_key: moduleKey, permission_type: 'menu_view' }))

function normalizeMenus(permissions) {
  const seen = new Set()
  return permissions.map(permission => {
    const rawKey = permission?.module_key
    const key = typeof rawKey === 'string' && normalizeManagedModuleKey(rawKey.trim())
    if (typeof key !== 'string' || !key || key.length > 100 || seen.has(key) ||
      ![true, false, 1, 0].includes(permission.menu_visible)) {
      throw Object.assign(new Error('菜单模块或显示值无效，请检查是否重复'), { status: 400 })
    }
    seen.add(key)
    return { module_key: key, menu_visible: Number(permission.menu_visible) }
  })
}

class PermissionMenuUpdateService {
  constructor({
    repository = new PermissionMenuUpdateRepository(),
    databaseProvider = getDatabase,
    visibilityReader = getRoleMenuVisibility,
    auditService = new PermissionChangeAuditService(),
    permissionLogs = new PermissionLogsService(),
    permissionCacheService = permissionCache
  } = {}) {
    this.repository = repository
    this.databaseProvider = databaseProvider
    this.visibilityReader = visibilityReader
    this.auditService = auditService
    this.permissionLogs = permissionLogs
    this.roles = new RolePermissionsService({ repository, permissionCacheService })
  }

  async update(roleId, menuPermissions, request, { single = false } = {}) {
    const normalized = normalizeMenus(menuPermissions)
    if (single && normalized.length !== 1) throw Object.assign(new Error('请选择单个菜单'), { status: 400 })
    const database = await this.databaseProvider()
    const result = await this.repository.withConnection(database, async connection => {
      await connection.query('START TRANSACTION')
      try {
        const role = await this.repository.findRole(connection, roleId)
        if (!role) throw Object.assign(new Error('角色不存在'), { status: 404 })
        const previous = visibleRows(await this.visibilityReader(roleId, connection))
        if (single) {
          await this.repository.setMenuVisibility(connection, roleId, normalized[0])
        } else {
          await this.repository.replaceMenuVisibility(connection, roleId, normalized)
        }
        // 回读有效菜单，保留未显式配置模块的动作权限兜底。
        const next = visibleRows(await this.visibilityReader(roleId, connection))
        const auditDetails = await this.auditService.build(connection, previous, next, 'role_menu_permissions')
        const users = await this.roles.usersForRoles(connection, [roleId])
        await connection.query('COMMIT')
        return { role, next, auditDetails, users }
      } catch (error) {
        await connection.query('ROLLBACK')
        throw error
      }
    })

    const { role, next, auditDetails, users } = result
    await this.roles.invalidateUsers(users)
    if (auditDetails.added_count > 0 || auditDetails.removed_count > 0) {
      await this.permissionLogs.logPermissionModification(request, roleId, role.name, next, auditDetails)
    }
    return { receivedCount: normalized.length }
  }
}

module.exports = PermissionMenuUpdateService
