const log = require('../utils/log')
const AttendanceService = require('../services/attendance.service')
const ApiResponse = require('../utils/response')
const { hasUnifiedPermission } = require('../middleware/unified-auth')
const { parseInput } = require('../middleware/validation')
const FieldAccessService = require('../services/field-access.service')
const {
  getAttendanceAccessScope,
  canAccessScopedTarget
} = require('../services/access-control.service')

const ATTENDANCE_WRITE_FIELDS = new Set([
  'employee_id',
  'attendance_batch_id',
  'record_date',
  'record_type',
  'leave_type',
  'leave_days',
  'leave_reason',
  'overtime_hours',
  'overtime_reason',
  'monthly_leave_days',
  'status'
])

function selectAttendanceWriteFields(body = {}) {
  return Object.fromEntries(
    Object.entries(body).filter(([field, value]) => (
      ATTENDANCE_WRITE_FIELDS.has(field) && value !== undefined
    ))
  )
}

/**
 * 考勤控制器
 */
class AttendanceController {
  constructor({ permissionCheck = hasUnifiedPermission,
    getFields = (userId, moduleKey) => new FieldAccessService({ moduleKey }).getPermissions(userId) } = {}) {
    this.permissionCheck = permissionCheck
    this.getFields = getFields
  }

  async getAttendanceScope(userId) {
    return getAttendanceAccessScope(userId)
  }

  async hideSubmissionTime(userId, scope) {
    const moduleKey = scope.isAdmin ? 'attendance_attendanceview' : 'attendance_myattendanceview'
    const { hiddenFields = [] } = await this.getFields(userId, moduleKey)
    return hiddenFields.includes('attendance.created_at')
  }

  /**
   * 获取考勤记录列表 - 根据权限返回不同数据
   * - 管理用户：返回所有数据
   * - 普通用户：只返回自己的数据
   */
  async getAttendanceRecords(req, res) {
    try {
      const { page, employee_id, record_type, status, start_date, end_date, page_size } = req.query
      const userId = req.user.id
      const scopeInfo = await this.getAttendanceScope(userId)

      // 权限检查：无权限直接返回
      if (!scopeInfo.canView) {
        return ApiResponse.forbidden(res, '无权限查看考勤记录')
      }

      // 只传递允许的字段到 filters
      const filters = {}

      // 对于非管理员，强制使用当前用户ID
      const scopedEmployeeId = scopeInfo.isAdmin
        ? (employee_id ? parseInt(employee_id, 10) : null)
        : userId

      if (scopedEmployeeId !== null) {
        filters.employee_id = scopedEmployeeId
      }

      if (record_type) filters.record_type = record_type
      if (status) filters.status = status
      if (start_date) filters.start_date = start_date
      if (end_date) filters.end_date = end_date

      const pageValue = Number.parseInt(String(page || 1), 10)
      const pageSizeValue = Number.parseInt(String(page_size || 20), 10)
      const options = {
        page: Number.isSafeInteger(pageValue) ? Math.max(1, pageValue) : 1,
        page_size: Number.isSafeInteger(pageSizeValue) ? Math.min(100, Math.max(1, pageSizeValue)) : 20
      }

      const result = await AttendanceService.getAttendanceRecords(filters, options)
      if (await this.hideSubmissionTime(userId, scopeInfo)) {
        for (const record of result.records) delete record.created_at
      }
      ApiResponse.success(res, '获取考勤记录成功', result, 200)
    } catch (error) {
      log.error('获取考勤记录失败:', error)
      ApiResponse.error(res, error.message, 500)
    }
  }

  /**
   * 获取考勤记录详情
   * 只有“所有考勤查看”权限可查看全部，否则只能查看自己的记录
   */
  async getAttendanceRecordById(req, res) {
    try {
      const { id } = req.params
      const userId = req.user.id
      const scopeInfo = await this.getAttendanceScope(userId)

      const result = await AttendanceService.getAttendanceRecordById(id)

      if (!result) {
        return ApiResponse.error(res, '考勤记录不存在', 404)
      }

      // 无全量查看权限时，只能查看自己的记录
      if (!canAccessScopedTarget(scopeInfo, userId, result.employee_id)) {
        return ApiResponse.forbidden(res, '无权限查看其他员工的考勤记录')
      }

      if (await this.hideSubmissionTime(userId, scopeInfo)) {
        delete result.created_at
      }
      ApiResponse.success(res, '获取考勤记录详情成功', result, 200)
    } catch (error) {
      log.error('获取考勤记录详情失败:', error)
      ApiResponse.error(res, error.message, 500)
    }
  }

  /**
   * 创建考勤记录
   */
  async createAttendanceRecord(req, res) {
    try {
      const userId = req.user.id
      const scopeInfo = await this.getAttendanceScope(userId)

      // 权限检查：无权限直接返回
      if (!scopeInfo.canView) {
        return ApiResponse.forbidden(res, '无权限创建考勤记录')
      }

      // 对于非管理员，强制使用当前用户ID
      const targetEmployeeId = scopeInfo.isAdmin
        ? (req.body.employee_id === undefined || req.body.employee_id === null || req.body.employee_id === ''
          ? userId
          : parseInput({ id: req.body.employee_id }, { id: { type: 'id', required: true, label: '员工ID' } }).id)
        : userId

      if (Number(targetEmployeeId) !== Number(userId) && !await this.permissionCheck(req.user, 'attendance_attendanceview:create')) {
        return ApiResponse.forbidden(res, '替其他员工新增考勤需要团队考勤新增权限')
      }
      if (req.body.employee_id !== undefined && Number(req.body.employee_id) !== Number(targetEmployeeId)) {
        return ApiResponse.forbidden(res, '无权为其他员工创建考勤')
      }
      if (req.body.status !== undefined && !['pending', 'approved', 'rejected'].includes(req.body.status)) return ApiResponse.badRequest(res, '考勤状态无效')
      if (req.body.status && req.body.status !== 'pending' && !await this.permissionCheck(req.user, 'attendance:approve')) {
        return ApiResponse.forbidden(res, '直接通过考勤需要考勤审批权限')
      }
      const payload = {
        ...selectAttendanceWriteFields(req.body),
        status: req.body.status || 'pending',
        employee_id: targetEmployeeId
      }

      const result = await AttendanceService.createAttendanceRecord(payload, userId)
      ApiResponse.success(res, '创建考勤记录成功', result, 201)
    } catch (error) {
      log.error('创建考勤记录失败:', error)
      ApiResponse.error(res, error.message, error.statusCode || 500, error.code)
    }
  }

  /**
   * 更新考勤记录
   */
  async updateAttendanceRecord(req, res) {
    try {
      const { id } = req.params
      const payload = selectAttendanceWriteFields(req.body)
      const scope = await this.getAttendanceScope(req.user.id)
      const current = await AttendanceService.getAttendanceRecordById(id)
      if (!current) return ApiResponse.notFound(res, '考勤记录不存在')
      if (!canAccessScopedTarget(scope, req.user.id, current.employee_id) ||
        (payload.employee_id !== undefined && !canAccessScopedTarget(scope, req.user.id, payload.employee_id))) {
        return ApiResponse.forbidden(res, '无权修改其他员工的考勤')
      }
      if (payload.status !== undefined && !['pending', 'approved', 'rejected'].includes(payload.status)) return ApiResponse.badRequest(res, '考勤状态无效')
      if (payload.status !== undefined && !await this.permissionCheck(req.user, 'attendance:approve')) {
        const current = await AttendanceService.getAttendanceRecordById(id)
        if (current && payload.status !== current.status) return ApiResponse.forbidden(res, '改变审批状态需要考勤审批权限')
      }
      const result = await AttendanceService.updateAttendanceRecord(id, payload, req.user.id)
      ApiResponse.success(res, '更新考勤记录成功', result, 200)
    } catch (error) {
      log.error('更新考勤记录失败:', error)
      ApiResponse.error(res, error.message, error.statusCode || 500, error.code)
    }
  }

  /**
   * 删除考勤记录
   */
  async deleteAttendanceRecord(req, res) {
    try {
      const { id } = req.params
      const scope = await this.getAttendanceScope(req.user.id)
      const current = await AttendanceService.getAttendanceRecordById(id)
      if (!current) return ApiResponse.notFound(res, '考勤记录不存在')
      if (!canAccessScopedTarget(scope, req.user.id, current.employee_id)) return ApiResponse.forbidden(res, '无权删除其他员工的考勤')
      await AttendanceService.deleteAttendanceRecord(id, req.user.id)
      ApiResponse.success(res, '删除考勤记录成功', null, 200)
    } catch (error) {
      log.error('删除考勤记录失败:', error)
      ApiResponse.error(res, error.message, 500)
    }
  }

  /**
   * 取消考勤申请（申请人本人取消待审批的申请）
   */
  async cancelAttendanceRequest(req, res) {
    try {
      const { id } = req.params
      const userId = req.user.id
      await AttendanceService.cancelAttendanceRequest(id, userId)
      ApiResponse.success(res, '取消申请成功', null, 200)
    } catch (error) {
      log.error('取消考勤申请失败:', error)
      ApiResponse.error(res, error.message, 500)
    }
  }

  /**
   * 审批考勤记录
   */
  async approveAttendanceRecord(req, res) {
    try {
      const { id } = req.params
      const { status, approval_note } = req.body
      const approverId = req.user.id

      const scope = await this.getAttendanceScope(req.user.id)
      const current = await AttendanceService.getAttendanceRecordById(id)
      if (!current) return ApiResponse.notFound(res, '考勤记录不存在')
      if (!canAccessScopedTarget(scope, req.user.id, current.employee_id)) return ApiResponse.forbidden(res, '无权审批其他员工的考勤')
      const result = await AttendanceService.approveAttendanceRecord(id, approverId, status, approval_note)
      ApiResponse.success(res, '审批考勤记录成功', result, 200)
    } catch (error) {
      log.error('审批考勤记录失败:', error)
      ApiResponse.error(res, error.message, error.statusCode || 500, error.code)
    }
  }

  /**
   * 获取员工考勤统计
   * 只有”所有考勤查看”权限可查看全部，否则只能查看自己的统计数据
   */
  async getAttendanceStats(req, res) {
    try {
      const userId = req.user.id
      const scopeInfo = await this.getAttendanceScope(userId)

      // 权限检查：无权限直接返回
      if (!scopeInfo.canView) {
        return ApiResponse.forbidden(res, '无权限查看考勤统计')
      }

      let { employee_id } = req.query
      const { start_date, end_date } = req.query
      // 对于非管理员，强制使用当前用户ID
      employee_id = scopeInfo.isAdmin
        ? (employee_id ? parseInt(employee_id, 10) : userId)
        : userId

      const result = await AttendanceService.getEmployeeAttendanceStats(
        employee_id,
        start_date,
        end_date
      )
      ApiResponse.success(res, '获取考勤统计成功', result, 200)
    } catch (error) {
      log.error('获取考勤统计失败:', error)
      ApiResponse.error(res, error.message, 500)
    }
  }

  /**
   * 获取用户休假余额
   * 只有”所有考勤查看”权限可查看全部，否则只能查看自己的休假余额
   */
  async getUserLeaveBalance(req, res) {
    try {
      const userId = req.user.id
      const scopeInfo = await this.getAttendanceScope(userId)

      // 权限检查：无权限直接返回
      if (!scopeInfo.canView) {
        return ApiResponse.forbidden(res, '无权限查看休假余额')
      }

      // 对于非管理员，强制使用当前用户ID
      const employeeId = scopeInfo.isAdmin
        ? (req.query.employee_id ? parseInt(req.query.employee_id, 10) : userId)
        : userId

      const result = await AttendanceService.getUserLeaveBalance(employeeId, {
        start_date: req.query.start_date,
        end_date: req.query.end_date
      })
      ApiResponse.success(res, '获取休假余额成功', result, 200)
    } catch (error) {
      log.error('获取休假余额失败:', error)
      ApiResponse.error(res, error.message, error.statusCode || 500, error.code)
    }
  }

  /**
   * 获取待审批统计 - 仪表盘使用
   */
  async getPendingStats(req, res) {
    try {
      const userId = req.user.id
      const { isAdmin } = await this.getAttendanceScope(userId)

      log.info('获取待审批统计 - userId:', userId, 'isAdmin:', isAdmin)

      const stats = await AttendanceService.getPendingStats(userId, isAdmin)
      log.debug('待审批统计结果:', stats)

      ApiResponse.success(res, '获取待审批统计成功', stats, 200)
    } catch (error) {
      log.error('获取待审批统计失败:', error)
      ApiResponse.error(res, error.message, 500)
    }
  }

  /**
   * 获取考勤仪表盘汇总统计
   */
  async getDashboardStats(req, res) {
    try {
      const userId = req.user.id
      const scopeInfo = await this.getAttendanceScope(userId)

      // 权限检查
      if (!scopeInfo.canView) {
        return ApiResponse.forbidden(res, '无权限查看考勤统计')
      }

      const isAdmin = scopeInfo.isAdmin
      const stats = await AttendanceService.getDashboardStats(userId, isAdmin)

      ApiResponse.success(res, '获取仪表盘统计成功', stats, 200)
    } catch (error) {
      log.error('获取仪表盘统计失败:', error)
      ApiResponse.error(res, error.message, 500)
    }
  }
}

module.exports = new AttendanceController()
