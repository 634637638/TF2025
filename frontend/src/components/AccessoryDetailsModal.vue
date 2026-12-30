<template>
  <MobileDialog
    :model-value="true"
    title="配件详情"
    width="920px"
    dialog-class="accessory-details-dialog"
    :show-default-footer="false"
    @update:model-value="handleDialogVisibility"
  >
    <div
      v-if="accessory"
      class="modal-body"
    >
      <div class="details-container">
        <!-- 基本信息 -->
        <div
          v-if="showBasicSection"
          class="detail-section"
        >
          <h3>基本信息</h3>
          <div class="detail-grid tf-detail-grid">
            <div
              v-if="canViewAccessoryField('name')"
              class="detail-item"
            >
              <label>配件名称：</label>
              <span>{{ accessory.name || '-' }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('category')"
              class="detail-item"
            >
              <label>商品类型：</label>
              <span>{{ accessory.category || '-' }}</span>
            </div>
            <!-- 品牌型号一行显示 -->
            <div
              v-if="canViewAccessoryField('brand_name')"
              class="detail-item"
            >
              <label>配件品牌：</label>
              <span>{{ accessory.brand_name || '-' }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('model_name')"
              class="detail-item"
            >
              <label>适配型号：</label>
              <span>{{ accessory.compatible_model_names || [accessory.model_brand_name, accessory.model_name].filter(Boolean).join(' ') || '通用' }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('product_model')"
              class="detail-item"
            >
              <label>配件型号：</label><span>{{ accessory.product_model || '-' }}</span>
            </div>
            <!-- 颜色内存一行显示（配件用单位和颜色） -->
            <div
              v-if="canViewAccessoryField('color_name')"
              class="detail-item"
            >
              <label>颜色：</label>
              <span>{{ isColorTemplate ? accessory.color_variants?.map(variant => variant.color_name || '-').join('、') : accessory.color_name || '-' }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('barcode')"
              class="detail-item"
            >
              <label>条形码：</label>
              <span>{{ isColorTemplate ? accessory.color_variants?.map(variant => `${canViewAccessoryField('color_name') ? `${variant.color_name || '-'}：` : ''}${variant.barcode || '未填写'}`).join('；') : accessory.barcode || '-' }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('unit')"
              class="detail-item"
            >
              <label>单位：</label>
              <span>{{ accessory.unit || '-' }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('supplier_name')"
              class="detail-item"
            >
              <label>档案供应商：</label>
              <span>{{ accessory.supplier_name || '-' }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('status')"
              class="detail-item"
            >
              <label>状态：</label>
              <span :class="['status-badge', accessory.status]">
                {{ getStatusText(accessory.status) }}
              </span>
            </div>
          </div>
        </div>

        <!-- 价格信息 -->
        <div
          v-if="showPriceSection"
          class="detail-section"
        >
          <h3>价格信息</h3>
          <div class="detail-grid tf-detail-grid">
            <div
              v-if="canViewAccessoryField('purchase_cost')"
              class="detail-item"
            >
              <label>采购价格：</label>
              <span class="price">¥{{ formatAmount(accessory.purchase_cost) }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('sale_price')"
              class="detail-item"
            >
              <label>零售价：</label>
              <span class="price">¥{{ formatAmount(accessory.sale_price) }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('profit')"
              class="detail-item"
            >
              <label>毛利：</label>
              <span class="profit-rate">¥{{ accessory.profit === null || accessory.profit === undefined ? '-' : formatAmount(accessory.profit) }}</span>
            </div>
          </div>
        </div>

        <!-- 库存信息 -->
        <div
          v-if="showStockSection && !isColorTemplate"
          class="detail-section"
        >
          <h3>{{ stockStoreName ? `库存信息（${stockStoreName}）` : '库存信息' }}</h3>
          <div class="detail-grid tf-detail-grid">
            <div
              v-if="canViewAccessoryField('total_stock')"
              class="detail-item"
            >
              <label>当前库存：</label>
              <span :class="['stock-status', canViewAccessoryField('min_stock') && canViewAccessoryField('stock_status') ? getStockStatusClass() : '']">
                {{ accessory.total_stock || 0 }}<template v-if="canViewAccessoryField('unit')"> {{ accessory.unit || '' }}</template>
              </span>
            </div>
            <div
              v-if="canViewAccessoryField('min_stock')"
              class="detail-item"
            >
              <label>最小库存警告：</label>
              <span>{{ accessory.min_stock || 0 }}<template v-if="canViewAccessoryField('unit')"> {{ accessory.unit || '' }}</template></span>
            </div>
            <div
              v-if="canViewAccessoryField('remaining_stock')"
              class="detail-item"
            >
              <label>库存状态：</label>
              <span>{{ accessory.remaining_stock ?? '-' }}</span>
            </div>
          </div>
        </div>

        <div
          v-if="isColorTemplate && canViewAccessoryField('color_name')"
          class="detail-section tf-dialog-form"
        >
          <h3>按颜色查看库存</h3>
          <el-select
            v-model="selectedColorId"
            aria-label="查看库存的颜色"
            placeholder="请选择颜色"
          >
            <el-option
              v-for="variant in accessory.color_variants"
              :key="variant.accessory_id"
              :label="variant.color_name || '未命名颜色'"
              :value="variant.accessory_id"
            />
          </el-select>
        </div>
        <template v-if="inventoryAccessoryId">
          <p v-if="stockStoreName">
            以下明细包含所有授权门店。
          </p>
          <AccessoryTransferHistory
            :key="`transfers-${inventoryAccessoryId}`"
            :accessory-id="inventoryAccessoryId"
          />
          <AccessoryBatchStock
            :key="`batches-${inventoryAccessoryId}`"
            :accessory-id="inventoryAccessoryId"
            :accessory-name="accessory.name"
            @success="handleInventoryAdjusted"
          />
          <AccessoryStockLocations
            v-if="canViewAccessoryField('distribution')"
            :key="`locations-${inventoryAccessoryId}`"
            :accessory-id="inventoryAccessoryId"
            :refresh-key="stockRefreshKey"
          />
          <AccessorySerialPanel
            v-if="canViewAccessoryField('serial_number')"
            :key="`serials-${inventoryAccessoryId}`"
            :accessory-id="inventoryAccessoryId"
          />
        </template>

        <!-- 描述和备注 -->
        <div
          v-if="showOtherSection"
          class="detail-section"
        >
          <h3>其他信息</h3>
          <div class="detail-grid full-width tf-detail-grid">
            <div
              v-if="canViewAccessoryField('description') && accessory.description"
              class="detail-item tf-detail-field--wide"
            >
              <label>描述：</label>
              <p class="description">
                {{ accessory.description }}
              </p>
            </div>
            <div
              v-if="canViewAccessoryField('remarks') && accessory.remarks"
              class="detail-item tf-detail-field--wide"
            >
              <label>备注：</label>
              <p class="remarks">
                {{ accessory.remarks }}
              </p>
            </div>
            <div
              v-if="canViewAccessoryField('created_at')"
              class="detail-item"
            >
              <label>创建时间：</label>
              <span>{{ formatDateTime(accessory.created_at ?? null) }}</span>
            </div>
            <div
              v-if="canViewAccessoryField('updated_at')"
              class="detail-item"
            >
              <label>更新时间：</label>
              <span>{{ formatDateTime(accessory.updated_at ?? null) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-else
      class="modal-body"
    >
      <DataEmptyState
        state="filtered"
        size="compact"
        description="未找到配件信息"
      />
    </div>

    <template
      v-if="hasActions && accessory && $slots.actions"
      #footer
    >
      <div class="tf-dialog-actions modal-footer">
        <slot name="actions" />
      </div>
    </template>
  </MobileDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue'
import MobileDialog from '@/components/MobileDialog.vue'
import AccessorySerialPanel from '@/components/AccessorySerialPanel.vue'
import AccessoryStockLocations from '@/components/AccessoryStockLocations.vue'
import AccessoryTransferHistory from '@/components/AccessoryTransferHistory.vue'
import AccessoryBatchStock from '@/components/AccessoryBatchStock.vue'
import { canViewAccessoryField, type AccessoryFieldName } from './accessory-field-permissions'
import { formatDateTime as formatGlobalDateTime, formatAmount } from '@/utils/format'
import { TIME_FORMATS } from '@/utils/time'

import type { AccessoryRecord } from '@/types/accessory'

interface AccessoryOptionItem {
  id: number | string
  name: string
}

// Props
const props = defineProps({
  stockStoreName: {
    type: String,
    default: ''
  },
  accessory: {
    type: Object as PropType<AccessoryRecord | null>,
    default: null
  },
  categories: {
    type: Array as PropType<AccessoryOptionItem[]>,
    default: (): AccessoryOptionItem[] => []
  },
  brands: {
    type: Array as PropType<AccessoryOptionItem[]>,
    default: (): AccessoryOptionItem[] => []
  },
  hasActions: {
    type: Boolean,
    default: false
  }
})

// Emits
const emit = defineEmits(['close', 'success'])
const isColorTemplate = computed(() => Boolean(props.accessory?.color_variants?.length && props.accessory.color_template_id === props.accessory.id))
const selectedColorId = ref<number>()
watch(() => [props.accessory?.id, canViewAccessoryField('color_name')], () => { selectedColorId.value = undefined })
const inventoryAccessoryId = computed(() => isColorTemplate.value
  ? (canViewAccessoryField('color_name') && props.accessory?.color_variants?.some(variant => variant.accessory_id === selectedColorId.value) ? selectedColorId.value : undefined) : props.accessory?.id)
const stockRefreshKey = ref(0)
const handleInventoryAdjusted = () => {
  stockRefreshKey.value++
  emit('success')
}
const hasAnyField = (fields: AccessoryFieldName[]) => fields.some(canViewAccessoryField)
const showBasicSection = computed(() => hasAnyField(['name','barcode','category','brand_name','model_name','color_name','unit','supplier_name','status','product_model']))
const showPriceSection = computed(() => hasAnyField(['purchase_cost','sale_price','profit']))
const showStockSection = computed(() => hasAnyField(['total_stock','min_stock','remaining_stock']))
const showOtherSection = computed(() => hasAnyField(['description','remarks','created_at','updated_at']))

// 获取状态文本
const getStatusText = (status: string | number | boolean | undefined) => {
  const statusMap: Record<string, string> = {
    active: '正常',
    inactive: '停用'
  }
  return statusMap[String(status)] || String(status ?? '-')
}

const toNumber = (value: string | number | undefined) => {
  const parsedValue = Number(value)
  return Number.isFinite(parsedValue) ? parsedValue : 0
}

// 获取库存状态类
const getStockStatusClass = () => {
  if (!props.accessory) return ''

  const currentStock = toNumber(props.accessory.total_stock)
  const minStock = toNumber(props.accessory.min_stock)

  if (currentStock === 0) return 'out-of-stock'
  if (currentStock <= minStock) return 'low-stock'
  return 'normal-stock'
}

// 格式化日期时间
const formatDateTime = (dateTime: string | null) => formatGlobalDateTime(dateTime, TIME_FORMATS.DATETIME_MINUTE)

// 关闭模态框
const closeModal = () => {
  emit('close')
}

const handleDialogVisibility = (visible: boolean) => {
  if (!visible) {
    closeModal()
  }
}


</script>

<style scoped>
.modal-body {
  padding: 24px;
}

.details-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.detail-section {
  background: var(--tf-color-surface-muted);
  border-radius: 6px;
  padding: 16px;
}

.detail-section h3 {
  margin: 0 0 12px 0;
  font-size: var(--tf-type-scale-16);
  font-weight: 600;
  color: var(--tf-color-neutral-800);
  border-bottom: 2px solid var(--tf-color-blue-500);
  padding-bottom: 4px;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 12px;
}

.detail-grid.full-width {
  grid-template-columns: 1fr;
}

.detail-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.detail-item label {
  font-weight: 500;
  color: var(--tf-color-neutral-700);
  min-width: 100px;
  flex-shrink: 0;
}

.detail-item span {
  color: var(--tf-color-neutral-800);
}

.detail-item .description,
.detail-item .remarks {
  flex: 1;
  margin: 0;
  color: var(--tf-color-neutral-600);
  line-height: 1.5;
  white-space: pre-wrap;
}

/* 状态样式 */
.status-badge {
  padding: 4px 8px;
  border-radius: 4px;
  font-size: var(--tf-type-scale-12);
  font-weight: 500;
}

.status-badge.active {
  background-color: var(--tf-status-success-bg);
  color: var(--tf-status-success-color);
  border: 1px solid var(--tf-status-success-border);
}

.status-badge.inactive {
  background-color: var(--tf-status-danger-bg);
  color: var(--tf-status-danger-color);
  border: 1px solid var(--tf-status-danger-border);
}

/* 价格样式 */
.price {
  font-weight: 600;
  color: var(--tf-color-emerald-600);
}

/* 利润率样式 */
.profit-rate {
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: var(--tf-type-scale-14);
}

.profit-rate.high-profit {
  background-color: var(--tf-color-emerald-100);
  color: var(--tf-color-emerald-800);
}

.profit-rate.medium-profit {
  background-color: var(--tf-color-amber-100);
  color: var(--tf-color-amber-800);
}

.profit-rate.low-profit {
  background-color: var(--tf-color-red-100);
  color: var(--tf-color-red-800);
}

/* 库存状态样式 */
.stock-status {
  font-weight: 500;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: var(--tf-type-scale-14);
}

.stock-status.normal-stock {
  background-color: var(--tf-color-emerald-100);
  color: var(--tf-color-emerald-800);
}

.stock-status.low-stock {
  background-color: var(--tf-color-amber-100);
  color: var(--tf-color-amber-800);
}

.stock-status.out-of-stock {
  background-color: var(--tf-color-red-100);
  color: var(--tf-color-red-800);
}

/* 响应式设计 */
@media (max-width: 640px) {
  .detail-grid {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .detail-item {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }

  .detail-item label {
    min-width: auto;
  }

  .modal-header,
  .modal-body {
    padding: 16px;
  }

}
</style>
