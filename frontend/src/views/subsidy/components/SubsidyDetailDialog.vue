<template>
  <MobileDialog
    :model-value="modelValue"
    title="国补申请详情"
    dialog-class="subsidy-detail-dialog crud-dialog-md-lg"
    :show-default-footer="false"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <SectionLoading
      v-if="modelValue && detailLoading"
      text="加载详情中..."
    />
    <div
      v-else-if="modelValue && currentDetail"
      class="detail-content"
    >
      <div
        v-if="showCustomerSection"
        class="detail-section customer-info-section"
        :class="{
          'showing-handler': showHandlerInfo && currentDetail.has_different_handler && currentDetail.handler_info,
          'has-handler-info': currentDetail.has_different_handler && currentDetail.handler_info
        }"
        @click="toggleCustomerInfo"
      >
        <h4>
          <span>{{ showHandlerInfo && currentDetail.has_different_handler && currentDetail.handler_info ? '实际办理人信息' : '客户信息' }}</span>
          <span
            v-if="canToggleHandler"
            class="toggle-hint"
          >
            {{ showHandlerInfo ? '点击切换到购买者信息' : '点击切换到办理人信息' }}
          </span>
        </h4>
        <div class="detail-grid tf-detail-grid">
          <div
            v-if="showHandlerInfo ? fieldVisibility.handler_name : fieldVisibility.customer_name"
            class="detail-row"
          >
            <span class="detail-label">姓名:</span>
            <span class="detail-value">
              {{ showHandlerInfo && currentDetail.has_different_handler && currentDetail.handler_info ? currentDetail.handler_info.handler_name : currentDetail.customer_name }}
            </span>
          </div>
          <div
            v-if="showHandlerInfo ? fieldVisibility.handler_phone : fieldVisibility.customer_phone"
            class="detail-row"
          >
            <span class="detail-label">电话:</span>
            <span class="detail-value">
              {{ showHandlerInfo && currentDetail.has_different_handler && currentDetail.handler_info ? currentDetail.handler_info.handler_phone : currentDetail.customer_phone }}
            </span>
          </div>
          <div
            v-if="showHandlerInfo ? fieldVisibility.handler_idcard : fieldVisibility.customer_idcard"
            class="detail-row"
          >
            <span class="detail-label">身份证:</span>
            <span class="detail-value">
              {{
                showHandlerInfo && currentDetail.has_different_handler && currentDetail.handler_info
                  ? (currentDetail.handler_info.handler_idcard || '未填写')
                  : (currentDetail.customer_idcard || '未填写')
              }}
            </span>
          </div>
        </div>
      </div>

      <div
        v-if="showDeviceSection"
        class="detail-section"
      >
        <h4>设备信息</h4>
        <div class="detail-grid tf-detail-grid">
          <div
            v-if="fieldVisibility.brand"
            class="detail-row"
          >
            <span class="detail-label">品牌:</span>
            <span class="detail-value">{{ currentDetail.phone_brand || '-' }}</span>
          </div>
          <div
            v-if="fieldVisibility.model"
            class="detail-row"
          >
            <span class="detail-label">型号:</span>
            <span class="detail-value">{{ currentDetail.phone_model || '-' }}</span>
          </div>
          <div
            v-if="fieldVisibility.color"
            class="detail-row"
          >
            <span class="detail-label">颜色:</span>
            <span class="detail-value">{{ currentDetail.phone_color || '-' }}</span>
          </div>
          <div
            v-if="fieldVisibility.memory"
            class="detail-row"
          >
            <span class="detail-label">内存:</span>
            <span class="detail-value">{{ currentDetail.phone_memory || '-' }}</span>
          </div>
          <div
            v-if="fieldVisibility.imei1"
            class="detail-row"
          >
            <span class="detail-label">IMEI1:</span>
            <span class="detail-value">{{ currentDetail.imei1 }}</span>
          </div>
          <div
            v-if="fieldVisibility.imei2 && currentDetail.imei2"
            class="detail-row"
          >
            <span class="detail-label">IMEI2:</span>
            <span class="detail-value">{{ currentDetail.imei2 }}</span>
          </div>
          <div
            v-if="fieldVisibility.serial_number"
            class="detail-row"
          >
            <span class="detail-label">序列号:</span>
            <span class="detail-value">{{ currentDetail.serial_number }}</span>
          </div>
        </div>
      </div>

      <div
        v-if="showSalesSection"
        class="detail-section highlight compact-summary-section"
      >
        <h4>销补信息</h4>
        <div class="summary-grid">
          <div
            v-if="fieldVisibility.sale_price"
            class="summary-item"
          >
            <span class="summary-label">销售价格</span>
            <span class="summary-value">¥{{ formatAmount(currentDetail.sale_price) }}</span>
          </div>
          <div
            v-if="fieldVisibility.store_name"
            class="summary-item"
          >
            <span class="summary-label">店铺</span>
            <span class="summary-value">{{ currentDetail.store_name || '-' }}</span>
          </div>
          <div
            v-if="fieldVisibility.salesman_name"
            class="summary-item"
          >
            <span class="summary-label">销售员</span>
            <span class="summary-value">{{ currentDetail.salesman_name || '-' }}</span>
          </div>
          <div
            v-if="fieldVisibility.id"
            class="summary-item"
          >
            <span class="summary-label">记录ID</span>
            <span class="summary-value">{{ currentDetail.id }}</span>
          </div>
          <div
            v-if="fieldVisibility.created_at"
            class="summary-item"
          >
            <span class="summary-label">新增时间</span>
            <span class="summary-value">{{ formatDateTime(currentDetail.created_at) }}</span>
          </div>
          <div
            v-if="fieldVisibility.sale_time"
            class="summary-item"
          >
            <span class="summary-label">销售时间</span>
            <span class="summary-value">{{ formatDate(currentDetail.sale_time) }}</span>
          </div>
          <div
            v-if="fieldVisibility.subsidy_rate"
            class="summary-item"
          >
            <span class="summary-label">补贴比例</span>
            <span class="summary-value">{{ currentDetail.subsidy_rate }}%</span>
          </div>
          <div
            v-if="fieldVisibility.subsidy_amount"
            class="summary-item"
          >
            <span class="summary-label">补贴金额</span>
            <span class="summary-value subsidy-highlight">¥{{ formatAmount(currentDetail.subsidy_amount) }}</span>
          </div>
        </div>

        <div
          v-if="fieldVisibility.apply_time || fieldVisibility.arrival_time"
          class="status-overview"
        >
          <div
            v-if="fieldVisibility.apply_time"
            class="status-chip submit"
          >
            <span class="chip-label">{{ currentDetail.apply_time ? '提交时间' : '审批状态' }}</span>
            <span class="chip-value">{{ currentDetail.apply_time ? formatDate(currentDetail.apply_time) : '未审批' }}</span>
          </div>
          <div
            v-if="fieldVisibility.arrival_time"
            class="status-chip arrival"
          >
            <span class="chip-label">{{ currentDetail.arrival_time ? '到账时间' : '到账状态' }}</span>
            <span class="chip-value">{{ currentDetail.arrival_time ? formatDate(currentDetail.arrival_time) : '未到账' }}</span>
          </div>
        </div>
      </div>

      <div
        v-if="fieldVisibility.subsidy_photos && currentDetail.subsidy_photos?.length"
        class="detail-section"
      >
        <h4>国补照片</h4>
        <div
          class="detail-photos"
          :class="`detail-photos--${photoGridColumns}col`"
        >
          <div
            v-for="(photo, index) in currentDetail.subsidy_photos"
            :key="`${currentDetail.id}-photo-${index}`"
            class="detail-photo-item"
          >
            <el-button
              native-type="button"
              class="tf-button--content tf-button--media-tile tf-button--media-tile-cover"
              :aria-label="`查看国补照片 ${index + 1}`"
              @click="openPhotoPreview(index)"
            >
              <img
                :src="resolvePhotoUrl(photo)"
                alt="国补照片"
                class="detail-photo-image"
              >
            </el-button>
          </div>
        </div>
      </div>

      <div
        v-if="fieldVisibility.remarks && currentDetail.remarks"
        class="detail-section"
      >
        <h4>备注</h4>
        <p class="detail-remarks">
          {{ currentDetail.remarks }}
        </p>
      </div>
    </div>
    <template
      v-if="$slots.actions"
      #footer
    >
      <div class="tf-dialog-actions">
        <slot name="actions" />
      </div>
    </template>
  </MobileDialog>
  <MediaPreviewViewer
    v-model="photoPreviewVisible"
    :items="photoPreviewItems"
    :initial-index="photoPreviewIndex"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MobileDialog from '@/components/MobileDialog.vue'
import SectionLoading from '@/components/SectionLoading.vue'
import { formatAmount, formatImageUrl, formatDate, formatDateTime } from '@/utils/format'
import { unifiedApi } from '@/utils/unified-api'
import { normalizeIdCard, normalizePersonName, normalizePhoneDigits } from '@/utils/security'
import { logger } from '@/utils/logger'

import type { NationalSubsidyHandlerInfo, NationalSubsidyRecord } from '@/types'
import { useNotification } from '@/composables/useNotification'
const globalNotifications = useNotification()


const DETAIL_CACHE_TTL_MS = 90 * 1000
const detailCache = new Map<string | number, { timestamp: number, data: NationalSubsidyRecord }>()

const props = defineProps<{
  modelValue: boolean
  item: NationalSubsidyRecord | null
  fieldVisibility: Record<string, boolean>
}>()

const emit = defineEmits<{
  'update:modelValue': [boolean]
}>()

const currentDetail = ref<NationalSubsidyRecord | null>(null)
const detailLoading = ref(false)
const showHandlerInfo = ref(false)
let detailRequestSeq = 0

const fieldVisibility = computed(() => props.fieldVisibility)
const canToggleHandler = computed(() => Boolean(
  currentDetail.value?.has_different_handler &&
  currentDetail.value?.handler_info &&
      fieldVisibility.value.has_different_handler &&
      (fieldVisibility.value.handler_name || fieldVisibility.value.handler_phone || fieldVisibility.value.handler_idcard)
))
const showCustomerSection = computed(() => Boolean(
  fieldVisibility.value.customer_name ||
  fieldVisibility.value.customer_phone ||
  fieldVisibility.value.customer_idcard ||
  canToggleHandler.value
))
const showDeviceSection = computed(() => [
  'brand', 'model', 'color', 'memory', 'imei1', 'imei2', 'serial_number'
].some(field => fieldVisibility.value[field]))
const showSalesSection = computed(() => [
  'sale_price', 'store_name', 'salesman_name', 'sale_time', 'subsidy_rate',
  'subsidy_amount', 'apply_time', 'arrival_time', 'created_at', 'id'
].some(field => fieldVisibility.value[field]))
const photoGridColumns = computed(() => {
  const photoCount = currentDetail.value?.subsidy_photos?.length ?? 0
  return photoCount === 4 ? 2 : Math.min(photoCount, 3)
})

const pruneExpiredDetailCache = (now = Date.now()) => {
  for (const [key, entry] of detailCache.entries()) {
    if (now - entry.timestamp > DETAIL_CACHE_TTL_MS) {
      detailCache.delete(key)
    }
  }
}

const getCachedDetail = (id: string | number | undefined) => {
  if (id === undefined || id === null) return null

  pruneExpiredDetailCache()
  const cacheEntry = detailCache.get(id)
  return cacheEntry ? cacheEntry.data : null
}

const setCachedDetail = (id: string | number | undefined, data: NationalSubsidyRecord | null) => {
  if (id === undefined || id === null) return
  if (!data) return
  detailCache.set(id, {
    timestamp: Date.now(),
    data
  })
}

const normalizeHandlerInfo = (handler_info?: NationalSubsidyHandlerInfo | null): NationalSubsidyHandlerInfo | null => {
  if (!handler_info || typeof handler_info !== 'object') return null

  return {
    ...handler_info,
    handler_name: normalizePersonName(handler_info.handler_name || '', 20),
    handler_phone: normalizePhoneDigits(handler_info.handler_phone || ''),
    handler_idcard: normalizeIdCard(handler_info.handler_idcard || '')
  }
}

const normalizeSubsidyRecord = (item?: NationalSubsidyRecord | null): NationalSubsidyRecord | null => {
  if (!item || typeof item !== 'object') return item ?? null

  return {
    ...item,
    customer_name: normalizePersonName(item.customer_name || '', 20),
    customer_phone: normalizePhoneDigits(item.customer_phone || ''),
    customer_idcard: normalizeIdCard(item.customer_idcard || ''),
    handler_info: normalizeHandlerInfo(item.handler_info)
  }
}

const toggleCustomerInfo = () => {
  if (canToggleHandler.value) {
    showHandlerInfo.value = !showHandlerInfo.value
  }
}

const resolvePhotoUrl = (photo?: string) => formatImageUrl(photo || '')
const photoPreviewVisible = ref(false)
const photoPreviewIndex = ref(0)
const photoPreviewItems = computed(() => {
  if (!props.modelValue || !fieldVisibility.value.subsidy_photos) return []
  return (currentDetail.value?.subsidy_photos ?? []).map((url, index) => ({
    url,
    label: `国补照片 ${index + 1}`
  }))
})
const openPhotoPreview = (index: number) => {
  photoPreviewIndex.value = index
  photoPreviewVisible.value = true
}

const loadDetail = async (item: NationalSubsidyRecord) => {
  const requestSeq = ++detailRequestSeq
  detailLoading.value = true
  currentDetail.value = normalizeSubsidyRecord(item)
  showHandlerInfo.value = false

  const cachedDetail = getCachedDetail(item?.id)
  if (cachedDetail) {
    currentDetail.value = normalizeSubsidyRecord(cachedDetail)
  }

  try {
    // 弹窗使用自己的区块 Loading，避免详情请求同时触发全屏 Loading。
    const response = await unifiedApi.get<NationalSubsidyRecord>(`/subsidy/${item.id}`, { showLoading: false })
    if (requestSeq !== detailRequestSeq) return

    if (response.success) {
      const normalizedDetail = normalizeSubsidyRecord(response.data)
      setCachedDetail(item.id, normalizedDetail)
      currentDetail.value = normalizedDetail
    } else {
      globalNotifications.warning('获取详细信息失败，显示基本数据')
    }
  } catch (error: unknown) {
    if (requestSeq !== detailRequestSeq) return
    logger.error('获取详情失败:', error)
    globalNotifications.warning('获取详细信息失败，显示基本数据')
  } finally {
    if (requestSeq === detailRequestSeq) {
      detailLoading.value = false
    }
  }
}

watch(
  () => [props.modelValue, props.item] as const,
  async ([visible, item]) => {
    if (!visible || !item) {
      if (!visible) {
        currentDetail.value = null
        showHandlerInfo.value = false
      }
      return
    }

    await loadDetail(item)
  },
  { immediate: true }
)
</script>

<style scoped lang="scss">
.detail-content {
  display: flex;
  flex-direction: column;
  gap: var(--tf-space-4);
}

.detail-section {
  background: var(--tf-color-surface-muted);
  border: 1px solid var(--tf-color-border-muted);
  border-radius: var(--tf-radius-panel);
  padding: var(--tf-space-4);

  h4 {
    display: flex;
    justify-content: space-between;
    gap: var(--tf-space-3);
    margin: 0 0 var(--tf-space-3);
    font-size: var(--tf-type-scale-15);
    color: var(--tf-color-heading);
  }

  &.highlight {
    background: linear-gradient(135deg, var(--tf-color-green-50) 0%, var(--tf-color-cyan-50) 100%);
  }
}

.compact-summary-section {
  padding: var(--tf-space-4);
}

.customer-info-section {
  cursor: pointer;
}

.toggle-hint {
  font-size: var(--tf-type-scale-12);
  color: var(--tf-color-muted);
  font-weight: 400;
}

.detail-grid,
.summary-grid,
.status-overview {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--tf-space-3);
}

.detail-row {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: var(--tf-space-1);
  padding: var(--tf-space-2) 0;
  border-bottom: 1px solid var(--tf-color-border-muted);
}

.detail-label {
  color: var(--tf-color-muted);
  font-size: var(--tf-font-label);
}

.detail-value {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--tf-color-heading);
  font-weight: 500;
}

.detail-remarks {
  margin: 0;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.detail-photos {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.detail-photo-item {
  position: relative;
  width: 88px;
  height: 88px;
  overflow: hidden;
  border-radius: 10px;
  border: 1px solid var(--tf-color-border-subtle);
  background: var(--color-bg-white);
}

.detail-photo-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.subsidy-highlight {
  color: var(--tf-color-green-600);
}

.summary-item {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: var(--tf-space-1);
  padding: var(--tf-space-3);
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.95);
  border-radius: 10px;
}

.summary-label {
  font-size: var(--tf-type-scale-12);
  color: var(--tf-color-neutral-500);
}

.summary-value {
  color: var(--tf-color-neutral-800);
  font-size: var(--tf-type-scale-14);
  font-weight: 600;
  word-break: break-word;
}

.status-overview {
  margin-top: var(--tf-space-3);
}

.status-chip {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: var(--tf-space-1);
  padding: var(--tf-space-3);
  border-radius: 10px;
  border: 1px solid transparent;

  &.submit {
    background: var(--tf-status-warning-bg);
    border-color: var(--tf-status-warning-border);
  }

  &.arrival {
    background: var(--tf-status-info-bg);
    border-color: var(--tf-status-info-border);
  }
}

.chip-label {
  font-size: var(--tf-type-scale-12);
  color: var(--tf-color-neutral-500);
}

.chip-value {
  overflow-wrap: anywhere;
  font-size: var(--tf-type-scale-14);
  font-weight: 700;
  color: var(--tf-color-neutral-900);
}

@media (max-width: 767px) {
  .detail-section {
    padding: var(--tf-space-3);
  }

  .detail-photos {
    display: grid;
    gap: var(--tf-space-2);
  }

  .detail-photos--1col {
    grid-template-columns: minmax(0, 1fr);
  }

  .detail-photos--2col {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .detail-photos--3col {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .detail-photo-item {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
  }

  .detail-grid,
  .summary-grid,
  .status-overview {
    gap: var(--tf-space-2);
  }
}
</style>
