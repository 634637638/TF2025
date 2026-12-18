<template>
  <div class="sales-view admin-page safe-area-top">
    <PermissionGate
      :can-view="canView"
      module-name="销售管理"
      permission-code="sales:view"
    >
      <SalesPageHeader
        :batch-mode="batchMode"
        :selected-count="selectedPhones.length"
        :can-sell="canSell"
        :can-export="canExport"
        :export-loading="exportingAvailablePhones"
        :refreshing="refreshing"
        @toggle-batch-mode="toggleBatchMode"
        @export="exportAvailablePhones"
        @refresh="handleRefresh"
      />

      <div class="content admin-page-content">
        <!-- 统计卡片 -->
        <SalesStatsCards
          v-if="showStatsCards"
          :available-inventory="pagination.total || 0"
          :today-sold="todaySold"
          :new-inventory-value="newInventoryValue"
          :used-inventory-value="usedInventoryValue"
          :show-available-inventory="canViewSaleField('stats_available_inventory')"
          :show-today-sales="canViewSaleField('stats_today_sales')"
          :show-new-inventory-value="canViewPrice && canViewSaleField('stats_inventory_value')"
          :show-used-inventory-value="canViewPrice && canViewSaleField('stats_avg_profit_margin')"
        />

        <SalesSearchFilters
          v-model:expanded="searchExpanded"
          :loading="loading"
          :filters="filters"
          :show-keyword="showSalesSearchKeyword"
          :stores="stores"
          :suppliers="suppliers"
          :operators="operators"
          :brands="brands"
          :brand-models="brandModels"
          :colors="colors"
          :memories="memories"
          :can-view-field="canViewSaleField"
          @search="loadAvailablePhones"
          @reset="resetFilters"
          @brand-change="handleBrandChange"
          @operator-search="searchOperatorsRemote"
        />

        <!-- 数据表格区域 -->
        <div class="table-section admin-panel admin-table-panel">
          <div class="section-title">
            <i class="fas fa-list" />
            设备列表
            <span class="record-count">共 {{ pagination.total || 0 }} 条</span>
          </div>

          <SalesViewControls
            :view-mode="viewMode"
            :operation-mode="operationMode"
            :selected-count="selectedPhones.length"
            :summary-count="sortedInventorySummary.length"
            :saving-inventory-summary="savingInventorySummary"
            :inventory-summary-loading="inventorySummaryLoading"
            :can-wholesale-permission="canWholesalePermission"
            :can-proxy-transfer-permission="canProxyTransferPermission"
            :can-wholesale="canWholesale"
            :can-proxy="canProxy"
            :batch-mode="batchMode"
            :can-sell="canSell"
            @wholesale="handleWholesale"
            @proxy="handleProxyTransfer"
            @save-summary="saveInventorySummaryAsImage"
            @set-view-mode="viewMode = $event"
            @open-wholesale="openWholesaleModal"
            @batch-sale="openBatchSaleModal"
            @clear-selection="clearBatchSelection"
          />

          <SalesGridView
            v-if="viewMode === 'grid'"
            :phones="sortedForGridView"
            :loading="loading || refreshing"
            :load-failed="listLoadFailed"
            :has-active-filters="hasActiveFilters"
            :can-view-field="canViewSaleField"
            :can-view-price="canViewPrice"
            :can-sell="canSell"
            :can-edit="canEdit"
            :can-delete="canDelete"
            :get-phone-image-src="getPhoneImageSrc"
            :format-date="formatDate"
            @sale="handleSaleAction"
            @edit="editPhone"
            @delete="deletePhone"
            @reset-filters="resetFilters"
            @retry="loadAvailablePhones(true)"
          />
        </div>

        <SalesSummaryView
          v-if="viewMode === 'summary'"
          ref="inventorySummaryTableRef"
          :items="sortedInventorySummary"
          :loading="inventorySummaryLoading || refreshing"
          :can-view-field="canViewSaleField"
          @show-detail="showInventoryDetail"
        />

        <SalesTableView
          v-if="viewMode === 'table'"
          :phones="sortedAvailablePhones"
          :selected-phones="selectedPhones"
          :loading="loading || refreshing"
          :load-failed="listLoadFailed"
          :has-active-filters="hasActiveFilters"
          :batch-mode="batchMode"
          :operation-mode="operationMode"
          :select-all="selectAll"
          :compact="isMobile || isTablet"
          :can-view-field="canViewSaleField"
          :can-view-price="canViewPrice"
          :can-sell="canSell"
          :can-edit="canEdit"
          :can-delete="canDelete"
          @retry="loadAvailablePhones(true)"
          @update:select-all="selectAll = $event"
          @toggle-select-all="toggleSelectAll"
          @toggle-phone="togglePhoneSelection"
          @sale="handleSaleAction"
          @edit="editPhone"
          @delete="deletePhone"
          @reset-filters="resetFilters"
        />

        <!-- 分页组件 -->
        <Pagination
          v-model:current="pagination.page"
          v-model:page-size="pagination.page_size"
          :total="pagination.total"
          :page-sizes="[100, 200, 500, 1000]"
          :show-total="true"
          :show-range="true"
          :show-page-sizes="true"
          :show-quick-jumper="true"
          :disabled="loading"
          @change="handlePaginationChange"
        />
      </div>
    </PermissionGate>

    <!-- 销售模态框 -->
    <MobileDialog
      v-model="showSaleModal"
      :title="batchMode ? `批量出库 (${selectedPhones.length}台)` : '出库'"
      dialog-class="sales-sale-dialog tf-dialog-body-flush"
      :before-close="beforeSaleClose"
      :show-default-footer="false"
      :close-on-click-modal="false"
    >
      <div
        class="modal-body"
        @click="showCustomerSearch = false"
      >
        <div
          class="sale-layout"
          @click.stop
        >
          <SalesDeviceInfoPanel
            :batch-mode="batchMode"
            :selected-phones="selectedPhones"
            :selected-phone="selectedPhone"
            :is-mobile="isMobile"
            :can-view-field="canViewSaleField"
            :can-view-price="canViewPrice"
            :total-cost="getTotalCost()"
            :total-profit="getTotalProfit"
          />

          <SalesCheckoutForm
            ref="saleCustomerNameInputRef"
            v-model:show-customer-search="showCustomerSearch"
            :disabled="submitting || singleAdditionalGoods.locked.value"
            :form="saleForm"
            :selected-customer="selectedCustomer"
            :preorder-delivery="isPreorderDelivery"
            :customer-search-results="customerSearchResults"
            :customer-searching="customerSearching"
            :customer-creating="customerCreating"
            :customer-name-editing="customerNameEditing"
            :stores="stores"
            :operators="operators"
            :selected-phone="selectedPhone"
            :batch-mode="batchMode"
            :additional-goods="singleAdditionalGoods.selection.value?.goods || []"
            :can-view-field="canViewSaleField"
            :can-view-price="canViewPrice"
            :show-goods="goodsPermissions.canView.value"
            :show-sales-accessory-price="canViewSalesAccessoryPrice"
            :is-current-user="isCurrentUser"
            @customer-search="handleCustomerSearch"
            @select-customer="selectCustomer"
            @create-customer="createNewCustomer"
            @enable-name-edit="enableCustomerNameEdit"
            @name-touch-end="handleCustomerNameTouchEnd"
            @name-input="handleCustomerNameInput"
            @name-blur="handleCustomerNameBlur"
            @save-name="saveCustomerNameEdit"
            @clear-customer="clearSelectedCustomer"
            @apple-id-input="handleCustomerAppleIdInput"
            @calculate-profit="calculateProfit"
            @payment-method-change="handlePaymentMethodChange"
            @payment-channel-change="handlePaymentChannelChange"
            @operator-search="searchOperatorsRemote"
            @submit="debouncedSubmitSale"
          />
        </div>
      </div>
      <el-alert
        v-if="singleAdditionalGoods.uncertain.value"
        title="提交结果尚未确认，请保留原内容重试，或先到综合查询核对单据。"
        type="warning"
        :closable="false"
      />
      <template #footer>
        <div class="tf-dialog-actions sale-dialog-footer">
          <el-button
            v-if="canSellGoods && !isPreorderDelivery"
            v-permission="{ permission: ['accessories:sell', 'accessories:gift'] }"
            :disabled="submitting || singleAdditionalGoods.locked.value"
            @click="openGoodsCheckout('single')"
          >
            配件
          </el-button>
          <el-button
            type="info"
            plain
            :disabled="submitting"
            @click="closeSaleModal"
          >
            取消
          </el-button>
          <el-button
            type="success"
            :loading="submitting"
            :disabled="submitting"
            @click="handleSale"
            @keydown.enter.prevent
          >
            {{ submitting ? '处理中...' : '确认出库' }}
          </el-button>
        </div>
      </template>
    </MobileDialog>

    <!-- 批量销售弹窗 -->
    <MobileDialog
      v-model="showBatchSaleModal"
      :title="`批量出库 (${selectedPhones.length}台)`"
      dialog-class="sales-batch-sale-dialog tf-dialog-body-flush"
      :before-close="beforeSaleClose"
      :show-default-footer="false"
      :close-on-click-modal="false"
    >
      <SalesBatchForm
        ref="batchCustomerNameInputRef"
        v-model:show-customer-search="showBatchCustomerSearch"
        :disabled="batchAdditionalGoods.locked.value"
        :form="batchSaleForm"
        :selected-count="selectedPhones.length"
        :batch-items="batchSaleItems"
        :selected-customer="selectedBatchCustomer"
        :customer-search-results="batchCustomerSearchResults"
        :customer-searching="batchCustomerSearching"
        :customer-creating="batchCustomerCreating"
        :customer-name-editing="batchCustomerNameEditing"
        :stores="stores"
        :operators="operators"
        :submitting="submitting"
        :can-view-field="canViewSaleField"
        :can-view-price="canViewPrice"
        :show-goods="goodsPermissions.canView.value"
        :show-sales-accessory-price="canViewSalesAccessoryPrice"
        :is-current-user="isCurrentUser"
        :additional-goods="batchAdditionalGoods.selection.value?.goods || []"
        @clear-selection="clearBatchSelection"
        @continue-selection="showBatchSaleModal = false"
        @enable-name-edit="enableBatchCustomerNameEdit"
        @name-touch-end="handleBatchCustomerNameTouchEnd"
        @name-input="handleBatchCustomerNameInput"
        @disable-name-edit="disableBatchCustomerNameEdit"
        @save-name="saveBatchCustomerNameEdit"
        @clear-customer="clearSelectedBatchCustomer"
        @phone-input="handleBatchCustomerPhoneInput"
        @phone-blur="handleBatchCustomerBlur"
        @select-customer="selectBatchCustomer"
        @create-customer="createNewBatchCustomer"
        @apple-id-input="handleBatchCustomerAppleIdInput"
        @operator-search="searchOperatorsRemote"
        @apply-unified-sale-price="value => batchSaleItems.forEach(item => { item.sale_price = value })"
        @update-batch-item="({ phoneId, field, value }) => {
          const item = batchSaleItems.find(entry => entry.phone_id === phoneId)
          if (item) item[field] = value
        }"
        @submit="debouncedSubmitBatchSale"
      />
      <el-alert
        v-if="batchAdditionalGoods.uncertain.value"
        title="提交结果尚未确认，请保留原内容重试，或先到综合查询核对单据。"
        type="warning"
        :closable="false"
      />
      <template #footer>
        <div class="tf-dialog-actions batch-sale-dialog-footer">
          <el-button
            v-if="canSellGoods"
            v-permission="{ permission: ['accessories:sell', 'accessories:gift'] }"
            :disabled="submitting || batchAdditionalGoods.locked.value"
            @click="openGoodsCheckout('batch')"
          >
            配件
          </el-button>
          <el-button
            type="success"
            :loading="submitting"
            :disabled="submitting"
            @click="debouncedSubmitBatchSale"
            @keydown.enter.prevent
          >
            <i class="fas fa-shopping-cart" />
            <span>确认销售</span>
          </el-button>
          <el-button
            type="info"
            plain
            :disabled="submitting"
            @click="showBatchSaleModal = false"
          >
            <i class="fas fa-plus" />
            新增设备
          </el-button>
          <el-button
            type="info"
            plain
            :disabled="submitting"
            @click="clearBatchSelection"
          >
            取消
          </el-button>
        </div>
      </template>
    </MobileDialog>

    <SalesGoodsCheckoutDialog
      v-if="showGoodsCheckout"
      v-model="showGoodsCheckout"
      field-source="accessories"
      :show-sales-accessory-price="canViewSalesAccessoryPrice"
      :phones="goodsCheckoutPhones"
      :defaults="goodsCheckoutDefaults"
      :initial-selection="goodsCheckoutSelection"
      :phone-fields-allowed="goodsCheckoutPhoneFieldsAllowed"
      :phone-field-visible="canViewSaleField"
      @confirm="saveAdditionalGoods"
    />

    <SalesInventoryDetailDialog
      v-model="inventoryDetailModal"
      :items="inventoryDetailData"
      :loading="inventoryDetailLoading"
      :can-view-field="canViewSaleField"
      :can-view-price="canViewPrice"
      @close="closeInventoryDetailModal"
    />

    <SalesEditPhoneDialog
      v-model="showEditModal"
      :form="editForm"
      :suppliers="suppliers"
      :stores="stores"
      :brands="brands"
      :edit-brand-models="editBrandModels"
      :colors="colors"
      :memories="memories"
      :phone-status-options="PHONE_EDIT_STATUS_OPTIONS"
      :is-no-imei-mode="editIsNoIMEIMode"
      :can-view-field="canViewSaleField"
      :can-edit-field="canEditSaleField"
      :can-view-price="canViewPrice"
      :submitting="submitting"
      @brand-change="onEditBrandChange"
      @serial-number-input="handleSerialNumberInput"
      @imei-input="handleImeiInput"
      @toggle-no-imei="toggleEditNoIMEIMode"
      @cancel="closeEditModal"
      @submit="submitEdit"
    />

    <!-- 批发/划拨对话框 -->
    <WholesaleModal
      v-if="showWholesaleModal"
      v-model:visible="showWholesaleModal"
      :mode="wholesaleMode"
      :phone-ids="selectedPhones.map(p => p.id)"
      :phones="selectedPhones"
      :can-view-supplier="canViewSaleField('supplier_name')"
      @success="handleTransferSuccess"
    />
  </div>
</template>

<script setup lang="ts">
import { usePageShortcuts } from '@/composables/useRouteDialog'
import { confirmAction } from '@/utils/message-box'
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch, defineAsyncComponent } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { usePermissionPreload } from '@/composables/usePermissionPreload'
import { useMobile, useMobileForm } from '@/composables/mobile'
import { usePagination } from '@/composables/index'
import { unifiedApi as api } from '@/utils/unified-api'
import { getRequestErrorMessage, extractResponseData } from '@/utils/api-response'
import Pagination from '../../components/Pagination.vue'
import { useNotification } from '@/composables/useNotification'
import { useImportExport } from '@/composables/useImportExport'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { useRefreshData } from '@/composables/useRefreshData'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { useLoadingState, useDebounce } from '@/composables'
import { fieldPermissions } from '@/composables/useFieldPermissions'
import { useAuthStore } from '@/stores/auth'
import SalesStatsCards from './page/SalesStatsCards.vue'
import SalesPageHeader from './page/SalesPageHeader.vue'
import SalesSearchFilters from './page/SalesSearchFilters.vue'
import SalesViewControls from './page/SalesViewControls.vue'
import SalesGridView from './page/SalesGridView.vue'
import SalesTableView from './page/SalesTableView.vue'
import SalesSummaryView from './page/SalesSummaryView.vue'
import SalesInventoryDetailDialog from './page/SalesInventoryDetailDialog.vue'
import SalesEditPhoneDialog from './page/SalesEditPhoneDialog.vue'
import SalesDeviceInfoPanel from './page/SalesDeviceInfoPanel.vue'
import SalesCheckoutForm from './page/SalesCheckoutForm.vue'
import SalesBatchForm from './page/SalesBatchForm.vue'
import { PermissionGate } from '@/components/base'
import { TimeUtil, TIME_FORMATS } from '@/utils/time'
import { logger } from '@/utils/logger'
import { storage } from '@/services/storage'
import { createTableImage } from '@/utils/table-image'
import { toCanonicalPhoneUpdatePayload } from '@/utils/phone-update-payload'
import { resolvePhoneReferenceIds } from '@/utils/phone-reference-ids'
import { isPhoneSaleActionAvailable, isPhoneSellable, PHONE_EDIT_STATUS_OPTIONS, getPhoneRemovalMessage } from '@/constants/phoneStatuses'
import { sortAvailableSalesPhones } from './sales-sort'
import { isCurrentMobileViewport } from '@/utils/device-detection'
import { useSalesBaseOptions } from './useSalesBaseOptions'
import { useSalesCheckout } from './useSalesCheckout'
import { useAdditionalGoodsCheckout } from '@/composables/useAdditionalGoodsCheckout'
import { useGoodsPermissions } from '@/composables/useGoodsPermissions'
import { canViewAccessoryField } from '@/components/accessory-field-permissions'
import { useSalesCustomers } from './useSalesCustomers'
import { useSalesInventorySummary } from './useSalesInventorySummary'
import { getSalesFieldKey } from './sales-field-permissions'
import type { CheckoutAdditionalGoodsDraft, CheckoutCustomerForm, CheckoutPhone } from '@/types/sales-checkout'
import {
  detectEditNoImeiMode as detectEditNoIMEIMode,
  formatSalesDate as formatDate,
  getPhoneImageSrc,
  normalizeSalesPhone
} from './sales-phone-helpers'

// 导入格式化工具函数
import { formatAmount } from '@/utils/format'
import { isDeviceIMEI, isDeviceSerial, normalizeDeviceIMEI, normalizeDeviceSerial } from '@/utils/device-identifier'

const WholesaleModal = defineAsyncComponent(() => import('@/components/WholesaleModal.vue'))
const SalesGoodsCheckoutDialog = defineAsyncComponent(() => import('./page/SalesGoodsCheckoutDialog.vue'))

// 导入类型定义
import type { Phone } from '@/types'
import type {
  BatchSaleFormData,
  BatchSaleItem,
  SalesCheckoutFormData,
  SalesEditForm
} from './types'

// 使用 stores 和 composables
const router = useRouter()
const route = useRoute()
const { error: showError, warning: showWarning, success: showSuccess, info: showInfo } = useNotification()
const {
  canView,
  canCreate,
  canSell,
  canEdit,
  canDelete,
  canExport,
  hasFullPermission,
  handleNoPermission
} = usePagePermissions('sales')
const goodsPermissions = useGoodsPermissions('accessories')
const canSellGoods = computed(() => goodsPermissions.canCreate.value || goodsPermissions.canGift.value)
const canViewSalesAccessoryPrice = computed(() => canView.value && canSell.value && canSellGoods.value &&
  hasFullPermission('sales:accessory-price'))
const { refreshing, refresh } = useRefreshData()
const { exportFile, saveBlobFile, buildDateFilename } = useImportExport()
const authStore = useAuthStore()
const { init: initFieldPermissions } = fieldPermissions
const canViewSaleField = (fieldName: string) => {
  return fieldPermissions.isFieldVisible('sales_salesview', getSalesFieldKey(fieldName))
}
const canEditSaleField = (fieldName: string) => {
  if (!canViewSaleField(fieldName)) {
    return false
  }

  return (canCreate.value || canEdit.value) && fieldPermissions.isFieldEditable('sales_salesview', getSalesFieldKey(fieldName), { allowUnconfigured: true })
}

const showStatsCards = computed(() => (
  canViewSaleField('stats_available_inventory') ||
  canViewSaleField('stats_today_sales') ||
  (canViewPrice.value && canViewSaleField('stats_inventory_value')) ||
  (canViewPrice.value && canViewSaleField('stats_avg_profit_margin'))
))

const handleSalesPermissionsUpdated = async () => {

  try {
    await preloadPermissions()
    await authStore.fetchUserInfo()
  } catch (refreshError) {
    logger.error('销售页面权限刷新失败:', refreshError)
  }

  if (!canView.value) {
    availablePhones.value = []
    return
  }

  await initFieldPermissions(true)
  loadAvailablePhones(false, true, false)
}

const isSalesMobileLayout = () => {
  return isCurrentMobileViewport()
}

const syncSalesViewMode = () => {
  viewMode.value = isSalesMobileLayout() ? 'grid' : 'table'
}

const getTodayDate = () => TimeUtil.nowFormatted(TIME_FORMATS.DATE)

// 检查用户是否可以查看成本相关价格字段
const canViewPrice = computed(() => {
  const priceFields = ['purchase_cost']
  if (priceFields.some(fieldName => !canViewSaleField(fieldName))) {
    return false
  }

  const hasEditPermission = authStore.hasPermission('sales:edit')
  const hasViewPermission = authStore.hasPermission('sales:view')
  const hasQueryPermission = authStore.hasPermission('query:view')
  const hasPermissionAdminAccess = authStore.isAdmin

  return hasEditPermission || hasViewPermission || hasQueryPermission || hasPermissionAdminAccess
})

// 使用权限预加载Hook
const { preloadPermissions } = usePermissionPreload()

// 控制搜索筛选区域的显示
const showSearchSection = ref(true)

const { isMobile, isTablet, isIOS } = useMobile()
useMobileForm()

// 响应式数据
const { loading } = useLoadingState(true)
const listLoadFailed = ref(false)
const submitting = ref(false)

// 搜索相关状态
const searchExpanded = ref(false) // 搜索区域展开状态（移动端默认折叠）

// 全局键盘事件处理，防止提交过程中的Enter键重复提交
const handleGlobalKeydown = (event: KeyboardEvent): boolean | void => {
  // 如果正在提交，阻止Enter键触发表单提交
  if (submitting.value && event.key === 'Enter') {
    event.preventDefault()
    event.stopPropagation()
    return false
  }
}
// 根据设备类型设置默认显示模式：桌面端显示列表，移动端显示图文
const viewMode = ref<'grid' | 'table' | 'summary'>('table') // 默认列表模式

const showSaleModal = ref(false)
const showBatchSaleModal = ref(false)
const selectedPhone = ref<Phone | null>(null)
const saleAvailabilityRequest = useLatestRequest()
let checkingSaleAvailability = false

// 编辑弹窗相关
const showEditModal = ref(false)
const selectedPhoneForEdit = ref<Phone | null>(null)

// 批发/划拨对话框相关
const showWholesaleModal = ref(false)
const wholesaleMode = ref<'wholesale' | 'proxy'>('wholesale')
const operationMode = ref<'wholesale' | 'proxy' | null>(null) // 操作模式

const saleCustomerNameInputRef = ref<{ input?: HTMLInputElement | null } | null>(null)
const batchCustomerNameInputRef = ref<{ input?: HTMLInputElement | null } | null>(null)

// 批发/划拨权限检查
const canWholesale = computed(() => {
  return selectedPhones.value.length > 0 &&
    selectedPhones.value.every((p: Phone) => p.status === 'in_stock')
})

const canProxy = computed(() => {
  return selectedPhones.value.length > 0 &&
    selectedPhones.value.every((p: Phone) => p.status === 'in_stock')
})

const canWholesalePermission = computed(() => authStore.hasPermission('sales:wholesale'))
const canProxyTransferPermission = computed(() => authStore.hasPermission('sales:proxy-transfer'))

// 处理调货
const handleWholesale = () => {
  if (!canWholesalePermission.value) {
    handleNoPermission('wholesale')
    return
  }

  // 如果已经在批发模式，则取消
  if (operationMode.value === 'wholesale') {
    operationMode.value = null
  } else {
    // 切换到批发模式，并自动切换到表格视图
    operationMode.value = 'wholesale'
    viewMode.value = 'table' // 自动切换到表格视图
  }
}

// 处理划拨
const handleProxyTransfer = () => {
  if (!canProxyTransferPermission.value) {
    handleNoPermission('proxy-transfer')
    return
  }

  // 如果已经在划拨模式，则取消
  if (operationMode.value === 'proxy') {
    operationMode.value = null
  } else {
    // 切换到划拨模式，并自动切换到表格视图
    operationMode.value = 'proxy'
    viewMode.value = 'table' // 自动切换到表格视图
  }
}

// 打开批发/划拨对话框
const openWholesaleModal = () => {
  wholesaleMode.value = operationMode.value || 'wholesale'

  if (wholesaleMode.value === 'wholesale' && !canWholesalePermission.value) {
    handleNoPermission('wholesale')
    return
  }

  if (wholesaleMode.value === 'proxy' && !canProxyTransferPermission.value) {
    handleNoPermission('proxy-transfer')
    return
  }

  if (wholesaleMode.value === 'wholesale' && !canWholesale.value) {
    showWarning('请先选择可调货的在库手机')
    return
  }

  if (wholesaleMode.value === 'proxy' && !canProxy.value) {
    showWarning('请先选择可划拨的在库手机')
    return
  }

  // 划拨模式：验证供应商一致性
  if (wholesaleMode.value === 'proxy') {
    const suppliers = [...new Set(selectedPhones.value.map(p => p.supplier_id).filter(id => id !== null && id !== undefined))]

    if (suppliers.length > 1) {
      showError('相同供应商商品才能划拨')
      return
    }

    if (suppliers.length === 0) {
      showError('选中的商品没有供应商信息')
      return
    }
  }

  showWholesaleModal.value = true
}

// 批发/划拨成功回调
const handleTransferSuccess = (data?: { success_count: number; total_count: number; message: string }) => {
  operationMode.value = null
  clearBatchSelection()
  // 调货/划拨会把设备移出销售候选，必须绕过 GET 缓存重新加载剩余设备。
  void loadAvailablePhones(true, false, true)

  // 如果没有传递数据，显示默认消息
  if (!data) {
    showSuccess('操作成功')
  } else {
    // 显示详细的成功信息
    const { success_count, total_count, message } = data
    if (success_count === total_count) {
      showSuccess(`${message}，共 ${success_count} 台`)
    } else {
      showWarning(`${message} ${success_count}/${total_count} 台`)
    }
  }
}

const editForm = reactive<SalesEditForm>({
  brand_id: null as number | null,
  model_id: null as number | null,
  color_id: null as number | null,
  memory_id: null as number | null,
  brand: '',
  model: '',
  color: '',
  memory: '',
  serial_number: '',
  imei: '',
  purchase_cost: null,
  sale_price: null,
  supplier_id: null,
  store_id: null,
  operator_id: '',
  operator_name: '',
  condition: '',
  status: '',
  inventory_time: null,
  remarks: ''
})

// 编辑模式的无IMEI状态
const editIsNoIMEIMode = ref(false)

// 批量选择相关
const batchMode = ref(false)
const selectedPhones = ref<Phone[]>([])
const handledRouteSalePhoneId = ref<string>('')
const selectAll = ref(false)

// 批量销售表单数据
const batchSaleForm = reactive<BatchSaleFormData>({
  customer_name: '',
  customer_phone: '',
  apple_id: '',
  sale_price: '',
  store_id: '',
  operator_id: '',
  sale_time: getTodayDate(),
  payment_method: '',
  payment_channel: '',
  transaction_no: '',
  remarks: ''
})

// 批量销售的客户、支付信息是公共字段，价格按设备独立维护。
const batchSaleItems = ref<BatchSaleItem[]>([])
const showGoodsCheckout = ref(false)
const goodsCheckoutMode = ref<'single' | 'batch'>('single')
const singleAdditionalGoods = useAdditionalGoodsCheckout(), batchAdditionalGoods = useAdditionalGoodsCheckout()
watch(canViewSalesAccessoryPrice, visible => {
  if (visible || canViewAccessoryField('purchase_cost') && goodsPermissions.canView.value) return
  for (const state of [singleAdditionalGoods, batchAdditionalGoods]) {
    for (const row of state.selection.value?.goods || []) if (row.option) delete row.option.purchase_cost
  }
})
const goodsCheckoutSelection = computed(() => (goodsCheckoutMode.value === 'single' ? singleAdditionalGoods : batchAdditionalGoods).selection.value)
const saveAdditionalGoods = (draft: CheckoutAdditionalGoodsDraft | null) => {
  const state = goodsCheckoutMode.value === 'single' ? singleAdditionalGoods : batchAdditionalGoods
  if (state.locked.value) return
  state.save(draft)
  if (draft?.remarks !== undefined && canViewSaleField('remarks') && canViewAccessoryField('remarks')) {
    (goodsCheckoutMode.value === 'single' ? saleForm : batchSaleForm).remarks = draft.remarks
  }
}
const goodsCheckoutPhones = ref<CheckoutPhone[]>([])
const goodsCheckoutDefaults = ref<CheckoutCustomerForm>({ customer_name: '', customer_phone: '', store_id: '', operator_id: '', sale_time: '', payment_method: '', payment_channel: '', transaction_no: '', remarks: '' })
const goodsCheckoutPhoneFieldsAllowed = computed(() => !goodsCheckoutPhones.value.length ||
  ['customer_name', 'customer_phone', 'store_id', 'operator_id', 'sale_price', 'sale_time', 'payment_method'].every(canViewSaleField))

const prepareGoodsCheckout = (mode: 'single' | 'batch') => {
  if (!canSellGoods.value) return
  if (!['customer_name', 'customer_phone', 'store_id', 'operator_id', 'sale_price', 'sale_time', 'payment_method'].every(canViewSaleField)) {
    showError('缺少共同结算所需的手机字段权限，请联系管理员'); return
  }
  const batch = mode === 'batch'
  const source = batch ? batchSaleForm : saleForm
  const phones = batch ? selectedPhones.value : selectedPhone.value ? [selectedPhone.value] : []
  if (!canSell.value || !phones.length || isPreorderDelivery.value) return
  if (batch ? batchCustomerNameEditing.value : customerNameEditing.value) { showError('请先保存客户姓名，再添加搭售或赠送商品'); return }
  const entries = phones.map(phone => {
    const cost = batch ? batchSaleItems.value.find(item => item.phone_id === phone.id)?.purchase_cost : saleForm.purchase_cost
    return { phone_id: Number(phone.id),
      sale_price: Number(batch ? batchSaleItems.value.find(item => item.phone_id === phone.id)?.sale_price : source.sale_price),
      ...(canViewSaleField('purchase_cost') && cost !== '' && cost !== null && cost !== undefined ? { purchase_cost: Number(cost) } : {}),
      label: [canViewSaleField('brand') ? phone.brand : '', canViewSaleField('model') ? phone.model : '',
        canViewSaleField('imei') ? phone.imei : ''].filter(Boolean).join(' · ') || `设备 #${phone.id}` }
  })
  if (entries.some(phone => !Number.isFinite(phone.sale_price) || phone.sale_price <= 0)) { showError('请先填写每台手机的销售价格'); return }
  if (!source.store_id) { showError('请先选择销售门店'); return }
  goodsCheckoutPhones.value = entries
  goodsCheckoutDefaults.value = { customer_name: source.customer_name, customer_phone: source.customer_phone,
    store_id: source.store_id, operator_id: source.operator_id, sale_time: source.sale_time,
    payment_method: source.payment_method, payment_channel: source.payment_channel,
    transaction_no: canViewSaleField('transaction_no') ? source.transaction_no : '',
    apple_id: canViewSaleField('customer_apple_id') ? batch ? batchSaleForm.apple_id : saleForm.customer_apple_id : undefined,
    remarks: canViewSaleField('remarks') ? source.remarks : '' }
  return true
}
const openGoodsCheckout = (mode: 'single' | 'batch') => {
  const state = mode === 'single' ? singleAdditionalGoods : batchAdditionalGoods
  if (submitting.value || state.locked.value || !prepareGoodsCheckout(mode)) return
  goodsCheckoutMode.value = mode
  showGoodsCheckout.value = true
}
const completeGoodsCheckout = async () => {
  const count = goodsCheckoutPhones.value.length
  if (count) {
    if (showBatchSaleModal.value) { showBatchSaleModal.value = false; clearBatchSelection() }
    if (showSaleModal.value) closeSaleModal()
  }
  await loadAvailablePhones(true, false, true)
  todaySold.value += count
}
const beforeSaleClose = (done: () => void) => { if (!submitting.value) done() }
const submitAdditionalGoods = async (mode: 'single' | 'batch') => {
  const state = mode === 'single' ? singleAdditionalGoods : batchAdditionalGoods
  if (!state.hasGoods.value) return false
  if (!canSellGoods.value || state.selection.value?.goods.some(row => !goodsPermissions.hasPermission(row.sale_type === 'gift' ? 'gift' : 'create'))) {
    showError('商品销售或赠送权限已变更，请重新核对附加商品'); return true
  }
  if (showGoodsCheckout.value || !prepareGoodsCheckout(mode)) return true
  submitting.value = true
  try {
    if (await state.submit(goodsCheckoutDefaults.value, goodsCheckoutPhones.value, undefined, canViewSaleField)) await completeGoodsCheckout()
  } finally { submitting.value = false }
  return true
}
watch(showSaleModal, visible => { if (!visible) singleAdditionalGoods.reset() })
watch(showBatchSaleModal, visible => { if (!visible) batchAdditionalGoods.reset() })
watch(() => selectedPhones.value.map(phone => phone.id).join(','), () => batchAdditionalGoods.reset())
const syncBatchSaleItems = () => {
  const existingItems = new Map(batchSaleItems.value.map(item => [item.phone_id, item]))
  batchSaleItems.value = selectedPhones.value.map(phone => {
    const existing = existingItems.get(phone.id)
    if (existing) return existing

    const purchaseCost = phone.purchase_cost ?? ''
    return {
      phone_id: phone.id,
      imei: phone.imei?.trim() || phone.serial_number?.trim() || '',
      brand: phone.brand || phone.phoneBrand?.name || '',
      model: phone.model || phone.phoneModel?.name || '',
      color: phone.color || phone.phoneColor?.name || '',
      memory: phone.memory || phone.phoneMemory?.storage || '',
      purchase_cost: purchaseCost === '' || purchaseCost === null || purchaseCost === undefined
        ? ''
        : String(purchaseCost),
      sale_price: batchSaleForm.sale_price ? String(batchSaleForm.sale_price) : ''
    }
  })
}

watch(selectedPhones, syncBatchSaleItems, { deep: true, immediate: true })

// 数据列表
const availablePhones = ref<Phone[]>([])
const {
  stores,
  operators,
  suppliers,
  brands,
  colors,
  memories,
  brandModels,
  editBrandModels,
  loadStores,
  loadOperators,
  searchOperatorsRemote,
  loadBrands,
  loadModels,
  loadColors,
  loadMemories,
  loadSuppliers,
  fetchBrandModels,
  fetchEditBrandModels
} = useSalesBaseOptions()

// 库存统计表截图引用和状态
const inventorySummaryTableRef = ref<{ getCaptureElement: () => HTMLElement | null } | null>(null)
const savingInventorySummary = ref(false)

// 排序逻辑集中在纯函数中，网格和表格共享同一套顺序。
const sortedForGridView = computed(() => sortAvailableSalesPhones(availablePhones.value))
const sortedAvailablePhones = computed(() => sortAvailableSalesPhones(availablePhones.value))

// 统计数据
const todaySold = ref(0)
const newInventoryValue = ref('0') // 全新库存金额
const usedInventoryValue = ref('0') // 二手库存金额
const exportingAvailablePhones = ref(false)
// 防止销售/刷新期间旧请求晚返回后覆盖最新列表。
let availablePhonesRequestVersion = 0

// 筛选条件
const filters = reactive({
  brand: '',
  model: '',
  color: '',
  memory: '',
  store_id: '',
  supplier_id: '',
  operator_id: '',
  is_new: '',
  date_range: '',
  start_date: '',
  end_date: '',
  search: ''
})

const showSalesSearchKeyword = computed(() => {
  return ['brand', 'model', 'color', 'memory', 'serial_number', 'imei', 'customer_name', 'customer_phone'].some(fieldName => canViewSaleField(fieldName))
})

const {
  inventorySummaryLoading,
  sortedInventorySummary,
  inventoryDetailModal,
  inventoryDetailData,
  inventoryDetailLoading,
  loadInventorySummary,
  debounceLoadInventorySummary,
  showInventoryDetail,
  closeInventoryDetailModal,
  disposeInventorySummary
} = useSalesInventorySummary({
  filters,
  canViewField: canViewSaleField,
  showSearchKeyword: () => showSalesSearchKeyword.value,
  isSummaryView: () => viewMode.value === 'summary',
  showError
})

// 分页信息
const {
  page,
  page_size,
  total,
  setTotal,
  setPageSize,
  goToPage
} = usePagination({ page_size: 100 })

// 创建 reactive 分页对象供模板使用（自动解包 ref）
const pagination = reactive({ page, page_size, total, setTotal, setPageSize, goToPage })

// 销售表单
const saleForm = reactive<SalesCheckoutFormData>({
  customer_name: '',
  customer_phone: '',
  customer_apple_id: '',
  sale_price: '',
  purchase_cost: '', // 可编辑的入库价格
  store_id: '',
  operator_id: '',
  sale_time: getTodayDate(),
  payment_method: '',
  payment_channel: '',
  transaction_no: '',
  remarks: ''
})

const {
  customerNameEditing,
  batchCustomerNameEditing,
  customerCreating,
  batchCustomerCreating,
  customerSearchResults,
  selectedCustomer,
  showCustomerSearch,
  customerSearching,
  batchCustomerSearchResults,
  selectedBatchCustomer,
  showBatchCustomerSearch,
  batchCustomerSearching,
  normalizeCustomerPhone,
  handleCustomerNameInput,
  handleCustomerAppleIdInput,
  handleBatchCustomerNameInput,
  handleBatchCustomerAppleIdInput,
  handleCustomerSearch,
  enableCustomerNameEdit,
  handleCustomerNameTouchEnd,
  handleCustomerNameBlur,
  saveCustomerNameEdit,
  selectCustomer,
  clearSelectedCustomer,
  createNewCustomer,
  resetCustomerForm,
  handleBatchCustomerPhoneInput,
  handleBatchCustomerBlur,
  enableBatchCustomerNameEdit,
  handleBatchCustomerNameTouchEnd,
  disableBatchCustomerNameEdit,
  saveBatchCustomerNameEdit,
  selectBatchCustomer,
  clearSelectedBatchCustomer,
  createNewBatchCustomer,
  disposeSalesCustomers
} = useSalesCustomers({
  saleForm,
  batchSaleForm,
  saleVisible: showSaleModal,
  batchSaleVisible: showBatchSaleModal,
  saleCustomerNameInputRef,
  batchCustomerNameInputRef,
  isIOS: () => isIOS.value,
  showError,
  showSuccess
})

const {
  getTotalCost,
  getTotalProfit,
  isCurrentUser,
  openSaleModal,
  openSaleModalWithPreorder,
  closeSaleModal,
  toggleBatchMode,
  handleSaleAction,
  togglePhoneSelection,
  toggleSelectAll,
  clearBatchSelection,
  setDefaultOperator,
  submitBatchSale,
  handleSale,
  isPreorderDelivery
} = useSalesCheckout({
  saleForm,
  batchSaleForm,
  batchSaleItems,
  selectedPhone,
  selectedPhones,
  availablePhones,
  selectedCustomer,
  operators,
  batchMode,
  selectAll,
  showSaleModal,
  showSearchSection,
  submitting,
  todaySold,
  getTodayDate,
  getCurrentUser: () => authStore.user,
  canSell: () => canSell.value,
  handleNoPermission,
  normalizeCustomerPhone,
  resetCustomerForm,
  requestSaleModal: phone => openCheckedSaleModal(phone.id),
  // 出库完成后必须绕过列表 GET 缓存，立即展示剩余商品。
  loadAvailablePhones: () => loadAvailablePhones(true, false, true),
  showError,
  showSuccess,
  submitAdditionalGoods
})

// 判断是否有活跃的筛选条件
const hasActiveFilters = computed(() => {
  return !!(
    (showSalesSearchKeyword.value && filters.search) ||
    (canViewSaleField('brand') && filters.brand) ||
    (canViewSaleField('model') && filters.model) ||
    (canViewSaleField('color') && filters.color) ||
    (canViewSaleField('memory') && filters.memory) ||
    (canViewSaleField('supplier_name') && filters.supplier_id) ||
    (canViewSaleField('store_name') && filters.store_id) ||
    (canViewSaleField('inventory_operator_name') && filters.operator_id) ||
    (canViewSaleField('condition') && filters.is_new !== '') ||
    (canViewSaleField('inventory_time') && filters.date_range)
  )
})

let salesBaseDataWarmupTimer: ReturnType<typeof setTimeout> | null = null

// localStorage 相关
const STORAGE_KEY = 'sales_search_filters'

// 从 localStorage 加载筛选条件
const loadFiltersFromStorage = () => {
  try {
    const userId = authStore.user?.id || 'anonymous'
    const key = `${STORAGE_KEY}_${userId}`
    const data = storage.get<Partial<typeof filters> & { saved_at?: string }>(key, 'local')

    if (data) {
      // 只加载7天内的数据
      const savedAt = TimeUtil.parse(String(data.saved_at))
      const daysDiff = savedAt?.isValid() ? TimeUtil.diff(TimeUtil.now(), savedAt, 'day') : Number.POSITIVE_INFINITY

      if (daysDiff <= 7) {
        filters.brand = canViewSaleField('brand') ? (data.brand || '') : ''
        filters.model = canViewSaleField('model') ? (data.model || '') : ''
        filters.color = canViewSaleField('color') ? (data.color || '') : ''
        filters.memory = canViewSaleField('memory') ? (data.memory || '') : ''
        filters.is_new = canViewSaleField('condition') ? (data.is_new !== undefined ? data.is_new : '') : ''
        filters.supplier_id = canViewSaleField('supplier_name') ? (data.supplier_id || '') : ''
        filters.store_id = canViewSaleField('store_name') ? (data.store_id || '') : ''
        filters.operator_id = canViewSaleField('inventory_operator_name') ? (data.operator_id || '') : ''
      }
    }
  } catch (error) {
    logger.error('加载筛选条件失败:', error)
  }
}


// 加载统计数据（今日出库、平均利润率等）
const loadSalesStats = async () => {
  try {
    // 使用与库存列表完全相同的筛选参数。
    const params = buildAvailablePhoneParams(false)

    const response = await api.get('/sales/phones/available/stats', { params })
    if (response.success && response.data) {
      // 兼容旧接口或代理层仍返回字符串的情况，保持组件 prop 为 number。
      todaySold.value = Number(response.data.today_sold) || 0
    }
  } catch (error) {
    logger.error('加载统计数据失败:', error)
    // 失败时保持默认值
    todaySold.value = 0
  }
}

const buildAvailablePhoneParams = (includePagination = true) => {
  const params: Record<string, string | number | boolean> = {}

  if (includePagination) {
    params.page = pagination.page || 1
    params.page_size = pagination.page_size || 100
  }

  const isAutoOpenSaleRoute = String(route.query.auto_open_sale || '') === '1'
  const routePhoneId = String(route.query.sale_phone_id || '').trim()
  if (isAutoOpenSaleRoute && routePhoneId) {
    params.phone_id = routePhoneId
    return params
  }

  const routePreorderId = String(route.query.preorder_id || '').trim()
  const routeImei = String(route.query.imei || '').trim()
  if (routePreorderId && routeImei) {
    params.preorder_id = routePreorderId
    params.search = routeImei
    return params
  }

  if (canViewSaleField('supplier_name') && filters.supplier_id) params.supplier_id = filters.supplier_id
  if (canViewSaleField('brand') && filters.brand) params.brand = filters.brand
  if (canViewSaleField('model') && filters.model) params.model = filters.model
  if (canViewSaleField('color') && filters.color) params.color = filters.color
  if (canViewSaleField('memory') && filters.memory) params.memory = filters.memory
  if (canViewSaleField('store_name') && filters.store_id) params.store_id = filters.store_id
  if (canViewSaleField('inventory_operator_name') && filters.operator_id) params.operator_id = filters.operator_id
  if (canViewSaleField('condition') && filters.is_new !== '') params.is_new = filters.is_new
  if (canViewSaleField('inventory_time') && filters.start_date) params.start_date = filters.start_date
  if (canViewSaleField('inventory_time') && filters.end_date) params.end_date = filters.end_date
  if (showSalesSearchKeyword.value && filters.search) params.search = filters.search

  return params
}

const AUTO_OPEN_SALE_PHONE_STORAGE_KEY = 'tf2025:auto-open-sale-phone'
const AUTO_OPEN_SALE_TASK_TTL = 60 * 1000

const readStoredAutoOpenSalePhoneId = () => {
  try {
    const rawTask = window.sessionStorage.getItem(AUTO_OPEN_SALE_PHONE_STORAGE_KEY)
    if (!rawTask) return ''

    const task = JSON.parse(rawTask) as { phoneId?: unknown; createdAt?: unknown }
    const phoneId = String(task.phoneId || '').trim()
    const createdAt = Number(task.createdAt || 0)

    if (!phoneId || !createdAt || Date.now() - createdAt > AUTO_OPEN_SALE_TASK_TTL) {
      window.sessionStorage.removeItem(AUTO_OPEN_SALE_PHONE_STORAGE_KEY)
      return ''
    }

    logger.info('读取库存出库自动打开任务:', { phoneId })
    return phoneId
  } catch (error) {
    logger.warn('读取库存出库自动打开任务失败，已清理:', error)
    window.sessionStorage.removeItem(AUTO_OPEN_SALE_PHONE_STORAGE_KEY)
    return ''
  }
}

const clearStoredAutoOpenSalePhoneId = () => {
  window.sessionStorage.removeItem(AUTO_OPEN_SALE_PHONE_STORAGE_KEY)
}

const getRouteAutoOpenSalePhoneId = () => {
  const autoOpenSale = String(route.query.auto_open_sale || '') === '1'
  const routePhoneId = String(route.query.sale_phone_id || '').trim()
  return autoOpenSale && routePhoneId ? routePhoneId : readStoredAutoOpenSalePhoneId()
}

const clearRouteAutoOpenSaleQuery = async () => {
  clearStoredAutoOpenSalePhoneId()

  const nextQuery = { ...route.query }
  const oneTimeQueryKeys = [
    'sale_phone_id',
    'auto_open_sale',
    'imei',
    'preorder_id',
    'customer_id',
    'customer_name',
    'customer_phone',
    'expected_price',
    'advance_payment'
  ]
  const hasOneTimeQuery = oneTimeQueryKeys.some(key => key in nextQuery)

  oneTimeQueryKeys.forEach(key => {
    delete nextQuery[key]
  })

  if (hasOneTimeQuery) {
    // 必须通过 Router 更新响应式 route.query，不能只改浏览器地址栏。
    await router.replace({
      path: route.path,
      query: nextQuery,
      hash: route.hash
    })
  }
}

const readSalePhoneRows = (data: unknown): Phone[] => {
  const rows: unknown = Array.isArray(data) ? data : data && typeof data === 'object' && 'records' in data ? data.records : null
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || !Number.isSafeInteger(Number(row.id)) || typeof row.status !== 'string')) {
    throw new Error('可售设备资料不完整')
  }
  return rows.filter(isPhoneSaleActionAvailable).map(normalizeSalesPhone)
}

const checkSaleAvailability = async (ids: number[]) => {
  if (checkingSaleAvailability || showSaleModal.value || showBatchSaleModal.value || showWholesaleModal.value) return null
  if (!canSell.value || !canView.value) { handleNoPermission('sell'); return null }
  checkingSaleAvailability = true
  const request = saleAvailabilityRequest.nextRequest()
  try {
    const checks = []
    for (let offset = 0; offset < ids.length; offset += 500) {
      const group = ids.slice(offset, offset + 500)
      checks.push(api.get('/sales/phones/available', {
        params: {
          page: 1,
          page_size: group.length,
          ...(group.length === 1 ? { phone_id: group[0] } : { phone_ids: group.join(',') })
        },
        signal: request.signal,
        useCache: false,
        showError: false
      }))
    }
    const responses = await Promise.all(checks)
    if (!request.isLatest() || !canSell.value || !canView.value || showWholesaleModal.value) return null
    const phones = responses.flatMap(response => {
      if (!response.success) throw new Error('读取可售设备失败')
      return readSalePhoneRows(extractResponseData(response))
    })
    return new Map(phones.map(phone => [phone.id, phone]))
  } catch {
    if (request.isLatest()) showError('暂时无法核对设备库存，请稍后重试')
    return null
  } finally {
    checkingSaleAvailability = false
  }
}

const openCheckedSaleModal = async (id: number) => {
  const phones = await checkSaleAvailability([id])
  if (!phones) return false
  const phone = phones.get(id)
  if (phone) return openSaleModal(phone)
  showWarning('该设备已出库或当前不可销售，正在刷新库存列表')
  await loadAvailablePhones(true)
  return false
}

const openBatchSaleModal = async () => {
  const ids = selectedPhones.value.map(phone => phone.id)
  if (!batchMode.value || !ids.length) return
  const phones = await checkSaleAvailability(ids)
  if (!phones || !batchMode.value || ids.length !== selectedPhones.value.length || ids.some((id, index) => id !== selectedPhones.value[index].id)) return
  const sellable = ids.flatMap(id => {
    const phone = phones.get(id)
    return phone && isPhoneSellable(phone) ? [phone] : []
  })
  if (sellable.length === ids.length) {
    selectedPhones.value = sellable
    showBatchSaleModal.value = true
    return
  }
  selectedPhones.value = sellable
  selectAll.value = false
  showWarning(`${ids.length - sellable.length} 台设备已出库或当前不可销售，已移出批量选择`)
  await loadAvailablePhones(true)
}

const handleRouteAutoOpenSale = async () => {
  const routePhoneId = getRouteAutoOpenSalePhoneId()
  if (!routePhoneId || handledRouteSalePhoneId.value === routePhoneId) {
    logger.debug('跳过自动打开销售弹窗:', {
      routePhoneId,
      handledRouteSalePhoneId: handledRouteSalePhoneId.value
    })
    return false
  }

  const id = Number(routePhoneId)
  if (!Number.isSafeInteger(id) || id < 1 || checkingSaleAvailability) return false
  handledRouteSalePhoneId.value = routePhoneId
  await clearRouteAutoOpenSaleQuery()
  return openCheckedSaleModal(id)
}

const exportAvailablePhones = async () => {
  await exportFile({
    url: '/sales/phones/available/export',
    filename: buildDateFilename('销售管理', 'xlsx'),
    params: buildAvailablePhoneParams(false),
    allowed: canExport,
    loading: exportingAvailablePhones,
    onNoPermission: () => handleNoPermission('export'),
    successMessage: '销售数据导出成功'
  })
}

// 保存库存统计表为图片
const saveInventorySummaryAsImage = async () => {
  if (!inventorySummaryTableRef.value) {
    showError('库存统计表未加载')
    return
  }

  if (sortedInventorySummary.value.length === 0) {
    showError('暂无库存数据可保存')
    return
  }

  try {
    savingInventorySummary.value = true
    await nextTick()

    const element = inventorySummaryTableRef.value?.getCaptureElement()
    if (!element) {
      showError('无法找到库存统计表元素')
      return
    }

    const image = await createTableImage(element)
    const filename = buildDateFilename('库存对库', 'png', 'YYYYMMDD')
    saveBlobFile(image.blob, { filename, mimeType: 'image/png' })
    showSuccess(`库存统计表已保存为图片 (${image.width}x${image.height})`)
  } catch (err) {
    logger.error('保存库存统计表失败:', err)
    showError(err instanceof Error ? err.message : '保存库存统计表失败')
  } finally {
    savingInventorySummary.value = false
  }
}

// 加载可销售手机列表
const loadAvailablePhones = async (_bustCache = false, silentError = false, showLoadingState = true) => {

  // 权限检查：验证用户是否有查看销售页面的权限
  if (!canView.value) {
    if (!silentError) {
      showError('您没有访问此页面的权限')
    }
    return
  }

  const requestVersion = ++availablePhonesRequestVersion
  listLoadFailed.value = false
  const requestedPage = pagination.page

  if (showLoadingState) {
    loading.value = true
  }
  try {
    const params = buildAvailablePhoneParams(true)

    const response = await api.get('/sales/phones/available', {
      params,
      // 销售、删除和手动刷新后必须读取数据库最新库存。
      useCache: !_bustCache && !getRouteAutoOpenSalePhoneId() && !params.preorder_id
    })

    // 旧请求不能覆盖更新后的列表和加载状态。
    if (requestVersion !== availablePhonesRequestVersion) return

    if (response.success) {
      const responseData = extractResponseData<unknown>(response)
      const payload = responseData && typeof responseData === 'object' && !Array.isArray(responseData) ? responseData as { records?: unknown[] } : null
      const records = (Array.isArray(responseData) ? responseData : (payload?.records || [])).map(normalizeSalesPhone)
      const responseTotal = Number(response.pagination?.total) || records.length || 0

      availablePhones.value = records
      setTotal(responseTotal)

      // 当前页在销售后可能已经超过最后一页，回到有效页并重新读取。
      if (records.length === 0 && responseTotal > 0) {
        // setTotal 已经将页码修正到最后一页；仅在页码发生变化时补发请求。
        if (requestedPage !== pagination.page) {
          await loadAvailablePhones(true, silentError, showLoadingState)
          return
        }
      }

      // 从后端获取全新和二手库存金额统计
      const stats = response.stats || {}
      const newValue = parseFloat(String(stats.new_value || 0))
      const usedValue = parseFloat(String(stats.used_value || 0))

      newInventoryValue.value = formatAmount(newValue)
      usedInventoryValue.value = formatAmount(usedValue)

      // 统计数据不阻塞主列表渲染
      void loadSalesStats()

      // 处理从预定页面跳转过来的交付请求（通过IMEI查找设备）
      const routeImei = String(route.query.imei || '').trim()
      const routePreorderId = String(route.query.preorder_id || '').trim()
      if (routeImei && routePreorderId && handledRouteSalePhoneId.value !== routeImei) {
        const matchedPhone = records.find(phone => String(phone.imei) === routeImei && String(phone.preorder_id) === routePreorderId && isPhoneSaleActionAvailable(phone))
        if (matchedPhone) {
          handledRouteSalePhoneId.value = routeImei
          await nextTick()
          // 打开销售模态框并预填预定信息
          openSaleModalWithPreorder(matchedPhone, {
            preorder_id: routePreorderId,
            customer_id: String(route.query.customer_id || ''),
            customer_name: String(route.query.customer_name || ''),
            customer_phone: String(route.query.customer_phone || ''),
            expected_price: String(route.query.expected_price || ''),
            advance_payment: String(route.query.advance_payment || '')
          })
          // 清理一次性预定交付参数，避免后续刷新继续只请求这一台设备。
          await clearRouteAutoOpenSaleQuery()
        }
      }
      // 处理原有的通过phone_id打开销售的方式
      else {
        await handleRouteAutoOpenSale()
      }
    } else {
      showError(response.message || '加载数据失败')
      listLoadFailed.value = true
      availablePhones.value = []
      setTotal(0)
    }
  } catch (error) {
    if (requestVersion !== availablePhonesRequestVersion) return
    listLoadFailed.value = true
    logger.error('加载手机列表失败:', error)
    if (!silentError) {
      showError('加载数据失败')
    }
    availablePhones.value = []
    setTotal(0)
  } finally {
    if (requestVersion === availablePhonesRequestVersion) {
      loading.value = false
    }
  }
}

// 品牌变化处理
const handleBrandChange = async () => {
  // 清空型号筛选
  filters.model = ''

  // 如果有选择品牌，获取对应的型号列表
  if (filters.brand) {
    await fetchBrandModels(filters.brand)
  } else {
    brandModels.value = []
  }

  // 重新加载数据
  loadAvailablePhones()
}

// 编辑弹窗的品牌变更处理
const onEditBrandChange = async () => {
  // 清空型号选择
  editForm.model = ''
  editForm.brand_id = null
  editForm.model_id = null

  if (editForm.brand) {
    const selectedBrand = brands.value.find(brand => (
      String(brand.name).trim().toLocaleLowerCase() === String(editForm.brand).trim().toLocaleLowerCase()
    ))
    editForm.brand_id = selectedBrand?.id ?? null
    await fetchEditBrandModels(editForm.brand)
  } else {
    editBrandModels.value = []
  }
}


// 计算利润
const calculateProfit = () => {
  // 利润会通过计算属性自动计算
  // 如果当前是国补刷卡模式，自动更新备注
  if (saleForm.payment_method === 'subsidy_card' || saleForm.payment_channel === 'subsidy_card') {
    calculateSubsidyRemarks()
  }
}


// 防抖包装的提交函数
const { debouncedFn: debouncedSubmitSale } = useDebounce(handleSale, 500)
const { debouncedFn: debouncedSubmitBatchSale } = useDebounce(submitBatchSale, 500)

// 编辑手机信息
const editPhone = async (phone: Phone) => {

  // 权限检查：验证用户是否有编辑权限
  if (!canEdit.value) {
    showError('您没有编辑权限')
    return
  }

  // 列表接口可能来自旧缓存或旧后端版本，打开编辑时重新读取详情以取得规范 ID 字段。
  let editRecord = phone
  try {
    const detailResponse = await api.get(`/phones/${phone.id}`, {
      showError: false,
      useCache: false
    })
    if (detailResponse.success) {
      const detail = extractResponseData<Partial<Phone>>(detailResponse)
      if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
        editRecord = { ...phone, ...detail }
      }
    }
  } catch (error) {
    logger.warn('读取手机详情失败，使用列表数据打开编辑:', error)
  }

  // 所有设备统一使用弹窗编辑
  selectedPhoneForEdit.value = editRecord
  showEditModal.value = true
}

// 提交编辑
const submitEdit = async () => {
  if (submitting.value) return
  const selectedPhone = selectedPhoneForEdit.value
  if (!selectedPhone) {
    showError('请选择要编辑的设备')
    return
  }
  submitting.value = true
  try {
    if (canEditSaleField('serial_number') && editForm.serial_number && !isDeviceSerial(editForm.serial_number)) {
      showError('序列号须为4-50位字母、数字、斜杠或连字符')
      return
    }
    if (canEditSaleField('imei') && !(isDeviceIMEI(editForm.imei) || (editForm.imei === editForm.serial_number && isDeviceSerial(editForm.imei)))) {
      showError('IMEI须为15位数字，或与合法序列号相同')
      return
    }

    let referenceIds
    try {
      referenceIds = await resolvePhoneReferenceIds({
        brand_id: editForm.brand_id,
        model_id: editForm.model_id,
        color_id: editForm.color_id,
        memory_id: editForm.memory_id,
        brand: editForm.brand,
        model: editForm.model,
        color: editForm.color,
        memory: editForm.memory
      }, selectedPhone)
    } catch (referenceError) {
      showError(referenceError instanceof Error ? referenceError.message : '品牌、型号、颜色和内存必须选择有效数据')
      return
    }

    // 构建更新数据，包含所有可编辑字段（不包括销售价格）
    const updateData: Record<string, unknown> = {
      ...toCanonicalPhoneUpdatePayload({
        ...referenceIds,
        serial_number: editForm.serial_number,
        imei: editForm.imei,
        purchase_cost: editForm.purchase_cost,
        sale_price: editForm.sale_price,
        supplier_id: editForm.supplier_id,
        store_id: editForm.store_id,
        condition: editForm.condition,
        status: editForm.status,
        inventory_time: editForm.inventory_time,
        remarks: editForm.remarks
      })
    }

    // 移除空值（但保留必要的字段）
    Object.keys(updateData).forEach(key => {
      if (updateData[key] === null || updateData[key] === '' || updateData[key] === undefined) {
        delete updateData[key]
      }
    })


    // 发送更新请求
    const response = await api.put(`/phones/${selectedPhone.id}`, updateData, { showError: false })

    if (response.success) {
      showSuccess('更新成功')
      showEditModal.value = false
      await loadAvailablePhones(true) // 编辑后绕过缓存，读取最新型号和规格
    } else {
      showError(response.message || '更新失败')
    }
  } catch (error) {
    logger.error('更新失败:', error)
    // 统一 API 会将非 2xx 响应以 AxiosError 抛出，优先展示后端的可读校验原因。
    const errorRecord = error as {
      response?: { data?: { message?: unknown } }
      message?: unknown
    }
    const backendMessage = errorRecord.response?.data?.message
    showError(typeof backendMessage === 'string' && backendMessage.trim()
      ? backendMessage
      : '更新失败，请重试')
  } finally {
    submitting.value = false
  }
}

// 关闭编辑弹窗
const closeEditModal = () => {
  showEditModal.value = false
  selectedPhoneForEdit.value = null
  // 清空编辑弹窗的品牌型号数据
  editBrandModels.value = []
  // 重置表单数据
  Object.assign(editForm, {
    brand_id: null,
    model_id: null,
    color_id: null,
    memory_id: null,
    brand: '',
    model: '',
    color: '',
    memory: '',
    serial_number: '',
    imei: '',
    purchase_cost: null,
    supplier_id: null,
    store_id: null,
    operator_id: '',
    operator_name: '',
    condition: '',
    status: '',
    inventory_time: null,
    remarks: ''
  })
}

// IMEI输入验证 - 根据模式决定格式化规则
const handleImeiInput = (value: string) => {
  editForm.imei = normalizeDeviceIMEI(value, editIsNoIMEIMode.value)
}

// 切换编辑模式的无IMEI状态
const toggleEditNoIMEIMode = () => {
  editIsNoIMEIMode.value = !editIsNoIMEIMode.value

  if (editIsNoIMEIMode.value) {
    // 启用无IMEI模式：如果有序列号，自动填充IMEI
    if (editForm.serial_number) {
      editForm.imei = editForm.serial_number
    }
    showSuccess('已启用无IMEI模式，IMEI将支持字母+数字')
  } else {
    // 切换回标准模式：清空IMEI，重新输入15位纯数字
    editForm.imei = ''
    showInfo('已切换回标准IMEI模式，需要输入15位纯数字')
  }
}

// 仅转换约定大小写；保留非法原文供提交校验。
const handleSerialNumberInput = (value: string) => {
  editForm.serial_number = normalizeDeviceSerial(value)
}

// 支付方式变化处理
const handlePaymentMethodChange = () => {
  // 如果选择了国补刷卡，检查金额是否超过6000
  if (saleForm.payment_method === 'subsidy_card') {
    const salePrice = parseFloat(saleForm.sale_price) || 0
    if (salePrice > 6000) {
      showError('销售金额超过6000元，无法使用国补刷卡，请重新选择支付方式')
      saleForm.payment_method = ''
      saleForm.payment_channel = ''
      if (saleForm.remarks.startsWith('刷卡实际支付')) {
        saleForm.remarks = ''
      }
      return
    }
    saleForm.payment_channel = 'subsidy_card'
    // 立即计算备注
    calculateSubsidyRemarks()
  } else {
    // 切换到普通支付方式时，只清理系统自动生成的国补备注，保留入库备注或用户手写备注。
    saleForm.payment_channel = ''
    if (saleForm.remarks.startsWith('刷卡实际支付')) {
      saleForm.remarks = ''
    }
  }
}

// 支付渠道变化处理（保留，以防手动选择时使用）
const handlePaymentChannelChange = () => {
  // 如果选择了国补刷卡，自动计算并填写备注
  if (saleForm.payment_channel === 'subsidy_card') {
    calculateSubsidyRemarks()
  }
}

// 计算国补备注
const calculateSubsidyRemarks = () => {
  const salePrice = parseFloat(saleForm.sale_price) || 0
  if (salePrice <= 0) return

  // 只有6000元以内才能参加国补
  if (salePrice > 6000) {
    // 清空国补刷卡选择
    if (saleForm.payment_method === 'subsidy_card') {
      showError('销售金额超过6000元，无法使用国补刷卡，请重新选择支付方式')
      saleForm.payment_method = ''
      saleForm.payment_channel = ''
    }
    // 只有原备注是国补备注时才清空
    if (saleForm.remarks && saleForm.remarks.startsWith('刷卡实际支付')) {
      saleForm.remarks = ''
    }
    return
  }

  // 计算优惠金额：15%，最高优惠500元
  const discount = Math.min(salePrice * 0.15, 500)
  // 保留两位小数
  const roundedDiscount = Math.round(discount * 100) / 100
  // 计算实际支付金额
  const actualPayment = Math.round((salePrice - roundedDiscount) * 100) / 100

  // 设置备注：只有当备注为空时才自动填充国补信息
  // 如果备注已有数据，则不替换（保留原备注）
  if (!saleForm.remarks || saleForm.remarks.trim() === '') {
    saleForm.remarks = `刷卡实际支付${actualPayment}元`
  }
}

// 监听视图模式变化，切换到库存表模式时加载数据
watch(viewMode, async (newMode) => {
  if (newMode === 'summary') {
    await loadInventorySummary()
  }
})

// 清空批量选择后关闭批量销售弹窗，避免弹窗停留在无设备状态。
watch(
  () => selectedPhones.value.length,
  count => {
    if (count === 0) {
      showBatchSaleModal.value = false
    }
  }
)

// 监听筛选条件变化，在库存表模式下重新加载数据（使用防抖优化）
watch(
  () => [filters.supplier_id, filters.store_id, filters.brand, filters.model, filters.color, filters.memory, filters.is_new, filters.start_date, filters.end_date, filters.search],
  () => {
    // 使用防抖，避免频繁API调用
    debounceLoadInventorySummary()
  }
)

// 监听编辑弹窗打开，填充表单数据
watch(showEditModal, async (newVal) => {
  if (newVal && selectedPhoneForEdit.value) {
    const phone = selectedPhoneForEdit.value

    const operatorName = phone.inventory_operator_name || ''

    // 填充表单数据
    Object.assign(editForm, {
      brand_id: phone.brand_id ?? null,
      model_id: phone.model_id ?? null,
      color_id: phone.color_id ?? null,
      memory_id: phone.memory_id ?? null,
      brand: phone.brand || '',
      model: phone.model || '',
      color: phone.color || '',
      memory: phone.memory || '',
      serial_number: phone.serial_number || '',
      imei: phone.imei || '',
      purchase_cost: phone.purchase_cost === null || phone.purchase_cost === undefined ? null : Number(phone.purchase_cost),
      sale_price: phone.sale_price === null || phone.sale_price === undefined ? null : Number(phone.sale_price),
      supplier_id: phone.supplier_id || null,
      store_id: phone.store_id || null,
      operator_id: phone.inventory_operator_id === null || phone.inventory_operator_id === undefined ? '' : String(phone.inventory_operator_id),
      operator_name: operatorName,
      condition: phone.condition === 'new' || phone.condition === '全新' || Number(phone.is_new) === 1
        ? 'new'
        : 'used',
      status: phone.status || '',
      inventory_time: TimeUtil.toDateInputValue(phone.inventory_time),
      remarks: phone.remarks || ''
    })

    // 检测是否为无IMEI模式
    editIsNoIMEIMode.value = detectEditNoIMEIMode(editForm.imei, editForm.serial_number)

    // 如果选择了品牌，加载对应的型号列表
    if (editForm.brand) {
      await fetchEditBrandModels(editForm.brand)
    }
  }
})

// 删除手机记录
const deletePhone = async (phone: Phone) => {
  // 权限检查：验证用户是否有删除权限
  if (!canDelete.value) {
    showError('您没有删除权限')
    return
  }

  try {
    await confirmAction(
      getPhoneRemovalMessage(`${phone.brand} ${phone.model}（IMEI：${phone.imei || '无'}）`),
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning',
        customClass: 'message-box-unified'
      }
    )
  } catch {
    return
  }

  try {
    const response = await api.delete(`/phones/${phone.id}`, { showError: false })

    if (response.success) {
      showSuccess('删除成功')
      await loadAvailablePhones()
    } else {
      showError(response.message || '删除失败')
    }
  } catch (error) {
    logger.error('删除失败:', error)
    showError(getRequestErrorMessage(error, '删除失败'))
  }
}

// 重置筛选
const resetFilters = async () => {
  Object.assign(filters, {
    supplier_id: '',
    brand: '',
    model: '',
    color: '',
    memory: '',
    store_id: '',
    operator_id: '',
    is_new: '',
    date_range: '',
    start_date: '',
    end_date: '',
    search: ''
  })
  await clearRouteAutoOpenSaleQuery()
  await loadAvailablePhones()
}

// 刷新数据 - 使用统一的 composable
const handleRefresh = async () => {
  await clearRouteAutoOpenSaleQuery()
  await refresh(async () => {
    await Promise.all([
      loadAvailablePhones(true, true, true),
      loadStores(),
      loadOperators(),
      loadSuppliers(),
      loadBrands(),
      loadModels(),
      loadColors(),
      loadMemories()
    ])
    setDefaultOperator()
  })
  showSuccess('数据刷新成功', { duration: 2000 })
}

// 新的统一分页变化处理方法
const handlePaginationChange = (page: number, pageSize: number) => {
  goToPage(page)
  setPageSize(pageSize)
  loadAvailablePhones()
}

// 页面挂载
onMounted(async () => {
  window.addEventListener('tf2025:permissions:updated', handleSalesPermissionsUpdated)
  window.addEventListener('resize', syncSalesViewMode, { passive: true })

  // 检测是否为移动设备并调整显示模式
  syncSalesViewMode()

  try {
    // 使用统一的权限预加载系统
    await preloadPermissions()
  } catch (error) {
    logger.error('❌ 权限数据预加载失败:', error)
    showError('权限加载失败，请刷新页面重试')
  }

  // 权限检查：验证用户是否有销售页面访问权限
  if (!canView.value) {
    loading.value = false
    showError('您没有访问此页面的权限')
    return
  }

  // 开发环境：等待认证状态完全初始化，避免并发API调用导致的401重定向
  if (import.meta.env.DEV) {
    await new Promise(resolve => setTimeout(resolve, 300))
  }

  // 初始化统一字段权限（用户→角色→字段权限）
  await initFieldPermissions()

  // 先恢复本地筛选，避免首屏加载后又因恢复筛选再打一轮请求
  loadFiltersFromStorage()

  // 首屏需要展示内容区加载，避免只看到全局加载而表格区域无反馈。
  const initialPhoneLoad = loadAvailablePhones(false, true, true)

  // 在后台延后加载基础数据，避免首屏和商品列表抢占请求
  initialPhoneLoad.finally(() => {
    if (getRouteAutoOpenSalePhoneId()) {
      window.setTimeout(() => {
        void handleRouteAutoOpenSale()
      }, 100)
    }

    salesBaseDataWarmupTimer = setTimeout(() => {
      Promise.all([
        loadStores(),
        loadOperators(),
        loadSuppliers(),
        loadBrands(),
        loadModels(),
        loadColors(),
        loadMemories()
      ]).then(() => {
        setDefaultOperator()
      }).catch(error => {
        logger.error('❌ 基础数据加载失败:', error)
      })
    }, 800)
  })

  // 添加全局键盘事件监听器
  document.addEventListener('keydown', handleGlobalKeydown)
})

watch(
  () => [route.query.sale_phone_id, route.query.auto_open_sale, route.query.imei, route.query.preorder_id],
  ([phoneId, autoOpen, imei, preorderId]) => {
    // 处理从预定页面跳转过来的交付请求（通过IMEI查找）
    if (String(imei || '').trim() && String(preorderId || '').trim()) {
      handledRouteSalePhoneId.value = ''
      pagination.page = 1
      loadAvailablePhones(false, true, false)
    }
    // 处理原有的通过phone_id打开销售的方式
    else if (String(autoOpen || '') === '1' && String(phoneId || '').trim()) {
      handledRouteSalePhoneId.value = ''
      pagination.page = 1
      loadAvailablePhones(false, true, false)
    }
  }
)

// 页面卸载时清理事件监听器和定时器
onUnmounted(() => {
  document.removeEventListener('keydown', handleGlobalKeydown)
  window.removeEventListener('resize', syncSalesViewMode)
  window.removeEventListener('tf2025:permissions:updated', handleSalesPermissionsUpdated)
  // 清理防抖定时器
  disposeSalesCustomers()
  disposeInventorySummary()
  if (salesBaseDataWarmupTimer) clearTimeout(salesBaseDataWarmupTimer)
})
usePageShortcuts('/sales', {
  'phone-sale-single': { open: () => { batchMode.value = false }, allowed: () => canSell.value },
  'phone-sale-batch': { open: () => { batchMode.value = true }, allowed: () => canSell.value }
})
</script>

<style scoped lang="scss" src="./styles/sales-view-base.scss"></style>
