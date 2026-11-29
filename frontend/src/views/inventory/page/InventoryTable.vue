<template>
  <div class="table-section admin-panel admin-table-panel">
    <div class="section-title">
      <i class="fas fa-list" />
      库存列表
      <span class="record-count">共 {{ pagination.total }} 条</span>
    </div>

    <div class="table-responsive">
      <el-table
        v-tf-loading="{ active: loading, text: '正在刷新库存列表...' }"
        v-table-double-tap="{ enabled: enableRowDoubleTap, getRowKey: getTapRowKey, onDoubleTap: handleRowDoubleTap }"
        :data="inventory"
        border
        stripe
        class="data-table devices-table inventory-table"
        table-layout="fixed"
        :fit="true"
        row-key="id"
        @row-dblclick="handleRowDoubleClick"
      >
        <el-table-column
          v-for="column in columns"
          :key="column.key"
          :label="column.label"
          :min-width="getColumnMinWidth(column)"
          :width="getColumnWidth(column)"
          align="center"
          :class-name="getColumnClass(column)"
        >
          <template #default="{ row: item }">
            <span v-if="column.key === 'supplier_name'">{{ item.supplier_name || '-' }}</span>
            <span v-else-if="column.key === 'store_name'">{{ item.store_name || '-' }}</span>
            <span v-else-if="column.key === 'brand'">{{ item.brand_name || item.brand || '-' }}</span>
            <span v-else-if="column.key === 'model'">{{ item.model_name || item.model || '-' }}</span>
            <span v-else-if="column.key === 'color'">{{ item.color_name || item.color || '-' }}</span>
            <span v-else-if="column.key === 'memory'">{{ item.memory_name || item.memory || '-' }}</span>
            <span
              v-else-if="column.key === 'serial_number'"
              class="serial-number"
            >{{ item.serial_number || '-' }}</span>
            <span v-else-if="column.key === 'imei'"><span class="imei">{{ item.imei || '-' }}</span></span>
            <span
              v-else-if="column.key === 'purchase_cost'"
              class="price"
            >¥{{ formatAmount(item.purchase_cost || 0) }}</span>
            <span v-else-if="column.key === 'inventory_operator_name'">{{ item.inventory_operator_name || item.operator_name || '-' }}</span>
            <span v-else-if="column.key === 'is_new'">
              <span
                class="condition-badge"
                :class="getConditionClass(item.is_new ?? 0)"
              >{{ getConditionText(item.is_new ?? 0) }}</span>
            </span>
            <span v-else-if="column.key === 'is_preordered'">
              <span :class="['status-badge', getSaleStatusClass(item)]">{{ getSaleStatusLabel(item) }}</span>
            </span>
            <div
              v-else-if="column.key === 'mall'"
              class="action-buttons"
            >
              <el-button
                v-if="canEdit"
                v-permission="'inventory:edit'"
                class="table-action table-action--manage"
                @click.stop="emit('open-config', item)"
              >
                商城
              </el-button>
            </div>
            <span v-else-if="column.key === 'inventory_time'">{{ formatDate(item.inventory_time) }}</span>
            <div
              v-else-if="column.key === 'actions'"
              class="action-buttons"
            >
              <el-button
                type="primary"
                title="查看详情"
                @click.stop="emit('view', item)"
              >
                <i class="fas fa-eye" />
                查看
              </el-button>
              <el-button
                v-if="canSell"
                type="warning"
                :disabled="!isPhoneSaleActionAvailable(item)"
                :title="isPhoneSaleActionAvailable(item) ? '出库' : '当前状态不可出库'"
                @click.stop="isPhoneSaleActionAvailable(item) && emit('quick-sale', item)"
              >
                <i class="fas fa-shopping-cart" />
                出库
              </el-button>
              <el-button
                v-if="canEdit"
                type="success"
                title="编辑"
                @click.stop="emit('edit', item)"
              >
                <i class="fas fa-edit" />
                编辑
              </el-button>
              <el-button
                v-if="canDelete"
                type="danger"
                title="删除"
                @click.stop="emit('delete', item)"
              >
                <i class="fas fa-trash" />
                删除
              </el-button>
            </div>
          </template>
        </el-table-column>

        <template #empty>
          <TableLoadingRow
            v-if="loading"
            mode="block"
            text="加载库存列表..."
          />
          <DataEmptyState
            v-else
            :state="loadFailed ? 'error' : 'empty'"
            :description="loadFailed ? '库存加载失败' : '暂无库存数据'"
            :action-text="loadFailed ? '重试' : undefined"
            @action="emit('retry')"
          />
        </template>
      </el-table>
    </div>

    <div class="pagination-wrapper">
      <Pagination
        v-model:current="pagination.page"
        v-model:page-size="pagination.size"
        :total="Number(pagination.total)"
        :page-sizes="[20, 50, 100, 200]"
        :show-total="true"
        :show-range="true"
        :show-page-sizes="true"
        :show-quick-jumper="true"
        :disabled="loading"
        @change="(page: number, pageSize: number) => emit('pagination-change', { page, pageSize })"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatAmount } from '@/utils/format'
import { toRefs } from 'vue'
import Pagination from '@/components/Pagination.vue'
import TableLoadingRow from '@/components/TableLoadingRow.vue'
import type { InventoryItem } from '@/types'
import { isPhoneSaleActionAvailable } from '@/constants/phoneStatuses'

interface InventoryColumn {
  key: string
  label: string
}

interface InventoryPagination {
  page: number
  size: number
  total: number
}

const props = defineProps<{
  canSell: boolean
  canDelete: boolean
  canEdit: boolean
  columns: InventoryColumn[]
  enableRowDoubleTap: boolean
  formatDate: (_value?: string) => string
  getColumnClass: (_column: InventoryColumn) => string
  getColumnMinWidth: (_column: InventoryColumn) => number
  getColumnWidth: (_column: InventoryColumn) => number | undefined
  getConditionClass: (_value: number | boolean | string) => string
  getConditionText: (_value: number | boolean | string) => string
  getSaleStatusClass: (_item: InventoryItem) => string
  getSaleStatusLabel: (_item: InventoryItem) => string
  inventory: InventoryItem[]
  loading: boolean
  loadFailed?: boolean
  pagination: InventoryPagination
}>()

const emit = defineEmits<{
  retry: []
  delete: [item: InventoryItem]
  edit: [item: InventoryItem]
  'open-config': [item: InventoryItem]
  'pagination-change': [pagination: { page: number; pageSize: number }]
  'quick-sale': [item: InventoryItem]
  view: [item: InventoryItem]
}>()

const getTapRowKey = (rowIndex: number) => props.inventory[rowIndex]?.id

const handleRowDoubleClick = (item: InventoryItem) => {
  if (props.enableRowDoubleTap) emit('view', item)
}

const handleRowDoubleTap = (rowIndex: number) => {
  const item = props.inventory[rowIndex]
  if (item) handleRowDoubleClick(item)
}

const {
  canSell,
  canDelete,
  canEdit,
  columns,
  enableRowDoubleTap,
  formatDate,
  getColumnClass,
  getColumnMinWidth,
  getColumnWidth,
  getConditionClass,
  getConditionText,
  getSaleStatusClass,
  getSaleStatusLabel,
  inventory,
  loading,
  pagination
} = toRefs(props)
</script>
