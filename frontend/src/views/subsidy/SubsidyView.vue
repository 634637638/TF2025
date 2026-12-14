<template>
  <div class="subsidy-view admin-page safe-area-top">
    <PermissionGate
      :can-view="canView"
      mode="denied"
      module-key="subsidy"
      module-name="国补管理"
      permission-code="subsidy:view"
    >
      <!-- 页面头部 - 使用公共组件 -->
      <PageHeader
        icon="fas fa-hand-holding-usd"
        title="国补管理"
      >
        <template #actions>
          <ImportExportActions
            :can-export="canExport"
            :export-loading="exportingSubsidy"
            export-label="导出"
            export-loading-label="导出中..."
            export-icon-class="fas fa-file-excel"
            export-type="success"
            @export="handleExportSubsidy"
          />
          <el-button
            v-if="canCreate"
            type="primary"
            @click="openApplyDialog"
          >
            <i class="fas fa-plus" />
            <span>新增</span>
          </el-button>
          <el-button
            class="tf-button--refresh"
            type="info"
            :disabled="refreshing"
            title="刷新数据"
            @click="handleRefresh"
          >
            <i class="fas fa-sync-alt" />
            <span>刷新</span>
          </el-button>
        </template>
      </PageHeader>

      <div class="content admin-page-content">
        <!-- 统计卡片 -->
        <div
          v-if="showStatsCards"
          class="stats-cards"
          role="region"
          aria-label="国补统计"
          tabindex="0"
        >
          <div
            v-if="canViewField('stats_total_and_handler')"
            class="stat-card stat-card--warning"
          >
            <div class="stat-card__glow" />
            <div class="stat-card__head stat-card__head--with-progress">
              <div class="stat-card__icon">
                <i class="fas fa-layer-group" />
              </div>
              <div class="stat-card__head-copy">
                <div class="stat-card__eyebrow">
                  办理
                </div>
                <div class="stat-card__title">
                  总单数
                </div>
              </div>
              <div
                class="stat-card__head-progress"
                aria-hidden="true"
              >
                <div
                  class="stat-card__head-progress-fill"
                  :style="{ width: `${handlerRate}%` }"
                />
              </div>
              <div class="stat-card__badge">
                代办 {{ stats.handler_count || 0 }}
              </div>
            </div>
            <div class="stat-card__body-row">
              <div class="stat-card__value-row">
                <div class="stat-card__value">
                  {{ stats.total_count || 0 }}
                </div>
                <div class="stat-card__value-unit">
                  单
                </div>
              </div>
              <div class="stat-progress stat-progress--mobile-only">
                <div class="stat-progress__track">
                  <div
                    class="stat-progress__fill"
                    :style="{ width: `${handlerRate}%` }"
                  />
                </div>
                <div class="stat-progress__meta">
                  <span>代办 {{ handlerRate }}%</span>
                  <span>共 {{ stats.total_count || 0 }} 单</span>
                </div>
              </div>
              <div class="stat-card__facts">
                <div class="stat-fact">
                  <span>待审</span><strong>{{ stats.pending_count || 0 }}</strong>
                </div>
                <div class="stat-fact">
                  <span>代办</span><strong>{{ stats.handler_count || 0 }}</strong>
                </div>
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_approval_progress')"
            class="stat-card stat-card--info"
          >
            <div class="stat-card__glow" />
            <div class="stat-card__head stat-card__head--with-progress">
              <div class="stat-card__icon">
                <i class="fas fa-stamp" />
              </div>
              <div class="stat-card__head-copy">
                <div class="stat-card__eyebrow">
                  审批
                </div>
                <div class="stat-card__title">
                  已审批
                </div>
              </div>
              <div
                class="stat-card__head-progress"
                aria-hidden="true"
              >
                <div
                  class="stat-card__head-progress-fill"
                  :style="{ width: `${approvalRate}%` }"
                />
              </div>
              <div class="stat-card__badge">
                {{ approvalRate }}%
              </div>
            </div>
            <div class="stat-card__body-row">
              <div class="stat-card__value-row">
                <div class="stat-card__value">
                  {{ stats.completed_count || 0 }}
                </div>
                <div class="stat-card__value-unit">
                  单
                </div>
              </div>
              <div class="stat-progress stat-progress--mobile-only">
                <div class="stat-progress__track">
                  <div
                    class="stat-progress__fill"
                    :style="{ width: `${approvalRate}%` }"
                  />
                </div>
                <div class="stat-progress__meta">
                  <span>完成 {{ approvalRate }}%</span>
                  <span>待 {{ stats.pending_count || 0 }}</span>
                </div>
              </div>
              <div class="stat-card__facts">
                <div class="stat-fact">
                  <span>已审</span><strong>{{ stats.completed_count || 0 }}</strong>
                </div>
                <div class="stat-fact">
                  <span>待审</span><strong>{{ stats.pending_count || 0 }}</strong>
                </div>
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_amount_progress')"
            class="stat-card stat-card--income"
          >
            <div class="stat-card__glow" />
            <div class="stat-card__head stat-card__head--with-progress">
              <div class="stat-card__icon">
                <i class="fas fa-wallet" />
              </div>
              <div class="stat-card__head-copy">
                <div class="stat-card__eyebrow">
                  到账
                </div>
                <div class="stat-card__title">
                  已到账
                </div>
              </div>
              <div
                class="stat-card__head-progress"
                aria-hidden="true"
              >
                <div
                  class="stat-card__head-progress-fill"
                  :style="{ width: `${arrivalRate}%` }"
                />
              </div>
              <div class="stat-card__badge">
                {{ arrivalRate }}%
              </div>
            </div>
            <div class="stat-card__body-row">
              <div class="stat-card__value-row stat-card__value-row--money">
                <div class="stat-card__value">
                  ¥{{ formatAmount(stats.total_arrived_amount || 0) }}
                </div>
              </div>
              <div class="stat-progress stat-progress--mobile-only">
                <div class="stat-progress__track">
                  <div
                    class="stat-progress__fill"
                    :style="{ width: `${arrivalRate}%` }"
                  />
                </div>
                <div class="stat-progress__meta">
                  <span>到账 {{ arrivalRate }}%</span>
                  <span>待 ¥{{ formatAmount(pendingArrivalAmount) }}</span>
                </div>
              </div>
              <div class="stat-card__facts stat-card__facts--money">
                <div class="stat-fact">
                  <span>应到</span><strong>¥{{ formatAmount(stats.total_subsidy_amount || 0) }}</strong>
                </div>
                <div class="stat-fact">
                  <span>待到</span><strong>¥{{ formatAmount(pendingArrivalAmount) }}</strong>
                </div>
              </div>
            </div>
          </div>
          <div
            v-if="canViewField('stats_store_overview')"
            class="stat-card stat-card--accent"
          >
            <div class="stat-card__glow" />
            <div class="stat-card__head stat-card__head--with-progress">
              <div class="stat-card__icon">
                <i class="fas fa-store" />
              </div>
              <div class="stat-card__head-copy">
                <div class="stat-card__eyebrow">
                  店铺
                </div>
                <div class="stat-card__title">
                  参与店铺
                </div>
              </div>
              <div
                class="stat-card__head-progress"
                aria-hidden="true"
              >
                <div
                  class="stat-card__head-progress-fill"
                  :style="{ width: `${topStoreRate}%` }"
                />
              </div>
              <div class="stat-card__badge">
                TOP
              </div>
            </div>
            <div class="stat-card__body-row">
              <div class="stat-card__value-row">
                <div class="stat-card__value">
                  {{ stats.store_stats?.length || 0 }}
                </div>
                <div class="stat-card__value-unit">
                  家
                </div>
              </div>
              <div class="stat-progress stat-progress--mobile-only">
                <div class="stat-progress__track">
                  <div
                    class="stat-progress__fill"
                    :style="{ width: `${topStoreRate}%` }"
                  />
                </div>
                <div class="stat-progress__meta">
                  <span>TOP店铺 {{ topStoreRate }}%</span>
                  <span>共 {{ stats.store_stats?.length || 0 }} 家</span>
                </div>
              </div>
              <div class="store-pill-list store-pill-list--compact">
                <template v-if="stats.store_stats && stats.store_stats.length > 0">
                  <div
                    v-for="store in topStores.slice(0, 2)"
                    :key="store.store_id"
                    class="store-pill"
                  >
                    <span class="store-pill__name">{{ store.store_name || '未知店铺' }}</span>
                    <strong class="store-pill__value">{{ store.total_count || 0 }}单</strong>
                  </div>
                </template>
                <div
                  v-else
                  class="store-pill store-pill--empty"
                >
                  <span class="store-pill__name">暂无店铺数据</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <UnifiedSearchPanel
          v-model:expanded="searchExpanded"
          :loading="loading"
          :show-loading="false"
          :auto-reset-pagination="false"
          @search="handleSearch"
          @reset="resetFilters"
        >
          <template #primary>
            <el-input
              v-if="searchableFieldLabels.length > 0"
              v-model="filters.search"
              :placeholder="searchPlaceholder"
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
            data-field="approval_status"
          >
            <el-select
              v-model="filters.approval_status"
              placeholder="审批状态"
              clearable
              @change="handleSearch"
            >
              <el-option
                label="未审批"
                value="pending"
              />
              <el-option
                label="已审批"
                value="approved"
              />
            </el-select>
          </div>

          <div
            v-if="canViewField('status')"
            class="form-group filter-item"
            data-field="arrival_status"
          >
            <el-select
              v-model="filters.arrival_status"
              placeholder="到账状态"
              clearable
              @change="handleSearch"
            >
              <el-option
                label="未到账"
                value="unarrived"
              />
              <el-option
                label="已到账"
                value="arrived"
              />
            </el-select>
          </div>

          <div
            v-if="canViewField('store_name')"
            class="form-group filter-item"
            data-field="store_name"
          >
            <el-select
              v-model="filters.store_id"
              placeholder="店铺"
              clearable
              filterable
              @change="handleSearch"
            >
              <el-option
                v-for="store in stores"
                :key="store.id"
                :label="store.name"
                :value="store.id ?? ''"
              />
            </el-select>
          </div>

          <div
            v-if="canViewField('sale_time')"
            class="form-group filter-item filter-item--date-range"
            data-field="sale_time"
          >
            <DateRangePicker
              v-model="saleDateRange"
              start-placeholder="销售开始"
              end-placeholder="销售结束"
              :format="TIME_FORMATS.DATE"
              :value-format="TIME_FORMATS.DATE"
              clearable
              @change="handleSaleDateChange"
            />
          </div>

          <div
            v-if="canViewField('apply_time')"
            class="form-group filter-item filter-item--date-range"
            data-field="apply_time"
          >
            <DateRangePicker
              v-model="submitDateRange"
              start-placeholder="提交开始"
              end-placeholder="提交结束"
              :format="TIME_FORMATS.DATE"
              :value-format="TIME_FORMATS.DATE"
              clearable
              @change="handleSubmitDateChange"
            />
          </div>

          <!-- 到账时间 -->
          <div
            v-if="canViewField('arrival_time')"
            class="form-group filter-item filter-item--date-range"
            data-field="arrival_time"
          >
            <DateRangePicker
              v-model="arriveDateRange"
              start-placeholder="到账开始"
              end-placeholder="到账结束"
              :format="TIME_FORMATS.DATE"
              :value-format="TIME_FORMATS.DATE"
              clearable
              @change="handleArriveDateChange"
            />
          </div>
        </UnifiedSearchPanel>

        <SubsidyListSection
          :loading="loading || refreshing"
          :subsidy-list="subsidyList"
          :load-failed="listLoadFailed"
          :display-list="displayList"
          :table-columns="tableColumns"
          :field-visibility="fieldVisibility"
          :is-mobile="isMobile"
          :is-tablet="isTablet"
          :selected-items="selectedItems"
          :pinned-items="pinnedItems"
          :subsidy-pagination="subsidyPagination"
          :can-approve="canApprove"
          :can-arrival="canArrival"
          :can-photo-upload="canPhotoUpload"
          :can-photo-delete="canPhotoDelete"
          :can-edit="canEdit"
          :can-delete="canDelete"
          :can-show-actions="canShowActions"
          :can-view-customer-idcard="canViewCustomerIdcard"
          :select-all="selectAll"
          :is-indeterminate="isIndeterminate"
          @select-all="handleSelectAll"
          @select-item="({ id, checked }) => handleSelectItem(id, checked)"
          @row-double-click="handleRowDoubleClick"
          @pin-selected-items="pinSelectedItems"
          @clear-pinned-items="clearPinnedItems"
          @open-batch-dialog="openBatchDialog"
          @clear-selection="clearSelection"
          @preload-photo-manage="preloadPhotoManageDialog"
          @open-photo-manage="openPhotoManageDialog"
          @audit="handleAudit"
          @confirm-arrival="handleConfirmArrival"
          @edit="handleEdit"
          @delete="handleDelete"
          @retry="fetchLatestSubsidyList"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
        />
      </div>

      <!-- 批量修改时间对话框 -->
      <MobileDialog
        v-model="showBatchDialog"
        title="批量修改时间"
        width="560px"
        dialog-class="subsidy-dialog subsidy-batch-dialog"
        :show-default-footer="false"
        destroy-on-close
        :close-on-click-modal="false"
      >
        <div
          v-if="showBatchDialog"
          class="modal-body"
        >
          <div class="batch-info-summary">
            <i class="fas fa-thumbtack" />
            <span>将对 <strong>{{ selectedItems.length }}</strong> 条选中记录进行修改</span>
          </div>

          <el-form class="batch-form tf-form-layout tf-form-grid">
            <div class="batch-form-grid">
              <div
                v-if="canApprove"
                class="batch-form-inline-item"
              >
                <span class="batch-form-label">审批时间</span>
                <el-date-picker
                  v-model="batchForm.apply_time"
                  type="date"
                  placeholder="请选择"
                  :format="TIME_FORMATS.DATE"
                  :value-format="TIME_FORMATS.DATE"
                  clearable
                  class="batch-date-picker"
                />
              </div>

              <div
                v-if="canArrival"
                class="batch-form-inline-item"
              >
                <span class="batch-form-label">到账时间</span>
                <el-date-picker
                  v-model="batchForm.arrival_time"
                  type="date"
                  placeholder="请选择"
                  :format="TIME_FORMATS.DATE"
                  :value-format="TIME_FORMATS.DATE"
                  clearable
                  class="batch-date-picker"
                />
              </div>
            </div>
          </el-form>

          <div
            v-if="selectedItems.length > 0"
            class="pinned-items-preview"
          >
            <div class="preview-header">
              <i class="fas fa-list" />
              <span>将修改的记录预览</span>
            </div>
            <div class="preview-list">
              <div
                v-for="item in selectedPreviewItems"
                :key="item.id"
                class="preview-item"
              >
                <span
                  v-if="fieldVisibility.customer_name"
                  class="item-name"
                >{{ item.customer_name }}</span>
                <span
                  v-if="fieldVisibility.customer_phone"
                  class="item-phone"
                >{{ item.customer_phone }}</span>
                <span
                  v-if="fieldVisibility.model"
                  class="item-model"
                >{{ item.phone_model }}</span>
              </div>
              <div
                v-if="selectedItems.length > 5"
                class="preview-more"
              >
                还有 {{ selectedItems.length - 5 }} 条记录...
              </div>
            </div>
          </div>
        </div>

        <template #footer>
          <div
            v-if="showBatchDialog"
            class="tf-dialog-actions modal-footer"
          >
            <el-button
              type="default"
              @click="closeBatchDialog"
            >
              <i class="fas fa-times" />
              取消
            </el-button>
            <el-button
              type="primary"
              :disabled="batchUpdating || (!batchForm.apply_time && !batchForm.arrival_time)"
              :loading="batchUpdating"
              @click="submitBatchUpdate"
            >
              <template v-if="batchUpdating">
                修改中...
              </template>
              <template v-else>
                <i class="fas fa-save" />
                <span>确认修改 ({{ selectedItems.length }}条)</span>
              </template>
            </el-button>
          </div>
        </template>
      </MobileDialog>

      <SubsidyApplyDialog
        v-if="showApplyDialog"
        v-model="showApplyDialog"
        :is-mobile="isMobile"
        :can-photo-upload="canPhotoUpload"
        :can-photo-delete="canPhotoDelete"
        :can-view-field="canViewField"
        @submitted="handleApplySubmitted"
      />

      <SubsidyEditDialog
        v-if="showEditDialog && currentEditItem"
        v-model="showEditDialog"
        :item="currentEditItem"
        :stores="stores"
        :can-view-field="canViewField"
        :can-edit-field="canEditField"
        :can-approve="canApprove"
        :can-arrival="canArrival"
        @updated="handleEditSubmitted"
      />

      <SubsidyDetailDialog
        v-if="showDetailDialog && currentDetailItem"
        v-model="showDetailDialog"
        :item="currentDetailItem"
        :field-visibility="fieldVisibility"
      >
        <template
          v-if="(isMobile || isTablet) && (canEdit || canDelete || (canApprove && !currentDetailItem.apply_time) || (canArrival && !currentDetailItem.arrival_time) || fieldVisibility.subsidy_photos || canPhotoUpload || canPhotoDelete)"
          #actions
        >
          <el-button
            v-if="canApprove && !currentDetailItem.apply_time"
            v-permission="'subsidy:approve'"
            type="primary"
            @click.stop="runDetailAction(handleAudit)"
          >
            <i class="fas fa-clipboard-check" />审批
          </el-button>
          <el-button
            v-if="canArrival && !currentDetailItem.arrival_time"
            v-permission="'subsidy:arrival'"
            type="success"
            @click.stop="runDetailAction(handleConfirmArrival)"
          >
            <i class="fas fa-hand-holding-usd" />到账
          </el-button>
          <el-button
            v-if="fieldVisibility.subsidy_photos || canPhotoUpload || canPhotoDelete"
            @click.stop="runDetailAction(openPhotoManageDialog)"
          >
            <i class="fas fa-images" />{{ canPhotoUpload || canPhotoDelete ? '管理照片' : '查看照片' }}
          </el-button>
          <el-button
            v-if="canEdit"
            v-permission="'subsidy:edit'"
            type="primary"
            @click.stop="runDetailAction(handleEdit)"
          >
            <i class="fas fa-edit" />编辑
          </el-button>
          <el-button
            v-if="canDelete"
            v-permission="'subsidy:delete'"
            type="danger"
            @click.stop="runDetailAction(handleDelete)"
          >
            <i class="fas fa-trash-alt" />删除
          </el-button>
        </template>
      </SubsidyDetailDialog>

      <SubsidyPhotoManageDialog
        v-if="showPhotoPreviewDialog && currentManagingItem"
        v-model="showPhotoPreviewDialog"
        :item="currentManagingItem"
        :can-photo-upload="canPhotoUpload"
        :can-photo-delete="canPhotoDelete"
        @saved="handlePhotoSaved"
      />
    </PermissionGate>
  </div>
</template>

<script setup lang="ts">
import { usePageShortcuts } from '@/composables/useRouteDialog'
import { confirmAction } from '@/utils/message-box'
import { ref, reactive, computed, onMounted, onUnmounted, defineAsyncComponent, shallowRef, watch } from 'vue'

import { unifiedApi } from '@/utils/unified-api'
import { sortOptionsByOrder } from '@/utils/option-sort'
import { fieldPermissions, shouldShowActionColumn } from '@/composables/useFieldPermissions'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { useRefreshData } from '@/composables/useRefreshData'
import { useLoadingState } from '@/composables'
import { useMobile } from '@/composables/mobile'
import { useCachedRequest } from '@/composables/usePageCache'
import { useImportExport } from '@/composables/useImportExport'
import { getStores } from '@/services/reference-options'
import { TimeUtil, TIME_FORMATS } from '@/utils/time'
import UnifiedSearchPanel from '@/components/search/UnifiedSearchPanel.vue'
import DateRangePicker from '@/components/DateRangePicker.vue'
import type { DateRangeValue } from '@/types/date-range'
import ImportExportActions from '@/components/business/ImportExportActions.vue'
import { PageHeader, PermissionGate } from '@/components/base'
import { normalizeIdCard, normalizePersonName, normalizePhoneDigits } from '@/utils/security'
import { logger } from '@/utils/logger'
import { formatAmount, formatImageUrl } from '@/utils/format'
import { isAxiosError } from 'axios'
import type { QueryParams, NationalSubsidyRecord, NationalSubsidyStats } from '@/types'
import type { ReferenceRecord } from '@/services/reference-options'
import { useNotification } from '@/composables/useNotification'
const globalNotifications = useNotification()

const SubsidyApplyDialog = defineAsyncComponent(() => import('./components/SubsidyApplyDialog.vue'))
const SubsidyEditDialog = defineAsyncComponent(() => import('./components/SubsidyEditDialog.vue'))
const SubsidyDetailDialog = defineAsyncComponent(() => import('./components/SubsidyDetailDialog.vue'))
const SubsidyPhotoManageDialog = defineAsyncComponent(() => import('./components/SubsidyPhotoManageDialog.vue'))
const SubsidyListSection = defineAsyncComponent(() => import('./components/SubsidyListSection.vue'))
const SUBSIDY_PHOTO_CACHE_TTL_MS = 5 * 60 * 1000

// 权限检查
const {
  canView,
  canCreate,
  canEdit,
  canDelete,
  canApprove,
  canArrival,
  canPhotoUpload,
  canPhotoDelete,
  canExport,
  handleNoPermission
} = usePagePermissions('subsidy')
const { refreshing, refreshData } = useRefreshData()

// 字段权限（使用全局composable）
const { isFieldVisible, isFieldEditable, init: initFieldPermissions } = fieldPermissions
const SUBSIDY_FIELD_MODULE_KEY = 'subsidy_subsidyview'

// 字段ID映射表 - 映射简单字段名到完整字段ID
const fieldIdMap: Record<string, string> = {
  'stats_total_and_handler': 'stats.total_and_handler',
  'stats_approval_progress': 'stats.approval_progress',
  'stats_amount_progress': 'stats.amount_progress',
  'stats_store_overview': 'stats.store_overview',
  // 客户信息
  'customer_name': 'customer_info.customer_name',
  'customer_phone': 'customer_info.customer_phone',
  'customer_idcard': 'customer_info.customer_idcard',
  // 设备信息
  'imei1': 'device_info.imei1',
  'imei2': 'device_info.imei2',
  'brand': 'device_info.brand',
  'model': 'device_info.model',
  'color': 'device_info.color',
  'memory': 'device_info.memory',
  // 价格信息
  'sale_price': 'price_info.sale_price',
  'subsidy_amount': 'price_info.subsidy_amount',
  'subsidy_rate': 'price_info.subsidy_rate',
  'subsidy_calc_price': 'price_info.subsidy_calc_price',
  // 时间信息
  'id': 'basic_info.id',
  'created_at': 'time_info.created_at',
  'apply_time': 'time_info.apply_time',
  'arrival_time': 'time_info.arrival_time',
  // 状态信息
  'status': 'status_info.status',
  // 其他信息
  'remarks': 'other_info.remarks',
  // 店铺和时间（使用通用格式）
  'store_name': 'store_info.store_name',
  'salesman_name': 'sales_info.salesman_name',
  'sale_time': 'time_info.sale_time',
  'serial_number': 'device_info.serial_number',
  'actions': 'system_info.operations',
  'subsidy_photos': 'subsidy_info.subsidy_photos',
  'has_different_handler': 'handler_info.has_different_handler',
  'handler_name': 'handler_info.handler_name',
  'handler_phone': 'handler_info.handler_phone',
  'handler_idcard': 'handler_info.handler_idcard'
}

// 检查字段是否可见
const canViewField = (fieldName: string): boolean => {
  const fullFieldId = fieldIdMap[fieldName] || fieldName
  return isFieldVisible(SUBSIDY_FIELD_MODULE_KEY, fullFieldId)
}

// 检查字段是否可编辑
const canEditField = (fieldName: string): boolean => {
  const fullFieldId = fieldIdMap[fieldName] || fieldName
  return (canCreate.value || canEdit.value) && canViewField(fieldName) &&
    isFieldEditable(SUBSIDY_FIELD_MODULE_KEY, fullFieldId, { allowUnconfigured: true })
}

const showStatsCards = computed(() => {
  return [
    'stats_total_and_handler',
    'stats_approval_progress',
    'stats_amount_progress',
    'stats_store_overview'
  ].some(field => canViewField(field))
})

const fieldVisibility = computed(() => ({
  id: canViewField('id'),
  created_at: canViewField('created_at'),
  store_name: canViewField('store_name'),
  salesman_name: canViewField('salesman_name'),
  sale_time: canViewField('sale_time'),
  customer_name: canViewField('customer_name'),
  customer_phone: canViewField('customer_phone'),
  customer_idcard: canViewField('customer_idcard'),
  brand: canViewField('brand'),
  model: canViewField('model'),
  color: canViewField('color'),
  memory: canViewField('memory'),
  serial_number: canViewField('serial_number'),
  imei1: canViewField('imei1'),
  imei2: canViewField('imei2'),
  sale_price: canViewField('sale_price'),
  subsidy_amount: canViewField('subsidy_amount'),
  subsidy_rate: canViewField('subsidy_rate'),
  subsidy_calc_price: canViewField('subsidy_calc_price'),
  remarks: canViewField('remarks'),
  apply_time: canViewField('apply_time'),
  arrival_time: canViewField('arrival_time'),
  subsidy_photos: canViewField('subsidy_photos'),
  has_different_handler: canViewField('has_different_handler'),
  handler_name: canViewField('handler_name'),
  handler_phone: canViewField('handler_phone'),
  handler_idcard: canViewField('handler_idcard')
}))

const canShowActions = computed(() => shouldShowActionColumn(
  canViewField('actions'),
  [canEdit.value, canDelete.value]
))
const canViewCustomerIdcard = computed(() => fieldVisibility.value.customer_idcard)
const searchableFields = [
  { request_key: 'customer_name', field_key: 'customer_name', label: '姓名' },
  { request_key: 'customer_phone', field_key: 'customer_phone', label: '手机' },
  { request_key: 'customer_idcard', field_key: 'customer_idcard', label: '身份证' },
  { request_key: 'brand', field_key: 'brand', label: '品牌' },
  { request_key: 'model', field_key: 'model', label: '型号' },
  { request_key: 'color', field_key: 'color', label: '颜色' },
  { request_key: 'memory', field_key: 'memory', label: '内存' },
  { request_key: 'imei1', field_key: 'imei1', label: 'IMEI1' },
  { request_key: 'imei2', field_key: 'imei2', label: 'IMEI2' },
  { request_key: 'serial_number', field_key: 'serial_number', label: '序列号' }
]
const searchableFieldLabels = computed(() => (
  searchableFields.filter(field => canViewField(field.field_key)).map(field => field.label)
))
const searchPlaceholder = computed(() => searchableFieldLabels.value.join('/'))

// 表格列配置（参考综合查询页面实现）
const tableColumns = computed(() => {
  return [
    { key: 'store_name', label: '店铺', visible: fieldVisibility.value.store_name },
    { key: 'sale_time', label: '销售日期', visible: fieldVisibility.value.sale_time },
    { key: 'customer_name', label: '姓名', visible: fieldVisibility.value.customer_name },
    { key: 'customer_phone', label: '手机', visible: fieldVisibility.value.customer_phone },
    { key: 'customer_idcard', label: '身份证', visible: fieldVisibility.value.customer_idcard },
    { key: 'brand', label: '品牌', visible: fieldVisibility.value.brand },
    { key: 'model', label: '型号', visible: fieldVisibility.value.model },
    { key: 'color', label: '颜色', visible: fieldVisibility.value.color },
    { key: 'memory', label: '内存', visible: fieldVisibility.value.memory },
    { key: 'serial_number', label: '序列号', visible: fieldVisibility.value.serial_number },
    { key: 'imei1', label: 'IMEI1', visible: fieldVisibility.value.imei1 },
    { key: 'imei2', label: 'IMEI2', visible: fieldVisibility.value.imei2 },
    { key: 'sale_price', label: '销售价', visible: fieldVisibility.value.sale_price },
    { key: 'subsidy_amount', label: '国补后价', visible: fieldVisibility.value.subsidy_amount },
    { key: 'remarks', label: '备注', visible: fieldVisibility.value.remarks },
    { key: 'subsidy_photos', label: '国补照片', visible: fieldVisibility.value.subsidy_photos || canPhotoUpload.value || canPhotoDelete.value },
    {
      key: 'apply_time',
      label: '国补提交',
      visible: shouldShowActionColumn(fieldVisibility.value.apply_time, [canApprove.value])
    },
    {
      key: 'arrival_time',
      label: '国补到账',
      visible: shouldShowActionColumn(fieldVisibility.value.arrival_time, [canArrival.value])
    },
    { key: 'actions', label: '操作', visible: canShowActions.value }
  ].filter(col => col.visible)
})

// 响应式数据
const { loading } = useLoadingState(true)
const listLoadFailed = ref(false)
const { exportFile, buildDateFilename } = useImportExport()
const subsidyList = ref<NationalSubsidyRecord[]>([])
const exportingSubsidy = ref(false)
const pinnedItems = ref<NationalSubsidyRecord[]>([]) // 固定在顶部的选中项
const selectedItems = ref<number[]>([]) // 批量选中的ID列表
const showBatchDialog = ref(false) // 批量操作对话框
const batchForm = reactive({
  apply_time: '',
  arrival_time: ''
}) // 批量修改表单

const showPhotoPreviewDialog = ref(false)
const currentManagingItem = shallowRef<NationalSubsidyRecord | null>(null) // 当前正在管理照片的记录

const selectedItemIdSet = computed(() => new Set(selectedItems.value))
const pinnedItemIdSet = computed(() => new Set(pinnedItems.value.map(item => item.id)))

const _isSelectedItem = (id: number) => selectedItemIdSet.value.has(id)
const _isPinnedItem = (id: number) => pinnedItemIdSet.value.has(id)

// 计算属性：合并后的显示列表（固定项 + 普通列表）
const displayList = computed(() => {
  // 去重：从普通列表中移除已固定的项
  const remainingItems = subsidyList.value.filter(item => !pinnedItemIdSet.value.has(item.id))
  return [...pinnedItems.value, ...remainingItems]
})

// 批量修改预览（选中项，含置顶项）
const selectedPreviewItems = computed(() => {
  if (selectedItems.value.length === 0) return []
  return displayList.value.filter(item => selectedItemIdSet.value.has(item.id)).slice(0, 5)
})
const stats = ref<NationalSubsidyStats>({
  total_count: 0,
  pending_count: 0,
  completed_count: 0,
  approved_count: 0,
  total_arrived_amount: 0,
  total_subsidy_amount: 0,
  handler_count: 0,
  store_stats: []
})

const approvalRate = computed(() => {
  const total = Number(stats.value.total_count || 0)
  if (total <= 0) return 0
  return Math.round((Number(stats.value.completed_count || 0) / total) * 100)
})

const handlerRate = computed(() => {
  const total = Number(stats.value.total_count || 0)
  if (total <= 0) return 0
  return Math.min(100, Math.round((Number(stats.value.handler_count || 0) / total) * 100))
})

const pendingArrivalAmount = computed(() => {
  return Math.max(
    Number(stats.value.total_subsidy_amount || 0) - Number(stats.value.total_arrived_amount || 0),
    0
  )
})

const arrivalRate = computed(() => {
  const total = Number(stats.value.total_subsidy_amount || 0)
  if (total <= 0) return 0
  return Math.round((Number(stats.value.total_arrived_amount || 0) / total) * 100)
})

const topStores = computed(() => {
  return [...(stats.value.store_stats || [])]
    .sort((a, b) => Number(b.total_count || 0) - Number(a.total_count || 0))
    .slice(0, 2)
})

const topStoreRate = computed(() => {
  const storeTotal = (stats.value.store_stats || []).reduce(
    (sum, store) => sum + Number(store.total_count || 0),
    0
  )
  if (storeTotal <= 0) return 0
  return Math.min(100, Math.round((Number(topStores.value[0]?.total_count || 0) / storeTotal) * 100))
})

const filters = reactive({
  search: '',
  approval_status: '',
  arrival_status: '',
  store_id: '',
  sale_date_start: '',
  sale_date_end: '',
  submit_date_start: '',
  submit_date_end: '',
  arrive_date_start: '',
  arrive_date_end: ''
})

// 店铺列表
const stores = ref<ReferenceRecord[]>([])

// 日期范围变量
const saleDateRange = ref<[string, string] | null>(null)
const submitDateRange = ref<[string, string] | null>(null)
const arriveDateRange = ref<[string, string] | null>(null)

const { isMobile, isTablet } = useMobile()

// 搜索展开状态 - 统一管理
const searchExpanded = ref(false)

let subsidyRequestSeq = 0
let listAbortController: AbortController | null = null
let statsAbortController: AbortController | null = null
let statsRefreshTimer: ReturnType<typeof setTimeout> | null = null

interface FetchRequestOptions {
  signal?: AbortSignal
  requestSeq?: number
  setLoading?: boolean
}

const isCanceledRequest = (error: unknown) => {
  return (isAxiosError(error) && error.code === 'ERR_CANCELED') ||
    (error instanceof Error && (error.message === 'canceled' || error.name === 'CanceledError' || error.name === 'AbortError'))
}

const isStaleRequest = (requestSeq?: number) => {
  return requestSeq !== undefined && requestSeq !== subsidyRequestSeq
}

const abortListRequest = () => {
  listAbortController?.abort()
  listAbortController = null
}

const abortStatsRequest = () => {
  statsAbortController?.abort()
  statsAbortController = null
}

const clearStatsRefreshTimer = () => {
  if (statsRefreshTimer) {
    clearTimeout(statsRefreshTimer)
    statsRefreshTimer = null
  }
}

// 处理行双击事件
const handleRowDoubleClick = (item: NationalSubsidyRecord) => {
  // 移动端和PC端都打开详情模态框
  handleViewDetail(item)
}

interface SubsidyPagination {
  page: number
  page_size: number
  total: number
  total_pages: number
}

const subsidyPagination: SubsidyPagination = reactive({
  page: 1,
  page_size: 20,
  total: 0,
  total_pages: 0
})

// 对话框状态
const showApplyDialog = ref(false)
const showDetailDialog = ref(false)
const showEditDialog = ref(false)
const currentDetailItem = shallowRef<NationalSubsidyRecord | null>(null)
const currentEditItem = shallowRef<NationalSubsidyRecord | null>(null)

// 批量操作相关
const batchUpdating = ref(false)

const currentDisplayIds = computed(() => displayList.value.map(item => item.id))

// 表头选择状态只反映当前展示记录，已选择的其他页面记录继续保留。
const selectAll = computed(() => {
  return currentDisplayIds.value.length > 0
    && currentDisplayIds.value.every(id => selectedItemIdSet.value.has(id))
})

// 计算属性：半选状态
const isIndeterminate = computed(() => {
  const selectedCount = currentDisplayIds.value.filter(id => selectedItemIdSet.value.has(id)).length
  return selectedCount > 0 && selectedCount < currentDisplayIds.value.length
})

const normalizeHandlerInfo = (handler_info?: NationalSubsidyRecord['handler_info']): NationalSubsidyRecord['handler_info'] => {
  if (!handler_info || typeof handler_info !== 'object') {
    return null
  }

  return {
    ...handler_info,
    handler_name: normalizePersonName(handler_info.handler_name || '', 20),
    handler_phone: normalizePhoneDigits(handler_info.handler_phone || ''),
    handler_idcard: normalizeIdCard(handler_info.handler_idcard || '')
  }
}

const normalizeSubsidyRecord = (item?: NationalSubsidyRecord | null): NationalSubsidyRecord | null => {
  if (!item || typeof item !== 'object') {
    return item ?? null
  }

  return {
    ...item,
    customer_name: normalizePersonName(item.customer_name || '', 20),
    customer_phone: normalizePhoneDigits(item.customer_phone || ''),
    customer_idcard: normalizeIdCard(item.customer_idcard || ''),
    handler_info: normalizeHandlerInfo(item.handler_info)
  }
}

const buildQueryParams = (includePagination: boolean): QueryParams => {
  const params: QueryParams = {}

  if (includePagination) {
    params.page = subsidyPagination.page
    params.page_size = subsidyPagination.page_size
    params.sort_by = 'sale_time'
    params.sort_order = 'desc'
  }

  if (filters.approval_status) params.approval_status = filters.approval_status
  if (filters.arrival_status) params.arrival_status = filters.arrival_status

  if (filters.search) {
    searchableFields.forEach((field) => {
      if (canViewField(field.field_key)) {
        params[field.request_key] = filters.search
      }
    })
  }

  if (filters.store_id) params.store_id = filters.store_id

  // 销售时间筛选
  if (filters.sale_date_start) params.start_date = filters.sale_date_start
  if (filters.sale_date_end) params.end_date = filters.sale_date_end

  // 提交时间筛选
  if (filters.submit_date_start) params.apply_start_date = filters.submit_date_start
  if (filters.submit_date_end) params.apply_end_date = filters.submit_date_end

  // 到账时间筛选
  if (filters.arrive_date_start) params.arrival_start_date = filters.arrive_date_start
  if (filters.arrive_date_end) params.arrival_end_date = filters.arrive_date_end

  return params
}

const handleExportSubsidy = async () => {
  await exportFile({
    url: '/subsidy/export/excel',
    filename: buildDateFilename('国补管理', 'xlsx'),
    params: buildQueryParams(false),
    allowed: canExport,
    loading: exportingSubsidy,
    onNoPermission: () => handleNoPermission('export'),
    successMessage: '国补数据导出成功'
  })
}

// 获取国补列表
const fetchSubsidyList = async (options: FetchRequestOptions = {}) => {
  const shouldSetLoading = options.setLoading !== false
  listLoadFailed.value = false
  try {
    if (shouldSetLoading) {
      loading.value = true
    }

    const params = buildQueryParams(true)

    const response = await unifiedApi.get<NationalSubsidyRecord[]>('/subsidy', {
      params,
      signal: options.signal
    })

    if (isStaleRequest(options.requestSeq)) {
      return
    }

    if (response.success) {
      subsidyList.value = Array.isArray(response.data)
        ? response.data.map(item => normalizeSubsidyRecord(item)).filter((item): item is NationalSubsidyRecord => item !== null)
        : []
      subsidyPagination.page = Number(response.pagination?.page) || 1
      subsidyPagination.page_size = Number(response.pagination?.page_size) || 20
      subsidyPagination.total = Number(response.pagination?.total) || 0
      subsidyPagination.total_pages = Number(response.pagination?.total_pages) || 0
    } else {
      listLoadFailed.value = true
      globalNotifications.error(response.message || '获取国补列表失败')
    }
  } catch (error: unknown) {
    if (isCanceledRequest(error) || isStaleRequest(options.requestSeq)) {
      return
    }
    listLoadFailed.value = true
    logger.error('获取国补列表失败:', error)
    globalNotifications.error('获取国补列表失败')
  } finally {
    if (shouldSetLoading && !isStaleRequest(options.requestSeq)) {
      loading.value = false
    }
  }
}

// 获取统计数据
const fetchStats = async (options: FetchRequestOptions = {}) => {
  try {
    if (!showStatsCards.value) {
      return
    }

    const params = {
      ...buildQueryParams(false),
      include_store_stats: canViewField('stats_store_overview') ? '1' : '0'
    }
    const response = await unifiedApi.get<NationalSubsidyStats>('/subsidy/stats/summary', {
      params,
      signal: options.signal
    })

    if (isStaleRequest(options.requestSeq)) {
      return
    }

    if (response.success && response.data) {
      stats.value = response.data
    }
  } catch (error: unknown) {
    if (isCanceledRequest(error)) {
      return
    }
    logger.error('获取统计数据失败:', error)
  }
}

const fetchLatestSubsidyList = async () => {
  const requestSeq = ++subsidyRequestSeq
  abortListRequest()
  listAbortController = new AbortController()
  const currentListController = listAbortController

  await fetchSubsidyList({
    signal: currentListController.signal,
    requestSeq
  })

  if (requestSeq === subsidyRequestSeq && listAbortController === currentListController) {
    listAbortController = null
  }
}

const scheduleStatsFetch = (requestSeq: number) => {
  clearStatsRefreshTimer()
  abortStatsRequest()

  if (!showStatsCards.value || requestSeq !== subsidyRequestSeq) {
    return
  }

  statsRefreshTimer = setTimeout(() => {
    statsRefreshTimer = null

    if (!showStatsCards.value || requestSeq !== subsidyRequestSeq) {
      return
    }

    statsAbortController = new AbortController()
    const currentStatsController = statsAbortController

    fetchStats({
      signal: currentStatsController.signal,
      requestSeq
    }).finally(() => {
      if (requestSeq === subsidyRequestSeq && statsAbortController === currentStatsController) {
        statsAbortController = null
      }
    })
  }, 120)
}

const fetchLatestSubsidyData = async (resetPage = false, setLoading = true) => {
  const requestSeq = ++subsidyRequestSeq

  if (resetPage) {
    subsidyPagination.page = 1
  }

  abortListRequest()
  abortStatsRequest()
  clearStatsRefreshTimer()
  listAbortController = new AbortController()
  const currentListController = listAbortController
  await fetchSubsidyList({
    signal: currentListController.signal,
    requestSeq,
    setLoading
  })

  if (requestSeq === subsidyRequestSeq) {
    if (listAbortController === currentListController) {
      listAbortController = null
    }
    scheduleStatsFetch(requestSeq)
  }
}

// 打开申请对话框
const openApplyDialog = () => {
  if (!canCreate.value) {
    handleNoPermission('create')
    return
  }

  showApplyDialog.value = true
}
const handleApplySubmitted = async () => {
  await fetchLatestSubsidyData()
}

const handleViewDetail = (item: NationalSubsidyRecord) => {
  currentDetailItem.value = item
  showDetailDialog.value = true
}

const handleEdit = (item: NationalSubsidyRecord) => {
  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }

  currentEditItem.value = item
  showEditDialog.value = true
}

const handleEditSubmitted = async () => {
  await fetchLatestSubsidyData()
}

type SubsidyPhotoResponse = { subsidy_photos?: string[] }

const prefetchedPhotoUrls = new Set<string>()

const getSubsidyPhotos = (itemId: number, showLoading: boolean) => {
  const photoEndpoint = `/subsidy/${itemId}/photos`
  return useCachedRequest(
    photoEndpoint,
    () => unifiedApi.get<SubsidyPhotoResponse>(photoEndpoint, {
      useCache: false,
      showLoading,
      showError: showLoading
    }),
    SUBSIDY_PHOTO_CACHE_TTL_MS,
    { useStale: false }
  )
}

const preloadPhotoUrl = (photoUrl?: string) => {
  const resolvedUrl = formatImageUrl(photoUrl || '')
  if (!resolvedUrl || prefetchedPhotoUrls.has(resolvedUrl)) return

  prefetchedPhotoUrls.add(resolvedUrl)
  const image = new window.Image()
  image.decoding = 'async'
  image.onerror = () => prefetchedPhotoUrls.delete(resolvedUrl)
  image.src = resolvedUrl
}

const preloadPhotoManageDialog = (item: NationalSubsidyRecord) => {
  if (!item.id || !item.subsidy_photos?.length) return

  if (!canPhotoUpload.value && !canPhotoDelete.value) {
    preloadPhotoUrl(item.subsidy_photos[0])
    return
  }

  void getSubsidyPhotos(item.id, false)
    .then(response => {
      if (response.success) {
        preloadPhotoUrl(response.data?.subsidy_photos?.[0])
      }
    })
    .catch(() => undefined)
}

const openPhotoManageDialog = async (item: NationalSubsidyRecord) => {
  if (!fieldVisibility.value.subsidy_photos && !canPhotoUpload.value && !canPhotoDelete.value) {
    return
  }

  if (canPhotoUpload.value || canPhotoDelete.value) {
    try {
      const response = await getSubsidyPhotos(item.id, true)
      if (!response.success) {
        globalNotifications.error(response.message || '读取国补照片失败')
        return
      }
      currentManagingItem.value = {
        ...item,
        subsidy_photos: Array.isArray(response.data?.subsidy_photos)
          ? response.data.subsidy_photos
          : []
      }
    } catch (error) {
      logger.error('读取国补照片失败:', error)
      globalNotifications.error('读取国补照片失败')
      return
    }
  } else {
    currentManagingItem.value = item
  }
  showPhotoPreviewDialog.value = true
}

const handlePhotoSaved = async () => {
  await fetchLatestSubsidyList()
}

// 删除国补记录
const handleDelete = async (item: NationalSubsidyRecord) => {
  if (!canDelete.value) {
    handleNoPermission('delete')
    return
  }

  try {
    await confirmAction(
      `确定要删除这条国补记录吗？客户：${item.customer_name}，金额：¥${formatAmount(item.subsidy_amount)}`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    const response = await unifiedApi.delete(`/subsidy/${item.id}`)

    if (response.success) {
      globalNotifications.success('删除成功')
      await fetchLatestSubsidyData()
    } else {
      globalNotifications.error(response.message || '删除失败')
    }
  } catch (error: unknown) {
    if (error !== 'cancel') {
      logger.error('删除失败:', error)
      globalNotifications.error('删除失败')
    }
  }
}

const getTodayDateStr = () => TimeUtil.nowFormatted(TIME_FORMATS.DATE)
const getActionRecordDescription = (item: NationalSubsidyRecord) => {
  const parts: string[] = []
  if (fieldVisibility.value.customer_name && item?.customer_name) {
    parts.push(`客户：${item.customer_name}`)
  }
  if (fieldVisibility.value.subsidy_amount && item?.subsidy_amount !== null && item?.subsidy_amount !== undefined) {
    parts.push(`补贴金额：¥${formatAmount(item.subsidy_amount)}`)
  }
  return parts.length > 0 ? `（${parts.join('，')}）` : ''
}

// 审批国补申请（记录审批时间）
const handleAudit = async (item: NationalSubsidyRecord) => {
  if (!canApprove.value) {
    handleNoPermission('approve')
    return
  }

  try {
    await confirmAction(
      `确定审批该国补申请吗？${getActionRecordDescription(item)}`,
      '审批确认',
      {
        confirmButtonText: '确定审批',
        cancelButtonText: '取消',
        type: 'info'
      }
    )

    const response = await unifiedApi.put(`/subsidy/${item.id}/audit`)

    if (response.success) {
      item.apply_time = getTodayDateStr()
      globalNotifications.success('审批成功')
      await fetchLatestSubsidyData()
    } else {
      globalNotifications.error(response.message || '审批失败')
    }
  } catch (error: unknown) {
    if (error !== 'cancel') {
      logger.error('审批失败:', error)
      globalNotifications.error('审批失败')
    }
  }
}

// 批量选择相关函数
const handleSelectItem = (id: number, checked: boolean) => {
  if (checked) {
    if (!selectedItems.value.includes(id)) {
      selectedItems.value = [...selectedItems.value, id]
    }
    return
  }
  selectedItems.value = selectedItems.value.filter(itemId => itemId !== id)
}

const handleSelectAll = (value: boolean) => {
  const currentIds = new Set(currentDisplayIds.value)

  if (value) {
    selectedItems.value = [...new Set([...selectedItems.value, ...currentDisplayIds.value])]
    return
  }

  selectedItems.value = selectedItems.value.filter(id => !currentIds.has(id))
}

const clearSelection = () => {
  selectedItems.value = []
}

// 固定选中项到顶部
const pinSelectedItems = () => {
  if (selectedItems.value.length === 0) {
    globalNotifications.warning('请先选择要固定的记录')
    return
  }

  // 从 subsidyList 中找到选中的项
  const itemsToPin = subsidyList.value.filter(item =>
    selectedItems.value.includes(item.id)
  )

  // 检查是否已经固定过（避免重复）
  const pinnedIds = new Set(pinnedItems.value.map(p => p.id))
  const newItems = itemsToPin.filter(item => !pinnedIds.has(item.id))

  if (newItems.length === 0) {
    globalNotifications.info('这些记录已经固定了')
    return
  }

  // 添加到固定列表
  pinnedItems.value.push(...newItems)

  globalNotifications.success(`已固定 ${newItems.length} 条记录到顶部`)

  // 清空当前选择
  selectedItems.value = []
}

// 清除固定项
const clearPinnedItems = async () => {
  try {
    await confirmAction(
      `确定要清除所有固定的 ${pinnedItems.value.length} 条记录吗？`,
      '清除固定项确认',
      {
        confirmButtonText: '确定清除',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    pinnedItems.value = []
    globalNotifications.success('已清除所有固定项')
  } catch {
    // 用户取消
  }
}

// 批量修改对话框
const openBatchDialog = () => {
  if (!canApprove.value && !canArrival.value) {
    handleNoPermission('approve')
    return
  }
  batchForm.apply_time = ''
  batchForm.arrival_time = ''
  showBatchDialog.value = true
}

const closeBatchDialog = () => {
  batchForm.apply_time = ''
  batchForm.arrival_time = ''
  showBatchDialog.value = false
}

// 提交批量修改
const submitBatchUpdate = async () => {
  if (batchForm.apply_time && !canApprove.value) {
    handleNoPermission('approve')
    return
  }
  if (batchForm.arrival_time && !canArrival.value) {
    handleNoPermission('arrival')
    return
  }
  if (!batchForm.apply_time && !batchForm.arrival_time) {
    globalNotifications.warning('请至少选择一个字段进行修改')
    return
  }

  if (selectedItems.value.length === 0) {
    globalNotifications.warning('没有选中项可修改')
    return
  }

  try {
    await confirmAction(
      `确定要批量修改 ${selectedItems.value.length} 条选中记录的时间信息吗？只更新有选择日期的字段。`,
      '批量修改确认',
      {
        confirmButtonText: '确定修改',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    batchUpdating.value = true

    const updateData: Partial<Pick<NationalSubsidyRecord, 'apply_time' | 'arrival_time'>> = {}
    if (batchForm.apply_time) {
      updateData.apply_time = batchForm.apply_time
    }
    if (batchForm.arrival_time) {
      updateData.arrival_time = batchForm.arrival_time
    }

    // 并发更新所有固定的记录
    const updatePromises = selectedItems.value.map(id =>
      unifiedApi.put(`/subsidy/${id}`, updateData)
    )

    const results = await Promise.allSettled(updatePromises)
    const successIds: number[] = []
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value.success) {
        successIds.push(selectedItems.value[index])
      }
    })
    const successCount = successIds.length
    const failCount = results.length - successCount

    if (successCount > 0) {
      const updateLocalList = (list: NationalSubsidyRecord[]) => {
        const idSet = new Set(successIds)
        list.forEach(item => {
          if (!idSet.has(item.id)) return
          if (batchForm.apply_time) item.apply_time = batchForm.apply_time
          if (batchForm.arrival_time) item.arrival_time = batchForm.arrival_time
        })
      }
      updateLocalList(subsidyList.value)
      updateLocalList(pinnedItems.value)
      globalNotifications.success(`成功修改 ${successCount} 条记录${failCount > 0 ? `，失败 ${failCount} 条` : ''}`)
      await fetchLatestSubsidyData()
      closeBatchDialog()
      selectedItems.value = []
    } else {
      globalNotifications.error('批量修改失败')
    }
  } catch (error: unknown) {
    if (error !== 'cancel') {
      logger.error('批量修改失败:', error)
      globalNotifications.error('批量修改失败')
    }
  } finally {
    batchUpdating.value = false
  }
}

// 确认到账
const handleConfirmArrival = async (item: NationalSubsidyRecord) => {
  if (!canArrival.value) {
    handleNoPermission('arrival')
    return
  }

  try {
    await confirmAction(
      `确定该国补款项已到账吗？${getActionRecordDescription(item)}`,
      '确认到账',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    const response = await unifiedApi.put(`/subsidy/${item.id}/confirm-arrival`)

    if (response.success) {
      item.arrival_time = getTodayDateStr()
      globalNotifications.success('确认到账成功')
      await fetchLatestSubsidyData()
    } else {
      globalNotifications.error(response.message || '确认失败')
    }
  } catch (error: unknown) {
    if (error !== 'cancel') {
      logger.error('确认到账失败:', error)
      globalNotifications.error('确认到账失败')
    }
  }
}

// 搜索
const handleSearch = () => {
  fetchLatestSubsidyData(true)
}

// 销售日期范围变化
const handleSaleDateChange = (value: DateRangeValue) => {
  if (value && value.length === 2) {
    filters.sale_date_start = value[0]
    filters.sale_date_end = value[1]
  } else {
    filters.sale_date_start = ''
    filters.sale_date_end = ''
  }
  handleSearch()
}

// 提交日期范围变化
const handleSubmitDateChange = (value: DateRangeValue) => {
  if (value && value.length === 2) {
    filters.submit_date_start = value[0]
    filters.submit_date_end = value[1]
  } else {
    filters.submit_date_start = ''
    filters.submit_date_end = ''
  }
  handleSearch()
}

// 到账日期范围变化
const handleArriveDateChange = (value: DateRangeValue) => {
  if (value && value.length === 2) {
    filters.arrive_date_start = value[0]
    filters.arrive_date_end = value[1]
  } else {
    filters.arrive_date_start = ''
    filters.arrive_date_end = ''
  }
  handleSearch()
}

// 重置筛选
const resetFilters = () => {
  filters.search = ''
  filters.approval_status = ''
  filters.arrival_status = ''
  filters.store_id = ''
  filters.sale_date_start = ''
  filters.sale_date_end = ''
  filters.submit_date_start = ''
  filters.submit_date_end = ''
  filters.arrive_date_start = ''
  filters.arrive_date_end = ''
  // 重置日期范围选择器
  saleDateRange.value = null
  submitDateRange.value = null
  arriveDateRange.value = null
  handleSearch()
}

// 刷新数据
// 刷新数据 - 使用统一的 composable
const handleRefresh = () => {
  refreshData(
    async () => {
      await fetchLatestSubsidyData(false, false)
    },
    {
      successMessage: '数据刷新成功',
      errorMessage: '刷新失败，请重试'
    }
  )
}

// 翻页
const handlePageChange = (page: number) => {
  subsidyPagination.page = page
  fetchLatestSubsidyList()
}

// 每页数量变化
const handlePageSizeChange = (page_size: number) => {
  subsidyPagination.page_size = page_size
  subsidyPagination.page = 1 // 重置到第一页
  fetchLatestSubsidyList()
}

// 加载店铺列表
const fetchStores = async () => {
  try {
    const response = await getStores({ strictScope: true })
    if (response.success && response.data) {
      // 当 all=true 时，API 直接返回数组
      const storeOptions = Array.isArray(response.data) ? response.data : []
      stores.value = sortOptionsByOrder(storeOptions)
    } else {
      stores.value = []
    }
  } catch (error) {
    logger.error('获取店铺列表失败:', error)
    stores.value = []
  }
}

const initPageData = async () => {
  // 字段权限必须先于业务数据，避免受限字段在首屏短暂出现。
  await initFieldPermissions()
  await Promise.allSettled([
    fetchStores(),
    fetchLatestSubsidyList()
  ])

  scheduleStatsFetch(subsidyRequestSeq)
}

watch(showDetailDialog, (visible) => {
  if (!visible) {
    currentDetailItem.value = null
  }
})

watch(showEditDialog, (visible) => {
  if (!visible) {
    currentEditItem.value = null
  }
})

watch(showPhotoPreviewDialog, (visible) => {
  if (!visible) {
    currentManagingItem.value = null
  }
})

// 生命周期
onMounted(async () => {
  if (!canView.value) {
    loading.value = false
    return
  }

  await initPageData()
})

onUnmounted(() => {
  abortListRequest()
  abortStatsRequest()
  clearStatsRefreshTimer()
})
const runDetailAction = (action: (row: NationalSubsidyRecord) => unknown) => {
  const row = currentDetailItem.value
  if (!row) return
  showDetailDialog.value = false
  return action(row)
}

usePageShortcuts('/subsidy', {
  'subsidy-create': { open: openApplyDialog }
})
</script>

<style lang="scss" scoped src="./styles/SubsidyView.scss"></style>

<style lang="scss" scoped>
.modal-body {
  padding: 0;
  overflow: visible;
  background: transparent;
}

// 批量操作样式
.batch-actions-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: linear-gradient(135deg, var(--tf-color-indigo-brand) 0%, var(--tf-color-purple-brand) 100%);
  border-radius: 8px;
  margin-bottom: 16px;
  animation: slideDown 0.3s ease-out;

  .batch-info {
    display: flex;
    align-items: center;
    gap: 8px;
    color: white;
    font-size: var(--tf-type-scale-14);

    i {
      font-size: var(--tf-type-scale-16);
    }

    strong {
      font-size: var(--tf-type-scale-16);
      font-weight: 600;
    }
  }

  .batch-actions-buttons {
    display: flex;
    gap: 8px;
  }
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.batch-info-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  background: var(--tf-color-blue-50);
  border: 1px solid var(--tf-color-blue-ant-100);
  border-radius: 8px;
  color: var(--tf-color-sky-700);
  font-size: var(--tf-type-scale-14);
  margin-bottom: 12px;

  i {
    font-size: var(--tf-type-scale-16);
  }

  strong {
    color: var(--tf-color-cyan-legacy-text);
    font-weight: 600;
  }
}

.batch-form {
  .batch-form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  .batch-form-inline-item {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .batch-form-label {
    flex: 0 0 64px;
    font-weight: 500;
    color: var(--el-text-color-primary);
    line-height: 32px;
  }

  :deep(.batch-date-picker) {
    flex: 1;
    min-width: 0;
  }

  :deep(.batch-date-picker .el-input__wrapper) {
    width: 100%;
  }

  @media (max-width: 767px) {
    .batch-form-grid {
      grid-template-columns: 1fr;
      gap: 12px;
    }
  }
}

.pinned-items-preview {
  margin-top: 20px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  overflow: hidden;

  .preview-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
    background: var(--el-bg-color-page);
    border-bottom: 1px solid var(--el-border-color);
    font-size: var(--tf-type-scale-14);
    font-weight: 500;
    color: var(--el-text-color-primary);

    i {
      font-size: var(--tf-type-scale-14);
    }
  }

  .preview-list {
    max-height: 200px;
    overflow-y: auto;
  }

  .preview-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    font-size: var(--tf-type-scale-13);

    &:last-child {
      border-bottom: none;
    }

    .item-name {
      font-weight: 500;
      color: var(--el-text-color-primary);
      min-width: 80px;
    }

    .item-phone {
      color: var(--el-text-color-regular);
      min-width: 100px;
    }

    .item-model {
      color: var(--el-text-color-secondary);
      flex: 1;
    }
  }

  .preview-more {
    padding: 8px 16px;
    text-align: center;
    color: var(--el-text-color-secondary);
    font-size: var(--tf-type-scale-12);
    background: var(--el-bg-color-page);
  }
}

.checkbox-col {
  text-align: center;

  .el-checkbox {
    margin: 0;
  }
}

.selected-row {
  background-color: var(--el-color-primary-light-9) !important;
}

.pinned-row {
  background-color: var(--tf-color-amber-50) !important;
  border-left: 3px solid var(--tf-color-amber-500);

  &:hover {
    background-color: var(--tf-color-amber-100) !important;
  }
}

.pinned-card {
  background-color: var(--tf-color-amber-50);
  border-left: 3px solid var(--tf-color-amber-500);
}
</style>
