<template>
  <MobileDialog
    v-model="dialogVisible"
    title="编辑设备信息"
    :force-fullscreen="isMobile"
    :show-default-footer="false"
    :close-on-click-modal="false"
    width="800px"
    destroy-on-close
    dialog-class="query-edit-dialog"
    @closed="handleClosed"
  >
    <template #footer>
      <div class="tf-dialog-actions dialog-footer">
        <el-button
          type="default"
          :disabled="submitting"
          @click="dialogVisible = false"
        >
          <i class="fas fa-times" />
          取消
        </el-button>
        <el-button
          type="primary"
          :disabled="submitting"
          @click="handleSubmit"
        >
          <i
            v-if="!submitting"
            class="fas fa-save"
          />
          {{ submitting ? '保存中...' : '保存更改' }}
        </el-button>
      </div>
    </template>

    <div
      v-if="initializing"
      class="dialog-loading"
    >
      <SectionLoading
        text="加载编辑数据中..."
        size="large"
      />
    </div>

    <el-form
      v-else
      ref="formRef"
      :model="formData"
      :rules="formRules"
      :disabled="submitting"
      label-position="top"
      class="edit-form-content tf-form-layout tf-form-grid"
    >
      <div class="tf-query-modal-section">
        <div class="tf-query-modal-section-title">
          <i class="fas fa-mobile-alt" />
          设备信息
        </div>

        <!-- 品牌、型号、颜色、内存 一行展示 -->
        <div class="tf-query-modal-row tf-query-modal-row--4">
          <el-form-item
            v-if="canSeeField('basic_info.brand')"
            label="品牌"
            prop="brand"
          >
            <el-select
              v-model="formData.brand"
              :disabled="!canEditField('basic_info.brand') || !canEditField('basic_info.model')"
              placeholder="请选择"
              filterable
              teleported
              popper-class="tf2025-form-popper"
              @change="handleBrandChange"
            >
              <el-option
                v-for="brand in options.brands"
                :key="brand"
                :label="brand"
                :value="brand"
              />
            </el-select>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.model')"
            label="型号"
            prop="model"
          >
            <el-select
              v-model="formData.model"
              :disabled="!canEditField('basic_info.model') || !formData.brand"
              placeholder="请选择"
              filterable
              remote
              :remote-method="handleModelRemoteSearch"
              :loading="modelOptionsLoading"
              teleported
              popper-class="tf2025-form-popper"

              @change="handleModelChange"
            >
              <el-option
                v-for="model in availableModels"
                :key="`${model.id}-${model.name}`"
                :label="model.name"
                :value="model.name"
              />
            </el-select>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.color')"
            label="颜色"
            prop="color"
          >
            <el-select
              v-model="formData.color"
              :disabled="!canEditField('basic_info.color')"
              placeholder="请选择"
              filterable
              teleported
              popper-class="tf2025-form-popper"
              @change="handleColorChange"
            >
              <el-option
                v-for="color in options.colors"
                :key="color"
                :label="color"
                :value="color"
              />
            </el-select>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.memory')"
            label="内存"
            prop="memory"
          >
            <el-select
              v-model="formData.memory"
              :disabled="!canEditField('basic_info.memory')"
              placeholder="请选择"
              filterable
              teleported
              popper-class="tf2025-form-popper"
              @change="handleMemoryChange"
            >
              <el-option
                v-for="memory in options.memories"
                :key="memory"
                :label="memory"
                :value="memory"
              />
            </el-select>
          </el-form-item>
        </div>

        <!-- 序列号、IMEI、成色、状态一行展示 -->
        <div class="tf-query-modal-row tf-query-modal-row--4">
          <el-form-item
            v-if="canSeeField('basic_info.serial_number')"
            class="tf-form-field--wide"
            label="序列号"
            prop="serial_number"
          >
            <el-input
              v-model="formData.serial_number"
              v-identifier-input="'device-serial'"
              :disabled="!canEditField('basic_info.serial_number')"
              placeholder="请输入序列号"
              maxlength="50"
              clearable
              @input="formatSerialNumber"
            >
              <template #suffix>
                <i class="fas fa-hashtag" />
              </template>
            </el-input>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.imei')"
            class="tf-form-field--wide"
            label="IMEI"
            prop="imei"
          >
            <div
              class="w-full cursor-pointer"
              @dblclick="handleImeiDoubleClick(undefined)"
              @touchend.stop="handleImeiTouchEnd($event, undefined)"
            >
              <el-input
                v-model="formData.imei"
                v-identifier-input="formData.isNoIMEIMode ? 'device-serial' : 'imei'"
                :disabled="!canEditField('basic_info.imei')"
                :class="{ 'tf-imei-input--no-imei': formData.isNoIMEIMode }"
                :placeholder="formData.isNoIMEIMode ? '' : '请输入15位IMEI号'"
                :maxlength="formData.isNoIMEIMode ? 50 : 15"
                clearable
                @input="formatImei"
              >
                <template #suffix>
                  <i
                    v-if="!formData.isNoIMEIMode"
                    class="fas fa-barcode"
                  />
                </template>
              </el-input>
            </div>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.is_new')"
            label="成色"
            prop="is_new"
          >
            <el-select
              v-model="formData.is_new"
              :disabled="!canEditField('basic_info.is_new')"
              placeholder="请选择"
              teleported
              popper-class="tf2025-form-popper"
            >
              <el-option
                label="全新"
                value="1"
              />
              <el-option
                label="二手"
                value="0"
              />
            </el-select>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.status')"
            label="状态"
            prop="status"
          >
            <el-select
              v-model="formData.status"
              :disabled="!canEditField('basic_info.status')"
              placeholder="请选择状态"
              teleported
              popper-class="tf2025-form-popper"
            >
              <el-option
                v-for="option in PHONE_STATUS_OPTIONS"
                :key="option.value"
                :label="option.label"
                :value="option.value"
                :disabled="option.value === 'rented' && formData.status !== 'rented'"
              />
            </el-select>
          </el-form-item>
        </div>

        <div class="tf-query-modal-row tf-query-modal-row--4">
          <el-form-item
            v-if="canSeeField('supplier_info.supplier_name')"
            label="供应商"
            prop="supplier_id"
          >
            <el-select
              v-model="formData.supplier_id"
              :disabled="!canEditField('supplier_info.supplier_name')"
              placeholder="请选择供应商"
              filterable
              clearable
              teleported
              popper-class="tf2025-form-popper"
            >
              <el-option
                v-for="supplier in options.suppliers"
                :key="supplier.id"
                :label="supplier.name"
                :value="supplier.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('store_info.store_name')"
            label="店铺"
            prop="store_id"
          >
            <el-select
              v-model="formData.store_id"
              :disabled="!canEditField('store_info.store_name')"
              placeholder="请选择店铺"
              filterable
              clearable
              teleported
              popper-class="tf2025-form-popper"
            >
              <el-option
                v-for="store in options.stores"
                :key="store.id"
                :label="store.name"
                :value="store.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.purchase_cost')"
            label="入库价格"
            prop="purchase_cost"
          >
            <AmountInput
              :model-value="formData.purchase_cost"
              :disabled="!canEditField('basic_info.purchase_cost')"
              placeholder="请输入入库价格"
              class="w-full"
              :min="0"
              @update:model-value="handlePriceInput('purchase_cost', $event)"
            >
              <template #prefix>
                ¥
              </template>
            </AmountInput>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('basic_info.sale_price')"
            :label="formData.status === 'peer_transfer' ? '批发价格' : formData.status === 'supplier_proxy' ? '划拨金额' : '销售价格'"
            prop="sale_price"
          >
            <AmountInput
              :model-value="formData.sale_price"
              :disabled="!canEditField('basic_info.sale_price')"
              placeholder="请输入销售价格"
              class="w-full"
              :min="0"
              @update:model-value="handlePriceInput('sale_price', $event)"
            >
              <template #prefix>
                ¥
              </template>
            </AmountInput>
          </el-form-item>
        </div>
      </div>

      <div
        class="tf-query-modal-section"
      >
        <div class="tf-query-modal-section-title">
          <i class="fas fa-user" />
          客户信息
        </div>

        <div class="tf-query-modal-row tf-query-modal-row--3">
          <el-form-item
            v-if="canSeeField('customer_info.customer_phone')"
            label="客户手机"
          >
            <div class="customer-search-container">
              <el-input
                v-model="formData.customer_phone"
                :disabled="!canEditField('customer_info.customer_phone') || !canEditField('customer_info.customer_name')"
                placeholder="请输入用户手机号"
                clearable

                @input="handleCustomerPhoneInput"
                @focus="editShowCustomerSearchResults = true"
                @blur="handleCustomerPhoneBlur"
                @clear="handleCustomerClear"
              />

              <CustomerSearchDropdown
                :items="editCustomerOptions"
                :loading="editCustomerLookupLoading"
                :visible="editShowCustomerSearchResults && !editFoundCustomer"
                :keyword="formData.customer_phone"
                :min-query-length="2"
                :create-min-query-length="11"
                @select="selectCustomer($event as CustomerOption)"
                @create="createNewCustomer"
              />
            </div>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('customer_info.customer_name')"
            label="客户姓名"
          >
            <CustomerNameLockInput
              ref="customerNameInputRef"
              v-model="formData.customer_name"
              :locked="!canEditField('customer_info.customer_name')"
              :clearable="canEditField('customer_info.customer_phone')"
              name="query-edit-customer-name"
              data-field="customer_name"
              :selected="editFoundCustomer !== null"
              :editing="customerNameEditing"
              :creating="customerCreating"
              @unlock="enableCustomerNameEdit"
              @touchend="handleCustomerNameTouchEnd"
              @input="formatCustomerName"
              @blur="handleCustomerNameBlur"
              @save="saveCustomerNameEdit"
              @clear="clearSelectedCustomer"
            />
          </el-form-item>

          <el-form-item
            v-if="canSeeField('customer_info.apple_id')"
            label="Apple ID"
            class="tf-query-modal-span-2 tf-form-field--wide"
          >
            <el-input
              v-model="formData.apple_id"
              :disabled="!canEditField('customer_info.apple_id')"
              :readonly="!!editFoundCustomer && !customerPermissions.canEdit.value"
              placeholder="请输入 Apple ID（可选）"
              clearable
              data-field="apple_id"
              @input="formatAppleId"
            >
              <template #suffix>
                <i class="fab fa-apple" />
              </template>
            </el-input>
          </el-form-item>
        </div>
      </div>

      <div class="tf-query-modal-section">
        <div class="tf-query-modal-section-title">
          <i class="fas fa-shopping-cart" />
          销售信息
        </div>

        <div class="tf-query-modal-row tf-query-modal-row--3">
          <el-form-item
            v-if="canSeeField('time_info.inventory_time')"
            label="入库日期"
            class="w-full"
          >
            <el-date-picker
              v-model="formData.inventory_time"
              :disabled="!canEditField('time_info.inventory_time')"
              :clearable="!hasCheckoutOrder"
              type="date"
              placeholder="请选择入库日期"
              :format="TIME_FORMATS.DATE"
              :value-format="TIME_FORMATS.DATE"
              popper-class="tf2025-form-popper"
            />
          </el-form-item>

          <el-form-item
            v-if="canSeeField('time_info.sale_time')"
            label="销售日期"
            class="w-full"
          >
            <el-date-picker
              v-model="formData.sale_time"
              :disabled="!canEditField('time_info.sale_time')"
              type="date"
              placeholder="请选择销售日期"
              :format="TIME_FORMATS.DATE"
              :value-format="TIME_FORMATS.DATE"
              popper-class="tf2025-form-popper"
            />
          </el-form-item>

          <el-form-item
            v-if="canSeeField('operator_info.inventory_operator')"
            label="入库员"
          >
            <el-input
              :model-value="formData.purchase_operator_name"
              disabled
              placeholder="未记录"
            >
              <template #suffix>
                <i class="fas fa-user" />
              </template>
            </el-input>
          </el-form-item>
          <el-form-item
            v-if="canSeeField('operator_info.sale_operator')"
            label="销售员"
          >
            <el-select
              v-model="formData.sale_operator_id"
              :disabled="!canEditField('operator_info.sale_operator')"
              placeholder="请选择销售员"
              filterable
              remote
              reserve-keyword
              :remote-method="searchSaleOperatorsRemote"
              clearable
              teleported
              popper-class="tf2025-form-popper"
              @focus="searchSaleOperatorsRemote('')"
            >
              <el-option
                v-for="user in options.users"
                :key="user.id"
                :label="getSalesUserLabel(user)"
                :value="String(user.id)"
              />
            </el-select>
          </el-form-item>

          <el-form-item
            v-if="canSeeField('sale_info.payment_method')"
            label="支付方式"
          >
            <PaymentMethodSelect
              v-model="formData.payment_method"
              :disabled="!canEditField('sale_info.payment_method')"
              placeholder="请选择"
              clearable
              teleported
              popper-class="tf2025-form-popper"
              @change="handlePaymentMethodChange"
            />
          </el-form-item>

          <el-form-item
            v-if="showPaymentChannel && canSeeField('sale_info.payment_channel')"
            label="支付渠道"
          >
            <PaymentChannelSelect
              v-model="formData.payment_channel"
              :disabled="!canEditField('sale_info.payment_channel')"
              :payment-method="formData.payment_method"
              placeholder="请选择"
              clearable
              teleported
              popper-class="tf2025-form-popper"
              @change="handlePaymentChannelChange"
            />
          </el-form-item>
        </div>

        <el-form-item
          v-if="canSeeField('other_info.remarks')"
          class="tf-form-field--wide"
          label="备注"
        >
          <el-input
            v-model="formData.remarks"
            :disabled="!canEditField('other_info.remarks')"
            class="tf-textarea"
            type="textarea"
            :rows="2"
            maxlength="200"
            show-word-limit
            placeholder="销售备注信息"
            @input="formatRemarks"
          />
        </el-form-item>
      </div>
    </el-form>
  </MobileDialog>
</template>

<script setup lang="ts">
import { fieldPermissions } from '@/composables/useFieldPermissions'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { FormInstance } from 'element-plus'
import { ValidationRules } from '@/composables'
import { useNotification } from '@/composables/useNotification'
import MobileDialog from '@/components/MobileDialog.vue'
import CustomerNameLockInput from '@/components/common/CustomerNameLockInput.vue'
import { resolveNativeTextInput, type NativeInputInstance } from '@/utils/native-input'
import { useCustomerNamePrompt } from '@/composables/useCustomerNamePrompt'
import CustomerSearchDropdown from '@/components/common/CustomerSearchDropdown.vue'
import { PaymentChannelSelect, PaymentMethodSelect } from '@/components/payment'
import SectionLoading from '@/components/SectionLoading.vue'
import { useMobile } from '@/composables/mobile'
import { useTouchDoubleTap } from '@/composables/useTouchDoubleTap'
import unifiedApi from '@/utils/unified-api'
import { toCanonicalPhoneUpdatePayload, type CanonicalPhoneUpdatePayload } from '@/utils/phone-update-payload'
import { searchCustomerOptions } from '@/services/customer-options'
import { TimeUtil, TIME_FORMATS } from '@/utils/time'
import { isValidCustomerName, isValidMobilePhone, normalizeAppleId, normalizePersonName, normalizePhoneDigits } from '@/utils/security'
import { deviceSerialPattern, deviceIMEIPattern, normalizeDeviceSerial, normalizeDeviceIMEI } from '@/utils/device-identifier'
import { sortOptionsByOrder } from '@/utils/option-sort'
import {
  getCachedBrands,
  getCachedColors,
  getCachedMemories,
  getModels,
  getStores,
  getCachedSuppliers,
  searchEmployees
} from '@/services/reference-options'
import { PHONE_STATUS_OPTIONS } from '@/constants/phoneStatuses'
import { SALE_PAYMENT_METHODS, getPaymentChannelOptions, hasPaymentChannelOptions } from '@/constants/paymentMethods'
import type { OrderCustomer as Customer } from '@/types/order'
import type { IdNameOption, ModelOption, ModelValueProps, QueryOperationOptions, SuccessEmits, UpdateModelValueEmits, UserOption } from '@/types'

// ==================== 本地类型定义 ====================

interface EditModalOptions {
  suppliers: IdNameOption[]
  stores: IdNameOption[]
  brands: string[]
  brandItems: IdNameOption[]
  models: ModelOption[]
  colors: string[]
  colorItems: IdNameOption[]
  memories: string[]
  memoryItems: IdNameOption[]
  users: UserOption[]
}

interface OptionItem extends IdNameOption {
  sort_order?: number
}

interface RawLookupItem {
  id?: number | string
  name?: string
  sort_order?: number | string
  size?: string
  capacity?: string
  model?: string
  model_name?: string
  brand_id?: number | string | null
  brand_name?: string
  brand?: string
}

type NormalizedSection = Record<string, string | number | boolean | null | undefined>

// 客户选项扩展 Customer 类型
interface CustomerOption extends Pick<Customer, 'id' | 'name' | 'phone'> {
  apple_id?: string
  member_number?: string
  vip_level?: string
}

const canEditField = (key: string) => fieldPermissions.isFieldEditable('query_queryview', key, { allowUnconfigured: true })
const canSeeField = (key: string) => fieldPermissions.isFieldVisible('query_queryview', key)
const customerPermissions = usePagePermissions('customers')

const { success: showSuccess, error: showError, info: showInfo } = useNotification()

const normalizeCustomerOption = (customer?: CustomerOption | Record<string, unknown> | null): CustomerOption => ({
  id: Number(customer?.id || 0),
  name: normalizePersonName(customer?.name || '', 20),
  phone: normalizeCustomerPhone(customer?.phone || ''),
  apple_id: normalizeAppleId(customer?.apple_id || ''),
  member_number: String(customer?.member_number || ''),
  vip_level: String(customer?.vip_level || 'normal')
})

interface NormalizedPhoneData {
  基本信息: NormalizedSection
  供应商信息: NormalizedSection
  店铺信息: NormalizedSection
  价格信息: NormalizedSection
  时间信息: NormalizedSection
  客户信息: NormalizedSection
  操作员信息: NormalizedSection
  销售信息: NormalizedSection
}

interface FormData {
  id: number
  imei: string
  serial_number: string
  brand_id: number | null
  model_id: number | null
  color_id: number | null
  memory_id: number | null
  brand: string
  model: string
  color: string
  memory: string
  is_new: string
  status: string
  purchase_cost: number
  sale_price: number
  customer_id: string
  customer_phone: string
  customer_name: string
  apple_id: string
  store_id: number | null
  purchase_operator_name: string
  sale_operator_id: string
  supplier_id: number | null
  inventory_time: string
  sale_time: string
  payment_method: string
  payment_channel: string
  isNoIMEIMode: boolean
  remarks: string
}

type PriceField = 'purchase_cost' | 'sale_price'

const EMPTY_OPTIONS: EditModalOptions = {
  suppliers: [],
  stores: [],
  brands: [],
  brandItems: [],
  models: [],
  colors: [],
  colorItems: [],
  memories: [],
  memoryItems: [],
  users: []
}

let cachedOptions: EditModalOptions | null = null
let optionsPromise: Promise<EditModalOptions> | null = null

const cloneOptions = (source: EditModalOptions): EditModalOptions => ({
  suppliers: [...source.suppliers],
  stores: [...source.stores],
  brands: [...source.brands],
  brandItems: [...source.brandItems],
  models: [...source.models],
  colors: [...source.colors],
  colorItems: [...source.colorItems],
  memories: [...source.memories],
  memoryItems: [...source.memoryItems],
  users: [...source.users]
})

const toRecord = (value: unknown): Record<string, unknown> | null => {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null
}

const toSectionValue = (value: unknown): string | number | boolean | null | undefined => {
  if (value === null) return null
  if (value === undefined) return undefined
  if (typeof value === 'string') return value
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value
  return undefined
}

const toNullableNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const numericValue = Number(value)
  return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : null
}

const isOptionItem = (item: OptionItem | null): item is OptionItem => {
  return Boolean(item?.name)
}

const getErrorMessage = (error: unknown, fallback: string) => {
  const errorRecord = toRecord(error)
  const responseRecord = toRecord(errorRecord?.response)
  const dataRecord = toRecord(responseRecord?.data)
  const rawMessage = dataRecord?.message ?? errorRecord?.message

  if (typeof rawMessage === 'string' && rawMessage.trim()) {
    return rawMessage
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallback
}

const extractNestedList = (data: unknown, keys: string[]) => {
  if (Array.isArray(data)) return data
  const record = toRecord(data)
  if (!record) return []

  for (const key of keys) {
    if (Array.isArray(record[key])) {
      return record[key] as unknown[]
    }
  }

  return []
}

const normalizeNameList = (data: unknown, keyCandidates: string[] = ['name']) => {
  const raw = extractNestedList(data, ['data', 'colors', 'memories'])

  return sortOptionsByOrder(
    raw
      .map((item) => {
        if (typeof item === 'string') return { id: 0, name: item, sort_order: 0 }
        const rawItem = toRecord(item) as RawLookupItem | null
        const name = keyCandidates.map((key) => rawItem?.[key as keyof RawLookupItem]).find(Boolean)
        return name ? { id: Number(rawItem?.id || 0), name: String(name), sort_order: Number(rawItem?.sort_order || 0) } : null
      })
      .filter((item): item is { id: number; name: string; sort_order: number } => item !== null)
  ).map(item => item.name)
}

const normalizeLookupValue = (value?: string | number | null) => {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '')
}

const fetchEditOptions = async (): Promise<EditModalOptions> => {
  if (cachedOptions) {
    return cloneOptions(cachedOptions)
  }

  if (!optionsPromise) {
    optionsPromise = (async () => {
      try {
        const [
          suppliersRes,
          storesRes,
          brandsRes,
          colorsRes,
          memoriesRes,
          usersRes
        ] = await Promise.all([
          getCachedSuppliers(),
          getStores({ strictScope: true }),
          getCachedBrands(),
          getCachedColors(),
          getCachedMemories(),
          searchEmployees({
            page: 1,
            page_size: 20,
            strict_scope: true
          })
        ])

        const brandsRaw = extractNestedList(brandsRes?.data, ['data'])

        const options: EditModalOptions = {
          suppliers: suppliersRes.success && Array.isArray(suppliersRes.data)
            ? sortOptionsByOrder(
              suppliersRes.data.map((item) => ({
                id: Number(item.id || 0),
                name: String(item.name || ''),
                sort_order: Number(item.sort_order || 0)
              }))
            )
            : [],
          stores: storesRes.success && Array.isArray(storesRes.data)
            ? sortOptionsByOrder(
              storesRes.data.map((item) => ({
                id: Number(item.id || 0),
                name: String(item.name || ''),
                sort_order: Number(item.sort_order || 0)
              }))
            )
            : [],
          brands: sortOptionsByOrder(
            brandsRaw
              .map((item) => {
                const rawItem = toRecord(item) as RawLookupItem | null
                return {
                  id: Number(rawItem?.id || 0),
                  name: String(rawItem?.name || ''),
                  sort_order: Number(rawItem?.sort_order || 0)
                }
              })
              .filter((item) => item.name)
          ).map(item => item.name),
          brandItems: sortOptionsByOrder(
            brandsRaw
              .map((item) => {
                const rawItem = toRecord(item) as RawLookupItem | null
                return {
                  id: Number(rawItem?.id || 0),
                  name: String(rawItem?.name || ''),
                  sort_order: Number(rawItem?.sort_order || 0)
                }
              })
              .filter((item) => item.name)
          ),
          models: [],
          colors: colorsRes.success ? normalizeNameList(colorsRes.data) : [],
          colorItems: colorsRes.success
            ? sortOptionsByOrder(
              extractNestedList(colorsRes.data, ['data', 'colors'])
                .map((item): OptionItem | null => {
                  if (typeof item === 'string') return null
                  const rawItem = toRecord(item) as RawLookupItem | null
                  return rawItem?.name
                    ? { id: Number(rawItem.id || 0), name: rawItem.name, sort_order: Number(rawItem.sort_order || 0) }
                    : null
                })
                .filter(isOptionItem)
            )
            : [],
          memories: memoriesRes.success ? normalizeNameList(memoriesRes.data, ['size', 'capacity', 'name']) : [],
          memoryItems: memoriesRes.success
            ? sortOptionsByOrder(
              extractNestedList(memoriesRes.data, ['data', 'memories'])
                .map((item): OptionItem | null => {
                  if (typeof item === 'string') return null
                  const rawItem = toRecord(item) as RawLookupItem | null
                  const name = rawItem?.size || rawItem?.capacity || rawItem?.name
                  return name
                    ? { id: Number(rawItem.id || 0), name: String(name), sort_order: Number(rawItem.sort_order || 0) }
                    : null
                })
                .filter(isOptionItem)
            )
            : [],
          users: usersRes.success && Array.isArray(usersRes.data?.employees)
            ? sortOptionsByOrder(usersRes.data.employees.map((item) => ({
              id: Number(item.id || 0),
              name: String(item.name || item.username || ''),
              status: Number(item.status),
              sort_order: item.sort_order
            })))
            : []
        }

        cachedOptions = options
        return cloneOptions(options)
      } catch (error) {
        const emptyOptions: EditModalOptions = {
          suppliers: [],
          stores: [],
          brands: [],
          brandItems: [],
          models: [],
          colors: [],
          colorItems: [],
          memories: [],
          memoryItems: [],
          users: []
        }
        cachedOptions = emptyOptions
        return cloneOptions(emptyOptions)
      } finally {
        optionsPromise = null
      }
    })()
  }

  return cloneOptions(await optionsPromise)
}

const normalizePhoneData = (item: unknown): NormalizedPhoneData => {
  const rawItem = toRecord(item)
  const basicSection = toRecord(rawItem?.基本信息 || rawItem?.basic_info) as NormalizedSection | null
  const priceSection = toRecord(rawItem?.价格信息 || rawItem?.price_info) as NormalizedSection | null
  const timeSection = toRecord(rawItem?.时间信息 || rawItem?.time_info) as NormalizedSection | null
  const supplierSection = toRecord(rawItem?.供应商信息 || rawItem?.supplier_info) as NormalizedSection | null
  const storeSection = toRecord(rawItem?.店铺信息 || rawItem?.store_info) as NormalizedSection | null
  const customerSection = toRecord(rawItem?.客户信息 || rawItem?.customer_info) as NormalizedSection | null
  const operatorSection = toRecord(rawItem?.操作员信息 || rawItem?.operator_info) as NormalizedSection | null
  const saleSection = toRecord(rawItem?.销售信息 || rawItem?.sale_info) as NormalizedSection | null

  if (basicSection && priceSection && timeSection) {
    const purchasePrice = priceSection.purchase_cost === null || priceSection.purchase_cost === undefined ? null : Number(priceSection.purchase_cost)
    const salePrice = priceSection.sale_price === null || priceSection.sale_price === undefined ? null : Number(priceSection.sale_price)

    return {
      基本信息: {
        ...basicSection,
        phone_id: basicSection.phone_id || basicSection.id || toSectionValue(rawItem?.id)
      },
      供应商信息: {
        ...(supplierSection || {}),
        supplier_id: supplierSection?.supplier_id ?? null
      },
      店铺信息: {
        ...(storeSection || {}),
        store_id: storeSection?.store_id ?? null
      },
      价格信息: {
        ...(priceSection || {}),
        purchase_cost: purchasePrice,
        sale_price: salePrice
      },
      时间信息: {
        ...(timeSection || {}),
        inventory_time: timeSection?.inventory_time,
        sale_time: timeSection?.sale_time
      },
      客户信息: {
        ...(customerSection || {}),
        customer_id: customerSection?.customer_id ?? null
      },
      操作员信息: {
        ...(operatorSection || {}),
        sale_operator_id: operatorSection?.sale_operator_id ?? operatorSection?.operator_id ?? null,
        inventory_operator_id: operatorSection?.inventory_operator_id ?? null
      },
      销售信息: saleSection || {}
    }
  }

  return {
    基本信息: {
      phone_id: toSectionValue(rawItem?.phone_id) || toSectionValue(rawItem?.id),
      imei: rawItem?.imei as string || '',
      serial_number: rawItem?.serial_number as string || '',
      brand: rawItem?.brand as string || '',
      model: rawItem?.model as string || '',
      color: rawItem?.color as string || '',
      memory: rawItem?.memory as string || '',
      is_new: rawItem?.is_new as string | number | boolean | undefined,
      status_code: rawItem?.status_code as string || rawItem?.status as string || 'in_stock',
      remarks: rawItem?.remarks as string || ''
    },
    供应商信息: {
      supplier_id: rawItem?.supplier_id as number | string | null | undefined ?? null,
      supplier_name: rawItem?.supplier_name as string || ''
    },
    店铺信息: {
      store_id: rawItem?.store_id as number | string | null | undefined ?? null,
      store_name: rawItem?.store_name as string || ''
    },
    价格信息: {
      purchase_cost: rawItem?.purchase_cost === null || rawItem?.purchase_cost === undefined ? null : Number(rawItem.purchase_cost),
      sale_price: rawItem?.sale_price === null || rawItem?.sale_price === undefined ? null : Number(rawItem.sale_price)
    },
    时间信息: {
      inventory_time: rawItem?.inventory_time as string || '',
      sale_time: rawItem?.sale_time as string || ''
    },
    客户信息: {
      customer_id: rawItem?.customer_id as number | string | null | undefined ?? null,
      customer_name: normalizePersonName(rawItem?.customer_name as string || '', 20),
      customer_phone: normalizeCustomerPhone(rawItem?.customer_phone as string || ''),
      apple_id: normalizeAppleId(rawItem?.customer_apple_id as string || rawItem?.apple_id as string || '')
    },
    操作员信息: {
      inventory_operator_id: rawItem?.inventory_operator_id as number | string | null | undefined ?? null,
      inventory_operator_name: rawItem?.inventory_operator_name as string || '',
      purchase_operator_name: rawItem?.purchase_operator_name as string || '',
      sale_operator_id: rawItem?.sale_operator_id as number | string | null | undefined ?? null,
      sale_operator_name: rawItem?.sale_operator_name as string || rawItem?.salesperson_name as string || ''
    },
    销售信息: {
      sale_id: toSectionValue(rawItem?.sale_id),
      has_checkout_order: rawItem?.has_checkout_order === true,
      payment_method: rawItem?.payment_method as string || '',
      payment_channel: rawItem?.payment_channel as string || ''
    }
  }
}

const normalizeDate = (dateString?: string) => {
  if (!dateString) return ''
  return TimeUtil.format(dateString, TIME_FORMATS.DATE)
}

const defaultFormState = (): FormData => ({
  id: 0,
  imei: '',
  serial_number: '',
  brand_id: null,
  model_id: null,
  color_id: null,
  memory_id: null,
  brand: '',
  model: '',
  color: '',
  memory: '',
  is_new: '1',
  status: 'in_stock',
  purchase_cost: 0,
  sale_price: 0,
  customer_id: '',
  customer_phone: '',
  customer_name: '',
  apple_id: '',
  store_id: null,
  purchase_operator_name: '',
  sale_operator_id: '',
  supplier_id: null,
  inventory_time: '',
  sale_time: '',
  payment_method: '',
  payment_channel: '',
  isNoIMEIMode: false,
  remarks: ''
})

const normalizeCustomerPhone = (phone: unknown) => normalizePhoneDigits(phone)

const getSalesUserLabel = (user: UserOption) => {
  return user.status === 0 ? `${user.name}（已离职）` : user.name
}

const ensureHistoricalUserOption = (userId: unknown, userName: unknown) => {
  const normalizedId = toNullableNumber(userId)
  const normalizedName = String(userName || '').trim()

  if (!normalizedId || !normalizedName) return

  const alreadyIncluded = options.users.some(user => Number(user.id) === normalizedId)
  if (alreadyIncluded) return

  options.users = sortOptionsByOrder([
    ...options.users,
    {
      id: normalizedId,
      name: normalizedName,
      status: 0
    }
  ])
}

const props = defineProps<ModelValueProps & {
  phoneId: number | null
  sharedOptions?: QueryOperationOptions
}>()

const emit = defineEmits<UpdateModelValueEmits & SuccessEmits>()

const { isMobile, isIOS } = useMobile()

const dialogVisible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const formRef = ref<FormInstance>()
const initializing = ref(false)
const submitting = ref(false)
const hasCheckoutOrder = ref(false)
const options = reactive<EditModalOptions>(cloneOptions(EMPTY_OPTIONS))
const formData = reactive<FormData>(defaultFormState())

let saleId: number | null = null
const editPayload = () => toCanonicalPhoneUpdatePayload({
  condition: formData.is_new === '1' ? 'new' : 'used',
  status: formData.status,
  store_id: formData.store_id,
  sale_time: formData.sale_time,
  sale_operator_id: formData.sale_operator_id,
  payment_method: formData.payment_method,
  payment_channel: formData.payment_channel,
  purchase_cost: formData.purchase_cost,
  sale_price: formData.sale_price,
  brand_id: formData.brand_id,
  model_id: formData.model_id,
  color_id: formData.color_id,
  memory_id: formData.memory_id,
  supplier_id: toNullableNumber(formData.supplier_id),
  imei: formData.imei,
  serial_number: formData.serial_number,
  inventory_time: formData.inventory_time || null,
  remarks: formData.remarks
})
let originalPayload: CanonicalPhoneUpdatePayload

const savePhoneUpdate = async (payload: Partial<CanonicalPhoneUpdatePayload>) => {
  const response = await unifiedApi.put(`/phones/${formData.id}`, payload, {
    params: { field_module: 'query_queryview', sale_id: saleId ?? undefined }, showError: false
  })
  if (!response.success) throw new Error(response.message || '更新失败')
  showSuccess('设备信息更新成功')
  emit('success')
  dialogVisible.value = false
}


const searchSaleOperatorsRemote = async (keyword = '') => {
  const selectedId = formData.sale_operator_id
  const selectedUser = options.users.find(user => String(user.id) === String(selectedId))

  try {
    const usersRes = await searchEmployees({
      keyword: keyword.trim() || undefined,
      page: 1,
      page_size: 20,
      strict_scope: true
    })
    const users = usersRes.success && Array.isArray(usersRes.data?.employees)
      ? usersRes.data.employees.map(item => ({
        id: Number(item.id || 0),
        name: String(item.name || item.username || ''),
        status: Number(item.status),
        sort_order: item.sort_order
      }))
      : []

    options.users = sortOptionsByOrder(users)
    if (selectedUser && !options.users.some(user => Number(user.id) === Number(selectedUser.id))) {
      options.users = sortOptionsByOrder([...options.users, selectedUser])
    }
  } catch (error) {
    showError(getErrorMessage(error, '加载销售员失败，请稍后重试'))
  }
}

const originalEditValues = ref({
  customer_id: '',
  customer_name: '',
  customer_phone: '',
  apple_id: ''
})
const editCustomerOptions = ref<CustomerOption[]>([])
const editCustomerLookupLoading = ref(false)
const editFoundCustomer = ref<CustomerOption | null>(null)
const customerNameEditing = ref(false)
const customerCreating = ref(false)
const editShowCustomerSearchResults = ref(false)
const editCustomerSearchTimeout = ref<ReturnType<typeof setTimeout> | null>(null)
const customerNameInputRef = ref<NativeInputInstance | null>(null)
const customerNameLastTapAt = ref(0)
const modelOptionsLoading = ref(false)
let lastLoadToken = 0
let salePriceDebounceTimer: ReturnType<typeof setTimeout> | null = null
let modelSearchSequence = 0

const formRules = computed(() => ({
  brand: [ValidationRules.required('请选择品牌')],
  model: [ValidationRules.required('请选择型号')],
  color: [ValidationRules.required('请选择颜色')],
  memory: [ValidationRules.required('请选择内存')],
  serial_number: [ValidationRules.required('请输入序列号'), ValidationRules.pattern(deviceSerialPattern, '序列号须为4-50位字母、数字、斜杠或连字符')],
  imei: [
    ...formData.isNoIMEIMode ? [] : [ValidationRules.required('请输入IMEI')],
    ValidationRules.pattern(formData.isNoIMEIMode ? deviceSerialPattern : deviceIMEIPattern, '请输入有效的设备编码')
  ]
}))

const normalizeBrand = (brand?: string) => {
  return (brand || '').trim().toLowerCase()
}

const findOptionByName = (items: OptionItem[], name?: string | null) => {
  const normalizedName = normalizeLookupValue(name)
  if (!normalizedName) return null

  return items.find(item => normalizeLookupValue(item.name) === normalizedName) || null
}

const findModelOption = (modelName?: string | null, brandId?: number | null, brandName?: string | null) => {
  const normalizedModelName = normalizeLookupValue(modelName)
  if (!normalizedModelName) return null

  const normalizedBrandName = normalizeBrand(brandName || '')
  const candidates = options.models.filter(model => normalizeLookupValue(model.name) === normalizedModelName)

  if (brandId) {
    const matchedByBrandId = candidates.find(model => Number(model.brand_id) === Number(brandId))
    if (matchedByBrandId) return matchedByBrandId
  }

  if (normalizedBrandName) {
    const matchedByBrandName = candidates.find(model => normalizeBrand(model.brand_name || model.brand || '') === normalizedBrandName)
    if (matchedByBrandName) return matchedByBrandName
  }

  return candidates[0] || null
}

const syncBrandId = () => {
  const matchedBrand = findOptionByName(options.brandItems, formData.brand)
  formData.brand_id = matchedBrand ? toNullableNumber(matchedBrand.id) : toNullableNumber(formData.brand_id)
  return matchedBrand
}

const syncModelId = () => {
  const matchedModel = findModelOption(formData.model, formData.brand_id, formData.brand)
  formData.model_id = matchedModel ? toNullableNumber(matchedModel.id) : toNullableNumber(formData.model_id)
  return matchedModel
}

const syncColorId = () => {
  const matchedColor = findOptionByName(options.colorItems, formData.color)
  formData.color_id = matchedColor ? toNullableNumber(matchedColor.id) : toNullableNumber(formData.color_id)
  return matchedColor
}

const syncMemoryId = () => {
  const matchedMemory = findOptionByName(options.memoryItems, formData.memory)
  formData.memory_id = matchedMemory ? toNullableNumber(matchedMemory.id) : toNullableNumber(formData.memory_id)
  return matchedMemory
}

const syncCatalogSelections = () => {
  syncBrandId()
  syncModelId()
  syncColorId()
  syncMemoryId()
}

const availableModels = computed(() => {
  if (!formData.brand) return []

  const normalizedBrand = normalizeBrand(formData.brand)
  const matched = options.models.filter(model => {
    const brandName = normalizeBrand(model.brand_name || model.brand)
    if (brandName && brandName === normalizedBrand) return true
    if (formData.brand_id && model.brand_id && Number(model.brand_id) === Number(formData.brand_id)) return true
    return false
  })

  const normalizedCurrentModel = normalizeLookupValue(formData.model)
  if (formData.model && !matched.some(model => normalizeLookupValue(model.name) === normalizedCurrentModel)) {
    const currentModel = findModelOption(formData.model, formData.brand_id, formData.brand)
    matched.unshift({
      id: currentModel?.id || formData.model_id || -1,
      name: formData.model,
      brand_id: currentModel?.brand_id ?? formData.brand_id,
      brand_name: currentModel?.brand_name || formData.brand
    })
  }

  const seen = new Set<string>()
  return matched.filter(model => {
    const key = `${model.brand_id || 0}:${normalizeLookupValue(model.name)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
})

const normalizeRemoteModels = (items: RawLookupItem[]): ModelOption[] => sortOptionsByOrder(
  items
    .map(item => {
      const name = item.name || item.model || item.model_name
      if (!name) return null
      return {
        id: Number(item.id || 0),
        name: String(name),
        brand_id: item.brand_id === undefined || item.brand_id === null ? null : Number(item.brand_id),
        brand_name: String(item.brand_name || item.brand || formData.brand || ''),
        brand: String(item.brand || item.brand_name || formData.brand || ''),
        sort_order: Number(item.sort_order || 0)
      }
    })
    .filter(Boolean) as ModelOption[]
)

const loadModelsForBrand = async (keyword = '', includeCurrent = true) => {
  if (!formData.brand_id) {
    options.models = []
    return
  }

  const sequence = ++modelSearchSequence
  modelOptionsLoading.value = true
  try {
    const response = await getModels({
      brandId: formData.brand_id,
      keyword,
      activeOnly: true,
      includeId: includeCurrent ? formData.model_id : null
    })
    if (sequence !== modelSearchSequence) return

    const models = normalizeRemoteModels(
      Array.isArray(response.data) ? response.data as RawLookupItem[] : []
    )
    if (formData.model && !models.some(model => normalizeLookupValue(model.name) === normalizeLookupValue(formData.model))) {
      models.unshift({
        id: formData.model_id || -1,
        name: formData.model,
        brand_id: formData.brand_id,
        brand_name: formData.brand
      })
    }
    options.models = models
  } catch (error) {
    if (sequence === modelSearchSequence) options.models = []
    showError(getErrorMessage(error, '加载型号失败，请稍后重试'))
  } finally {
    if (sequence === modelSearchSequence) modelOptionsLoading.value = false
  }
}

const showPaymentChannel = computed(() => {
  return hasPaymentChannelOptions(formData.payment_method)
})

const resetFormState = () => {
  saleId = null
  hasCheckoutOrder.value = false
  Object.assign(formData, defaultFormState())
  Object.assign(options, cloneOptions(cachedOptions || EMPTY_OPTIONS))
  originalEditValues.value = {
    customer_id: '',
    customer_name: '',
    customer_phone: '',
    apple_id: ''
  }
  editCustomerOptions.value = []
  editFoundCustomer.value = null
  editShowCustomerSearchResults.value = false
}

const normalizeSharedOptions = (source: QueryOperationOptions): EditModalOptions => ({
  suppliers: [...source.suppliers],
  stores: [...source.stores],
  brands: source.brands.map(item => item.name),
  brandItems: [...source.brands],
  models: [...source.models],
  colors: source.colors.map(item => item.name),
  colorItems: [...source.colors],
  memories: source.memories.map(item => String(item.size || item.name || '')),
  memoryItems: source.memories.map(item => ({
    id: item.id,
    name: String(item.size || item.name || '')
  })),
  users: [...source.users]
})

const loadDialogData = async () => {
  if (!dialogVisible.value || !props.phoneId) return

  const token = ++lastLoadToken
  initializing.value = true

  try {
    const [loadedOptions, response] = await Promise.all([
      props.sharedOptions && props.sharedOptions.brands.length > 0
        ? Promise.resolve(normalizeSharedOptions(props.sharedOptions))
        : fetchEditOptions(),
      unifiedApi.get(`/query/phone/${props.phoneId}`, { useCache: false })
    ])

    if (token !== lastLoadToken) return

    Object.assign(options, loadedOptions)

    if (!response.success || !response.data) {
      throw new Error(response.message || '获取手机数据失败')
    }

    const normalized = normalizePhoneData(response.data)
    const basicInfo = normalized.基本信息 || {}
    const supplierInfo = normalized.供应商信息 || {}
    const storeInfo = normalized.店铺信息 || {}
    const priceInfo = normalized.价格信息 || {}
    const timeInfo = normalized.时间信息 || {}
    const customerInfo = normalized.客户信息 || {}
    const operatorInfo = normalized.操作员信息 || {}
    const saleInfo = normalized.销售信息 || {}
    saleId = toNullableNumber(saleInfo.sale_id)
    hasCheckoutOrder.value = saleInfo.has_checkout_order === true
    const rawImei = basicInfo.imei || ''
    const rawSerialNumber = basicInfo.serial_number || ''
    const isNoImeiPhone = canSeeField('basic_info.imei') && !rawImei && Boolean(rawSerialNumber)

    Object.assign(formData, {
      id: Number(basicInfo.phone_id || props.phoneId || 0),
      imei: rawImei || (isNoImeiPhone ? rawSerialNumber : ''),
      serial_number: rawSerialNumber,
      brand_id: toNullableNumber(basicInfo.brand_id),
      brand: basicInfo.brand || '',
      model_id: toNullableNumber(basicInfo.model_id),
      model: basicInfo.model || '',
      color_id: toNullableNumber(basicInfo.color_id),
      color: basicInfo.color || '',
      memory_id: toNullableNumber(basicInfo.memory_id),
      memory: basicInfo.memory || '',
      is_new: basicInfo.is_new === 1 || basicInfo.is_new === '1' ? '1' : '0',
      status: basicInfo.status_code || 'in_stock',
      purchase_cost: Number(priceInfo.purchase_cost || 0),
      sale_price: Number(priceInfo.sale_price || 0),
      customer_id: customerInfo.customer_id ? String(customerInfo.customer_id) : '',
      customer_phone: normalizeCustomerPhone(customerInfo.customer_phone === '-' ? '' : customerInfo.customer_phone),
      customer_name: normalizePersonName(customerInfo.customer_name === '-' ? '' : customerInfo.customer_name, 20),
      apple_id: normalizeAppleId(customerInfo.apple_id === '-' ? '' : customerInfo.apple_id),
      store_id: toNullableNumber(storeInfo.store_id),
      purchase_operator_name: operatorInfo.inventory_operator_name || operatorInfo.purchase_operator_name || '',
      sale_operator_id: operatorInfo.sale_operator_id ? String(operatorInfo.sale_operator_id) : '',
      supplier_id: supplierInfo.supplier_id ?? null,
      inventory_time: normalizeDate(timeInfo.inventory_time ? String(timeInfo.inventory_time) : ''),
      sale_time: normalizeDate(timeInfo.sale_time ? String(timeInfo.sale_time) : ''),
      // 查询响应中的展示占位符不能作为支付编码回写。
      payment_method: saleInfo.payment_method === '-' ? '' : saleInfo.payment_method || '',
      payment_channel: saleInfo.payment_channel === '-' ? '' : saleInfo.payment_channel || '',
      isNoIMEIMode: isNoImeiPhone || Boolean(rawImei && rawImei === rawSerialNumber),
      remarks: basicInfo.remarks || ''
    })

    // 离职员工不在常规在职列表时，保留历史销售记录中的姓名供编辑回显。
    ensureHistoricalUserOption(
      formData.sale_operator_id,
      operatorInfo.sale_operator_name
    )

    syncCatalogSelections()
    await loadModelsForBrand('', true)
    if (token !== lastLoadToken) return
    originalPayload = editPayload()

    originalEditValues.value = {
      customer_id: formData.customer_id,
      customer_name: formData.customer_name,
      customer_phone: formData.customer_phone,
      apple_id: formData.apple_id
    }

    if (formData.customer_id && formData.customer_name) {
      editFoundCustomer.value = {
        id: Number(formData.customer_id),
        name: formData.customer_name,
        phone: formData.customer_phone,
        apple_id: formData.apple_id
      }
    }
  } catch (error: unknown) {
    showError(getErrorMessage(error, '获取手机数据失败，请稍后重试'))
    dialogVisible.value = false
  } finally {
    if (token === lastLoadToken) {
      initializing.value = false
    }
  }
}

const handleBrandChange = (brandName: string) => {
  formData.brand = brandName
  const previousBrandId = formData.brand_id
  syncBrandId()

  const currentModel = findModelOption(formData.model, formData.brand_id, formData.brand)
  const brandChanged = previousBrandId !== formData.brand_id

  if (!currentModel || brandChanged) {
    formData.model = ''
    formData.model_id = null
    void loadModelsForBrand()
    return
  }

  formData.model_id = currentModel.id || null
  void loadModelsForBrand('', true)
}

const handleModelChange = (modelName: string) => {
  formData.model = modelName
  syncModelId()
}

const handleModelRemoteSearch = (query: string) => {
  void loadModelsForBrand(query, true)
}

const handleColorChange = (colorName: string) => {
  formData.color = colorName
  syncColorId()
}

const handleMemoryChange = (memoryName: string) => {
  formData.memory = memoryName
  syncMemoryId()
}

const formatSerialNumber = () => {
  formData.serial_number = normalizeDeviceSerial(formData.serial_number)
}

const handlePriceInput = (field: PriceField, value: number | null | undefined) => {
  formData[field] = value ?? 0
}

const formatImei = () => {
  formData.imei = normalizeDeviceIMEI(formData.imei, formData.isNoIMEIMode)
}

const toggleNoIMEIMode = () => {
  if (!canEditField('basic_info.imei') || submitting.value) return
  formData.isNoIMEIMode = !formData.isNoIMEIMode

  if (formData.isNoIMEIMode) {
    formData.imei = formData.serial_number || ''
    showSuccess('已启用无IMEI模式')
    return
  }

  formData.imei = ''
  showInfo('已切换回标准 IMEI 模式')
}

const {
  handleTouchEnd: handleImeiTouchEnd,
  handleDoubleClick: handleImeiDoubleClick
} = useTouchDoubleTap(toggleNoIMEIMode)

const formatCustomerPhone = () => {
  formData.customer_phone = normalizeCustomerPhone(formData.customer_phone)
}

const formatCustomerName = () => {
  formData.customer_name = normalizePersonName(formData.customer_name, 20)
}

const resolveNativeCustomerInput = resolveNativeTextInput

const focusCustomerNameInput = (input: HTMLInputElement | null) => {
  if (!input) return

  input.readOnly = false
  input.removeAttribute('readonly')
  input.disabled = false
  input.removeAttribute('disabled')
  input.focus({ preventScroll: true })
  input.click()

  try {
    if (isIOS.value) {
      const length = input.value?.length || 0
      input.setSelectionRange(length, length)
    } else {
      input.select()
    }
  } catch {
    // ignore
  }
}

const { promptCustomerName, promptingCustomerName } = useCustomerNamePrompt()

const enableCustomerNameEdit = (event?: MouseEvent) => {
  if (!customerPermissions.requirePermission('edit')) return
  if (!editFoundCustomer.value) return
  customerNameEditing.value = true

  focusCustomerNameInput(resolveNativeCustomerInput(event) || resolveNativeCustomerInput(customerNameInputRef.value))

  requestAnimationFrame(() => {
    focusCustomerNameInput(
      resolveNativeCustomerInput(customerNameInputRef.value) ||
      document.querySelector('input[name="query-edit-customer-name"]')
    )
  })
}

const handleCustomerNameTouchEnd = async (event: TouchEvent) => {
  if (!customerPermissions.requirePermission('edit')) return
  if (!isIOS.value) return

  const now = Date.now()
  const interval = now - customerNameLastTapAt.value
  customerNameLastTapAt.value = now

  if (interval <= 0 || interval >= 320) return
  if (!editFoundCustomer.value) return

  const activeInput = resolveNativeCustomerInput(event.target) || resolveNativeCustomerInput(customerNameInputRef.value)

  if (activeInput && document.activeElement === activeInput && customerNameEditing.value) {
    return
  }

  const customerId = editFoundCustomer.value.id
  await promptCustomerName(formData.customer_name, async name => {
    if (!customerPermissions.requirePermission('edit') || !props.modelValue || editFoundCustomer.value?.id !== customerId) return
    customerNameEditing.value = true
    formData.customer_name = name
    await saveCustomerNameEdit()
  })
}

const handleCustomerNameBlur = () => {
  if (promptingCustomerName.value) return
  if (customerCreating.value && !editFoundCustomer.value) {
    void createNewCustomer()
    return
  }

  if (customerNameEditing.value && editFoundCustomer.value) {
    void saveCustomerNameEdit()
  } else {
    customerNameEditing.value = false
  }
}

const saveCustomerNameEdit = async () => {
  if (!customerPermissions.requirePermission('edit')) return
  if (!editFoundCustomer.value) {
    customerNameEditing.value = false
    return
  }

  formatCustomerName()

  if (!formData.customer_name) {
    showError('客户姓名不能为空')
    return
  }

  if (!isValidCustomerName(formData.customer_name, 20)) {
    showError('客户姓名至少需要2个字符')
    return
  }
  customerNameEditing.value = false
}

const formatAppleId = () => {
  formData.apple_id = normalizeAppleId(formData.apple_id)
}

const formatRemarks = () => {
  formData.remarks = formData.remarks
    .replace(/<[^>]*>/g, '')
    .replace(/["'<>]/g, '')
    .trim()
    .slice(0, 200)
}

const searchCustomers = async (query: string) => {
  if (!query || query.length < 3) {
    editCustomerOptions.value = []
    editShowCustomerSearchResults.value = false
    return
  }

  editCustomerLookupLoading.value = true
  editShowCustomerSearchResults.value = true

  try {
    const records = await searchCustomerOptions(query, 'sales')
    editCustomerOptions.value = records.map((item) => normalizeCustomerOption(item))
    editShowCustomerSearchResults.value = editCustomerOptions.value.length > 0 || query.length >= 11
    return
  } catch (error) {
    editCustomerOptions.value = []
    editShowCustomerSearchResults.value = query.length >= 11
  } finally {
    editCustomerLookupLoading.value = false
  }
}

const handleCustomerPhoneInput = () => {
  formatCustomerPhone()

  if (editCustomerSearchTimeout.value) {
    clearTimeout(editCustomerSearchTimeout.value)
  }

  if (!formData.customer_phone) {
    handleCustomerClear()
    return
  }

  if (editFoundCustomer.value && normalizeCustomerPhone(editFoundCustomer.value.phone) !== formData.customer_phone) {
    formData.customer_name = ''
    formData.apple_id = ''
    editFoundCustomer.value = null
    customerNameEditing.value = false
    customerCreating.value = false
    formData.customer_id = ''
  }

  if (formData.customer_phone.length >= 3) {
    editShowCustomerSearchResults.value = true
  }

  editCustomerSearchTimeout.value = setTimeout(() => {
    void searchCustomers(formData.customer_phone.trim())
  }, 150)
}

const handleCustomerPhoneBlur = (event: FocusEvent) => {
  formatCustomerPhone()

  setTimeout(() => {
    const activeElement = document.activeElement as HTMLElement | null
    const clickedSearchResult = event.relatedTarget instanceof HTMLElement
      && Boolean(event.relatedTarget.closest('.customer-search-results'))

    const editingCustomerFields = activeElement
      && ['customer_name', 'apple_id'].includes(activeElement.getAttribute('data-field') || '')

    if (clickedSearchResult || editingCustomerFields) return
    if (activeElement?.closest('.customer-search-container')) return

    editShowCustomerSearchResults.value = false
  }, 250)
}

const selectCustomer = (customer: CustomerOption) => {
  const normalizedCustomer = normalizeCustomerOption(customer)
  formData.customer_phone = normalizedCustomer.phone
  formData.customer_name = normalizedCustomer.name
  formData.apple_id = normalizedCustomer.apple_id || ''
  formData.customer_id = String(normalizedCustomer.id)
  editFoundCustomer.value = normalizedCustomer
  customerNameEditing.value = false
  customerCreating.value = false
  editCustomerOptions.value = []
  editShowCustomerSearchResults.value = false
}

const createNewCustomer = async () => {
  if (!customerPermissions.requirePermission('create')) return
  formatCustomerPhone()
  formatAppleId()

  if (!isValidMobilePhone(formData.customer_phone)) {
    showError('请输入有效的手机号码')
    editCustomerLookupLoading.value = false
    return
  }

  if (!customerCreating.value) {
    customerCreating.value = true
    customerNameEditing.value = true
    editShowCustomerSearchResults.value = false
    requestAnimationFrame(() => {
      focusCustomerNameInput(
        resolveNativeCustomerInput(customerNameInputRef.value) ||
        document.querySelector('input[name="query-edit-customer-name"]')
      )
    })
    return
  }

  formatCustomerName()

  if (!formData.customer_name) {
    showError('请输入客户姓名')
    return
  }
  if (!isValidCustomerName(formData.customer_name, 20)) {
    showError('客户姓名至少需要2个字符')
    return
  }

  customerNameEditing.value = false
}

const handleCustomerClear = () => {
  formData.customer_name = ''
  formData.apple_id = ''
  formData.customer_id = ''
  editFoundCustomer.value = null
  customerNameEditing.value = false
  customerCreating.value = false
  editCustomerOptions.value = []
  editShowCustomerSearchResults.value = false
}

const clearSelectedCustomer = () => {
  handleCustomerClear()
  formData.customer_phone = ''
  customerCreating.value = false
}

const calculateSubsidyRemarks = () => {
  if (!canEditField('other_info.remarks') || !canSeeField('basic_info.sale_price')) return
  const salePrice = Number(formData.sale_price || 0)
  if (salePrice <= 0) return

  if (salePrice > 6000) {
    if (formData.payment_method === 'subsidy_card') {
      showError('销售金额超过6000元，无法使用国补刷卡')
      formData.payment_method = ''
      formData.payment_channel = ''
    }
    if (canEditField('other_info.remarks') && formData.remarks.startsWith('刷卡实际支付')) {
      formData.remarks = ''
    }
    return
  }

  const discount = Math.min(salePrice * 0.15, 500)
  const actualPayment = Math.round((salePrice - discount) * 100) / 100

  if (!formData.remarks.trim() || formData.remarks.startsWith('刷卡实际支付')) {
    formData.remarks = `刷卡实际支付${actualPayment}元`
  }
}

const handlePaymentMethodChange = () => {
  if (formData.payment_method === 'subsidy_card') {
    const salePrice = Number(formData.sale_price || 0)
    if (salePrice > 6000) {
      showError('销售金额超过6000元，无法使用国补刷卡')
      formData.payment_method = ''
      formData.payment_channel = ''
      if (canEditField('other_info.remarks') && formData.remarks.startsWith('刷卡实际支付')) {
        formData.remarks = ''
      }
      return
    }
    formData.payment_channel = 'subsidy_card'
    calculateSubsidyRemarks()
    return
  }

  formData.payment_channel = ''
  if (canEditField('other_info.remarks') && formData.remarks.startsWith('刷卡实际支付')) {
    formData.remarks = ''
  }
}

const handlePaymentChannelChange = () => {
  if (formData.payment_channel === 'subsidy_card') {
    calculateSubsidyRemarks()
  }
}

const handleSubmit = async () => {
  if (submitting.value) return
  if (!formRef.value) return

  if (initializing.value || !originalPayload) return
  submitting.value = true
  try {
    formatCustomerPhone()
    formatCustomerName()
    formatAppleId()
    if (formData.remarks !== originalPayload.remarks) formatRemarks()
    const next = editPayload()
    if (canEditField('basic_info.imei') && formData.isNoIMEIMode && next.serial_number !== originalPayload.serial_number &&
      (!next.imei || next.imei === originalPayload.imei)) next.imei = next.serial_number

    const changes: Partial<CanonicalPhoneUpdatePayload> = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => value !== originalPayload[key as keyof CanonicalPhoneUpdatePayload])
    )
    if (hasCheckoutOrder.value || !canSeeField('basic_info.imei') || !canSeeField('basic_info.serial_number')) {
      const fields = ['brand', 'model', 'color', 'memory'].filter(key => key + '_id' in changes)
      if (changes.imei !== undefined) fields.push('imei')
      if (changes.serial_number !== undefined) fields.push('serial_number')
      if (fields.length && !await formRef.value.validateField(fields).catch(() => false)) return
    } else if (!await formRef.value.validate().catch(() => false)) return

    const methodEditable = canEditField('sale_info.payment_method')
    const channelEditable = canEditField('sale_info.payment_channel')
    if (!methodEditable) delete changes.payment_method
    if (!channelEditable) delete changes.payment_channel
    if (canSeeField('sale_info.payment_method') && ['sold', 'peer_transfer'].includes(formData.status) &&
      ((!hasCheckoutOrder.value && methodEditable && channelEditable) ||
      changes.payment_method !== undefined || changes.payment_channel !== undefined || changes.status !== undefined)) {
      if (!SALE_PAYMENT_METHODS.some(method => method.value === formData.payment_method)) {
        showError('请选择有效的支付方式')
        return
      }
      const channels = getPaymentChannelOptions(formData.payment_method)
      if (channelEditable && channels.length && !channels.some(channel => channel.value === formData.payment_channel)) {
        showError('请选择有效的支付渠道')
        return
      }
      if (methodEditable) changes.payment_method = formData.payment_method
      if (channelEditable) changes.payment_channel = channels.length ? formData.payment_channel : null
    }
    if (changes.store_id === null || changes.sale_operator_id === null) {
      showError('店铺和销售员不能清空')
      return
    }
    if (changes.status === 'supplier_proxy' && !canEditField('basic_info.sale_price')) {
      showError('转为划拨需要销售价格编辑权限')
      return
    }
    if (changes.status === 'supplier_proxy') {
      formData.sale_price = 0
      changes.sale_price = 0
    }
    if ((changes.sale_price !== undefined || changes.status !== undefined) &&
      canSeeField('basic_info.sale_price') && ['sold', 'peer_transfer'].includes(formData.status) && formData.sale_price <= 0) {
      showError('销售或批发价格须大于零')
      return
    }

    const original = originalEditValues.value
    const switched = formData.customer_id !== original.customer_id
    const selected = editFoundCustomer.value
    const newCustomer = !selected && (switched || formData.customer_phone !== original.customer_phone)
    if (newCustomer && (!isValidMobilePhone(formData.customer_phone) || !isValidCustomerName(formData.customer_name, 20))) {
      showError('请重新选择客户或填写有效的手机号和姓名')
      return
    }
    if (switched || newCustomer) changes.customer_id = toNullableNumber(formData.customer_id)
    if (newCustomer) changes.customer_phone = formData.customer_phone
    const sameName = formData.customer_name === normalizePersonName(selected?.name ?? original.customer_name, 20)
    if (newCustomer || !sameName) {
      if (!isValidCustomerName(formData.customer_name, 20)) {
        showError('请输入有效的客户姓名')
        return
      }
      changes.customer_name = formData.customer_name
    }
    if (canEditField('customer_info.apple_id') &&
      (formData.apple_id !== (selected ? selected.apple_id ?? '' : original.apple_id) || newCustomer && formData.apple_id)) {
      changes.apple_id = formData.apple_id || null
    }
    if (!Object.keys(changes).length) {
      dialogVisible.value = false
      return
    }
    await savePhoneUpdate(changes)
  } catch (error: unknown) {
    showError(getErrorMessage(error, '更新失败，请稍后重试'))
  } finally {
    submitting.value = false
  }
}

const handleClosed = () => {
  resetFormState()
}

watch(
  () => [dialogVisible.value, props.phoneId] as const,
  ([visible, phoneId]) => {
    if (visible && phoneId) {
      void loadDialogData()
      return
    }

    if (!visible) {
      lastLoadToken += 1
      initializing.value = false
    }
  },
  { immediate: true }
)

watch(
  () => formData.sale_price,
  () => {
    if (salePriceDebounceTimer) {
      clearTimeout(salePriceDebounceTimer)
    }
    if (initializing.value || !canEditField('other_info.remarks')) return

    salePriceDebounceTimer = setTimeout(() => {
      if (formData.payment_method === 'subsidy_card' || formData.payment_channel === 'subsidy_card') {
        calculateSubsidyRemarks()
      }
    }, 300)
  }
)

onBeforeUnmount(() => {
  if (editCustomerSearchTimeout.value) {
    clearTimeout(editCustomerSearchTimeout.value)
  }
  if (salePriceDebounceTimer) {
    clearTimeout(salePriceDebounceTimer)
  }
})
</script>

<style lang="scss" scoped src="./styles/query-edit-modal/base.scss"></style>
<style lang="scss" scoped src="./styles/query-edit-modal/responsive.scss"></style>
