<template>
  <div
    class="batch-sale-form"
    :inert="disabled || submitting"
  >
    <div class="form-header">
      <h3>批量销售信息 ({{ selectedCount }}台)</h3>
      <el-button
        type="info"
        plain
        :disabled="submitting"
        @click="emit('clear-selection')"
      >
        <i class="fas fa-times" />
        清空选择
      </el-button>
    </div>

    <div class="sale-form-grid">
      <div class="form-section">
        <h4>客户信息</h4>
        <div class="form-row customer-fields">
          <div
            v-if="canViewField('customer_phone')"
            class="form-group"
          >
            <label class="form-label required">客户电话</label>
            <div class="customer-search-container">
              <el-input
                v-model="batchSaleForm.customer_phone"
                class="batch-customer-phone-input"
                type="tel"
                placeholder="请输入用户手机号"
                required
                :readonly="selectedCustomer !== null"
                :class="{ locked: selectedCustomer !== null }"
                title="已选择客户后不可修改，请清除后重新选择"
                @input="emit('phone-input')"
                @focus="showCustomerSearch = true"
                @blur="emit('phone-blur')"
              />
              <CustomerSearchDropdown
                :items="customerSearchResults"
                :loading="customerSearching"
                :visible="showCustomerSearch && !selectedCustomer"
                :keyword="batchSaleForm.customer_phone"
                :min-query-length="2"
                :create-min-query-length="11"
                @select="emit('select-customer', $event as BatchCustomer)"
                @create="emit('create-customer')"
              />
            </div>
          </div>
          <div
            v-if="canViewField('customer_name')"
            class="form-group"
          >
            <label class="form-label required">客户姓名</label>
            <CustomerNameLockInput
              ref="customerNameInputRef"
              v-model="batchSaleForm.customer_name"
              name="batch-customer-name"
              :selected="selectedCustomer !== null"
              :editing="customerNameEditing"
              :creating="customerCreating"
              @unlock="emit('enable-name-edit', $event)"
              @touchend="emit('name-touch-end', $event)"
              @input="emit('name-input', $event)"
              @blur="emit('disable-name-edit')"
              @save="emit('save-name')"
              @clear="emit('clear-customer')"
            />
          </div>
          <div
            v-if="canViewField('customer_apple_id')"
            class="form-group customer-apple-id"
          >
            <label class="form-label">Apple ID</label>
            <el-input
              v-model="batchSaleForm.apple_id"
              :readonly="!!selectedCustomer && !customerPermissions.canEdit.value"
              class="batch-apple-id-input"
              placeholder="请输入Apple ID（手机号或邮箱）"
              @input="emit('apple-id-input', $event)"
            />
          </div>
        </div>
      </div>

      <div class="form-section">
        <h4>销售信息</h4>
        <div class="form-row sales-fields">
          <div
            v-if="canViewField('sale_price')"
            class="form-group"
          >
            <label class="form-label">统一销售价</label>
            <div class="unified-price-control tf-dialog-toolbar">
              <AmountInput
                v-model="unifiedSalePrice"
                class="price-input-number unified-price-input"
                placeholder="统一售价"
                :min="0.01"
                :step="0.01"
                :disabled="submitting"
              />
              <el-button
                type="primary"
                native-type="button"
                plain
                :disabled="submitting || !batchSaleForm.sale_price || Number(batchSaleForm.sale_price) <= 0 || batchItems.length === 0"
                @click="emit('apply-unified-sale-price', batchSaleForm.sale_price)"
              >
                应用
              </el-button>
            </div>
          </div>
          <div
            v-if="canViewField('store_id')"
            class="form-group"
          >
            <label class="form-label required">销售店铺</label>
            <el-select
              v-model="batchSaleForm.store_id"
              class="form-control"
              placeholder="请选择销售店铺"
              required
            >
              <el-option
                v-for="store in stores"
                :key="store.id"
                :label="store.name"
                :value="String(store.id)"
              />
            </el-select>
          </div>
          <div
            v-if="canViewField('operator_id')"
            class="form-group"
          >
            <label class="form-label required">销售员</label>
            <el-select
              v-model="batchSaleForm.operator_id"
              class="form-control"
              placeholder="请选择销售员"
              required
              filterable
              remote
              reserve-keyword
              :remote-method="(query: string) => emit('operator-search', query)"
              @focus="emit('operator-search', '')"
            >
              <el-option
                v-for="operator in operators"
                :key="operator.id"
                :label="`${operator.name || operator.username}${isCurrentUser(operator) ? ' (当前用户)' : ''}`"
                :value="String(operator.id)"
              />
            </el-select>
          </div>
          <div
            v-if="canViewField('sale_time')"
            class="form-group"
          >
            <label class="form-label required">销售日期</label>
            <el-date-picker
              v-model="batchSaleForm.sale_time"
              type="date"
              class="form-control"
              placeholder="请选择销售日期"
              :format="TIME_FORMATS.DATE"
              :value-format="TIME_FORMATS.DATE"
              :clearable="false"
            />
          </div>
        </div>
      </div>

      <div class="form-section batch-items-section">
        <h4>设备价格明细</h4>
        <div
          v-if="isMobile"
          class="batch-items-cards"
        >
          <article
            v-for="(item, index) in batchItems"
            :key="item.phone_id"
            class="batch-item-card"
            :aria-label="`第${index + 1}台设备`"
          >
            <div class="batch-item-heading">
              <span class="table-number-badge batch-item-number">{{ index + 1 }}</span>
              <div class="batch-item-device">
                <strong>{{ deviceName(item) }}</strong>
                <small><span class="batch-identifier-label">IMEI：</span>{{ item.imei || `设备ID ${item.phone_id}` }}</small>
              </div>
            </div>
            <div class="batch-item-prices">
              <div
                v-if="canViewPrice && canViewField('purchase_cost')"
                class="form-group"
              >
                <label
                  class="form-label"
                  :for="`batch-cost-${item.phone_id}`"
                >入库价格</label>
                <AmountInput
                  :id="`batch-cost-${item.phone_id}`"
                  :model-value="numberValue(item.purchase_cost)"
                  class="price-input-number"
                  :min="0"
                  :step="0.01"
                  :disabled="submitting"
                  @update:model-value="updateItemPrice(item, 'purchase_cost', $event)"
                />
              </div>
              <div
                v-if="canViewField('sale_price')"
                class="form-group"
              >
                <label
                  class="form-label required"
                  :for="`batch-price-${item.phone_id}`"
                >销售价格</label>
                <AmountInput
                  :id="`batch-price-${item.phone_id}`"
                  :model-value="numberValue(item.sale_price)"
                  class="price-input-number"
                  :min="0.01"
                  :step="0.01"
                  :disabled="submitting"
                  placeholder="请输入"
                  @update:model-value="updateItemPrice(item, 'sale_price', $event)"
                />
              </div>
            </div>
            <div
              v-if="canViewPrice && canViewField('sale_price')"
              class="batch-item-profit"
            >
              <span>单台利润</span>
              <span
                class="item-profit"
                :class="{ negative: isLoss(item) }"
              >{{ formatItemProfit(item) }}</span>
            </div>
          </article>
        </div>
        <div
          v-else
          class="batch-items-table-wrap"
        >
          <el-table
            :data="batchItems"
            class="data-table batch-items-table"
            border
            row-key="phone_id"
          >
            <el-table-column
              label="设备"
              min-width="230"
            >
              <template #default="{ row }">
                <div class="batch-item-device batch-table-device">
                  <strong>{{ deviceName(row) }}</strong>
                  <small><span class="batch-identifier-label">IMEI：</span>{{ row.imei || `设备ID ${row.phone_id}` }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column
              v-if="canViewPrice && canViewField('purchase_cost')"
              label="入库价格"
              width="120"
            >
              <template #default="{ row }">
                <AmountInput
                  :model-value="numberValue(row.purchase_cost)"
                  class="price-input-number"
                  :min="0"
                  :step="0.01"
                  :disabled="submitting"
                  aria-label="入库价格"
                  @update:model-value="updateItemPrice(row, 'purchase_cost', $event)"
                />
              </template>
            </el-table-column>
            <el-table-column
              v-if="canViewField('sale_price')"
              label="销售价格 *"
              width="120"
            >
              <template #default="{ row }">
                <AmountInput
                  :model-value="numberValue(row.sale_price)"
                  class="price-input-number"
                  :min="0.01"
                  :step="0.01"
                  :disabled="submitting"
                  aria-label="销售价格"
                  placeholder="请输入"
                  @update:model-value="updateItemPrice(row, 'sale_price', $event)"
                />
              </template>
            </el-table-column>
            <el-table-column
              v-if="canViewPrice && canViewField('sale_price')"
              label="单台利润"
              width="110"
            >
              <template #default="{ row }">
                <span
                  class="item-profit"
                  :class="{ negative: isLoss(row) }"
                >{{ formatItemProfit(row) }}</span>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>

      <div class="form-section">
        <h4>支付信息</h4>
        <div class="form-row payment-fields">
          <div
            v-if="canViewField('payment_method')"
            class="form-group"
          >
            <label class="form-label required">支付方式</label>
            <PaymentMethodSelect
              v-model="batchSaleForm.payment_method"
              variant="batch-sale"
              class="form-control"
              placeholder="请选择支付方式"
              required
            />
          </div>
          <div
            v-if="canViewField('payment_method') && hasPaymentChannelOptions(batchSaleForm.payment_method)"
            class="form-group"
          >
            <label class="form-label">支付渠道</label>
            <PaymentChannelSelect
              v-model="batchSaleForm.payment_channel"
              :payment-method="batchSaleForm.payment_method"
              class="form-control"
              placeholder="请选择支付渠道"
            />
          </div>
        </div>
        <div
          v-if="canViewField('transaction_no') && requiresTransactionNumber(batchSaleForm.payment_method)"
          class="form-row"
        >
          <div class="form-group">
            <label class="form-label">交易流水号</label>
            <el-input
              v-model="batchSaleForm.transaction_no"
              class="batch-transaction-input"
              placeholder="请输入交易流水号（可选）"
            />
          </div>
        </div>
      </div>

      <div
        v-if="batchItems.length > 0 && (canViewPrice && batchItems.some(item => Number(item.sale_price) > 0) || additionalGoods?.length && (canViewPrice || showSalesAccessoryPrice))"
        class="form-section"
      >
        <h4>利润计算</h4>
        <SalesProfitSummary
          :lines="profitLines"
          :goods="additionalGoods"
          :show-phone-sale-price="canViewField('sale_price')"
          :show-phone-cost="canViewPrice"
          :show-goods="showGoods"
          :show-sales-accessory-price="showSalesAccessoryPrice"
        />
      </div>

      <div class="form-section">
        <h4>备注信息</h4>
        <el-input
          v-model="batchSaleForm.remarks"
          class="tf-textarea"
          type="textarea"
          :rows="2"
          :disabled="submitting"
          aria-label="备注信息"
          placeholder="请输入备注信息（可选）"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { usePagePermissions } from '@/composables/usePagePermissions'
import { TIME_FORMATS } from '@/utils/time'
import { computed, ref } from 'vue'
import CustomerNameLockInput from '@/components/common/CustomerNameLockInput.vue'
import CustomerSearchDropdown from '@/components/common/CustomerSearchDropdown.vue'
import { PaymentChannelSelect, PaymentMethodSelect } from '@/components/payment'
import { hasPaymentChannelOptions, requiresTransactionNumber } from '@/constants/paymentMethods'
import { formatAmount } from '@/utils/format'
import { isMoneyInput } from '@/utils/security'
import { useMobile } from '@/composables/mobile'
import SalesProfitSummary from './SalesProfitSummary.vue'
import type { CheckoutGoodsDraft } from '@/types/sales-checkout'
import type { Operator, Store } from '@/types'
import type { BatchCustomer, BatchSaleFormData, BatchSaleItem, SalesProfitLine } from '../types'

const customerPermissions = usePagePermissions('customers')

const props = defineProps<{
  disabled?: boolean
  form: BatchSaleFormData
  selectedCount: number
  batchItems: BatchSaleItem[]
  selectedCustomer: BatchCustomer | null
  customerSearchResults: BatchCustomer[]
  customerSearching: boolean
  showCustomerSearch: boolean
  customerCreating: boolean
  customerNameEditing: boolean
  stores: Store[]
  operators: Operator[]
  submitting: boolean
  canViewField: (_fieldName: string) => boolean
  canViewPrice: boolean
  showGoods: boolean
  showSalesAccessoryPrice?: boolean
  isCurrentUser: (_operator: Operator) => boolean
  additionalGoods?: CheckoutGoodsDraft[]
}>()

const emit = defineEmits<{
  'update:showCustomerSearch': [value: boolean]
  'clear-selection': []
  'enable-name-edit': [event: MouseEvent]
  'name-touch-end': [event: TouchEvent]
  'name-input': [value: string]
  'disable-name-edit': []
  'save-name': []
  'clear-customer': []
  'continue-selection': []
  'apply-unified-sale-price': [value: string]
  'update-batch-item': [payload: {
    phoneId: number
    field: 'purchase_cost' | 'sale_price'
    value: string
  }]
  'phone-input': []
  'phone-blur': []
  'select-customer': [customer: BatchCustomer]
  'create-customer': []
  'apple-id-input': [value: string]
  'operator-search': [value: string]
  submit: []
}>()

const batchSaleForm = props.form
const { isMobile } = useMobile()
const customerNameInputRef = ref<HTMLInputElement | null>(null)
const unifiedSalePrice = computed<number | undefined>({
  get: () => {
    const value = Number(batchSaleForm.sale_price)
    return Number.isFinite(value) && value > 0 ? value : undefined
  },
  set: value => {
    batchSaleForm.sale_price = value === undefined ? '' : String(value)
  }
})

const numberValue = (value: string) => {
  const parsed = Number(value)
  return value !== '' && Number.isFinite(parsed) ? parsed : undefined
}
const showCustomerSearch = computed({
  get: () => props.showCustomerSearch,
  set: value => emit('update:showCustomerSearch', value)
})
const profitLines = computed<SalesProfitLine[]>(() => props.batchItems.map(item => ({
  key: `phone:${item.phone_id}`,
  name: deviceName(item),
  purchase_cost: isMoneyInput(item.purchase_cost) ? Number(item.purchase_cost) : null,
  sale_price: isMoneyInput(item.sale_price) && Number(item.sale_price) > 0 ? Number(item.sale_price) : null
})))

const itemProfit = (item: BatchSaleItem) => {
  if (!isMoneyInput(item.purchase_cost) || !isMoneyInput(item.sale_price) || Number(item.sale_price) <= 0) return null
  return (Math.round(Number(item.sale_price) * 100) - Math.round(Number(item.purchase_cost) * 100)) / 100
}
const formatItemProfit = (item: BatchSaleItem) => {
  const profit = itemProfit(item)
  return profit === null ? '待核对' : `¥${formatAmount(profit)}`
}
const isLoss = (item: BatchSaleItem) => (itemProfit(item) ?? 0) < 0
const deviceName = (item: BatchSaleItem) => (
  [item.brand, item.model, item.memory].filter(Boolean).join(' ') || '未命名设备'
)
const updateItemPrice = (
  item: BatchSaleItem,
  field: 'purchase_cost' | 'sale_price',
  value: number | null | undefined
) => emit('update-batch-item', { phoneId: item.phone_id, field, value: String(value ?? '') })

defineExpose({ input: customerNameInputRef })
</script>

<style scoped lang="scss" src="../styles/sales-batch-form.scss"></style>
