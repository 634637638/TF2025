<template>
  <MobileDialog
    v-model="dialogVisible"
    :title="modalTitle"
    width="800px"
    :close-on-click-modal="false"
    dialog-class="preorder-dialog preorder-form-dialog"
    :show-default-footer="false"
    @close="handleClose"
  >
    <el-form
      ref="formRef"
      :model="formData"
      :rules="formRules"
      label-width="100px"
      class="preorder-form tf-form-layout tf-form-grid"
    >
      <!-- 客户、销售店铺、预定人 -->
      <el-row :gutter="20">
        <el-col
          v-if="canViewPreorderField('customer_phone')"
          :xs="12"
          :sm="12"
          :md="12"
          class="preorder-top-field"
        >
          <el-form-item
            label="手机号"
            prop="customer_phone"
          >
            <div class="customer-search-container">
              <el-input
                v-model="formData.customer_phone"
                :disabled="!canEditPreorderField('customer_phone')"
                type="tel"
                placeholder="请输入手机号"
                :readonly="selectedCustomer !== null"
                @input="handleCustomerInput"
                @keyup.enter="handleCustomerEnter"
                @focus="showCustomerSearch = true"
              />
              <CustomerSearchDropdown
                :items="customerDropdownItems"
                :loading="customerSearching"
                :visible="showCustomerSearch && !selectedCustomer"
                :keyword="formData.customer_phone"
                :min-query-length="3"
                :create-min-query-length="11"
                @select="selectCustomer"
                @create="prepareNewCustomer"
              />
            </div>
          </el-form-item>
        </el-col>

        <el-col
          v-if="canViewPreorderField('customer_name')"
          :xs="12"
          :sm="12"
          :md="12"
          class="preorder-top-field"
        >
          <el-form-item
            label="姓名"
            prop="customer_name"
          >
            <CustomerNameLockInput
              ref="customerNameInputRef"
              v-model="formData.customer_name"
              :disabled="!canEditPreorderField('customer_name')"
              name="preorder-customer-name"
              placeholder="请输入客户姓名"
              maxlength="20"
              show-word-limit
              :selected="selectedCustomer !== null"
              :editing="customerNameEditing"
              :allow-unselected-edit="selectedCustomer === null"
              @unlock="enableCustomerNameEdit"
              @touchend="handleCustomerNameTouchEnd"
              @input="handleNameInput"
              @blur="handleCustomerNameBlur"
              @save="saveCustomerNameEdit"
              @clear="clearSelectedCustomer"
            />
          </el-form-item>
        </el-col>
      </el-row>

      <el-row :gutter="20">
        <el-col
          v-if="canViewPreorderField('store_name')"
          :xs="12"
          :sm="12"
          :md="12"
          class="preorder-top-field"
        >
          <el-form-item
            label="销售店铺"
            prop="store_id"
          >
            <el-select
              v-model="formData.store_id"
              :disabled="!canEditPreorderField('store_name')"
              placeholder="请选择店铺"
              class="w-full"
              filterable
              clearable
            >
              <el-option
                v-for="store in stores"
                :key="store.id"
                :label="store.name"
                :value="store.id"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col
          v-if="canViewPreorderField('operator_name')"
          :xs="12"
          :sm="12"
          :md="12"
          class="preorder-top-field"
        >
          <el-form-item
            label="预定人"
            prop="created_by"
          >
            <el-select
              v-model="formData.created_by"
              :disabled="!canEditPreorderField('operator_name')"
              placeholder="请选择预定人"
              class="w-full"
              filterable
              remote
              reserve-keyword
              :remote-method="searchOperatorOptions"
              clearable
              @focus="searchOperatorOptions('')"
            >
              <el-option
                v-for="operator in operators"
                :key="operator.id"
                :label="String(operator.name || operator.username || '')"
                :value="operator.id"
              />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 品牌 + 型号 -->
      <el-row :gutter="20">
        <el-col
          v-if="canViewPreorderField('brand_name')"
          :xs="12"
          :span="12"
        >
          <el-form-item
            label="品牌"
            prop="brand_id"
          >
            <el-select
              v-model="formData.brand_id"
              :disabled="!canEditPreorderField('brand_name')"
              placeholder="请选择品牌"
              class="w-full"
              filterable
              clearable
              @change="handleBrandChange"
            >
              <el-option
                v-for="brand in brands"
                :key="brand.id"
                :label="brand.name"
                :value="brand.id"
              />
            </el-select>
          </el-form-item>
        </el-col>

        <el-col
          v-if="canViewPreorderField('model_name')"
          :xs="12"
          :span="12"
        >
          <el-form-item
            label="型号"
            prop="model_id"
          >
            <el-select
              ref="modelSelectRef"
              v-model="formData.model_id"
              :disabled="!formData.brand_id || !canEditPreorderField('model_name')"
              placeholder="请选择型号"
              class="w-full"
              filterable
              clearable
              @change="handleModelChange"
            >
              <el-option
                v-for="model in filteredModels"
                :key="model.id"
                :label="model.name"
                :value="model.id"
              />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 颜色 + 内存 -->
      <el-row :gutter="20">
        <el-col
          v-if="canViewPreorderField('color_name')"
          :xs="12"
          :span="12"
        >
          <el-form-item
            label="颜色"
            prop="color_id"
          >
            <el-select
              v-model="formData.color_id"
              :disabled="!canEditPreorderField('color_name')"
              placeholder="请选择颜色"
              class="w-full"
              filterable
              clearable
            >
              <el-option
                v-for="color in colors"
                :key="color.id"
                :label="color.name"
                :value="color.id"
              />
            </el-select>
          </el-form-item>
        </el-col>

        <el-col
          v-if="canViewPreorderField('memory_size')"
          :xs="12"
          :span="12"
        >
          <el-form-item
            label="内存"
            prop="memory_id"
          >
            <el-select
              v-model="formData.memory_id"
              :disabled="!canEditPreorderField('memory_size')"
              placeholder="请选择内存"
              class="w-full"
              filterable
              clearable
            >
              <el-option
                v-for="memory in memories"
                :key="memory.id"
                :label="memory.size"
                :value="memory.id"
              />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 成色 + 预定时间/预计到货 -->
      <el-row :gutter="20">
        <el-col
          v-if="canViewPreorderField('is_new')"
          :xs="12"
          :span="12"
        >
          <el-form-item
            label="成色"
            prop="is_new"
          >
            <el-select
              v-model="formData.is_new"
              :disabled="!canEditPreorderField('is_new')"
              placeholder="请选择成色"
              class="w-full"
            >
              <el-option
                label="全新"
                :value="1"
              />
              <el-option
                label="二手"
                :value="0"
              />
            </el-select>
          </el-form-item>
        </el-col>

        <el-col
          v-if="canViewPreorderField('expected_arrival')"
          :xs="12"
          :span="12"
        >
          <el-form-item label="预计到货">
            <el-date-picker
              v-model="formData.expected_arrival"
              :disabled="!canEditPreorderField('expected_arrival')"
              type="date"
              placeholder="选择预计到货日期"
              class="w-full"
              :disabled-date="disabledDate"
            />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 售价 + 定金金额 -->
      <el-row :gutter="20">
        <el-col
          v-if="canViewPreorderField('total_price')"
          :xs="12"
          :span="12"
        >
          <el-form-item
            label="销售价格"
            prop="total_price"
          >
            <AmountInput
              v-model="formData.total_price"
              :disabled="!canEditPreorderField('total_price')"
              :min="0"
              placeholder="销售价格"
              class="w-full"
            />
          </el-form-item>
        </el-col>

        <el-col
          v-if="canViewPreorderField('deposit_amount')"
          :xs="12"
          :span="12"
        >
          <el-form-item
            label="定金金额"
            prop="deposit_amount"
          >
            <AmountInput
              v-model="formData.deposit_amount"
              :disabled="!canEditPreorderField('deposit_amount')"
              :min="0"
              placeholder="定金金额"
              class="w-full"
            />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 尾款显示 + 备注 -->
      <el-row :gutter="20">
        <el-col
          v-if="canShowRemainingAmount"
          :xs="12"
          :span="12"
        >
          <el-form-item label="尾款">
            <div class="remaining-amount-display">
              <span class="amount-value">¥{{ remainingAmount }}</span>
            </div>
          </el-form-item>
        </el-col>

        <el-col
          v-if="canViewPreorderField('remarks')"
          :xs="24"
          :span="12"
        >
          <el-form-item
            class="tf-form-field--wide"
            label="备注"
          >
            <el-input
              v-model="formData.remarks"
              :disabled="!canEditPreorderField('remarks')"
              class="tf-textarea"
              placeholder="请输入备注信息"
              :type="isEditMode ? 'textarea' : 'text'"
              :rows="isEditMode ? 2 : undefined"
            />
          </el-form-item>
        </el-col>
      </el-row>
    </el-form>

    <template #footer>
      <div class="tf-dialog-actions">
        <el-button
          type="default"
          @click="handleClose"
        >
          取消
        </el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="!canSubmitVisibleFields"
          @click="handleSubmit"
        >
          {{ isEditMode ? '保存' : '创建预定单' }}
        </el-button>
      </div>
    </template>
  </MobileDialog>
</template>

<script setup lang="ts">
import { usePagePermissions } from '@/composables/usePagePermissions'
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'

import type { FormInstance, FormItemRule } from 'element-plus'
import { ValidationRules } from '@/composables'
import { isMoneyInput, isEmptyInput, isValidPersonName, isValidMobilePhone, normalizePersonName, normalizePhoneDigits } from '@/utils/security'
import { preorderApi, Preorder } from '@/api/preorder'
import type { CreatePreorderParams } from '@/api/preorder'
import {
  canEditPreorderField,
  canViewPreorderField,
  pickVisiblePreorderFields,
  type PreorderFieldName
} from '../preorder-field-permissions'
import { unifiedApi } from '@/utils/unified-api'
import { searchOperators } from '@/services/reference-options'
import { createCustomerProfile, searchCustomerOptions } from '@/services/customer-options'
import { sortOptionsByOrder } from '@/utils/option-sort'
import { useAuthStore } from '@/stores/auth'
import CustomerNameLockInput from '@/components/common/CustomerNameLockInput.vue'
import CustomerSearchDropdown, { type CustomerSearchDropdownItem } from '@/components/common/CustomerSearchDropdown.vue'
import { logger } from '@/utils/logger'
import { TIME_FORMATS, TimeUtil } from '@/utils/time'
import { formatAmount } from '@/utils/format'
import type { CustomerOption } from '@/services/customer-options'
import type { ReferenceRecord } from '@/services/reference-options'
import type { ModalProps, PreorderFormDraft, SuccessEmits, UpdateVisibleEmits } from '@/types'
import { useNotification } from '@/composables/useNotification'
const customerPermissions = usePagePermissions('customers')

const globalNotifications = useNotification()


interface Props extends ModalProps {
  mode?: 'create' | 'edit'
  preorder?: Preorder | null
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'create',
  preorder: null
})
const emit = defineEmits<UpdateVisibleEmits & SuccessEmits>()
const authStore = useAuthStore()

const isEditMode = computed(() => props.mode === 'edit')
const modalTitle = computed(() => isEditMode.value ? '编辑预定单' : '新建预定单')

const dialogVisible = computed({
  get: () => props.visible,
  set: (value) => emit('update:visible', value)
})

const formRef = ref<FormInstance>()
const modelSelectRef = ref()
const customerNameInputRef = ref()
const submitting = ref(false)
const customerSearching = ref(false)
const showCustomerSearch = ref(false)

const customerSearchResults = ref<CustomerOption[]>([])
const customerDropdownItems = computed<CustomerSearchDropdownItem[]>(() => customerSearchResults.value.map(customer => ({
  id: customer.id,
  name: customer.name,
  phone: customer.phone,
  apple_id: customer.apple_id ?? undefined,
  member_number: customer.member_number ?? undefined,
  vip_level: customer.vip_level ?? undefined,
  id_card: customer.id_card ?? undefined
})))
const selectedCustomer = ref<CustomerOption | null>(null)
const customerNameEditing = ref(false)
const customerNameLastTapAt = ref(0)
const customerSearchTimeout = ref<number | null>(null)
const latestSearchKeyword = ref('')
const baseDataLoaded = ref(false)

const extractCustomerId = (payload: unknown): number | null => {
  if (!payload || typeof payload !== 'object') return null
  const record = payload as { id?: unknown, data?: { id?: unknown }, customer?: { id?: unknown } }
  const id = record.id ?? record.data?.id ?? record.customer?.id
  const numericId = Number(id)
  return Number.isInteger(numericId) && numericId > 0 ? numericId : null
}

const handleWindowClick = (event: MouseEvent) => {
  const target = event.target as HTMLElement | null
  if (!target?.closest('.customer-search-container')) {
    showCustomerSearch.value = false
  }
}

// 下拉数据
type PreorderReferenceOption = ReferenceRecord & { id: number }
const normalizeReferenceOptions = (records: ReferenceRecord[]): PreorderReferenceOption[] => records
  .map(record => ({ ...record, id: Number(record.id) }))
  .filter((record): record is PreorderReferenceOption => Number.isInteger(record.id) && record.id > 0)

const stores = ref<PreorderReferenceOption[]>([])
const brands = ref<PreorderReferenceOption[]>([])
const models = ref<PreorderReferenceOption[]>([])
const colors = ref<PreorderReferenceOption[]>([])
const memories = ref<PreorderReferenceOption[]>([])
const operators = ref<PreorderReferenceOption[]>([])

const formData = reactive<PreorderFormDraft>({
  customer_id: null,
  customer_phone: '',
  customer_name: '',
  store_id: null,
  created_by: null,
  brand_id: null,
  model_id: null,
  color_id: null,
  memory_id: null,
  is_new: 1,
  expected_arrival: null as string | null,
  total_price: null,
  deposit_amount: null,
  remarks: ''
})

const normalizeCustomerPhone = (phone: unknown) => normalizePhoneDigits(phone)

const preorderFormFields = {
  customer_id: 'customer_name',
  store_id: 'store_name',
  brand_id: 'brand_name',
  model_id: 'model_name',
  color_id: 'color_name',
  memory_id: 'memory_size',
  is_new: 'is_new',
  total_price: 'total_price',
  deposit_amount: 'deposit_amount',
  expected_arrival: 'expected_arrival',
  remarks: 'remarks',
  created_by: 'operator_name'
} as const

const requiredCreateFields: PreorderFieldName[] = [
  'customer_name',
  'customer_phone',
  'brand_name',
  'model_name',
  'color_name',
  'memory_size',
  'is_new',
  'deposit_amount'
]

const canSubmitVisibleFields = computed(() => (
  isEditMode.value || requiredCreateFields.every(canEditPreorderField)
))

const canShowRemainingAmount = computed(() => (
  canViewPreorderField('remaining_amount') &&
  canViewPreorderField('total_price') &&
  canViewPreorderField('deposit_amount')
))

type FormValidator = NonNullable<import('async-validator').RuleItem['validator']>

const validateCustomerPhone: FormValidator = (_rule, value, callback) => {
  const phone = String(value || '')
  if (selectedCustomer.value) {
    callback()
    return
  }
  if (!phone) {
    callback(new Error('请输入手机号'))
  } else if (!isValidMobilePhone(phone)) {
    callback(new Error('请输入有效的11位手机号'))
  } else {
    callback()
  }
}

const validateCustomerName: FormValidator = (_rule, value, callback) => {
  const name = String(value || '')
  if (selectedCustomer.value && !isEditMode.value) {
    callback()
    return
  }
  if (!name || !name.trim()) {
    callback(new Error('请输入客户姓名'))
  } else if (!isValidPersonName(name, 20) || name.trim().length < 2) {
    callback(new Error('请输入2至20字的单行客户姓名'))
  } else {
    callback()
  }
}

const validateDepositAmount: FormValidator = (_rule, value, callback) => {
  if (!isMoneyInput(value) || Number(value) <= 0) {
    callback(new Error('定金须为大于0、最多两位小数的金额'))
  } else {
    callback()
  }
}

const formRules: Record<string, FormItemRule[]> = {
  customer_phone: [
    ValidationRules.required('请输入手机号'),
    {
      validator: validateCustomerPhone,
      trigger: 'blur'
    }
  ],
  customer_name: [
    ValidationRules.required('请输入客户姓名'),
    {
      validator: validateCustomerName,
      trigger: 'blur'
    }
  ],
  store_id: [ValidationRules.required('请选择店铺')],
  brand_id: [ValidationRules.required('请选择品牌')],
  model_id: [ValidationRules.required('请选择型号')],
  color_id: [ValidationRules.required('请选择颜色')],
  memory_id: [ValidationRules.required('请选择内存')],
  deposit_amount: [
    ValidationRules.required('请输入定金金额'),
    {
      validator: validateDepositAmount,
      trigger: 'blur'
    }
  ],
  total_price: [{
    validator: (_rule, value, callback) => {
      callback(isEmptyInput(value) || (isMoneyInput(value) && Number(value) >= 0)
        ? undefined : new Error('销售价格须为大于等于0、最多两位小数的金额'))
    },
    trigger: 'blur'
  }]
}

// 过滤后的型号列表
const filteredModels = computed(() => {
  if (!formData.brand_id) return []
  return models.value.filter(m => Number(m.brand_id) === Number(formData.brand_id))
})

// 计算尾款
const remainingAmount = computed(() => {
  const price = Number(formData.total_price) || 0
  const deposit = Number(formData.deposit_amount) || 0

  if (!price) return '请先输入销售价格'
  if (!formData.deposit_amount || deposit === 0) return '请输入定金金额'

  const remaining = price - deposit
  return formatAmount(remaining)
})

// 预计到货日期不能早于今天。
const disabledDate = (date: Date) => {
  return TimeUtil.formatDatePickerValue(date, TIME_FORMATS.DATE) < TimeUtil.nowFormatted(TIME_FORMATS.DATE)
}

const formatDateOnly = (value: unknown) => {
  if (!value) return null
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  if (value instanceof Date) return TimeUtil.formatDatePickerValue(value, TIME_FORMATS.DATE)
  return TimeUtil.toDateInputValue(value as string | number)
}

// 加载基础数据
const loadBaseData = async () => {
  if (baseDataLoaded.value) {
    return
  }

  try {
    const options = await preorderApi.getPreorderOptions()
    const storesData = Array.isArray(options?.stores) ? options.stores : []
    const brandsData = Array.isArray(options?.brands) ? options.brands : []
    const modelsData = Array.isArray(options?.models) ? options.models : []
    const colorsData = Array.isArray(options?.colors) ? options.colors : []
    const memoriesData = Array.isArray(options?.memories) ? options.memories : []
    const operatorResponse = await searchOperators({ page: 1, page_size: 20 })
    const operatorData = Array.isArray(operatorResponse.data) ? operatorResponse.data : []
    const currentUser = authStore.user
    if (currentUser?.id && !operatorData.some(operator => Number(operator.id) === Number(currentUser.id))) {
      operatorData.push({
        id: currentUser.id,
        name: currentUser.name || currentUser.username,
        username: currentUser.username
      })
    }

    stores.value = sortOptionsByOrder(normalizeReferenceOptions(storesData))
    brands.value = sortOptionsByOrder(normalizeReferenceOptions(brandsData))
    models.value = sortOptionsByOrder(normalizeReferenceOptions(Array.isArray(modelsData) ? modelsData : []))
    colors.value = sortOptionsByOrder(normalizeReferenceOptions(Array.isArray(colorsData) ? colorsData : []))
    memories.value = sortOptionsByOrder(normalizeReferenceOptions(Array.isArray(memoriesData) ? memoriesData : []), { labelKeys: ['size', 'capacity', 'name'] })
    operators.value = sortOptionsByOrder(normalizeReferenceOptions(operatorData))
    baseDataLoaded.value = true
  } catch (err) {
    logger.error('加载基础数据失败:', err)
    stores.value = []
    brands.value = []
    models.value = []
    colors.value = []
    memories.value = []
    operators.value = []
    globalNotifications.error('预订单选项加载失败，请刷新后重试')
  }
}

const searchOperatorOptions = async (keyword = '') => {
  try {
    const response = await searchOperators({
      keyword: keyword.trim() || undefined,
      page: 1,
      page_size: 20
    })
    if (response.success && Array.isArray(response.data)) {
      operators.value = sortOptionsByOrder(normalizeReferenceOptions(response.data))
    }
  } catch (error) {
    logger.error('远程加载预定人失败:', error)
    operators.value = []
  }
}

// 品牌变更
const handleBrandChange = () => {
  formData.model_id = null
  nextTick(() => {
    modelSelectRef.value?.focus()
  })
}

// 型号变更
const handleModelChange = () => {
  // 颜色和内存不需要联动清空
}

// 客户输入处理
const handleCustomerInput = (value: string) => {
  const cleanedValue = normalizeCustomerPhone(value)
  formData.customer_phone = cleanedValue

  if (customerSearchTimeout.value) {
    clearTimeout(customerSearchTimeout.value)
  }

  customerSearchResults.value = []

  if (!cleanedValue) {
    selectedCustomer.value = null
    return
  }

  if (selectedCustomer.value && normalizeCustomerPhone(selectedCustomer.value.phone) !== cleanedValue) {
    selectedCustomer.value = null
    formData.customer_id = null
  }

  if (cleanedValue.length >= 3) {
    customerSearchTimeout.value = window.setTimeout(() => {
      searchCustomers(cleanedValue)
    }, 300)
  }
}

// 姓名输入处理
const handleNameInput = (value: string) => {
  formData.customer_name = normalizePersonName(value, 20)
}

const enableCustomerNameEdit = () => {
  if (!customerPermissions.requirePermission('edit')) return
  if (!selectedCustomer.value) return
  customerNameEditing.value = true
  nextTick(() => customerNameInputRef.value?.focus?.())
}

const handleCustomerNameTouchEnd = () => {
  if (!customerPermissions.requirePermission('edit')) return
  const now = Date.now()
  const interval = now - customerNameLastTapAt.value
  customerNameLastTapAt.value = now
  if (interval > 0 && interval < 320) enableCustomerNameEdit()
}

const handleCustomerNameBlur = () => {
  if (customerNameEditing.value && selectedCustomer.value) {
    void saveCustomerNameEdit()
  }
}

const saveCustomerNameEdit = async () => {
  if (!customerPermissions.requirePermission('edit')) return
  if (!selectedCustomer.value) {
    customerNameEditing.value = false
    return
  }

  const normalizedName = normalizePersonName(formData.customer_name, 20)
  if (!normalizedName) {
    globalNotifications.warning('客户姓名不能为空')
    return
  }

  if (!isValidPersonName(normalizedName, 20)) {
    globalNotifications.warning('请输入1至20字的单行客户姓名')
    return
  }

  if (normalizedName === normalizePersonName(selectedCustomer.value.name || '', 20)) {
    customerNameEditing.value = false
    return
  }

  try {
    const response = await unifiedApi.put(`/customers/${selectedCustomer.value.id}`, {
      name: normalizedName
    })
    if (!response.success) throw new Error(response.message || '更新客户失败')
    formData.customer_name = normalizedName
    selectedCustomer.value.name = normalizedName
    globalNotifications.success('客户姓名更新成功')
  } catch (error: unknown) {
    globalNotifications.error(error instanceof Error ? error.message : '更新客户失败')
  } finally {
    customerNameEditing.value = false
  }
}

// 客户回车搜索
const handleCustomerEnter = () => {
  if (formData.customer_phone.length >= 3) {
    searchCustomers(formData.customer_phone)
  }
}

// 搜索客户
const searchCustomers = async (keyword: string) => {
  if (!keyword || keyword.length < 3) return

  latestSearchKeyword.value = keyword
  customerSearching.value = true
  try {
    const records = await searchCustomerOptions(keyword, 'sales')
    if (latestSearchKeyword.value === keyword) {
      customerSearchResults.value = records
    }
  } catch (err) {
    logger.error('搜索客户失败:', err)
    if (latestSearchKeyword.value === keyword) {
      customerSearchResults.value = []
    }
  } finally {
    if (latestSearchKeyword.value === keyword) {
      customerSearching.value = false
    }
  }
}

// 选择客户
const selectCustomer = (customer: CustomerSearchDropdownItem) => {
  const selected: CustomerOption = { ...customer }
  selectedCustomer.value = selected
  formData.customer_id = selected.id
  formData.customer_name = normalizePersonName(selected.name, 20)
  formData.customer_phone = normalizeCustomerPhone(selected.phone)
  showCustomerSearch.value = false
  customerSearchResults.value = []
  customerNameEditing.value = false

  nextTick(() => {
    formRef.value?.clearValidate('customer_phone')
    formRef.value?.clearValidate('customer_name')
  })
}

const prepareNewCustomer = () => {
  if (!customerPermissions.requirePermission('create')) return
  showCustomerSearch.value = false
  nextTick(() => customerNameInputRef.value?.focus?.())
}

// 清除选择的客户
const clearSelectedCustomer = () => {
  selectedCustomer.value = null
  formData.customer_id = null
  formData.customer_name = ''
  formData.customer_phone = ''
  showCustomerSearch.value = false
  customerSearchResults.value = []
  customerNameEditing.value = false
}

// 重置表单
const resetForm = () => {
  if (customerSearchTimeout.value) {
    clearTimeout(customerSearchTimeout.value)
    customerSearchTimeout.value = null
  }
  latestSearchKeyword.value = ''
  customerNameEditing.value = false
  customerNameLastTapAt.value = 0

  Object.assign(formData, {
    customer_id: null,
    customer_phone: '',
    customer_name: '',
    store_id: null,
    created_by: authStore.user?.id || null,
    brand_id: null,
    model_id: null,
    color_id: null,
    memory_id: null,
    is_new: 1,
    expected_arrival: null,
    total_price: null,
    deposit_amount: null,
    remarks: ''
  })
  selectedCustomer.value = null
  customerSearchResults.value = []
  showCustomerSearch.value = false
}

// 填充编辑数据
const fillFormData = (preorder: Preorder) => {
  Object.assign(formData, {
    store_id: preorder.store_id || null,
    created_by: preorder.created_by || preorder.preorder_person_id || authStore.user?.id || null,
    customer_id: preorder.customer_id || null,
    customer_name: normalizePersonName(preorder.customer_name || '', 20),
    customer_phone: normalizeCustomerPhone(preorder.customer_phone || ''),
    brand_id: preorder.brand_id || null,
    model_id: preorder.model_id || null,
    color_id: preorder.color_id || null,
    memory_id: preorder.memory_id || null,
    is_new: preorder.is_new !== undefined ? preorder.is_new : 1,
    total_price: Number(preorder.total_price ?? 0),
    deposit_amount: Number(preorder.deposit_amount ?? 0),
    expected_arrival: preorder.expected_arrival || preorder.arrival_date || null,
    remarks: preorder.remarks || ''
  })
  selectedCustomer.value = preorder.customer_id ? {
    id: preorder.customer_id,
    name: normalizePersonName(preorder.customer_name || '', 20),
    phone: normalizeCustomerPhone(preorder.customer_phone || '')
  } : null
}

// 提交表单
const handleSubmit = async () => {
  if (submitting.value) return
  if (!formRef.value) return
  if (!canSubmitVisibleFields.value) {
    globalNotifications.error('当前字段权限不足，无法提交预定所需字段')
    return
  }

  try {
    await formRef.value.validate()
  } catch {
    return
  }

  submitting.value = true
  try {
    if (isEditMode.value) {
      await handleEditSubmit()
    } else {
      await handleCreateSubmit()
    }
    emit('success')
    handleClose()
  } catch (err: unknown) {
    logger.error('提交失败:', err)
    globalNotifications.error(err instanceof Error ? err.message : '操作失败')
  } finally {
    submitting.value = false
  }
}

// 创建预定单
const handleCreateSubmit = async () => {
  let customerId = formData.customer_id
  const normalizedCustomerPhone = normalizeCustomerPhone(formData.customer_phone)
  const normalizedCustomerName = normalizePersonName(formData.customer_name, 20)

  formData.customer_name = normalizedCustomerName

  if (!selectedCustomer.value && normalizedCustomerName && normalizedCustomerPhone) {
    if (!isValidMobilePhone(normalizedCustomerPhone)) {
      throw new Error('请输入有效的手机号码')
    }

    if (!customerPermissions.requirePermission('create')) throw new Error('缺少新增客户权限')
    const customerResponse = await createCustomerProfile({
      name: normalizedCustomerName,
      phone: normalizedCustomerPhone
    })
    customerId = extractCustomerId(customerResponse.data)
  } else if (selectedCustomer.value) {
    customerId = formData.customer_id
  }

  if (!customerId) {
    throw new Error('客户信息保存失败')
  }

  const payload = pickVisiblePreorderFields({
    customer_id: customerId,
    store_id: formData.store_id,
    created_by: formData.created_by,
    brand_id: formData.brand_id,
    model_id: formData.model_id,
    color_id: formData.color_id,
    memory_id: formData.memory_id,
    is_new: formData.is_new,
    total_price: formData.total_price,
    deposit_amount: formData.deposit_amount,
    expected_arrival: formatDateOnly(formData.expected_arrival),
    remarks: formData.remarks
  }, preorderFormFields, canEditPreorderField)

  await preorderApi.createPreorder(payload as CreatePreorderParams)
}

// 编辑预定单
const handleEditSubmit = async () => {
  if (!props.preorder) return

  let customerId = formData.customer_id
  const normalizedCustomerPhone = normalizeCustomerPhone(formData.customer_phone)
  const normalizedCustomerName = normalizePersonName(formData.customer_name, 20)

  formData.customer_name = normalizedCustomerName

  if (canEditPreorderField('customer_name') &&
      ((normalizedCustomerName && normalizedCustomerName !== normalizePersonName(props.preorder?.customer_name || '', 20)) ||
      (normalizedCustomerPhone && normalizedCustomerPhone !== normalizeCustomerPhone(props.preorder?.customer_phone)))) {
    if (normalizedCustomerPhone) {
      if (!isValidMobilePhone(normalizedCustomerPhone)) {
        throw new Error('请输入有效的手机号码')
      }

      const customers = await searchCustomerOptions(normalizedCustomerPhone, 'sales')
      const existingCustomer = customers.find(c => normalizeCustomerPhone(c.phone) === normalizedCustomerPhone)

      if (existingCustomer) {
        customerId = existingCustomer.id
        if (normalizePersonName(existingCustomer.name, 20) !== normalizedCustomerName) {
          if (!customerPermissions.requirePermission('edit')) throw new Error('缺少编辑客户权限')
          await unifiedApi.put(`/customers/${customerId}`, { name: normalizedCustomerName })
        }
      } else if (normalizedCustomerName) {
        if (!customerPermissions.requirePermission('create')) throw new Error('缺少新增客户权限')
        const newCustomerRes = await createCustomerProfile({
          name: normalizedCustomerName,
          phone: normalizedCustomerPhone
        })
        customerId = extractCustomerId(newCustomerRes.data)
      }
    }
  }

  if (canEditPreorderField('customer_name') && !customerId) {
    throw new Error('客户信息保存失败')
  }

  const editableValues = {
    customer_id: customerId ?? undefined,
    store_id: formData.store_id ?? undefined,
    created_by: formData.created_by ?? undefined,
    brand_id: formData.brand_id ?? undefined,
    model_id: formData.model_id ?? undefined,
    color_id: formData.color_id ?? undefined,
    memory_id: formData.memory_id ?? undefined,
    is_new: formData.is_new,
    total_price: formData.total_price ?? undefined,
    deposit_amount: formData.deposit_amount ?? undefined,
    expected_arrival: formatDateOnly(formData.expected_arrival) ?? undefined,
    remarks: formData.remarks
  }

  const payload = pickVisiblePreorderFields(editableValues, preorderFormFields, canEditPreorderField)

  await preorderApi.updatePreorder(props.preorder.id, payload)
}

// 关闭对话框
const handleClose = () => {
  formRef.value?.resetFields()
  resetForm()
  dialogVisible.value = false
}

// 监听对话框打开
watch(() => props.visible, (visible) => {
  if (visible) {
    loadBaseData()
    if (isEditMode.value && props.preorder) {
      fillFormData(props.preorder)
    } else {
      resetForm()
    }
    return
  }

  resetForm()
}, { immediate: true })

// 监听预定单数据变化
watch(() => props.preorder, (preorder) => {
  if (isEditMode.value && preorder && props.visible) {
    fillFormData(preorder)
  }
}, { immediate: true })

onMounted(() => {
  window.addEventListener('click', handleWindowClick)
})

onBeforeUnmount(() => {
  if (customerSearchTimeout.value) {
    clearTimeout(customerSearchTimeout.value)
    customerSearchTimeout.value = null
  }
  window.removeEventListener('click', handleWindowClick)
})
</script>

<style scoped lang="scss">
.preorder-form {
  :deep(.el-row) {
    margin-bottom: 0;
  }

  :deep(.el-col) {
    padding: 0;
  }
}

.customer-search-container {
  position: relative;
  width: 100%;

  .customer-search-results {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    max-height: 250px;
    overflow-y: auto;
    background: white;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
    z-index: 1000;
    margin-top: 4px;

    .search-loading {
      padding: 12px 16px;
      text-align: center;
      color: var(--color-info);
      font-size: var(--tf-type-scale-14);
    }

    .customer-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      cursor: pointer;
      border-bottom: 1px solid var(--tf-color-gray-200);
      transition: background 0.2s;

      &:hover {
        background: var(--tf-color-surface);
      }

      &:last-child {
        border-bottom: none;
      }

      .customer-info {
        flex: 1;

        .customer-name {
          font-size: var(--tf-type-scale-14);
          font-weight: 500;
          color: var(--color-text-primary);
          margin-bottom: 4px;
        }

        .customer-phone {
          font-size: var(--tf-type-scale-12);
          color: var(--color-info);
        }
      }

      .customer-select {
        color: var(--color-success);
        font-size: var(--tf-type-scale-16);
      }
    }

    .no-customer-hint {
      padding: 12px 16px;
      text-align: center;
      color: var(--color-info);
      font-size: var(--tf-type-scale-13);

      i {
        margin-right: 4px;
      }
    }
  }
}

.remaining-amount-display {
  display: flex;
  align-items: center;
  height: 32px;
  padding: 0 11px;
  background: var(--tf-color-surface);
  border: 1px solid var(--color-border);
  border-radius: 4px;
  color: var(--color-text-regular);

  .amount-value {
    font-size: var(--tf-type-scale-14);
    font-weight: 500;
    color: var(--color-primary);
  }
}

// 手机端优化
@media (max-width: 767px) {
  .preorder-form {
    :deep(.el-form-item) {
      margin-bottom: 16px;

      .el-form-item__label {
        font-size: var(--tf-type-scale-13);
        padding-bottom: 4px;
      }

      .el-input__inner,
      .el-select .el-input__inner,
      .el-textarea__inner {
        font-size: var(--tf-type-scale-14);
      }
    }

    :deep(.el-row) {
      .el-col {
        &:not(:last-child) {
          margin-bottom: 16px;
        }
      }
    }
  }

  .customer-search-container {
    .customer-search-results {
      max-height: 200px;

      .customer-item {
        padding: 10px 12px;

        .customer-info {
          .customer-name {
            font-size: var(--tf-type-scale-13);
          }

          .customer-phone {
            font-size: var(--tf-type-scale-11);
          }
        }
      }

      .no-customer-hint {
        padding: 10px 12px;
        font-size: var(--tf-type-scale-12);
      }
    }
  }

  .remaining-amount-display {
    height: 36px;
    font-size: var(--tf-type-scale-13);

    .amount-value {
      font-size: var(--tf-type-scale-15);
    }
  }
}
</style>
