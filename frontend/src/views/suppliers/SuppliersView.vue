<template>
  <div class="suppliers-view admin-page admin-unified-base-data-page">
    <PermissionGate
      :can-view="canView"
      module-name="供应商管理"
      permission-code="suppliers:view"
    >
      <!-- 页面头部 - 使用公共组件 -->
      <PageHeader
        icon="fas fa-truck"
        title="供应商管理"
      >
        <template #actions>
          <el-button
            v-if="canCreate"
            type="primary"
            @click="handleCreateSupplier"
          >
            <i class="fas fa-plus" />
            新增
          </el-button>
          <ImportExportActions
            :can-export="canExport"
            :export-loading="exportingSuppliers"
            export-label="导出"
            export-loading-label="导出中..."
            export-icon-class="fas fa-file-export"
            export-type="success"
            export-plain
            @export="handleExport"
          />
          <el-button
            class="tf-button--refresh"
            type="info"
            :disabled="refreshing"
            plain
            @click="handleRefresh"
          >
            <span v-if="refreshing">刷新中...</span>
            <template v-else>
              <i class="fas fa-sync-alt" />
              刷新
            </template>
          </el-button>
        </template>
      </PageHeader>

      <div class="content admin-page-content">
        <!-- 统计卡片 -->
        <div
          v-if="showStatsCards"
          class="stats-cards"
          role="region"
          aria-label="供应商统计"
          tabindex="0"
        >
          <div
            v-if="canViewField('stats_total_suppliers')"
            class="stat-card stat-card--primary"
          >
            <div class="stat-icon">
              <i class="fas fa-users" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ pagination.total }}
              </div>
              <div class="stat-label">
                供应商总数
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_active_suppliers')"
            class="stat-card stat-card--success"
          >
            <div class="stat-icon">
              <i class="fas fa-check-circle" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ supplierStats.active }}
              </div>
              <div class="stat-label">
                正常供应商
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_inactive_suppliers')"
            class="stat-card stat-card--danger"
          >
            <div class="stat-icon">
              <i class="fas fa-pause-circle" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ supplierStats.inactive }}
              </div>
              <div class="stat-label">
                禁用供应商
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_phone_completion')"
            class="stat-card stat-card--info"
          >
            <div class="stat-icon">
              <i class="fas fa-phone" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ supplierStats.phoneCompletion }}
              </div>
              <div class="stat-label">
                已留电话
              </div>
            </div>
          </div>
        </div>

        <UnifiedSearchPanel
          v-model:expanded="searchExpanded"
          :loading="loading"
          :show-loading="false"
          @search="searchSuppliers"
          @reset="resetSearch"
        >
          <template #primary>
            <el-input
              v-if="canViewField('name')"
              v-model="searchForm.name"
              placeholder="搜索供应商名称"
              clearable
              @click.stop
            >
              <template #prefix>
                <el-icon aria-hidden="true">
                  <Search />
                </el-icon>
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
              @change="searchSuppliers"
            >
              <el-option
                label="正常"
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
            供应商列表
            <span class="record-count">共 {{ pagination.total }} 条</span>
          </div>

          <div class="table-responsive">
            <el-table
              ref="suppliersTableRef"
              v-tf-loading="{ active: loading || refreshing, text: '正在刷新供应商列表...' }"
              v-table-double-tap="mobileDetailTapOptions"
              :data="suppliers"
              border
              stripe
              class="data-table devices-table base-data-table suppliers-data-table"
              table-layout="fixed"
              :fit="true"
              :row-key="getSupplierRowKey"
              @row-dblclick="handleMobileDetailDoubleClick"
            >
              <template #empty>
                <TableLoadingRow
                  v-if="loading"
                  mode="block"
                  text="加载供应商列表..."
                />
                <DataEmptyState
                  v-else
                  description="暂无供应商数据"
                >
                  <el-button
                    type="info"
                    @click="loadSuppliers()"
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
                    :class="{ disabled: !canEdit }"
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
                <template #default="{ row, $index }">
                  <el-input-number
                    v-model="row.sort_order"
                    class="sort-order-control"
                    :disabled="!canEdit"
                    :min="0"
                    :max="9999"
                    :controls="false"
                    @change="handleSortOrderChange($index, row.sort_order || 0)"
                  />
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewField('id')"
                label="序号"
                :width="$getNumberColumnWidth((suppliers || []).map((_row, $index) => $index + 1), isMobile ? 54 : 70)"
                align="center"
              >
                <template #default="{ $index }">
                  <span class="table-number-badge">{{ $index + 1 }}</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewField('name')"
                prop="name"
                label="供应商名称"
                :min-width="isMobile ? 126 : 160"
                align="center"
              >
                <template #default="{ row }">
                  <strong>{{ row.name || '未命名供应商' }}</strong>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showContactField"
                label="联系人"
                :min-width="isMobile ? 92 : 120"
                align="center"
              >
                <template #default="{ row }">
                  <span
                    v-if="row.contact"
                    class="contact-name"
                  ><i class="fas fa-user" />{{ row.contact }}</span><span
                    v-else
                    class="no-data"
                  >-</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showPhoneField"
                label="电话"
                min-width="132"
                align="center"
              >
                <template #default="{ row }">
                  <span
                    v-if="row.phone"
                    class="phone-number"
                  ><i class="fas fa-phone" />{{ row.phone }}</span><span
                    v-else
                    class="no-data"
                  >-</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="showAddressField"
                label="地址"
                min-width="220"
                align="center"
                class-name="complete-text-column wrapped-text-column"
              >
                <template #default="{ row }">
                  <span
                    v-if="row.address"
                    class="address-text"
                  ><i class="fas fa-map-marker-alt" />{{ row.address }}</span><span
                    v-else
                    class="no-data"
                  >-</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewField('status')"
                label="状态"
                :min-width="isMobile ? 72 : 84"
                align="center"
              >
                <template #default="{ row }">
                  <span :class="['status-badge', isSupplierActive(row.status) ? 'status-active' : 'status-inactive']"><i :class="isSupplierActive(row.status) ? 'fas fa-check' : 'fas fa-times'" />{{ isSupplierActive(row.status) ? '正常' : '禁用' }}</span>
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
                v-if="showActionField"
                label="操作"
                :width="$getActionColumnWidth(1 + Number(canEdit) + Number(canDelete))"
                align="center"
                class-name="actions-column"
              >
                <template #default="{ row }">
                  <div class="action-buttons">
                    <el-button
                      type="success"
                      @click.stop="viewSupplier(row)"
                    >
                      <i class="fas fa-eye" /><span>查看</span>
                    </el-button><el-button
                      v-if="canEdit"
                      v-permission="'suppliers:edit'"
                      type="primary"
                      @click.stop="editSupplier(row)"
                    >
                      <i class="fas fa-edit" /><span>编辑</span>
                    </el-button><el-button
                      v-if="canDelete"
                      v-permission="'suppliers:delete'"
                      type="danger"
                      @click.stop="deleteSupplier(row)"
                    >
                      <i class="fas fa-trash" /><span>删除</span>
                    </el-button>
                  </div>
                </template>
              </el-table-column>
            </el-table>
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
            :disabled="loading"
            @change="handlePaginationChange"
          />
        </div>

        <!-- 创建/编辑模态框 -->
        <MobileDialog
          v-model="dialogVisible"
          :title="isEditMode ? '编辑供应商' : '新增供应商'"
          width="600px"
          dialog-class="suppliers-form-dialog crud-dialog-md"
          :close-on-click-modal="false"
          :show-default-footer="false"
        >
          <el-form
            class="tf-form-layout tf-form-grid"
            :model="formData"
            label-width="100px"
          >
            <el-form-item
              v-if="canViewField('name')"
              label="供应商名称"
              required
            >
              <el-input
                v-model="formData.name"
                placeholder="请输入供应商名称"
                clearable
                maxlength="100"
                show-word-limit
                :disabled="!canEditField('name')"
              />
            </el-form-item>

            <el-form-item
              v-if="canViewField('contact')"
              label="联系人"
            >
              <el-input
                v-model="formData.contact"
                placeholder="请输入联系人姓名"
                clearable
                maxlength="50"
                show-word-limit
                :disabled="!canEditField('contact')"
              />
            </el-form-item>

            <el-form-item
              v-if="canViewField('phone')"
              label="电话"
            >
              <el-input
                v-model="formData.phone"
                placeholder="请输入联系电话"
                clearable
                maxlength="20"
                show-word-limit
                :disabled="!canEditField('phone')"
              />
            </el-form-item>

            <el-form-item
              v-if="canViewField('address')"
              class="tf-form-field--wide"
              label="地址"
            >
              <el-input
                v-model="formData.address"
                class="tf-textarea"
                type="textarea"
                placeholder="请输入地址"
                :rows="2"
                maxlength="200"
                show-word-limit
                :disabled="!canEditField('address')"
              />
            </el-form-item>

            <el-form-item
              v-if="canViewField('bank_info')"
              class="tf-form-field--wide"
              label="银行信息"
            >
              <el-input
                v-model="formData.bank_info"
                class="tf-textarea"
                type="textarea"
                placeholder="请输入银行信息"
                :rows="3"
                maxlength="200"
                show-word-limit
                :disabled="!canEditField('bank_info')"
              />
            </el-form-item>

            <el-form-item
              v-if="canViewField('tax_number')"
              label="税号"
            >
              <el-input
                v-model="formData.tax_number"
                placeholder="请输入税号"
                clearable
                maxlength="50"
                show-word-limit
                :disabled="!canEditField('tax_number')"
              />
            </el-form-item>

            <el-form-item
              v-if="canViewField('sort_order')"
              label="排序"
            >
              <el-input-number
                v-model="formData.sort_order"
                :min="0"
                :max="9999"
                :controls="false"
                placeholder="请输入排序值"
                style="width: 100%"
                :disabled="!canEditField('sort_order')"
              />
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
                  正常
                </el-radio>
                <el-radio :value="0">
                  禁用
                </el-radio>
              </el-radio-group>
            </el-form-item>

            <el-form-item
              v-if="canViewField('business_scope')"
              label="业务范围"
            >
              <el-radio-group
                v-model="formData.business_scope"
                class="tf-state-selector"
                :disabled="!canEditField('business_scope')"
              >
                <el-radio value="phone">
                  手机
                </el-radio>
                <el-radio value="accessory">
                  配件
                </el-radio>
                <el-radio value="both">
                  手机+配件
                </el-radio>
              </el-radio-group>
            </el-form-item>

            <el-form-item
              v-if="canViewField('remarks')"
              class="tf-form-field--wide"
              label="备注"
            >
              <el-input
                v-model="formData.remarks"
                class="tf-textarea"
                type="textarea"
                placeholder="请输入备注信息"
                :rows="2"
                maxlength="500"
                show-word-limit
                :disabled="!canEditField('remarks')"
              />
            </el-form-item>
          </el-form>

          <template #footer>
            <div class="tf-dialog-actions">
              <el-button
                type="default"
                @click="attemptCloseModal"
              >
                取消
              </el-button>
              <el-button
                type="primary"
                :loading="submitting"
                @click="submitForm"
              >
                {{ isEditMode ? '更新' : '创建' }}
              </el-button>
            </div>
          </template>
        </MobileDialog>

        <!-- 查看详情模态框 -->
        <MobileDialog
          v-model="showDetailModal"
          title="供应商详情"
          width="800px"
          dialog-class="suppliers-detail-dialog crud-dialog-lg"
          :show-default-footer="false"
          @close="closeDetailModal"
        >
          <SectionLoading
            v-if="detailLoading"
            text="正在读取供应商明细..."
          />
          <div
            v-else-if="supplierDetail"
            class="supplier-detail-view"
          >
            <!-- 基本信息 -->
            <div class="detail-section tf-detail-grid">
              <h4>基本信息</h4>
              <div
                v-if="canViewField('name')"
                class="detail-row"
              >
                <span class="label">供应商名称：</span>
                <span class="value">{{ supplierDetail.name }}</span>
              </div>
              <div
                v-if="canViewField('contact')"
                class="detail-row"
              >
                <span class="label">联系人：</span>
                <span class="value">{{ supplierDetail.contact || '-' }}</span>
              </div>
              <div
                v-if="canViewField('phone')"
                class="detail-row"
              >
                <span class="label">联系电话：</span>
                <span class="value">{{ supplierDetail.phone || '-' }}</span>
              </div>
              <div
                v-if="canViewField('status')"
                class="detail-row"
              >
                <span class="label">状态：</span>
                <span class="value">
                  <span
                    class="status-badge"
                    :class="supplierDetail.status ? 'active' : 'inactive'"
                  >
                    <i :class="supplierDetail.status ? 'fas fa-check' : 'fas fa-times'" />
                    {{ supplierDetail.status ? '正常' : '禁用' }}
                  </span>
                </span>
              </div>
              <div
                v-if="canViewField('business_scope')"
                class="detail-row"
              >
                <span class="label">业务范围：</span>
                <span class="value">{{ supplierScopeLabel(supplierDetail.business_scope) }}</span>
              </div>
              <div
                v-if="canViewField('address')"
                class="detail-row tf-detail-field--wide"
              >
                <span class="label">地址：</span>
                <span class="value">{{ supplierDetail.address || '-' }}</span>
              </div>
              <div
                v-if="canViewField('bank_info')"
                class="detail-row tf-detail-field--wide"
              >
                <span class="label">银行信息：</span>
                <span class="value">{{ supplierDetail.bank_info || '-' }}</span>
              </div>
              <div
                v-if="canViewField('tax_number')"
                class="detail-row tf-detail-field--wide"
              >
                <span class="label">税号：</span>
                <span class="value">{{ supplierDetail.tax_number || '-' }}</span>
              </div>
              <div
                v-if="canViewField('remarks')"
                class="detail-row tf-detail-field--wide"
              >
                <span class="label">备注：</span>
                <span class="value">{{ supplierDetail.remarks || '-' }}</span>
              </div>
            </div>

            <!-- 统计信息 -->
            <div
              v-if="hasDetailStats"
              class="detail-section"
            >
              <h4>商品统计</h4>
              <div class="stats-grid">
                <div
                  v-if="supplierDetail.stats.accessories_count !== null || supplierDetail.stats.accessories_total_cost !== null"
                  class="stat-item"
                >
                  <div
                    v-if="supplierDetail.stats.accessories_count !== null"
                    class="stat-number"
                  >
                    {{ supplierDetail.stats.accessories_count }}
                  </div>
                  <div class="stat-label">
                    配件采购数量
                  </div>
                  <div
                    v-if="supplierDetail.stats.accessories_total_cost !== null"
                    class="stat-amount"
                  >
                    采购总额 ¥{{ formatAmount(supplierDetail.stats.accessories_total_cost) }}
                  </div>
                </div>
                <div
                  v-if="supplierDetail.stats.phones_count !== null || supplierDetail.stats.phones_total_cost !== null"
                  class="stat-item"
                >
                  <div
                    v-if="supplierDetail.stats.phones_count !== null"
                    class="stat-number"
                  >
                    {{ supplierDetail.stats.phones_count }}
                  </div>
                  <div class="stat-label">
                    手机数量
                  </div>
                  <div
                    v-if="supplierDetail.stats.phones_total_cost !== null"
                    class="stat-amount"
                  >
                    ¥{{ formatAmount(supplierDetail.stats.phones_total_cost) }}
                  </div>
                </div>
                <div
                  v-if="detailTotals.quantity !== null || detailTotals.amount !== null"
                  class="stat-item"
                >
                  <div
                    v-if="detailTotals.quantity !== null"
                    class="stat-number"
                  >
                    {{ detailTotals.quantity }}
                  </div>
                  <div class="stat-label">
                    数量合计
                  </div>
                  <div
                    v-if="detailTotals.amount !== null"
                    class="stat-amount"
                  >
                    ¥{{ formatAmount(detailTotals.amount) }}
                  </div>
                </div>
              </div>
            </div>

            <!-- 时间信息 -->
            <div
              v-if="canViewField('created_at')"
              class="detail-section tf-detail-grid"
            >
              <h4>时间信息</h4>
              <div class="detail-row">
                <span class="label">创建时间：</span>
                <span class="value">{{ formatDate(supplierDetail.created_at || '') }}</span>
              </div>
              <div
                v-if="canViewField('updated_at') && supplierDetail.updated_at"
                class="detail-row"
              >
                <span class="label">更新时间：</span>
                <span class="value">{{ formatDate(supplierDetail.updated_at) }}</span>
              </div>
            </div>
          </div>

          <template
            v-if="supplierDetail && !detailLoading && (canEdit || canDelete)"
            #footer
          >
            <div class="tf-dialog-actions">
              <el-button
                v-if="canEdit"
                v-permission="'suppliers:edit'"
                type="primary"
                @click.stop="runMobileDetailAction('edit')"
              >
                <i class="fas fa-edit" />编辑
              </el-button>
              <el-button
                v-if="canDelete"
                v-permission="'suppliers:delete'"
                type="danger"
                @click.stop="runMobileDetailAction('delete')"
              >
                <i class="fas fa-trash" />删除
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
import { confirmAction } from '@/utils/message-box'
import { ref, reactive, onMounted, onUnmounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import unifiedApi from '@/utils/unified-api'
import { useNotification } from '@/composables/useNotification'
import { useImportExport } from '@/composables/useImportExport'
import { useLoadingState } from '@/composables'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { useRefreshData } from '@/composables/useRefreshData'
import { fieldPermissions, shouldShowActionColumn } from '@/composables/useFieldPermissions'
import { useAuthStore } from '@/stores/auth'
import { normalizePermissionList } from '@/utils/permissionList'
import Pagination from '../../components/Pagination.vue'
import SectionLoading from '@/components/SectionLoading.vue'
import TableLoadingRow from '@/components/TableLoadingRow.vue'
import { PageHeader, PermissionGate } from '@/components/base'
import UnifiedSearchPanel from '@/components/search/UnifiedSearchPanel.vue'
import ImportExportActions from '@/components/business/ImportExportActions.vue'
import { usePermissionToast } from '@/utils/permissionToastSimple'
import { handleApiErrorWithPermission } from '@/utils/apiPermissionError'
import { useMobile } from '@/composables/mobile'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import { useLatestRequest } from '@/composables/useLatestRequest'
import type { Supplier, SupplierDetail } from '@/types/system'
import type { QueryParams } from '@/types'
import { logger } from '@/utils/logger'
import { businessScopeLabel as supplierScopeLabel } from '@/constants/business-scope'
import { useElementTableSortable } from '@/composables/useElementTableSortable'
import { formatAmount, formatDateTime as formatDate } from '@/utils/format'

// 获取路由实例
const _router = useRouter()
// 使用统一的 composable
const { success, error, warning: _warning, info: _info, handleApiError } = useNotification()
const { canView, canCreate, canEdit, canDelete, canExport, handleNoPermission } = usePagePermissions('suppliers')
const { showViewDenied, showEditDenied, showDeleteDenied, showCreateDenied } = usePermissionToast()
const { refreshing, refresh } = useRefreshData()
const { exportFile, buildDateFilename } = useImportExport()
const { init: initFieldPermissions } = fieldPermissions
const { isMobile } = useMobile()
const supplierListRequest = useLatestRequest()
const supplierDetailRequest = useLatestRequest()

const supplierFieldMap: Record<string, string> = {
  stats_total_suppliers: 'stats.total_suppliers',
  stats_active_suppliers: 'stats.active_suppliers',
  stats_inactive_suppliers: 'stats.inactive_suppliers',
  stats_phone_completion: 'stats.phone_completion',
  id: 'supplier.id',
  name: 'supplier.name',
  contact: 'supplier.contact_person',
  phone: 'supplier.phone',
  address: 'supplier.address',
  status: 'supplier.status',
  business_scope: 'supplier.business_scope',
  sort_order: 'supplier.sort_order',
  created_at: 'supplier.created_at',
  bank_info: 'supplier.bank_info',
  tax_number: 'supplier.tax_number',
  remarks: 'supplier.remarks',
  actions: 'system_info.operations'
}

const getFieldKey = (fieldName: string) => supplierFieldMap[fieldName] || fieldName

const canViewField = (fieldName: string) => {
  return fieldPermissions.isFieldVisible('suppliers_suppliersview', getFieldKey(fieldName))
}

const canEditField = (fieldName: string) => {
  if (!canViewField(fieldName)) {
    return false
  }

  return (canCreate.value || canEdit.value) && fieldPermissions.isFieldEditable('suppliers_suppliersview', getFieldKey(fieldName), { allowUnconfigured: true })
}

const showSortField = computed(() => canViewField('sort_order') && !isMobile.value)
const showSortOrderField = computed(() => canViewField('sort_order') && !isMobile.value)
const showContactField = computed(() => canViewField('contact'))
const showPhoneField = computed(() => canViewField('phone') && !isMobile.value)
const showAddressField = computed(() => canViewField('address') && !isMobile.value)
const showCreatedAtField = computed(() => canViewField('created_at') && !isMobile.value)
const showActionField = computed(() => (
  shouldShowActionColumn(canViewField('actions'), [canEdit.value, canDelete.value]) && !isMobile.value
))
const showStatsCards = computed(() => (
  canViewField('stats_total_suppliers') ||
  canViewField('stats_active_suppliers') ||
  canViewField('stats_inactive_suppliers') ||
  canViewField('stats_phone_completion')
))
const supplierStats = reactive({
  active: 0,
  inactive: 0,
  phoneCompletion: 0
})

const resetSupplierStats = () => {
  supplierStats.active = 0
  supplierStats.inactive = 0
  supplierStats.phoneCompletion = 0
}

const loadSupplierStats = async () => {
  try {
    const params: Record<string, string> = {}
    if (searchForm.value.name.trim()) params.name = searchForm.value.name.trim()
    if (searchForm.value.status !== '') params.status = searchForm.value.status

    const response = await unifiedApi.get('/suppliers/stats', { params, useCache: false })
    if (!response.success) {
      resetSupplierStats()
      return
    }

    const data = response.data || {}
    supplierStats.active = Number(data.active) || 0
    supplierStats.inactive = Number(data.inactive) || 0
    supplierStats.phoneCompletion = Number(data.phone_completion) || 0
  } catch (error) {
    logger.error('获取供应商统计失败:', error)
    resetSupplierStats()
  }
}
const authStore = useAuthStore()

const normalizedSupplierPermissions = computed<string[]>(() => {
  return normalizePermissionList(authStore.permissions)
})

const ensureSupplierPermissionsLoaded = async (): Promise<void> => {
  if (authStore.user && normalizedSupplierPermissions.value.length > 0) {
    return
  }

  if (!authStore.user) {
    try {
      await authStore.fetchUserInfo()
    } catch (error) {
      logger.warn('加载供应商页面用户信息失败，但继续执行:', error)
    }
  }

  if (normalizedSupplierPermissions.value.length === 0) {
    try {
      await authStore.forceRefreshPermissions()
    } catch (error) {
      logger.warn('刷新供应商页面权限失败，但继续执行:', error)
    }
  }
}

// 响应式数据
const { loading } = useLoadingState(true)

// 搜索相关状态
const searchExpanded = ref(false)
const submitting = ref(false)
const detailLoading = ref(false)
const savingOrder = ref(false)
const exportingSuppliers = ref(false)
const suppliers = ref<Supplier[]>([])
const supplierDetail = ref<SupplierDetail | null>(null)
const hasDetailStats = computed(() => supplierDetail.value && Object.values(supplierDetail.value.stats).some(value => value !== null))
const detailTotals = computed(() => {
  const stats = supplierDetail.value?.stats
  if (!stats) return { quantity: null, amount: null }
  const quantity = stats.accessories_count === null || stats.phones_count === null ? null : stats.accessories_count + stats.phones_count
  const cents = stats.accessories_total_cost === null || stats.phones_total_cost === null ? null
    : Math.round(stats.accessories_total_cost * 100) + Math.round(stats.phones_total_cost * 100)
  return { quantity: Number.isSafeInteger(quantity) ? quantity : null, amount: cents !== null && Number.isSafeInteger(cents) ? cents / 100 : null }
})
const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDetailModal = ref(false)
const currentEditingId = ref<number | null>(null)
const suppliersTableRef = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
const getSupplierRowKey = (supplier: Supplier) => String(supplier.id)

// 搜索表单
const searchForm = ref({
  name: '',
  status: ''
})

// 表单数据
const formData = ref<{
  name: string
  contact: string
  phone: string
  address: string
  bank_info: string
  tax_number: string
  status: number
  business_scope: NonNullable<Supplier['business_scope']>
  sort_order: number
  remarks: string
}>({
  name: '',
  contact: '',
  phone: '',
  address: '',
  bank_info: '',
  tax_number: '',
  status: 1,
  business_scope: 'both' as const,
  sort_order: 0,
  remarks: ''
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
      attemptCloseModal()
    }
  }
})

// 是否为编辑模式
const isEditMode = computed(() => showEditModal.value && currentEditingId.value !== null)

// 方法
const loadSuppliers = async (bustCache: boolean = false, silentError: boolean = false, showLoadingState: boolean = true) => {
  if (!canView.value) {
    if (!silentError) {
      showViewDenied('供应商管理', 'suppliers:view')
    }
    suppliers.value = []
    loading.value = false
    return
  }

  if (showLoadingState) {
    loading.value = true
  }
  try {
    const params: QueryParams = {
      page: pagination.value.page,
      page_size: pagination.value.page_size
    }

    // 添加搜索参数
    if (searchForm.value.name) params.name = searchForm.value.name
    if (searchForm.value.status !== '') params.status = searchForm.value.status

    // 如果需要清除缓存
    if (bustCache) {
      params._t = Date.now()
    }

    const request = supplierListRequest.nextRequest()
    const response = await unifiedApi.get('/suppliers', {
      params,
      signal: request.signal
    })

    if (!request.isLatest()) {
      return
    }

    if (response.success) {
      suppliers.value = response.data || []
      // 分页信息在响应顶层，不能从 response.data 里取
      const apiPagination = response.pagination || {
        page: 1,
        page_size: 100,
        total: 0,
        total_pages: 0,
        has_next: false,
        has_prev: false
      }
      pagination.value = {
        page: Number(apiPagination.page) || 1,
        page_size: Number(apiPagination.page_size) || pagination.value.page_size || 100,
        total: Number(apiPagination.total) || 0,
        total_pages: Number(apiPagination.total_pages) || 0,
        has_next: Boolean(apiPagination.has_next),
        has_prev: Boolean(apiPagination.has_prev)
      }

      // 按 sort_order 排序，确保序号和排序值一致
      suppliers.value.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      await loadSupplierStats()
    } else {
      logger.error('API返回失败:', response.message)
      suppliers.value = []
      pagination.value = {
        page: 1,
        page_size: 100,
        total: 0,
        total_pages: 0,
        has_next: false,
        has_prev: false
      }
      resetSupplierStats()
      if (!silentError) {
        error(response.message || '获取供应商列表失败')
      }
    }
  } catch (err: unknown) {
    if (supplierListRequest.isCanceledError(err)) {
      return
    }

    logger.error('获取供应商列表失败:', err)
    suppliers.value = []
    pagination.value = {
      page: 1,
      page_size: 100,
      total: 0,
      total_pages: 0,
      has_next: false,
      has_prev: false
    }
    resetSupplierStats()

    if (!silentError) {
      // 使用统一的错误处理
      handleApiError(err, '获取供应商列表失败')
    }
  } finally {
    if (showLoadingState) {
      loading.value = false
    }
  }
}

const searchSuppliers = () => {
  pagination.value.page = 1
  loadSuppliers()
}

const resetSearch = () => {
  searchForm.value = {
    name: '',
    status: ''
  }
  pagination.value.page = 1
  loadSuppliers()
}

const _changePage = (page: number) => {
  pagination.value.page = page
  loadSuppliers()
}

// 新的分页变化处理方法
const handlePaginationChange = (page: number, pageSize: number) => {
  const oldPageSize = pagination.value.page_size
  pagination.value.page_size = pageSize
  pagination.value.page = pageSize !== oldPageSize ? 1 : page
  loadSuppliers()
}

// 刷新数据 - 使用统一的 composable
const handleRefresh = async () => {
  await refresh(async () => {
    await loadSuppliers(true, false, false)
  })
  success('数据刷新成功', { duration: 2000 })
}

const handleCreateSupplier = () => {
  // 检查创建权限
  if (!canCreate.value) {
    showCreateDenied('供应商管理', 'suppliers:create')
    return
  }

  // 重置表单数据
  formData.value = {
    name: '',
    contact: '',
    phone: '',
    address: '',
    bank_info: '',
    tax_number: '',
    status: 1,
    business_scope: 'both',
    sort_order: 0,
    remarks: ''
  }

  // 确保编辑ID为空
  currentEditingId.value = null

  // 显示创建模态框
  showCreateModal.value = true
}

const viewSupplier = async (supplier: Supplier) => {
  if (!canView.value) {
    showViewDenied('供应商管理', 'suppliers:view')
    return
  }

  detailLoading.value = true
  supplierDetail.value = null
  showDetailModal.value = true
  const request = supplierDetailRequest.nextRequest()
  
  try {
    const response = await unifiedApi.get<SupplierDetail>(`/suppliers/${supplier.id}`, { signal: request.signal, useCache: false, showLoading: false, showError: false })
    if (!request.isLatest()) return
    
    if (response.success && response.data) {
      supplierDetail.value = response.data
    } else {
      error(response.message || '获取供应商详情失败')
      closeDetailModal()
    }
  } catch (err) {
    if (!request.isLatest() || supplierDetailRequest.isCanceledError(err)) return
    logger.error('获取供应商详情失败:', err)
    handleApiError(err, '获取供应商详情失败')
    closeDetailModal()
  } finally {
    if (request.isLatest()) detailLoading.value = false
  }
}



const editSupplier = (supplier: Supplier | SupplierDetail) => {
  // 先检查编辑权限
  if (!canEdit.value) {
    showEditDenied('供应商管理', 'suppliers:edit')
    return
  }

  // 保存当前编辑的供应商ID
  currentEditingId.value = supplier.id

  formData.value = {
    name: supplier.name,
    contact: supplier.contact || '',
    phone: supplier.phone || '',
    address: supplier.address || '',
    bank_info: supplier.bank_info || '',
    tax_number: supplier.tax_number || '',
    status: typeof supplier.status === 'number' ? supplier.status : (supplier.status === 'active' ? 1 : 0),
    business_scope: supplier.business_scope || 'both',
    sort_order: supplier.sort_order || 0,
    remarks: supplier.remarks || ''
  }

  if (showDetailModal.value) {
    closeDetailModal()
  }

  showEditModal.value = true
}

const deleteSupplier = async (supplier: Supplier) => {
  // 先检查删除权限
  if (!canDelete.value) {
    showDeleteDenied('供应商管理', 'suppliers:delete')
    return
  }

  try {
    await confirmAction(
      `确定要删除供应商"${supplier.name}"吗？此操作不可撤销。`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning',
        customClass: 'message-box-unified'
      }
    )
  } catch {
    return
  }

  try {
    const response = await unifiedApi.delete(`/suppliers/${supplier.id}`, { showError: false })

    if (response.success) {
      success('供应商删除成功')
      await loadSuppliers()
    } else {
      error(response.message || '删除供应商失败')
    }
  } catch (err: unknown) {
    logger.error('删除供应商失败:', err)
    handleApiError(err, '删除供应商失败')
  }
}

const submitForm = async () => {
  if (submitting.value) return
  // 权限检查
  if (showCreateModal.value && !canCreate.value) {
    showCreateDenied('供应商管理', 'suppliers:create')
    return
  }

  if (showEditModal.value && !canEdit.value) {
    showEditDenied('供应商管理', 'suppliers:edit')
    return
  }

  submitting.value = true

  try {
    let response

    if (showCreateModal.value) {
      response = await unifiedApi.post('/suppliers', formData.value, { showError: false })
      if (response.success) {
        success('供应商创建成功')
        closeModal()
        await loadSuppliers()
      } else {
        error(response.message || '创建供应商失败')
      }
    } else {
      // 使用保存的ID而不是通过名称查找
      if (!currentEditingId.value) {
        error('无法获取供应商ID')
        submitting.value = false
        return
      }
      response = await unifiedApi.put(`/suppliers/${currentEditingId.value}`, formData.value, { showError: false })
      if (response.success) {
        success('供应商更新成功')
        closeModal()
        await loadSuppliers()
      } else {
        error(response.message || '更新供应商失败')
      }
    }
  } catch (err: unknown) {
    logger.error('提交表单失败:', err)
    handleApiError(err, showCreateModal.value ? '创建供应商失败' : '更新供应商失败')
  } finally {
    submitting.value = false
  }
}

const attemptCloseModal = () => closeModal()

const closeModal = () => {
  showCreateModal.value = false
  showEditModal.value = false
  currentEditingId.value = null
  formData.value = {
    name: '',
    contact: '',
    phone: '',
    address: '',
    bank_info: '',
    tax_number: '',
    status: 1,
    business_scope: 'both',
    sort_order: 0,
    remarks: ''
  }
}

const closeDetailModal = () => {
  supplierDetailRequest.cancelLatest()
  detailLoading.value = false
  showDetailModal.value = false
  supplierDetail.value = null
}

// 保存排序到服务器
const saveSortOrder = async () => {
  if (savingOrder.value) return
  if (!canEdit.value) {
    showEditDenied('供应商管理', 'suppliers:edit')
    return
  }

  savingOrder.value = true
  try {
    const items = suppliers.value.map((item, index) => ({
      id: item.id,
      sort_order: index
    }))

    const response = await unifiedApi.put('/suppliers/batch/reorder', { items })
    if (response.success) {
      success('排序已保存')
    }
  } catch (err) {
    handleApiErrorWithPermission(err, '保存排序失败', '供应商管理', 'edit')
  } finally {
    savingOrder.value = false
  }
}

// 手动修改排序值
const handleSortOrderChange = async (index: number, value: number) => {
  suppliers.value[index].sort_order = value
  // 按新的 sort_order 重新排序
  suppliers.value.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  await saveSortOrder()
}

const isSupplierActive = (status: Supplier['status']) => status === 1 || status === 'active'

const handleSupplierRowMove = async (oldIndex: number, newIndex: number) => {
  if (!canEdit.value || oldIndex === newIndex) return false
  const reordered = [...suppliers.value]
  const [movedItem] = reordered.splice(oldIndex, 1)
  reordered.splice(newIndex, 0, movedItem)
  reordered.forEach((item, index) => { item.sort_order = index })
  suppliers.value = reordered
  await saveSortOrder()
  await loadSuppliers(true, false, false)
  return true
}

useElementTableSortable({
  tableRef: suppliersTableRef,
  enabled: computed(() => canEdit.value && !isMobile.value && showSortField.value),
  orderKey: () => suppliers.value.map(supplier => supplier.id).join('|'),
  onMove: handleSupplierRowMove
})

// 导出功能
const handleExport = async () => {
  await exportFile({
    url: '/suppliers/export',
    filename: buildDateFilename('供应商管理', 'csv'),
    params: {
      name: searchForm.value.name,
      status: searchForm.value.status
    },
    allowed: canExport,
    loading: exportingSuppliers,
    onNoPermission: () => handleNoPermission('export'),
    successMessage: '供应商数据导出成功',
    errorMessage: '导出供应商数据失败'
  })
}

// 增强的操作函数 - 带权限验证
const _deleteSupplierWithPermission = async (supplier: Supplier) => {
  if (!canDelete.value) {
    error('权限不足：您没有删除供应商的权限')
    return
  }

  try {
    await confirmAction(
      `确定要删除供应商"${supplier.name}"吗？此操作不可恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning',
        customClass: 'message-box-unified'
      }
    )
  } catch {
    return
  }

  try {
    const response = await unifiedApi.delete(`/suppliers/${supplier.id}`, { showError: false })

    if (response.success) {
      success('供应商删除成功')
      await loadSuppliers()
    } else {
      error(response.message || '删除供应商失败')
    }
  } catch (err: unknown) {
    logger.error('删除供应商失败:', err)
    handleApiError(err, '删除供应商失败')
  }
}

// 增强的提交函数 - 带权限验证
const _submitFormWithPermission = async () => {
  const action = showCreateModal.value ? 'create' : 'edit'

  const hasPermission = action === 'create' ? canCreate.value : canEdit.value
  if (!hasPermission) {
    error(`权限不足：您没有${action === 'create' ? '创建' : '编辑'}供应商的权限`)
    return
  }

  submitting.value = true

  try {
    let response

    if (showCreateModal.value) {
      response = await unifiedApi.post('/suppliers', formData.value, { showError: false })
      if (response.success) {
        success('供应商创建成功')
        closeModal()
        await loadSuppliers()
      } else {
        error(response.message || '创建供应商失败')
      }
    } else {
      if (!currentEditingId.value) {
        error('无法获取供应商ID')
        submitting.value = false
        return
      }
      response = await unifiedApi.put(`/suppliers/${currentEditingId.value}`, formData.value, { showError: false })
      if (response.success) {
        success('供应商更新成功')
        closeModal()
        await loadSuppliers()
      } else {
        error(response.message || '更新供应商失败')
      }
    }
  } catch (err: unknown) {
    logger.error('提交表单失败:', err)
    handleApiError(err, `${action === 'create' ? '创建' : '更新'}供应商失败`)
  } finally {
    submitting.value = false
  }
}

const handlePermissionsUpdated = async () => {
  closeDetailModal()
  try {
    await ensureSupplierPermissionsLoaded()
  } catch (refreshError) {
    logger.error('刷新供应商页面权限失败:', refreshError)
  }

  if (!canView.value) {
    suppliers.value = []
    supplierDetail.value = null
    return
  }

  await loadSuppliers(true, true, false)
}

// 生命周期
onMounted(async () => {
  window.addEventListener('tf2025:permissions:updated', handlePermissionsUpdated)

  try {
    await ensureSupplierPermissionsLoaded()
  } catch (error) {
    logger.error('初始化供应商页面权限失败:', error)
  }

  // 权限检查
  if (!canView.value) {
    loading.value = false
    return
  }

  await initFieldPermissions()
  await loadSuppliers()
})

onUnmounted(() => {
  window.removeEventListener('tf2025:permissions:updated', handlePermissionsUpdated)
})



const { doubleTapOptions: mobileDetailTapOptions, handleRowDoubleClick: handleMobileDetailDoubleClick } = useMobileTableDetail<Supplier>({
  enabled: computed(() => isMobile.value && canView.value), rows: suppliers, getKey: row => row.id, onOpen: viewSupplier
})

const runMobileDetailAction = (action: 'edit' | 'delete') => {
  const row = supplierDetail.value
  if (!row) return
  closeDetailModal()
  if (action === 'edit') editSupplier(row)
  else void deleteSupplier(row)
}

usePageShortcuts('/suppliers', {
  'supplier-create': { open: handleCreateSupplier }
})
</script>

<style scoped src="./styles/suppliers-view/table.css"></style>
<style scoped src="./styles/suppliers-view/responsive.css"></style>
