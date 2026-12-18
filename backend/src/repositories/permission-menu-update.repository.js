'use strict'

const RolePermissionsRepository = require('./role-permissions.repository')
const { withConnection } = require('../core/db/connection')

class PermissionMenuUpdateRepository extends RolePermissionsRepository {
  async withConnection(database, operation) {
    return withConnection(database, operation)
  }

  async findRole(connection, roleId) {
    const [rows] = await connection.execute('SELECT id, name FROM roles WHERE id = ? FOR UPDATE', [roleId])
    return rows[0] || null
  }

  async setMenuVisibility(connection, roleId, permission) {
    await connection.execute(
      `INSERT INTO role_menu_visibility (role_id, module_key, visible) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE visible = ?`,
      [roleId, permission.module_key, permission.menu_visible, permission.menu_visible]
    )
  }

  async replaceMenuVisibility(connection, roleId, permissions) {
    await connection.execute('DELETE FROM role_menu_visibility WHERE role_id = ?', [roleId])
    if (permissions.length === 0) return
    const placeholders = permissions.map(() => '(?, ?, ?)').join(', ')
    const values = permissions.flatMap(permission => [roleId, permission.module_key, permission.menu_visible])
    await connection.execute(
      `INSERT INTO role_menu_visibility (role_id, module_key, visible) VALUES ${placeholders}`,
      values
    )
  }
}

module.exports = PermissionMenuUpdateRepository
