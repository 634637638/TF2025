<template>
  <div
    ref="containerRef"
    v-tf-loading="{ active: loading, text: loadingText }"
    class="mobile-table"
  >
    <!-- 桌面端表格 -->
    <div
      v-if="!isMobile"
      class="mobile-table__desktop"
    >
      <el-table
        ref="desktopTableRef"
        :data="data"
        :stripe="stripe"
        :border="border"
        :size="size"
        class="data-table compact-fit-table"
        :fit="true"
        @selection-change="handleSelectionChange"
      >
        <template #empty>
          <TableLoadingRow
            v-if="loading && data.length === 0"
            mode="block"
            :text="loadingText"
          />
          <DataEmptyState
            v-else
            :image="emptyImage"
            :description="emptyDescription"
            :image-size="emptyImageSize"
          />
        </template>

        <!-- 动态生成列 -->
        <el-table-column
          v-for="column in columns"
          :key="column.prop"
          :prop="column.prop"
          :label="column.label"
          :width="column.width"
          :min-width="column.minWidth"
          :sortable="column.sortable"
          :align="column.align || 'left'"
        >
          <template
            v-if="column.slot"
            #default="{ row }"
          >
            <slot
              :name="column.slot"
              :row="row"
            />
          </template>
        </el-table-column>

        <!-- 操作列 -->
        <el-table-column
          v-if="actions && actions.length > 0"
          label="操作"
          :width="actionWidth || $getActionColumnWidth(actions.map(action => action.label))"
          align="center"
          class-name="actions-column"
        >
          <template #default="{ row, $index }">
            <div class="mobile-table__actions">
              <el-button
                v-for="action in actions"
                :key="action.key"
                :type="action.type || 'primary'"
                :icon="action.icon"
                :disabled="action.disabled ? action.disabled(row) : false"
                @click.stop="handleAction(action, row, $index)"
              >
                {{ action.label }}
              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 移动端卡片式表格 -->
    <div
      v-else
      class="mobile-table__mobile"
    >
      <div
        v-table-double-tap="detailTapOptions"
        class="mobile-table__card-list"
      >
        <div
          v-for="(row, index) in data"
          :key="getRowKey(row, index)"
          class="mobile-table__card"
          :class="{ 'is-selected': selectedRows.includes(row) }"
          :data-row-key="String(getRowKey(row, index))"
          data-mobile-record
          @dblclick="detailDoubleClick(row, null, $event)"
        >
          <!-- 卡片头部 -->
          <div
            v-if="showCardHeader"
            class="mobile-table__card-header"
          >
            <slot
              name="card-header"
              :row="row"
            >
              <h4 class="mobile-table__card-title">
                {{ getCardTitle(row) }}
              </h4>
              <div class="mobile-table__card-subtitle">
                {{ getCardSubtitle(row) }}
              </div>
            </slot>
          </div>

          <!-- 卡片内容 -->
          <div class="mobile-table__card-body">
            <div
              v-for="column in getMobileColumns()"
              v-show="!column.mobileHidden"
              :key="column.prop"
              class="mobile-table__card-field"
            >
              <div class="mobile-table__field-label">
                {{ column.label }}
              </div>
              <div class="mobile-table__field-value">
                <slot
                  v-if="column.slot"
                  :name="column.slot"
                  :row="row"
                />
                <span v-else>{{ formatFieldValue(row[column.prop], row, column) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 空状态 -->
      <TableLoadingRow
        v-if="loading && data.length === 0"
        mode="block"
        :text="loadingText"
      />
      <div
        v-else-if="data.length === 0"
        class="mobile-table__empty"
      >
        <slot name="empty">
          <DataEmptyState
            :image="emptyImage"
            :description="emptyDescription"
            :image-size="emptyImageSize"
          />
        </slot>
      </div>
    </div>
    <RecordDetailDialog
      v-model="detailVisible"
      title="记录详情"
      :fields="detailFields"
      :record="detailRow"
      :has-actions="actions.length > 0"
    >
      <template #field="{ field, row }">
        <slot
          v-if="row && columns.find(column => column.prop === field.key)?.slot"
          :name="columns.find(column => column.prop === field.key)?.slot"
          :row="row"
        />
        <span v-else>{{ field.value }}</span>
      </template>
      <template #actions>
        <el-button
          v-for="action in actions"
          :key="action.key"
          :type="action.type || 'primary'"
          :icon="action.icon"
          :disabled="detailRow ? action.disabled?.(detailRow) : true"
          @click.stop="runDetailAction(row => handleAction(action, row, data.indexOf(row)))"
        >
          {{ action.label }}
        </el-button>
      </template>
    </RecordDetailDialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, type Component } from 'vue'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import TableLoadingRow from '@/components/TableLoadingRow.vue'
import type { TableAction, TableColumn } from '@/types/component'
import { useMobile } from '@/composables/mobile'

type TableRow = Record<string, unknown>
type RowKey = string | number

interface MobileTableColumn extends TableColumn {
  showOverflowTooltip?: boolean
  slot?: string
  mobileHidden?: boolean
  mobileFormatter?: (_value: unknown, _row: TableRow) => string
}

interface MobileTableAction extends TableAction<TableRow> {
  icon?: Component
  mobileOnly?: boolean
}

interface Props {
  data: TableRow[]
  columns: MobileTableColumn[]
  loading?: boolean
  loadingText?: string
  stripe?: boolean
  border?: boolean
  size?: 'large' | 'default' | 'small'
  actions?: MobileTableAction[]
  actionWidth?: string | number
  rowKey?: string | ((_row: TableRow) => RowKey)
  showCardHeader?: boolean
  emptyDescription?: string
  emptyImage?: string
  emptyImageSize?: number
  titleField?: string
  subtitleField?: string
  mobilePriorityColumns?: string[]
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  loadingText: '正在读取列表...',
  stripe: true,
  border: false,
  size: 'default',
  actions: () => [],
  actionWidth: undefined,
  rowKey: undefined,
  showCardHeader: true,
  emptyDescription: '暂无数据',
  emptyImage: '',
  emptyImageSize: 120,
  titleField: 'id',
  subtitleField: '',
  mobilePriorityColumns: () => ['id', 'name', 'title', 'status', 'created_at']
})

interface Emits {
  selectionChange: [selection: TableRow[]]
  action: [action: MobileTableAction, row: TableRow, index: number]
  rowClick: [row: TableRow]
}

const emit = defineEmits<Emits>()

// 使用移动端检测
const { isMobile } = useMobile()
const containerRef = ref<HTMLElement | null>(null)
const desktopTableRef = ref<{ setCurrentRow?: (_row?: TableRow) => void } | null>(null)

// 选中的行
const selectedRows = ref<TableRow[]>([])

// 获取行的唯一标识
const getRowKey = (row: TableRow, index: number): RowKey => {
  if (props.rowKey) {
    if (typeof props.rowKey === 'function') {
      return props.rowKey(row)
    }

    const keyValue = row[props.rowKey]
    if (typeof keyValue === 'string' || typeof keyValue === 'number') {
      return keyValue
    }
  }
  return index
}

// 获取卡片标题
const getCardTitle = (row: TableRow) => {
  if (props.titleField) {
    const titleValue = row[props.titleField]
    if (titleValue !== undefined && titleValue !== null && titleValue !== '') {
      return String(titleValue)
    }
  }
  return `记录 #${getRowKey(row, 0)}`
}

// 获取卡片副标题
const getCardSubtitle = (row: TableRow) => {
  if (props.subtitleField) {
    const subtitleValue = row[props.subtitleField]
    if (subtitleValue !== undefined && subtitleValue !== null && subtitleValue !== '') {
      return String(subtitleValue)
    }
  }
  return ''
}

// 获取移动端显示的列
const getMobileColumns = () => {
  // 在移动端优先显示重要的列，最多显示5个
  const priorityColumns = props.mobilePriorityColumns
  return props.columns
    .filter(col => !col.mobileHidden)
    .sort((a, b) => {
      const aIndex = priorityColumns.indexOf(a.prop)
      const bIndex = priorityColumns.indexOf(b.prop)
      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex
      if (aIndex !== -1) return -1
      if (bIndex !== -1) return 1
      return 0
    })
    .slice(0, 5)
}

// 格式化字段值
const formatFieldValue = (value: unknown, row: TableRow, column: MobileTableColumn) => {
  if (column.mobileFormatter) {
    return column.mobileFormatter(value, row)
  }

  if (column.formatter) {
    return column.formatter(row, column, value)
  }

  if (value === null || value === undefined) {
    return '-'
  }

  if (typeof value === 'boolean') {
    return value ? '是' : '否'
  }

  if (Array.isArray(value)) {
    return value.join(', ')
  }

  return String(value)
}

// 处理选择变化
const handleSelectionChange = (selection: TableRow[]) => {
  selectedRows.value = selection
  emit('selectionChange', selection)
}

// 处理操作按钮点击
const handleAction = (action: MobileTableAction, row: TableRow, index: number) => {
  emit('action', action, row, index)
}

const clearSelection = () => {
  selectedRows.value = []
  emit('selectionChange', [])
}

const scrollToRow = (rowKey: RowKey) => {
  const rowKeyValue = String(rowKey)

  if (isMobile.value) {
    const rowElement = containerRef.value?.querySelector<HTMLElement>(`[data-row-key="${rowKeyValue}"]`)
    rowElement?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }

  const targetRow = props.data.find((row, index) => String(getRowKey(row, index)) === rowKeyValue)
  if (targetRow) {
    desktopTableRef.value?.setCurrentRow?.(targetRow)
  }
}

defineExpose({
  selectedRows,
  clearSelection,
  scrollToRow
})

const fallbackRowKeys = new WeakMap<TableRow, number>()
let nextRowKey = 0
const { detailRow, detailVisible, doubleTapOptions: detailTapOptions, handleRowDoubleClick: detailDoubleClick, runDetailAction } = useMobileTableDetail({
  enabled: isMobile, rows: () => props.data, rowSelector: '[data-mobile-record]',
  getKey: row => {
    if (props.rowKey) return getRowKey(row, props.data.indexOf(row))
    if (!fallbackRowKeys.has(row)) fallbackRowKeys.set(row, ++nextRowKey)
    return fallbackRowKeys.get(row)
  }
})
const detailFields = computed(() => {
  const row = detailRow.value
  return row ? props.columns.map(column => ({
    key: column.prop, label: column.label, value: formatFieldValue(row[column.prop], row, column),
    visible: true, wide: column.detailWide
  })) : []
})
</script>

<style lang="scss" scoped>
.mobile-table {
  width: 100%;
}

.mobile-table__desktop {
  width: 100%;
}

.mobile-table__actions {
  display: flex;
  gap: 8px;
  justify-content: center;
}

.mobile-table__mobile {
  width: 100%;
}

.mobile-table__card-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mobile-table__card {
  background: white;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 16px;
  transition: all 0.3s;
  cursor: pointer;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.04);

  &:hover {
    border-color: var(--el-color-primary);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    transform: translateY(-2px);
  }

  &.is-selected {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
}

.mobile-table__card-header {
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.mobile-table__card-title {
  margin: 0;
  font-size: var(--tf-type-scale-16);
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.mobile-table__card-subtitle {
  margin-top: 4px;
  font-size: var(--tf-type-scale-14);
  color: var(--el-text-color-secondary);
}

.mobile-table__card-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mobile-table__card-field {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.mobile-table__field-label {
  min-width: 80px;
  font-size: var(--tf-type-scale-14);
  color: var(--el-text-color-secondary);
  font-weight: 500;
  flex-shrink: 0;
}

.mobile-table__field-value {
  flex: 1;
  font-size: var(--tf-type-scale-14);
  color: var(--el-text-color-primary);
  word-break: break-all;
}



.mobile-table__empty {
  padding: 40px 20px;
  text-align: center;
}

/* 移动端优化 */
@media (max-width: 767px) {
  .mobile-table__card {
    padding: 12px;
  }

  .mobile-table__field-label {
    min-width: 70px;
    font-size: var(--tf-type-scale-13);
  }

  .mobile-table__field-value {
    font-size: var(--tf-type-scale-13);
  }
}

/* 卡片操作等分与收缩由公共 .card-actions.tf-actions--fit-row 维护，页面不得私定尺寸 */
</style>
