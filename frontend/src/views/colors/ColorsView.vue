<template>
  <div class="colors-view admin-page admin-unified-base-data-page">
    <PermissionGate
      :can-view="canView"
      mode="denied"
      module-key="colors_colorsview"
      module-name="颜色管理"
      permission-code="colors:view"
    >
      <!-- 页面头部 - 使用公共组件 -->
      <PageHeader
        icon="fas fa-palette"
        title="颜色管理"
      >
        <template #actions>
          <el-button
            v-if="canCreate"
            type="primary"
            @click="handleCreateColor"
          >
            <i class="fas fa-plus" />
            <span>新增</span>
          </el-button>
          <el-button
            class="tf-button--refresh"
            type="info"
            :disabled="refreshing"
            @click="handleRefresh"
          >
            <i class="fas fa-sync-alt" />
            <span>{{ refreshing ? '刷新中...' : '刷新' }}</span>
          </el-button>
        </template>
      </PageHeader>

      <div class="content admin-page-content">
        <!-- 统计卡片 -->
        <div
          v-if="showStatsCards"
          class="stats-cards"
          role="region"
          aria-label="颜色统计"
          tabindex="0"
        >
          <div
            v-if="canViewField('stats_total_colors')"
            class="stat-card stat-card--primary"
          >
            <div class="stat-icon">
              <i class="fas fa-palette" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ stats.total }}
              </div>
              <div class="stat-label">
                颜色总数
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_active_colors')"
            class="stat-card stat-card--success"
          >
            <div class="stat-icon">
              <i class="fas fa-check-circle" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ stats.active }}
              </div>
              <div class="stat-label">
                启用颜色
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_inactive_colors')"
            class="stat-card stat-card--danger"
          >
            <div class="stat-icon">
              <i class="fas fa-pause-circle" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ stats.inactive }}
              </div>
              <div class="stat-label">
                禁用颜色
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_related_phones')"
            class="stat-card stat-card--info"
          >
            <div class="stat-icon">
              <i class="fas fa-mobile-alt" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ stats.related_phones }}
              </div>
              <div class="stat-label">
                相关手机
              </div>
            </div>
          </div>
        </div>

        <UnifiedSearchPanel
          v-model:expanded="searchExpanded"
          :loading="tableLoading"
          :show-loading="false"
          @search="searchColors"
          @reset="resetSearch"
        >
          <template #primary>
            <el-input
              v-if="canViewField('name')"
              v-model="searchForm.name"
              placeholder="搜索关键词"
              clearable
              @click.stop
            >
              <template #prefix>
                <i class="fas fa-search" />
              </template>
            </el-input>
          </template>

          <div
            v-if="canViewField('status')"
            class="form-group filter-item"
            data-field="status"
          >
            <el-select
              v-model="searchForm.status"
              placeholder="状态"
              clearable
              @change="searchColors"
            >
              <el-option
                label="启用"
                value="1"
              />
              <el-option
                label="禁用"
                value="0"
              />
            </el-select>
          </div>
        </UnifiedSearchPanel>

        <!-- 数据表格区域 -->
        <div class="table-section admin-panel admin-table-panel">
          <div class="section-title">
            <i class="fas fa-list" />
            颜色列表
            <span class="record-count">共 {{ pagination.total }} 条</span>
          </div>

          <div class="table-responsive">
            <el-table
              ref="colorsTableRef"
              v-tf-loading="{ active: tableLoading || refreshing, text: '正在刷新颜色列表...' }"
              v-table-double-tap="mobileDetailTapOptions"
              :data="colors"
              border
              stripe
              class="data-table devices-table base-data-table colors-data-table"
              table-layout="fixed"
              :fit="true"
              :row-key="getColorRowKey"
              @row-dblclick="handleMobileDetailDoubleClick"
            >
              <template #empty>
                <TableLoadingRow
                  v-if="tableLoading"
                  mode="block"
                  text="加载颜色列表..."
                />
                <DataEmptyState
                  v-else
                  description="暂无颜色数据"
                >
                  <el-button
                    type="info"
                    @click="loadColors()"
                  >
                    重新加载
                  </el-button>
                </DataEmptyState>
              </template>

              <el-table-column
                v-if="showSortField"
                width="44"
                align="center"
                class-name="drag-handle-cell"
              >
                <template #default>
                  <div
                    class="drag-handle"
                    :class="{ disabled: !canSort }"
                  >
                    <i class="fas fa-grip-vertical" />
                  </div>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showSortOrderField"
                label="排序"
                width="70"
                align="center"
              >
                <template #default="{ row }">
                  <el-input-number
                    :key="`${row.id}:${savingOrder}`"
                    :model-value="row.sort_order"
                    class="sort-order-control"
                    :disabled="!canSort || savingOrder || tableLoading"
                    :min="0"
                    :max="9999"
                    :controls="false"
                    @change="handleSortOrderChange(row.id, $event)"
                  />
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewField('id')"
                label="序号"
                :width="$getNumberColumnWidth((colors || []).map((_row, $index) => (pagination.page - 1) * pagination.page_size + $index + 1), 70)"
                align="center"
              >
                <template #default="{ $index }">
                  <span class="table-number-badge">{{ (pagination.page - 1) * pagination.page_size + $index + 1 }}</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewField('name')"
                label="颜色名称"
                min-width="130"
                align="center"
              >
                <template #default="{ row }">
                  <div class="color-info">
                    <div class="color-name">
                      <strong>{{ row.name || '未命名颜色' }}</strong>
                    </div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showCodeField"
                label="颜色预览"
                :min-width="isMobile ? 104 : 150"
                align="center"
              >
                <template #default="{ row }">
                  <div class="color-preview">
                    <span
                      class="color-circle"
                      :style="{ backgroundColor: getColorCode(row.name) }"
                    />
                    <span class="color-code">{{ getColorCode(row.name) }}</span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewField('status')"
                label="状态"
                min-width="84"
                align="center"
              >
                <template #default="{ row }">
                  <span :class="['status-badge', row.status === 1 ? 'status-active' : 'status-inactive']">
                    <i :class="row.status === 1 ? 'fas fa-check' : 'fas fa-times'" />
                    {{ row.status === 1 ? '启用' : '禁用' }}
                  </span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showCreatedAtField"
                label="创建时间"
                min-width="156"
                align="center"
              >
                <template #default="{ row }">
                  <div class="time-info">
                    <i class="fas fa-clock" />{{ formatDate(row.created_at) }}
                  </div>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showUpdatedAtField"
                label="更新时间"
                min-width="156"
                align="center"
              >
                <template #default="{ row }">
                  <div class="time-info">
                    <i class="fas fa-clock" />{{ formatDate(row.updated_at) }}
                  </div>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showActionField"
                label="操作"
                :width="$getActionColumnWidth(Number(canEdit) + Number(canDelete))"
                align="center"
                class-name="actions-column"
              >
                <template #default="{ row }">
                  <div class="action-buttons">
                    <el-button
                      v-if="canEdit"
                      v-permission="'colors:edit'"
                      type="primary"
                      @click.stop="editColor(row)"
                    >
                      <i class="fas fa-edit" /><span>编辑</span>
                    </el-button>
                    <el-button
                      v-if="canDelete"
                      v-permission="'colors:delete'"
                      type="danger"
                      @click.stop="deleteColor(row)"
                    >
                      <i class="fas fa-trash" /><span>删除</span>
                    </el-button>
                  </div>
                </template>
              </el-table-column>
            </el-table>
            <RecordDetailDialog
              v-model="mobileDetailVisible"
              title="颜色详情"
              :fields="mobileDetailFields"
              :record="mobileDetailRow"
              :has-actions="canEdit || canDelete"
            >
              <template #actions="{ row }">
                <el-button
                  v-if="canEdit"
                  v-permission="'colors:edit'"
                  type="primary"
                  @click.stop="runMobileDetailAction(() => editColor(row))"
                >
                  <i class="fas fa-edit" /><span>编辑</span>
                </el-button>
                <el-button
                  v-if="canDelete"
                  v-permission="'colors:delete'"
                  type="danger"
                  @click.stop="runMobileDetailAction(() => deleteColor(row))"
                >
                  <i class="fas fa-trash" /><span>删除</span>
                </el-button>
              </template>
            </RecordDetailDialog>
          </div>

          <!-- 分页组件 -->
          <Pagination
            v-if="pagination.total > 0"
            v-model:current="pagination.page"
            v-model:page-size="pagination.page_size"
            :total="pagination.total"
            :page-sizes="[10, 20, 50, 100]"
            :show-total="true"
            :show-range="true"
            :show-page-sizes="true"
            :show-quick-jumper="true"
            @change="handlePaginationChange"
          />
        </div>

        <!-- 创建/编辑模态框 -->
        <MobileDialog
          v-model="dialogVisible"
          :title="isEditMode ? '编辑颜色' : '新增颜色'"
          width="500px"
          dialog-class="colors-form-dialog crud-dialog-sm"
          :close-on-click-modal="false"
          :show-default-footer="false"
        >
          <el-form
            :model="formData"
            label-width="80px"
            class="colors-dialog-form tf-form-layout tf-form-grid"
          >
            <el-form-item
              v-if="canViewField('name')"
              label="颜色名称"
              required
            >
              <el-input
                v-model="formData.name"
                placeholder="请输入颜色名称，如：黑色、白色、深空灰等"
                clearable
                maxlength="50"
                show-word-limit
                :disabled="!canEditField('name')"
                @input="updateColorPreview"
              />
              <div
                v-if="canViewField('code') && formData.name && formData.name.trim()"
                class="color-preview-modal"
              >
                <div class="preview-label">
                  颜色预览:
                </div>
                <div class="preview-content">
                  <div
                    class="color-circle-large"
                    :style="{ backgroundColor: getColorCode(formData.name.trim()) }"
                  />
                  <span class="color-code-text">{{ getColorCode(formData.name.trim()) }}</span>
                </div>
              </div>
            </el-form-item>
            <el-form-item
              v-if="canViewField('sort_order')"
              label="排序"
            >
              <el-input-number
                v-model="formData.sort_order"
                :min="0"
                :max="999999"
                placeholder="请输入排序值，数字越小越靠前"
                :controls="false"
                style="width: 100%"
                :disabled="!canEditField('sort_order')"
              />
              <div class="input-hint">
                <span>范围: 0-999999，数字越小越靠前</span>
              </div>
            </el-form-item>
            <el-form-item
              v-if="canViewField('status')"
              label="状态"
            >
              <el-radio-group
                v-model="formData.status"
                class="tf-state-selector"
                :disabled="!canEditField('status')"
              >
                <el-radio :value="1">
                  启用
                </el-radio>
                <el-radio :value="0">
                  禁用
                </el-radio>
              </el-radio-group>
              <div class="input-hint">
                <span>禁用的颜色将不会在产品选择中显示</span>
              </div>
            </el-form-item>
          </el-form>
          <template #footer>
            <div class="tf-dialog-actions">
              <el-button
                type="default"
                @click="closeModal"
              >
                取消
              </el-button>
              <el-button
                type="primary"
                :disabled="submitting"
                :loading="submitting"
                @click="submitForm"
              >
                <span v-if="submitting">{{ isEditMode ? '更新中...' : '创建中...' }}</span>
                <template v-else>
                  {{ isEditMode ? '更新' : '创建' }}
                </template>
              </el-button>
            </div>
          </template>
        </MobileDialog>
      </div>
    </PermissionGate>
  </div>
</template>

<script setup lang="ts">
import { usePageShortcuts } from '@/composables/useRouteDialog'
import { ref, onMounted, onBeforeUnmount, computed } from 'vue'
import { useRouter } from 'vue-router'
import unifiedApi from '@/utils/unified-api'
import { useNotification } from '@/composables/useNotification'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { useRefreshData } from '@/composables/useRefreshData'
import { fieldPermissions, shouldShowActionColumn } from '@/composables/useFieldPermissions'
import { useAuthStore } from '@/stores/auth'
import Pagination from '../../components/Pagination.vue'
import TableLoadingRow from '@/components/TableLoadingRow.vue'
import UnifiedSearchPanel from '@/components/search/UnifiedSearchPanel.vue'
import { PermissionGate, PageHeader } from '@/components/base'
import { usePermissionToast } from '@/utils/permissionToastSimple'
import { useMobile } from '@/composables/mobile'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import type { RecordDetailField } from '@/types/component'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { useElementTableSortable } from '@/composables/useElementTableSortable'
import { useReferenceOrdering } from '@/composables/useReferenceOrdering'
import { sortOptionsByOrder } from '@/utils/option-sort'
import { logger } from '@/utils/logger'
import { formatDateTime as formatDate } from '@/utils/format'
import { getRequestErrorMessage, getRequestErrorPayload, getRequestErrorStatus } from '@/utils/api-response'
import type { Color } from '@/types'
import type { QueryParams } from '@/types/shared'

// 获取路由实例
const _router = useRouter()

// 使用统一的 composable
const { success, error, warning: _warning, info: _info, handleApiError, confirm } = useNotification()
const { canView, canCreate, canEdit, canDelete } = usePagePermissions('colors')
const { showViewDenied, showEditDenied, showDeleteDenied, showCreateDenied } = usePermissionToast()
const { refreshing, refresh } = useRefreshData()
const { isMobile } = useMobile()
const _authStore = useAuthStore()
const { init: initFieldPermissions } = fieldPermissions
const colorListRequest = useLatestRequest()

const colorFieldMap: Record<string, string> = {
  stats_total_colors: 'stats.total_colors',
  stats_active_colors: 'stats.active_colors',
  stats_inactive_colors: 'stats.inactive_colors',
  stats_related_phones: 'stats.related_phones',
  id: 'color.id',
  name: 'color.name',
  code: 'color.code',
  status: 'color.status',
  sort_order: 'color.sort_order',
  created_at: 'color.created_at',
  updated_at: 'color.updated_at',
  actions: 'system_info.operations'
}

const getFieldKey = (fieldName: string) => colorFieldMap[fieldName] || fieldName

const canViewField = (fieldName: string) => {
  return fieldPermissions.isFieldVisible('colors_colorsview', getFieldKey(fieldName))
}

const canEditField = (fieldName: string) => {
  if (!canViewField(fieldName)) {
    return false
  }

  return (canCreate.value || canEdit.value) && fieldPermissions.isFieldEditable('colors_colorsview', getFieldKey(fieldName), { allowUnconfigured: true })
}

const canSort = computed(() => canEdit.value && canEditField('sort_order'))
const showSortField = computed(() => canSort.value && !isMobile.value)
const showSortOrderField = computed(() => canViewField('sort_order') && !isMobile.value)
const showActionField = computed(() => (
  shouldShowActionColumn(canViewField('actions'), [canEdit.value, canDelete.value]) && !isMobile.value
))
const showCreatedAtField = computed(() => canViewField('created_at') && !isMobile.value)
const showUpdatedAtField = computed(() => canViewField('updated_at') && !isMobile.value)
const showCodeField = computed(() => canViewField('code'))
const showStatsCards = computed(() => (
  canViewField('stats_total_colors') ||
  canViewField('stats_active_colors') ||
  canViewField('stats_inactive_colors') ||
  canViewField('stats_related_phones')
))
// 响应式数据
const submitting = ref(false)
const tableLoading = ref(true)
const colorsTableRef = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
const colors = ref<Color[]>([])
const stats = ref({ total: 0, active: 0, inactive: 0, related_phones: 0 })

const getColorRowKey = (color: Color) => String(color.id)


const showCreateModal = ref(false)
const showEditModal = ref(false)

// 搜索相关状态
const searchExpanded = ref(false)
const currentEditingId = ref<number | null>(null)

// 搜索表单
const searchForm = ref({
  name: '',
  status: ''
})

// 表单数据
const formData = ref({
  name: '',
  status: 1,
  sort_order: 0
})

// 分页数据
const pagination = ref({
  page: 1,
  page_size: 100,
  total: 0,
  total_pages: 0,
  has_next: false,
  has_prev: false
})

// 模态框显示状态
const dialogVisible = computed({
  get: () => showCreateModal.value || showEditModal.value,
  set: (value) => {
    if (!value) {
      closeModal()
    }
  }
})

// 是否为编辑模式
const isEditMode = computed(() => showEditModal.value && currentEditingId.value !== null)

// 颜色映射
const colorMap: { [key: string]: string } = {
  '黑色': '#000000',
  '白色': '#FFFFFF',
  '红色': '#FF0000',
  '蓝色': '#0000FF',
  '绿色': '#00FF00',
  '黄色': '#FFFF00',
  '紫色': '#800080',
  '橙色': '#FFA500',
  '粉色': '#FFC0CB',
  '灰色': '#808080',
  '银色': '#C0C0C0',
  '金色': '#FFD700',
  '深空灰': '#4A4A4A',
  '深空黑': '#1C1C1E',
  '星光色': '#F2F2F7',
  '午夜色': '#1C1C1E',
  '远峰蓝': '#5AC8FA',
  '粉红色': '#FF2D92',
  '天蓝色': '#87CEEB',
  '古铜色': '#CD7F32',
  '玫瑰金': '#B76E79',
  '石墨色': '#4A4A4A',
  '雪蓝色': '#B0E0E6',
  '薄荷绿': '#98FB98'
}

// 方法
const getColorCode = (colorName: string): string => {
  if (!colorName) return '#CCCCCC'
  return colorMap[colorName] || '#CCCCCC'
}

const updateColorPreview = () => {
  // 这个方法用于在输入时更新预览，实际上通过计算属性已经处理了
}

const loadColors = async (_bustCache = false, silentError = false, _showLoadingState = true) => {
  // 检查查看权限
  if (!canView.value) {
    if (!silentError) {
      showViewDenied('颜色管理', 'colors:view')
    }
    colors.value = []
    tableLoading.value = false
    return
  }

  if (_showLoadingState) {
    tableLoading.value = true
  }

  try {
    const params: QueryParams = {
      page: pagination.value.page,
      page_size: pagination.value.page_size,
      sort_by: 'sort_order',
      sort_order: 'asc'
    }

    // 添加搜索参数
    if (searchForm.value.name) params.name = searchForm.value.name
    if (searchForm.value.status !== '') params.status = searchForm.value.status

    const request = colorListRequest.nextRequest()
    const response = await unifiedApi.get('/colors', {
      params,
      useCache: !_bustCache,
      signal: request.signal
    })

    if (!request.isLatest()) {
      return
    }

    if (response.success) {
      colors.value = sortOptionsByOrder(response.data.colors || [])
      // 确保 total 是数字类型
      const apiPagination = response.data.pagination || {}
      pagination.value = {
        page: Number(apiPagination.page) || 1,
        page_size: Number(apiPagination.page_size) || 100,
        total: Number(apiPagination.total) || 0,
        total_pages: Number(apiPagination.total_pages) || 0,
        has_next: apiPagination.has_next === true,
        has_prev: apiPagination.has_prev === true
      }

    } else {
      colors.value = []
      pagination.value = { page: 1, page_size: 100, total: 0, total_pages: 0, has_next: false, has_prev: false }
      if (!silentError) {
        error(`获取颜色列表失败: ${response.message || '未知错误'}`)
      }
    }
  } catch (err: unknown) {
    if (colorListRequest.isCanceledError(err)) {
      return
    }

    logger.error('获取颜色列表失败:', err)
    colors.value = []
    pagination.value = { page: 1, page_size: 100, total: 0, total_pages: 0, has_next: false, has_prev: false }

    // 静默模式不显示错误提示
    if (silentError) {
      return
    }

    // 使用统一的错误处理
    handleApiError(err, '获取颜色列表失败')
  } finally {
    if (_showLoadingState) {
      tableLoading.value = false
    }
  }
}

const searchColors = () => {
  pagination.value.page = 1
  void Promise.all([loadColors(true), loadStats()]) // 搜索时同步刷新筛选统计
}

const resetSearch = () => {
  searchForm.value = {
    name: '',
    status: ''
  }
  pagination.value.page = 1
  void Promise.all([loadColors(true), loadStats()]) // 重置时同步刷新统计
}

const _changePage = (page: number) => {
  pagination.value.page = page
  loadColors()
}

const handlePaginationChange = (page: number, pageSize: number): void => {
  const oldPageSize = pagination.value.page_size
  pagination.value.page_size = pageSize
  pagination.value.page = pageSize !== oldPageSize ? 1 : page
  loadColors()
}

// 刷新数据 - 使用统一的 composable
const handleRefresh = async () => {
  await refresh(async () => {
    await loadColors(true, false, false)
  })
  success('数据刷新成功', { duration: 2000 })
}

const editColor = (color: Color) => {
  // 先检查编辑权限 - 使用友好的权限提示
  if (!canEdit.value) {
    showEditDenied('颜色管理', 'colors:edit')
    return
  }

  currentEditingId.value = color.id

  formData.value = {
    name: color.name,
    status: color.status === 1 ? 1 : 0,
    sort_order: color.sort_order || 0
  }

  showEditModal.value = true
}

const deleteColor = async (color: Color) => {
  // 先检查删除权限 - 使用友好的权限提示
  if (!canDelete.value) {
    showDeleteDenied('颜色管理', 'colors:delete')
    return
  }

  try {
    if (!await confirm(
      `确定要删除颜色"${color.name}"吗？此操作不可撤销。`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )) return
  } catch {
    return
  }

  try {
    const response = await unifiedApi.delete(`/colors/${color.id}`, { showError: false })

    if (response.success) {
      success(response.message || '颜色删除成功')
      await loadColors(true, false, false)
    } else {
      error(`删除颜色失败: ${response.message || '未知错误'}`)
    }
  } catch (err: unknown) {
    logger.error('删除颜色失败:', err)

    // 处理权限错误 - 使用友好的权限提示
    if (getRequestErrorStatus(err) === 403) {
      showDeleteDenied('颜色管理', 'colors:delete')
    } else if (getRequestErrorStatus(err) === 401) {
      error('认证失败：您的登录状态已过期，请重新登录')
    } else if (getRequestErrorStatus(err) === 404) {
      error('删除失败：颜色不存在或已被删除')
    } else {
      // 避免重复显示错误信息
      const errorMessage = getRequestErrorMessage(err, '未知错误')
      if (!errorMessage.includes('Network Error') || !getRequestErrorStatus(err)) {
        error(`删除颜色失败：${errorMessage}`)
      }
    }
  }
}

// 表单验证函数
const validateColorForm = () => {
  const errors = []

  // 验证颜色名称
  if (!formData.value.name || formData.value.name.trim() === '') {
    errors.push('颜色名称不能为空')
  } else if (formData.value.name.trim().length < 1) {
    errors.push('颜色名称至少需要1个字符')
  } else if (formData.value.name.trim().length > 50) {
    errors.push('颜色名称不能超过50个字符')
  }

  // 验证排序值
  if (formData.value.sort_order !== undefined && formData.value.sort_order !== null) {
    const sortOrder = parseInt(String(formData.value.sort_order))
    if (isNaN(sortOrder)) {
      errors.push('排序值必须是数字')
    } else if (sortOrder < 0) {
      errors.push('排序值不能小于0')
    } else if (sortOrder > 999999) {
      errors.push('排序值不能大于999999')
    }
  }

  // 验证状态值
  if (formData.value.status !== undefined && formData.value.status !== null) {
    if (![0, 1].includes(parseInt(String(formData.value.status)))) {
      errors.push('状态值必须是0或1')
    }
  }

  return errors
}

const submitForm = async () => {
  if (submitting.value) return
  // 权限检查 - 使用友好的权限提示
  if (showCreateModal.value && !canCreate.value) {
    showCreateDenied('颜色管理', 'colors:create')
    return
  }

  if (showEditModal.value && !canEdit.value) {
    showEditDenied('颜色管理', 'colors:edit')
    return
  }

  // 先进行表单验证
  const validationErrors = validateColorForm()
  if (validationErrors.length > 0) {
    error(`表单验证失败: ${validationErrors.join('; ')}`)
    return
  }

  submitting.value = true

  try {
    let response
    const submitData = {
      name: formData.value.name.trim(),
      status: parseInt(String(formData.value.status)),
      sort_order: parseInt(String(formData.value.sort_order)) || 0
    }

    if (showCreateModal.value) {
      response = await unifiedApi.post('/colors', fieldPermissions.pickEditableFields('colors', submitData), { showError: false })
      if (response.success) {
        success(response.message || '颜色创建成功', { title: '操作成功' })
        closeModal()
        await loadColors(true, false, false)
      } else {
        error(response.message || '未知错误', { title: '创建颜色失败' })
      }
    } else {
      if (!currentEditingId.value) {
        error('操作失败：无法获取颜色ID')
        return
      }
      response = await unifiedApi.put(`/colors/${currentEditingId.value}`, fieldPermissions.pickEditableFields('colors', submitData), { showError: false })
      if (response.success) {
        success(response.message || '颜色更新成功', { title: '操作成功' })
        closeModal()
        await loadColors(true, false, false)
      } else {
        error(response.message || '未知错误', { title: '更新颜色失败' })
      }
    }
  } catch (err: unknown) {
    logger.error('提交表单失败:', err)

    // 处理权限错误
    if (getRequestErrorStatus(err) === 403) {
      if (showCreateModal.value) {
        showCreateDenied('颜色管理', 'colors:create')
      } else {
        showEditDenied('颜色管理', 'colors:edit')
      }
    } else if (getRequestErrorStatus(err) === 401) {
      error('认证失败：您的登录状态已过期，请重新登录')
    } else if (getRequestErrorStatus(err) === 422) {
      // 表单验证错误
      const validationErrors = getRequestErrorPayload(err)?.errors
      const errorMessages = validationErrors && typeof validationErrors === 'object'
        ? Object.values(validationErrors as Record<string, unknown>)
          .flatMap(value => Array.isArray(value) ? value : [value])
          .filter((value): value is string => typeof value === 'string')
          .join('；')
        : ''
      error(`表单验证失败: ${errorMessages || '请检查输入数据是否正确'}`)
    } else {
      // 避免重复显示错误信息
      const errorMessage = getRequestErrorMessage(err, '未知错误')
      if (!errorMessage.includes('Network Error') || !getRequestErrorStatus(err)) {
        error(`操作失败：${errorMessage}`)
      }
    }
  } finally {
    submitting.value = false
  }
}

// 关闭模态框
const closeModal = () => {
  showCreateModal.value = false
  showEditModal.value = false
  currentEditingId.value = null
  formData.value = {
    name: '',
    status: 1,
    sort_order: 0
  }
}

const loadStats = async () => {
  try {
    const params: Record<string, string> = {}
    if (searchForm.value.name) params.name = searchForm.value.name.trim()
    if (searchForm.value.status !== '') params.status = searchForm.value.status
    const response = await unifiedApi.get('/colors/stats/overview', { params })
    if (response.success) {
      const data = response.data || {}
      stats.value = {
        total: Number(data.total) || 0,
        active: Number(data.active) || 0,
        inactive: Number(data.inactive) || 0,
        related_phones: Number(data.related_phones) || 0
      }
    }
  } catch (error) {
    logger.error('获取颜色统计失败:', error)
    stats.value = { total: 0, active: 0, inactive: 0, related_phones: 0 }
  }
}

// 处理新增颜色
const handleCreateColor = () => {
  // 再次检查权限（虽然按钮已有 v-permission 指令和 v-if，但双保险）
  if (!canCreate.value) {
    showCreateDenied('颜色管理', 'colors:create')
    return
  }

  showCreateModal.value = true
}

// 共用排序写入：单条编辑不改变其他记录，拖拽保留已有排序值范围。
const { savingOrder, handleSortOrderChange, handleRowMove: handleColorRowMove } = useReferenceOrdering({
  rows: colors,
  endpoint: '/colors',
  moduleName: '颜色管理',
  canEdit: canSort,
  reload: () => loadColors(true, false, false)
})

useElementTableSortable({
  tableRef: colorsTableRef,
  enabled: computed(() => canEdit.value && !savingOrder.value && !tableLoading.value && !isMobile.value && showSortField.value),
  orderKey: () => colors.value.map(color => color.id).join('|'),
  onMove: handleColorRowMove
})

// 键盘快捷键处理
const handleKeyboardShortcuts = (event: KeyboardEvent) => {
  // Ctrl/Cmd + N: 新增颜色
  if ((event.ctrlKey || event.metaKey) && event.key === 'n') {
    event.preventDefault()
    handleCreateColor()
  }

  // Ctrl/Cmd + R: 刷新数据（阻止浏览器刷新）
  if ((event.ctrlKey || event.metaKey) && event.key === 'r') {
    event.preventDefault()
    if (canView.value) {
      refresh(() => loadColors(true))
    }
  }

  // Escape: 关闭模态框
  if (event.key === 'Escape' && (showCreateModal.value || showEditModal.value)) {
    closeModal()
  }

  // Enter: 在模态框中提交表单
  if (event.key === 'Enter' && (showCreateModal.value || showEditModal.value)) {
    // 检查焦点是否在表单控件上
    const activeElement = document.activeElement
    if (activeElement && (
      activeElement.tagName === 'INPUT' ||
      activeElement.tagName === 'SELECT' ||
      activeElement.tagName === 'TEXTAREA'
    )) {
      submitForm()
    }
  }
}

// 生命周期
const { detailRow: mobileDetailRow, detailVisible: mobileDetailVisible, doubleTapOptions: mobileDetailTapOptions,
  handleRowDoubleClick: handleMobileDetailDoubleClick, runDetailAction: runMobileDetailAction } = useMobileTableDetail<Color>({
    enabled: computed(() => isMobile.value && canView.value), rows: colors, getKey: row => row.id
  })
const mobileDetailFields = computed<RecordDetailField[]>(() => {
  const row = mobileDetailRow.value
  if (!row) return []
  return [
    { key: 'name', label: '颜色名称', value: row.name, visible: canViewField('name') },
    { key: 'code', label: '颜色代码', value: getColorCode(row.name), visible: canViewField('code') },
    { key: 'status', label: '状态', value: row.status === 1 ? '启用' : '禁用', visible: canViewField('status') },
    { key: 'sort_order', label: '排序', value: row.sort_order, visible: canViewField('sort_order') },
    { key: 'created_at', label: '创建时间', value: formatDate(row.created_at || ''), visible: canViewField('created_at'), wide: true },
    { key: 'updated_at', label: '更新时间', value: formatDate(row.updated_at || ''), visible: canViewField('updated_at'), wide: true }
  ]
})


onMounted(async () => {
  // 检查是否有页面访问权限
  if (!canView.value) {
    return
  }

  // 加载数据
  await initFieldPermissions()
  await Promise.all([loadColors(), loadStats()])

  // 添加键盘事件监听器
  document.addEventListener('keydown', handleKeyboardShortcuts)
})

// 组件卸载时清理事件监听器
onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleKeyboardShortcuts)
})


usePageShortcuts('/colors', {
  'color-create': { open: handleCreateColor }
})
</script>

<style scoped src="./styles/colors-view/desktop.css"></style>
<style scoped src="./styles/colors-view/responsive.css"></style>
<style>
.colors-dialog-form .el-form-item:last-child {
  margin-bottom: 0;
}

.colors-dialog-form .el-input,
.colors-dialog-form .el-input-number,
.colors-dialog-form .el-select,
.colors-dialog-form .el-radio-group {
  width: 100%;
}

@media (max-width: 767px) {
  .colors-view .table-section {
    margin: 0;
    padding: 14px 10px;
    border-radius: 16px;
  }

  .colors-view .table-responsive {
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    border-radius: 12px;
  }

  .colors-view .color-info {
    width: 100%;
    max-width: none;
  }

  .colors-view .color-name {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 6px;
    line-height: 1.4;
    text-align: center;
  }

  .colors-view .status-badge {
    width: 100%;
    max-width: 88px;
    justify-content: center;
    white-space: normal;
    line-height: 1.35;
    padding: 6px 8px;
  }

  .colors-dialog-form .el-form-item {
    margin-bottom: 12px;
  }

  .colors-dialog-form .el-form-item__label {
    font-size: var(--tf-type-scale-13);
    line-height: 1.4;
    padding-bottom: 4px;
  }

  .colors-dialog-form .el-radio-group {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .colors-dialog-form .el-radio {
    margin-right: 0;
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid var(--tf-color-border-blue);
    border-radius: 12px;
    display: inline-flex;
    align-items: center;
  }
}

@media (max-width: 479px) {
  .colors-view .color-name {
    font-size: var(--tf-type-scale-14);
    font-weight: 700;
  }

  .mobile-color-preview {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin-top: 6px;
    font-size: var(--tf-type-scale-11);
    color: var(--tf-color-neutral-500);
  }

  .mobile-color-preview .color-circle {
    width: 12px;
    height: 12px;
    min-width: 12px;
    border-radius: 999px;
    box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.08);
  }

  .mobile-sub-value {
    min-width: 0;
    font-weight: 600;
    line-height: 1.35;
    text-align: center;
  }

}
</style>
