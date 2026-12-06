<template>
  <div
    v-if="rows.length"
    class="sales-profit-summary"
  >
    <div class="sales-profit-summary__scroll">
      <div
        class="sales-profit-summary__table"
        :class="{ 'sales-profit-summary__table--difference': showPriceDifference }"
        role="table"
        aria-label="销售金额及利润明细"
      >
        <div
          class="sales-profit-summary__row sales-profit-summary__row--header"
          role="row"
        >
          <span role="columnheader">项目</span>
          <span role="columnheader">数量</span>
          <span role="columnheader">{{ showGoods && goods.length ? '参考进价' : '进价' }}</span>
          <span role="columnheader">销售单价</span>
          <span role="columnheader">销售小计</span>
          <span
            v-if="showPriceDifference"
            role="columnheader"
          >价格差额</span>
          <span role="columnheader">利润</span>
        </div>
        <div
          v-for="line in rows"
          :key="line.key"
          class="sales-profit-summary__row"
          role="row"
        >
          <span
            class="sales-profit-summary__name"
            role="cell"
            :title="line.name"
          >
            <strong>{{ line.saleType ? '商品' : '手机' }}</strong>
            <span>{{ line.name }}</span>
            <em
              v-if="line.saleType && showGoodsType"
              :class="line.saleType === 'gift' ? 'is-gift' : 'is-sale'"
            >
              {{ line.saleType === 'gift' ? '赠送' : '购买' }}
            </em>
          </span>
          <span role="cell">{{ line.quantity ?? '无权查看' }}</span>
          <span role="cell">{{ money(line.unitCost, line.showCost) }}</span>
          <span role="cell">{{ money(line.unitPrice, line.showPrice, '待填写') }}</span>
          <span role="cell">{{ money(line.revenue, line.showRevenue, '待填写') }}</span>
          <span
            v-if="showPriceDifference"
            role="cell"
          >
            <span
              v-if="line.priceDifference"
              :class="['status-badge', saleDifferenceBadgeClass(line.priceDifference)]"
            >{{ priceDifferenceText(line.priceDifference) }}</span>
            <template v-else>—</template>
          </span>
          <span
            role="cell"
            :class="profitClass(line.profit)"
          >{{ money(line.profit, line.showProfit) }}</span>
        </div>
      </div>
    </div>
    <div class="sales-profit-summary__totals">
      <span>总成本 <strong>{{ money(totalCost, showTotalCost) }}</strong></span>
      <span>整单销售额 <strong>{{ money(totalRevenue, showRevenue, '待填写') }}</strong></span>
      <span :class="profitClass(totalProfit)">
        总利润 <strong>{{ money(totalProfit, showTotalProfit) }}</strong>
      </span>
      <span :class="profitClass(totalProfit)">
        利润率 <strong>{{ !showTotalProfit ? '无权查看' : (totalMargin ?? '待核对') }}</strong>
      </span>
    </div>
    <p
      v-if="costHint"
      class="sales-profit-summary__hint"
    >
      {{ costHint }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { canViewAccessoryField, canViewCheckoutPriceDifference } from '@/components/accessory-field-permissions'
import { formatAmount } from '@/utils/format'
import { priceDifferenceText, saleDifferenceBadgeClass } from '@/utils/query-goods'
import { checkoutGoodsPriceDifference, checkoutGoodsQuantity, checkoutGoodsSubtotalCents } from '@/utils/sales-checkout'
import { isMoneyInput } from '@/utils/security'
import type { CheckoutGoodsDraft } from '@/types/sales-checkout'
import type { SalesProfitLine } from '../types'

const props = withDefaults(defineProps<{
  lines: SalesProfitLine[]
  goods?: CheckoutGoodsDraft[]
  showPhoneSalePrice: boolean
  showPhoneCost?: boolean
  showGoods: boolean
  showSalesAccessoryPrice?: boolean
}>(), { goods: () => [], showPhoneCost: true })
const goods = computed(() => props.goods.filter(row => row.option !== null))
const showGoodsType = computed(() => canViewAccessoryField('usage_type'))
const showGoodsQuantity = computed(() => props.showGoods && canViewAccessoryField('total_quantity'))
const showGoodsCost = computed(() => props.showGoods && (props.showSalesAccessoryPrice || canViewAccessoryField('purchase_cost')))
const showGoodsPrice = computed(() => props.showGoods && showGoodsType.value && canViewAccessoryField('unit_price'))
const showGoodsRevenue = computed(() => showGoodsPrice.value && showGoodsQuantity.value && canViewAccessoryField('total_price'))
const showGoodsProfit = computed(() => showGoodsCost.value && showGoodsRevenue.value &&
  (props.showSalesAccessoryPrice || canViewAccessoryField('profit')))
const showPriceDifference = computed(() => props.showGoods && canViewCheckoutPriceDifference(canViewAccessoryField) &&
  goods.value.some(row => Boolean(checkoutGoodsPriceDifference(row))))
const showTotalCost = computed(() => (!props.lines.length || props.showPhoneCost) &&
  (!goods.value.length || showGoodsCost.value && showGoodsQuantity.value))
const showRevenue = computed(() => props.showPhoneSalePrice && (!goods.value.length || showGoodsRevenue.value))
const showTotalProfit = computed(() => showTotalCost.value && showRevenue.value && (!goods.value.length || showGoodsProfit.value))
const toCents = (value: unknown) => isMoneyInput(value) ? Math.round(Number(value) * 100) : null
const difference = (revenue: number | null, cost: number | null) => revenue === null || cost === null ? null : revenue - cost
const money = (value: number | null, visible: boolean, empty = '待核对') => {
  if (!visible) return '无权查看'
  return value === null ? empty : `¥${formatAmount(value / 100)}`
}
const profitClass = (profit: number | null) => {
  if (profit === null) return 'is-pending'
  return profit > 0 ? 'is-positive' : profit < 0 ? 'is-negative' : 'is-zero'
}
const rows = computed(() => [
  ...props.lines.map(line => {
    const cost = props.showPhoneCost ? toCents(line.purchase_cost) : null
    const revenue = props.showPhoneSalePrice ? toCents(line.sale_price) : null
    return {
      key: line.key, name: line.name, quantity: 1, saleType: null,
      unitCost: cost, cost, unitPrice: revenue, revenue, profit: difference(revenue, cost), priceDifference: null,
      showCost: props.showPhoneCost, showPrice: props.showPhoneSalePrice, showRevenue: props.showPhoneSalePrice,
      showProfit: props.showPhoneCost && props.showPhoneSalePrice
    }
  }),
  ...goods.value.flatMap(row => {
    if (!props.showGoods || !row.option) return []
    const quantity = checkoutGoodsQuantity(row)
    const unitCost = showGoodsCost.value ? toCents(row.option.purchase_cost) : null
    const cost = unitCost === null || !showGoodsQuantity.value ? null : unitCost * quantity
    const revenue = showGoodsRevenue.value ? checkoutGoodsSubtotalCents(row) : null
    const name = [
      canViewAccessoryField('name') ? row.option.name : '',
      canViewAccessoryField('product_model') ? row.option.product_model : '',
      ...(canViewAccessoryField('serial_number') ? row.serial_numbers : [])
    ].filter(Boolean).join(' · ')
    return [{
      key: `goods:${row.key}`, name: name || '商品明细', quantity: showGoodsQuantity.value ? quantity : null, saleType: row.sale_type,
      unitCost, cost, unitPrice: showGoodsPrice.value ? toCents(row.sale_type === 'gift' ? 0 : row.unit_price) : null, revenue,
      priceDifference: showPriceDifference.value ? checkoutGoodsPriceDifference(row) : null,
      profit: showGoodsProfit.value ? difference(revenue, cost) : null,
      showCost: showGoodsCost.value, showPrice: showGoodsPrice.value, showRevenue: showGoodsRevenue.value, showProfit: showGoodsProfit.value
    }]
  })
])
const sumRows = (field: 'revenue' | 'cost') => {
  let sum = 0
  for (const row of rows.value) {
    const value = row[field]
    if (value === null) return null
    sum += value
  }
  return sum
}
const totalRevenue = computed(() => showRevenue.value ? sumRows('revenue') : null)
const totalCost = computed(() => showTotalCost.value ? sumRows('cost') : null)
const totalProfit = computed(() => showTotalProfit.value ? difference(totalRevenue.value, totalCost.value) : null)
const totalMargin = computed(() => {
  if (totalProfit.value === null || totalCost.value === null) return null
  return totalCost.value === 0 ? '0.0%' : `${(totalProfit.value / totalCost.value * 100).toFixed(1)}%`
})
const costHint = computed(() => {
  if (!props.showGoods || !goods.value.length) return ''
  if (!showGoodsCost.value) return '当前角色的商品进价字段已隐藏，可通过销售管理的「配件价格」权限查看。'
  return rows.value.some(row => row.saleType && row.unitCost === null)
    ? '部分商品缺少参考进价，结算时按实际出库批次核算。'
    : '商品成本为参考值，结算时按实际出库批次核算。'
})
</script>

<style scoped lang="scss">
.sales-profit-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--tf-space-2);
  padding: var(--tf-space-3);
  border: 1px solid var(--tf-color-border-muted);
  border-radius: var(--tf-radius-control);
  background: var(--tf-color-surface-muted);
}

.sales-profit-summary__scroll { min-width: 0; overflow-x: auto; }
.sales-profit-summary__table {
  display: grid;
  grid-template-columns: minmax(150px, max-content) repeat(5, max-content);
  width: max-content;
}
.sales-profit-summary__table--difference {
  grid-template-columns: minmax(150px, max-content) repeat(6, max-content);
}
.sales-profit-summary__row {
  display: contents;
}
.sales-profit-summary__row > * {
  display: flex;
  min-height: 30px;
  align-items: center;
  padding: 0 var(--tf-space-2);
  color: var(--tf-color-text);
  font-size: var(--tf-type-scale-13);
  text-align: right;
}
.sales-profit-summary__row > :first-child { text-align: left; }
.sales-profit-summary__row--header > * { min-height: 24px; color: var(--tf-color-text-secondary); font-size: var(--tf-type-scale-12); }
.sales-profit-summary__row:not(.sales-profit-summary__row--header) > * { border-top: 1px solid var(--tf-color-border-subtle); }
.sales-profit-summary__name { display: flex; max-width: 320px; min-width: 0; align-items: center; gap: var(--tf-space-2); overflow: hidden; white-space: nowrap; }
.sales-profit-summary__name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sales-profit-summary__name strong { color: var(--tf-color-heading); font-weight: 600; }
.sales-profit-summary__name em { flex: 0 0 auto; font-style: normal; }
.sales-profit-summary__name em.is-sale { color: var(--el-color-success); }
.sales-profit-summary__name em.is-gift { color: var(--el-color-danger); }
.sales-profit-summary__totals { display: flex; flex-wrap: wrap; gap: var(--tf-space-2) var(--tf-space-4); padding-top: var(--tf-space-2); border-top: 1px solid var(--tf-color-border-subtle); color: var(--tf-color-text-secondary); font-size: var(--tf-type-scale-13); }
.sales-profit-summary__totals strong { color: var(--tf-color-heading); font-weight: 600; }
.sales-profit-summary__totals .is-positive, .sales-profit-summary__totals .is-positive strong { color: var(--el-color-success); }
.sales-profit-summary__totals .is-negative, .sales-profit-summary__totals .is-negative strong { color: var(--el-color-danger); }
.sales-profit-summary__totals .is-zero, .sales-profit-summary__totals .is-zero strong, .sales-profit-summary__totals .is-pending { color: var(--tf-color-text-secondary); }
.sales-profit-summary__hint { margin: 0; color: var(--tf-color-text-secondary); font-size: var(--tf-type-scale-12); }
.is-positive { color: var(--el-color-success); }
.is-negative { color: var(--el-color-danger); }
.is-zero, .is-pending { color: var(--tf-color-text-secondary); }

@media (max-width: 767px) {
  .sales-profit-summary { padding: var(--tf-space-2); }
}
</style>
