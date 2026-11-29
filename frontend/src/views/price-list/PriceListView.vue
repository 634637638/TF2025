<template>
  <div class="price-list-view admin-page">
    <PermissionGate
      :can-view="canView"
      mode="denied"
      module-key="price-list"
      module-name="报价管理"
      permission-code="price-list:view"
    >
      <div class="admin-page-content">
        <PageHeader title="报价管理">
          <template #actions>
            <el-button
              v-if="canCreate"
              type="primary"
              @click="handleCreate"
            >
              <i class="fas fa-plus" />
              新增
            </el-button>
            <ImportExportActions
              :can-import="canImport"
              :can-export="canExport"
              :import-loading="importingPriceList"
              :export-loading="exportingPriceList"
              import-label="导入"
              export-label="导出"
              import-loading-label="导入中..."
              export-loading-label="导出中..."
              import-icon-class="fas fa-file-import"
              export-icon-class="fas fa-file-excel"
              import-type="warning"
              export-type="success"
              @import="triggerPriceListImport"
              @export="handleExportPriceList"
            />
            <el-dropdown
              trigger="click"
              @command="handleQuoteCommand"
            >
              <el-button type="primary">
                <i class="fas fa-search-dollar" />
                报价
                <i class="fas fa-chevron-down ml-2" />
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="wholesale">
                    批发报价
                  </el-dropdown-item>
                  <el-dropdown-item command="sales">
                    销售报价
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-dropdown
              trigger="click"
              @command="handleSyncSettingsCommand"
            >
              <el-button type="info">
                <i class="fas fa-cog" />
                设置
                <i class="fas fa-chevron-down ml-2" />
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="sync_logs">
                    同步日志
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="canEdit"
                    command="sync_config"
                  >
                    同步设置
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="canEdit"
                    command="markup_config"
                  >
                    加价配置
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-button
              v-if="canSync"
              :disabled="syncing"
              type="warning"
              :loading="syncing"
              @click="handleSync"
            >
              <i class="fas fa-sync" />
              同步
            </el-button>
            <el-dropdown
              v-if="canEdit || canDelete"
              trigger="click"
              @command="handleDataCleanupCommand"
            >
              <el-button
                type="danger"
                plain
              >
                <i class="fas fa-trash-alt" />
                清理
                <i class="fas fa-chevron-down ml-2" />
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-if="canEdit"
                    command="clear_prices"
                    :disabled="clearingPrices"
                  >
                    一键清零价格
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="canDelete"
                    command="clear_history"
                    :disabled="clearingAllHistory"
                  >
                    清理历史价格
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </PageHeader>
        <input
          ref="priceListImportInputRef"
          type="file"
          accept=".xlsx,.xls"
          style="display: none"
          @change="handlePriceListImportChange"
        >

        <UnifiedSearchPanel
          v-model:expanded="searchExpanded"
          :loading="loading"
          :show-loading="false"
          @search="handleSearch"
          @reset="handleReset"
        >
          <template #primary>
            <el-input
              v-model="searchForm.search"
              placeholder="搜索关键词"
              clearable
              @click.stop
            />
          </template>

          <div
            class="form-group filter-item"
            data-field="brand"
          >
            <el-select
              v-model="searchForm.brand_name"
              placeholder="品牌"
              filterable
              clearable
              :loading="loadingOptions"
              @change="handleBrandChange"
            >
              <el-option
                v-for="brand in options.brands"
                :key="brand"
                :label="brand"
                :value="brand"
              />
            </el-select>
          </div>

          <div
            class="form-group filter-item"
            data-field="model"
          >
            <el-select
              v-model="searchForm.model_number"
              placeholder="型号"
              filterable
              clearable
              :loading="loadingModels"
              :disabled="!searchForm.brand_name"
              @change="handleSearch"
            >
              <el-option
                v-for="model in options.models"
                :key="model"
                :label="model"
                :value="model"
              />
            </el-select>
          </div>

          <div
            class="form-group filter-item"
            data-field="color"
          >
            <el-select
              v-model="searchForm.color_name"
              placeholder="颜色"
              filterable
              clearable
              :loading="loadingOptions"
              @change="handleSearch"
            >
              <el-option
                v-for="color in options.colors"
                :key="color"
                :label="color"
                :value="color"
              />
            </el-select>
          </div>

          <div
            class="form-group filter-item"
            data-field="memory"
          >
            <el-select
              v-model="searchForm.memory"
              placeholder="内存"
              filterable
              clearable
              :loading="loadingOptions"
              @change="handleSearch"
            >
              <el-option
                v-for="memory in options.memories"
                :key="memory"
                :label="memory"
                :value="memory"
              />
            </el-select>
          </div>

          <div
            class="form-group filter-item"
            data-field="is_collect"
          >
            <el-select
              v-model="searchForm.is_collect"
              placeholder="采集状态"
              clearable
              class="min-w-24"
              @change="handleSearch"
            >
              <el-option
                label="采集"
                :value="1"
              />
              <el-option
                label="不采集"
                :value="0"
              />
            </el-select>
          </div>

          <div
            class="form-group filter-item"
            data-field="status"
          >
            <el-select
              v-model="searchForm.status"
              placeholder="状态"
              clearable
              class="min-w-24"
              @change="handleSearch"
            >
              <el-option
                label="正常"
                :value="1"
              />
              <el-option
                label="停用"
                :value="0"
              />
            </el-select>
          </div>
        </UnifiedSearchPanel>

        <!-- 价格列表 -->
        <div class="table-card admin-panel admin-table-panel">
          <div class="section-title">
            <i class="fas fa-tags" />
            <span>报价列表</span>
            <span class="record-count">共 {{ pagination.total }} 条</span>
            <div class="section-actions batch-actions-buttons">
              <span
                v-if="selectedPriceIds.length > 0"
                class="selection-count"
              >
                已选择 {{ selectedPriceIds.length }} 条（可跨页）
              </span>
              <el-button
                v-if="selectedPriceIds.length > 0"
                :disabled="batchSettingsSaving"
                @click="clearPriceSelection"
              >
                清空选择
              </el-button>
              <el-button
                v-if="canEdit"
                v-permission="'price-list:edit'"
                type="primary"
                :disabled="selectedPriceIds.length === 0 || loading"
                @click="openBatchSettingsDialog"
              >
                <i class="fas fa-link" />
                批量设置
              </el-button>
            </div>
          </div>

          <div class="table-responsive price-list-table-wrapper">
            <el-table
              v-table-double-tap="mobileDetailTapOptions"
              v-tf-loading="{ active: loading, text: '正在刷新报价列表...' }"
              :data="priceList"
              stripe
              border
              class="data-table devices-table base-data-table price-list-data-table"
              table-layout="fixed"
              :fit="true"
              :row-key="getPriceListRowKey"
              :row-class-name="({ row }) => selectedPriceIdSet.has(getPriceItemId(row) ?? 0) ? 'row-selected' : ''"
              @row-dblclick="mobileDetailDoubleClick"
            >
              <template #empty>
                <TableLoadingRow
                  v-if="loading"
                  mode="block"
                  text="正在加载批发价格数据中..."
                />
                <DataEmptyState
                  v-else
                  description="暂无价目表数据"
                />
              </template>

              <el-table-column
                width="48"
                align="center"
              >
                <template #header>
                  <el-checkbox
                    :model-value="isCurrentPricePageSelected"
                    :indeterminate="isCurrentPricePageIndeterminate"
                    :disabled="loading || currentSelectablePriceIds.length === 0"
                    aria-label="选择本页"
                    @change="handlePricePageSelection($event === true)"
                    @click.stop
                  />
                </template>
                <template #default="{ row }">
                  <el-checkbox
                    :model-value="selectedPriceIdSet.has(getPriceItemId(row) ?? 0)"
                    :disabled="loading || !canEdit || getPriceItemId(row) === null"
                    :aria-label="`选择 ${row.model_number} ${row.color_name} ${row.memory}`"
                    @change="handlePriceRowSelection(row, $event === true)"
                    @click.stop
                  />
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile"
                type="index"
                label="序号"
                :width="$getNumberColumnWidth((priceList || []).map((_row, $index) => $index + 1), 60)"
                align="center"
              >
                <template #default="{ $index }">
                  <span class="table-number-badge">{{ $index + 1 }}</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile"
                prop="brand_name"
                label="品牌"
                :min-width="getPriceListColumnWidth('brand_name')"
                align="center"
                class-name="complete-text-column"
              />
              <el-table-column
                prop="model_number"
                label="型号"
                :min-width="getPriceListColumnWidth('model_number')"
                align="center"
              />
              <el-table-column
                prop="color_name"
                label="颜色"
                :min-width="getPriceListColumnWidth('color_name')"
                align="center"
              />
              <el-table-column
                prop="memory"
                label="内存"
                :min-width="getPriceListColumnWidth('memory')"
                align="center"
              />
              <el-table-column
                prop="retail_price"
                label="零售价"
                :min-width="getPriceListColumnWidth('retail_price')"
                align="center"
                class-name="complete-text-column"
              >
                <template #default="{ row }">
                  <span
                    v-if="row.sales_display_price !== null && row.sales_display_price !== undefined && row.sales_display_price > 0"
                    class="retail-price-tag"
                  >
                    ¥{{ formatAmount(row.sales_display_price) }}
                  </span>
                  <span
                    v-else
                    class="text-gray"
                  >-</span>
                </template>
              </el-table-column>
              <el-table-column
                label="价格趋势"
                :min-width="getPriceListColumnWidth('price_trend')"
                align="center"
                class-name="complete-text-column"
              >
                <template #default="{ row }">
                  <span
                    v-if="row.price_trend === 'up'"
                    class="price-trend-up"
                    @click.stop="!isMobile && handleViewHistory(row)"
                  >
                    <i class="fas fa-arrow-up" />
                    <span v-if="row.price_change_amount && row.price_change_amount !== '='">¥{{ formatAmount(row.price_change_amount) }}</span>
                  </span>
                  <span
                    v-else-if="row.price_trend === 'down'"
                    class="price-trend-down"
                    @click.stop="!isMobile && handleViewHistory(row)"
                  >
                    <i class="fas fa-arrow-down" />
                    <span v-if="row.price_change_amount && row.price_change_amount !== '='">¥{{ formatAmount(row.price_change_amount) }}</span>
                  </span>
                  <span
                    v-else
                    class="price-trend-neutral"
                    @click.stop="!isMobile && handleViewHistory(row)"
                  >
                    =
                  </span>
                </template>
              </el-table-column>
              <el-table-column
                prop="wholesale_price"
                label="批发价格"
                :min-width="getPriceListColumnWidth('wholesale_price')"
                align="center"
              >
                <template #default="{ row }">
                  <span
                    v-if="row.wholesale_display_price !== null && row.wholesale_display_price !== undefined && row.wholesale_display_price > 0"
                    class="wholesale-price-tag"
                  >
                    ¥{{ formatAmount(row.wholesale_display_price) }}
                  </span>
                  <span
                    v-else
                    class="text-gray"
                  >-</span>
                </template>
              </el-table-column>
              <el-table-column
                label="加价规则"
                :min-width="getTextColumnMinWidth(['加价规则', ...priceList.map(formatWholesaleRule)], { minWidth: 100 })"
                align="center"
              >
                <template #default="{ row }">
                  <el-tag :type="row.wholesale_rule_mode === 'original' ? 'success' : row.wholesale_rule_mode === 'inherit' ? 'info' : 'warning'">
                    {{ formatWholesaleRule(row) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile"
                prop="stock_quantity"
                label="库存数"
                :min-width="getPriceListColumnWidth('stock_quantity')"
                align="center"
              >
                <template #default="{ row }">
                  <el-tag
                    v-if="row.stock_quantity > 0"
                    type="primary"
                    size="small"
                  >
                    {{ row.stock_quantity }}台
                  </el-tag>
                  <el-tag
                    v-else
                    type="danger"
                    size="small"
                  >
                    0台
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile"
                prop="last_sync_time"
                label="同步时间"
                :min-width="getPriceListColumnWidth('last_sync_time')"
                align="center"
                class-name="complete-text-column"
              >
                <template #default="{ row }">
                  <el-tag
                    v-if="row.last_sync_time"
                    type="danger"
                    effect="plain"
                    size="small"
                  >
                    {{ formatDateTime(typeof row.last_sync_time === 'string' ? row.last_sync_time : null) }}
                  </el-tag>
                  <span
                    v-else
                    class="text-gray"
                  >未同步</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile"
                prop="is_collect"
                label="采集状态"
                :min-width="getPriceListColumnWidth('is_collect')"
                align="center"
              >
                <template #default="{ row }">
                  <el-tag
                    v-if="row.is_collect === 0"
                    type="info"
                    size="small"
                  >
                    不采集
                  </el-tag>
                  <span
                    v-else
                    class="source-tag-group"
                  >
                    <el-tag
                      type="success"
                      size="small"
                    >
                      采集
                    </el-tag>
                    <span class="source-tag-separator">-</span>
                    <el-tag
                      effect="light"
                      size="small"
                      class="source-config-tag"
                      :class="getSourceNameClass(row)"
                    >
                      {{ row.source_name || '默认来源' }}
                    </el-tag>
                  </span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile"
                prop="show_price"
                label="报价"
                :min-width="getPriceListColumnWidth('show_price')"
                align="center"
              >
                <template #default="{ row }">
                  <el-switch
                    v-model="row.show_price"
                    :active-value="1"
                    :inactive-value="0"
                    :disabled="!canEdit"
                    @change="handleToggleShowPrice(row)"
                  />
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile && showPriceListActionColumn"
                label="操作"
                :width="$getActionColumnWidth(2 + Number(canEdit) + Number(canDelete))"
                align="center"
                class-name="actions-column"
              >
                <template #default="{ row }">
                  <div class="action-buttons">
                    <el-button
                      type="primary"
                      @click.stop="handleViewInventory(row)"
                    >
                      <i class="fas fa-eye" />
                      查看
                    </el-button>
                    <el-button
                      type="success"
                      @click.stop="handleViewHistory(row)"
                    >
                      <i class="fas fa-history" />
                      历史
                    </el-button>
                    <el-button
                      v-if="canEdit"
                      type="warning"
                      @click.stop="handleEdit(row)"
                    >
                      <i class="fas fa-edit" />
                      编辑
                    </el-button>
                    <el-button
                      v-if="canDelete"
                      type="danger"
                      @click.stop="handleDelete(row)"
                    >
                      <i class="fas fa-trash" />
                      删除
                    </el-button>
                  </div>
                </template>
              </el-table-column>
            </el-table>
            <RecordDetailDialog
              v-model="mobileDetailVisible"
              title="报价详情"
              :fields="mobileDetailFields"
              :record="mobileDetailRow"
              :has-actions="canView"
            >
              <template #actions="{ row }">
                <el-button
                  type="primary"
                  title="查看库存"
                  @click.stop="mobileDetailRunAction(() => handleViewInventory(row))"
                >
                  <i class="fas fa-eye" />
                  查看
                </el-button>
                <el-button
                  type="success"
                  title="价格历史"
                  @click.stop="mobileDetailRunAction(() => handleViewHistory(row))"
                >
                  <i class="fas fa-history" />
                  历史
                </el-button>
                <el-button
                  v-if="canEdit"
                  v-permission="'price-list:edit'"
                  type="warning"
                  title="编辑报价"
                  @click.stop="mobileDetailRunAction(() => handleEdit(row))"
                >
                  <i class="fas fa-edit" />
                  编辑
                </el-button>
                <el-button
                  v-if="canDelete"
                  v-permission="'price-list:delete'"
                  type="danger"
                  title="删除报价"
                  @click.stop="mobileDetailRunAction(() => handleDelete(row))"
                >
                  <i class="fas fa-trash" />
                  删除
                </el-button>
              </template>
            </RecordDetailDialog>
          </div>

          <div class="pagination-container">
            <Pagination
              v-model:current="pagination.page"
              v-model:page-size="pagination.limit"
              :total="pagination.total"
              :page-sizes="[10, 20, 50, 100]"
              :show-range="true"
            />
          </div>
        </div>
      </div>

      <!-- 编辑对话框 -->
      <MobileDialog
        v-model="showEditDialog"
        :title="editForm.id ? '编辑采集' : '新增采集'"
        width="650px"
        dialog-class="price-list-edit-dialog"
        :show-default-footer="false"
        :close-on-click-modal="false"
      >
        <el-form
          class="tf-form-layout tf-form-grid"
          :model="editForm"
          label-width="110px"
        >
          <!-- 品牌、型号、颜色、内存选择 - 确保与 phones 表数据一致 -->
          <el-row :gutter="16">
            <el-col
              :xs="12"
              :span="12"
            >
              <el-form-item
                label="品牌"
                required
              >
                <el-select
                  v-model="editForm.brand_id"
                  placeholder="请选择品牌"
                  filterable
                  class="w-full"
                  @change="handleBrandChangeInEdit"
                >
                  <el-option
                    v-for="brand in editOptions.brands"
                    :key="brand.id"
                    :label="brand.name"
                    :value="brand.id"
                  />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col
              :xs="12"
              :span="12"
            >
              <el-form-item
                label="型号"
                required
              >
                <el-select
                  v-model="editForm.model_id"
                  placeholder="请选择型号"
                  filterable
                  :disabled="!editForm.brand_id"
                  class="w-full"
                  @change="handleModelChangeInEdit"
                >
                  <el-option
                    v-for="model in editOptions.models"
                    :key="model.id"
                    :label="model.name"
                    :value="model.id"
                  />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>

          <el-row :gutter="16">
            <el-col
              :xs="12"
              :span="12"
            >
              <el-form-item
                label="颜色"
                required
              >
                <el-select
                  v-model="editForm.color_id"
                  placeholder="请选择颜色"
                  filterable
                  :disabled="!editForm.model_id"
                  class="w-full"
                >
                  <el-option
                    v-for="color in editOptions.colors"
                    :key="color.id"
                    :label="color.name"
                    :value="color.id"
                  />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col
              :xs="12"
              :span="12"
            >
              <el-form-item
                label="内存"
                required
              >
                <el-select
                  v-model="editForm.memory_id"
                  placeholder="请选择内存"
                  filterable
                  :disabled="!editForm.model_id"
                  class="w-full"
                >
                  <el-option
                    v-for="memory in editOptions.memories"
                    :key="memory.id"
                    :label="memory.name || memory.size"
                    :value="memory.id"
                  />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>

          <!-- 显示当前选择的组合，方便确认 -->
          <el-form-item v-if="editForm.brand_id && editForm.model_id">
            <el-alert
              type="info"
              :closable="false"
              class="text-sm"
            >
              <template #title>
                当前选择：
                <strong>{{ getSelectedDisplayName() }}</strong>
                <div
                  v-if="getStockCount() > 0"
                  class="mt-1 text-success"
                >
                  <i class="fas fa-check-circle" /> 库存{{ getStockCount() }}台
                </div>
                <div
                  v-else
                  class="mt-1 text-warning"
                >
                  <i class="fas fa-exclamation-triangle" /> 库存0台
                </div>
              </template>
            </el-alert>
          </el-form-item>

          <!-- 外部型号（用于价格采集匹配） -->
          <el-form-item label="外部型号">
            <el-input
              v-model="editForm.external_model"
              placeholder="外部系统型号（如A3521）用于价格匹配"
            />
            <div class="mt-1 text-secondary text-xs">
              <i class="fas fa-info-circle" />
              外部型号用于匹配采集系统的价格数据，不影响本地数据
            </div>
          </el-form-item>
          <el-form-item label="采集来源">
            <el-select
              v-model="editForm.source_config_id"
              class="w-full"
              clearable
              placeholder="跟随默认采集源"
            >
              <el-option
                value=""
                label="跟随默认采集源"
              />
              <el-option
                v-for="source in syncConfigsList"
                :key="source.id"
                :label="formatPriceSourceLabel(source)"
                :value="source.id"
              />
            </el-select>
          </el-form-item>
          <el-row :gutter="16">
            <el-col
              :xs="12"
              :span="12"
            >
              <el-form-item label="采集价">
                <AmountInput
                  :model-value="editForm.wholesale_price"
                  class="price-input"
                  :min="0"
                  placeholder="输入价格或留空删除"
                  @update:model-value="editForm.wholesale_price = $event ?? null"
                >
                  <template #prefix>
                    ¥
                  </template>
                </AmountInput>
              </el-form-item>
            </el-col>
            <el-col
              :xs="12"
              :span="12"
            >
              <el-form-item label="销售价">
                <el-input
                  :model-value="editForm.retail_price !== null && editForm.retail_price !== undefined ? `¥${formatAmount(editForm.retail_price)}` : '未设置（保存后自动计算）'"
                  type="text"
                  readonly
                  disabled
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="实时库存">
            <el-input
              :model-value="`${getStockCount()}台`"
              type="text"
              style="width: 200px"
              readonly
              disabled
            />
          </el-form-item>
          <el-form-item label="同步时间">
            <el-date-picker
              v-model="editForm.last_sync_time"
              type="datetime"
              placeholder="选择同步时间"
              :format="TIME_FORMATS.DATETIME"
              :value-format="TIME_FORMATS.DATETIME"
              :clearable="true"
              class="w-full"
              @clear="clearLastSyncTime"
            />
          </el-form-item>
          <el-row :gutter="16">
            <el-col
              :xs="12"
              :sm="8"
            >
              <el-form-item
                label="采集状态"
                :label-position="isMobile ? 'top' : 'right'"
              >
                <el-switch
                  v-model="editForm.is_collect"
                  :active-value="1"
                  :inactive-value="0"
                  active-text="采集"
                  inactive-text="不采集"
                  inline-prompt
                />
              </el-form-item>
            </el-col>
            <el-col
              :xs="12"
              :sm="8"
            >
              <el-form-item
                label="启用状态"
                :label-position="isMobile ? 'top' : 'right'"
              >
                <el-switch
                  v-model="editForm.status"
                  :active-value="1"
                  :inactive-value="0"
                  active-text="启用"
                  inactive-text="停用"
                  inline-prompt
                />
              </el-form-item>
            </el-col>
            <el-col
              :xs="12"
              :sm="8"
            >
              <el-form-item
                label="报价显示"
                :label-position="isMobile ? 'top' : 'right'"
              >
                <el-switch
                  v-model="editForm.show_price"
                  :active-value="1"
                  :inactive-value="0"
                  active-text="显示"
                  inactive-text="隐藏"
                  inline-prompt
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item
            class="tf-form-field--wide"
            label="备注"
          >
            <el-input
              v-model="editForm.remark"
              class="tf-textarea"
              type="textarea"
              :rows="2"
              placeholder="请输入备注"
            />
          </el-form-item>
        </el-form>
        <template #footer>
          <div class="tf-dialog-actions">
            <el-button
              type="default"
              @click="showEditDialog = false"
            >
              取消
            </el-button>
            <el-button
              type="primary"
              :loading="saving"
              @click="handleSave"
            >
              保存
            </el-button>
          </div>
        </template>
      </MobileDialog>

      <!-- 批量修改只提交选中的项目，保留其他原值 -->
      <MobileDialog
        v-model="showBatchSettingsDialog"
        title="批量设置"
        width="620px"
        dialog-class="price-list-batch-settings-dialog"
        :show-default-footer="false"
        :close-on-click-modal="false"
        :close-on-press-escape="!batchSettingsSaving"
        :show-close="!batchSettingsSaving"
      >
        <el-alert
          :title="`已选择 ${batchPriceIds.length} 条规格，仅修改勾选的项目`"
          type="info"
          :closable="false"
          show-icon
        />
        <el-form
          class="tf-form-layout tf-form-grid"
          label-width="100px"
          :disabled="batchSettingsSaving"
        >
          <el-form-item label="修改项目">
            <el-checkbox-group v-model="batchForm.fields">
              <el-checkbox value="source_config_id">
                采集源
              </el-checkbox>
              <el-checkbox value="is_collect">
                采集状态
              </el-checkbox>
              <el-checkbox value="status">
                启用状态
              </el-checkbox>
              <el-checkbox value="show_price">
                报价显示
              </el-checkbox>
              <el-checkbox value="wholesale_rule">
                加价规则
              </el-checkbox>
            </el-checkbox-group>
          </el-form-item>
          <el-form-item
            v-if="batchForm.fields.includes('source_config_id')"
            label="采集源"
          >
            <el-select
              v-model="batchSourceConfigId"
              class="w-full"
              placeholder="请选择采集源"
            >
              <el-option
                :value="DEFAULT_SOURCE_CONFIG_VALUE"
                label="跟随默认采集源"
              />
              <el-option
                v-for="source in syncConfigsList"
                :key="source.id"
                :label="formatPriceSourceLabel(source)"
                :value="source.id"
              />
            </el-select>
            <span class="text-gray">更换采集源后，下次采集使用新来源；当前采集原价保持不变。</span>
          </el-form-item>
          <el-form-item
            v-if="batchForm.fields.includes('is_collect')"
            label="采集状态"
          >
            <el-select
              v-model="batchForm.is_collect"
              class="w-full"
            >
              <el-option
                label="采集"
                :value="1"
              />
              <el-option
                label="不采集"
                :value="0"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="batchForm.fields.includes('status')"
            label="启用状态"
          >
            <el-select
              v-model="batchForm.status"
              class="w-full"
            >
              <el-option
                label="启用"
                :value="1"
              />
              <el-option
                label="停用"
                :value="0"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="batchForm.fields.includes('show_price')"
            label="报价显示"
          >
            <el-select
              v-model="batchForm.show_price"
              class="w-full"
            >
              <el-option
                label="显示"
                :value="1"
              />
              <el-option
                label="隐藏"
                :value="0"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="batchForm.fields.includes('wholesale_rule')"
            label="加价规则"
          >
            <el-select
              v-model="batchForm.rule_mode"
              class="w-full"
            >
              <el-option
                label="默认规则（跟随所选采集加价规则）"
                value="inherit"
              />
              <el-option
                label="不加价（直接使用采集原价）"
                value="original"
              />
              <el-option
                label="单独加减（采集原价+加价/-减价）"
                value="adjustment"
              />
              <el-option
                label="额外减价（原规则+加价/-减价）"
                value="extra"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="batchForm.fields.includes('wholesale_rule') && ['adjustment', 'extra'].includes(batchForm.rule_mode)"
            label="加减金额"
          >
            <AmountInput
              v-model="batchForm.adjustment"
              :min="-999999"
              :max="999999"
              :step="10"
              class="w-full"
            />
          </el-form-item>
          <el-form-item
            v-if="batchForm.fields.includes('wholesale_rule')"
            label="生效范围"
          >
            <span class="text-gray">仅修改当前所选数据进行批量修改</span>
          </el-form-item>
        </el-form>
        <template #footer>
          <div class="tf-dialog-actions">
            <el-button
              :disabled="batchSettingsSaving"
              @click="showBatchSettingsDialog = false"
            >
              取消
            </el-button>
            <el-button
              v-permission="'price-list:edit'"
              type="primary"
              :loading="batchSettingsSaving"
              :disabled="!canEdit || !batchForm.fields.length"
              @click="handleBatchSettingsSave"
            >
              保存
            </el-button>
          </div>
        </template>
      </MobileDialog>

      <!-- 同步设置对话框 -->
      <MobileDialog
        v-model="showConfigDialog"
        title="同步设置"
        width="900px"
        dialog-class="price-list-config-dialog"
        :show-default-footer="false"
        :close-on-click-modal="false"
        @open="fetchSyncConfigsList"
      >
        <div class="sync-settings-container">
          <!-- 顶部：编辑区域 -->
          <div class="edit-section">
            <div class="section-header">
              <h3>{{ syncConfig.id ? '编辑同步源' : '添加同步源' }}</h3>
              <el-tag
                v-if="syncConfig.is_default"
                type="success"
                size="small"
              >
                默认采集源
              </el-tag>
            </div>

            <el-form
              :model="syncConfig"
              label-width="100px"
              class="config-form tf-form-layout tf-form-grid"
            >
              <el-form-item label="来源类型">
                <el-radio-group
                  v-model="syncConfig.source_type"
                  class="tf-state-selector"
                >
                  <el-radio value="account">
                    登录账户
                  </el-radio>
                  <el-radio value="public">
                    公开未登录
                  </el-radio>
                </el-radio-group>
              </el-form-item>
              <el-row :gutter="16">
                <el-col
                  :xs="12"
                  :span="12"
                >
                  <el-form-item label="配置名称">
                    <el-input
                      v-model="syncConfig.config_name"
                      placeholder="请输入配置名称"
                    />
                  </el-form-item>
                </el-col>
                <el-col
                  :xs="12"
                  :span="12"
                >
                  <el-form-item label="间隔分钟">
                    <el-input-number
                      v-model="syncConfig.sync_interval"
                      :min="10"
                      :max="1440"
                      :controls="false"
                      style="width: 150px"
                    />
                    <span class="ml-2 text-gray-500 text-sm">分钟</span>
                  </el-form-item>
                </el-col>
              </el-row>

              <el-form-item label="数据源URL">
                <el-input
                  v-model="syncConfig.source_url"
                  placeholder="请输入数据源URL"
                />
              </el-form-item>

              <el-form-item
                v-if="syncConfig.source_type === 'account'"
                label="登录URL"
              >
                <el-input
                  v-model="syncConfig.login_url"
                  placeholder="请输入登录URL（可选）"
                />
              </el-form-item>

              <el-row :gutter="16">
                <el-col
                  :xs="12"
                  :span="12"
                >
                  <el-form-item
                    v-if="syncConfig.source_type === 'account'"
                    label="用户名"
                  >
                    <el-input
                      v-model="syncConfig.login_username"
                      placeholder="请输入登录用户名"
                    />
                  </el-form-item>
                </el-col>
                <el-col
                  :xs="24"
                  :span="12"
                >
                  <el-form-item
                    v-if="syncConfig.source_type === 'account'"
                    class="tf-form-field--wide"
                    label="密码"
                  >
                    <el-input
                      v-model="syncConfig.login_password"
                      type="password"
                      :placeholder="syncConfig.id ? '留空则保留原密码' : '请输入登录密码'"
                      show-password
                    />
                  </el-form-item>
                </el-col>
              </el-row>
            </el-form>

            <div class="form-actions">
              <el-button @click="resetConfigForm">
                清空
              </el-button>
              <el-button
                type="primary"
                :loading="savingConfig"
                @click="handleSaveConfig"
              >
                {{ syncConfig.id ? '更新' : '添加' }}
              </el-button>
            </div>
          </div>

          <!-- 分隔线 -->
          <el-divider />

          <!-- 底部：数据列表 -->
          <div class="list-section">
            <div class="section-header">
              <h3>所有同步源</h3>
            </div>

            <el-table
              v-table-double-tap="configDetailTapOptions"
              class="data-table"
              :data="syncConfigsList"
              stripe
              border
              max-height="300"
              @row-dblclick="configDetailDoubleClick"
            >
              <el-table-column
                prop="config_name"
                label="配置名称"
                width="130"
              />
              <el-table-column
                label="来源"
                width="100"
              >
                <template #default="{ row }">
                  {{ row.source_type === 'public' ? '公开未登录' : (row.login_username || '登录账户') }}
                </template>
              </el-table-column>
              <el-table-column
                prop="login_username"
                label="用户名"
                width="120"
              />
              <el-table-column
                prop="source_url"
                label="数据源"
                width="180"
                class-name="complete-text-column wrapped-text-column"
              >
                <template #default="{ row }">
                  {{ formatSourceUrl(row.source_url) }}
                </template>
              </el-table-column>
              <el-table-column
                label="状态"
                width="80"
              >
                <template #default="{ row }">
                  <el-tag
                    v-if="row.is_default"
                    type="success"
                    size="small"
                  >
                    默认
                  </el-tag>
                  <el-tag
                    v-else
                    type="info"
                    size="small"
                  >
                    普通
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column
                prop="last_sync_time"
                label="最后同步"
                width="150"
              >
                <template #default="{ row }">
                  {{ row.last_sync_time ? formatDateTime(typeof row.last_sync_time === 'string' ? row.last_sync_time : null) : '-' }}
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile && (showPriceListWriteActionColumn)"
                label="操作"
                :width="syncConfigActionColumnWidth"
                align="center"
                class-name="actions-column"
              >
                <template #default="{ row }">
                  <div class="action-buttons">
                    <el-button
                      v-if="canEdit && !row.is_default"
                      type="success"
                      @click.stop="handleSetDefaultConfig(row.id)"
                    >
                      <i class="fas fa-check" />
                      设为默认
                    </el-button>
                    <el-button
                      v-if="canEdit"
                      type="warning"
                      @click.stop="handleEditConfig(row)"
                    >
                      <i class="fas fa-edit" />
                      编辑
                    </el-button>
                    <el-button
                      v-if="canDelete && !row.is_default"
                      type="danger"
                      @click.stop="handleDeleteConfig(row.id)"
                    >
                      <i class="fas fa-trash" />
                      删除
                    </el-button>
                  </div>
                </template>
              </el-table-column>
            </el-table>
            <RecordDetailDialog
              v-model="configDetailVisible"
              title="同步源详情"
              :record="configDetailRow"
              :fields="configDetailFields"
              :has-actions="canSync"
            >
              <template #actions="{ row }">
                <el-button
                  v-if="canEdit && !row.is_default"
                  v-permission="'price-list:edit'"
                  type="success"
                  @click.stop="configDetailRunAction(() => handleSetDefaultConfig(row.id))"
                >
                  <i class="fas fa-check" />
                  设为默认
                </el-button>
                <el-button
                  v-if="canEdit"
                  v-permission="'price-list:edit'"
                  type="warning"
                  @click.stop="configDetailRunAction(() => handleEditConfig(row))"
                >
                  <i class="fas fa-edit" />
                  编辑
                </el-button>
                <el-button
                  v-if="canDelete && !row.is_default"
                  v-permission="'price-list:delete'"
                  type="danger"
                  @click.stop="configDetailRunAction(() => handleDeleteConfig(row.id))"
                >
                  <i class="fas fa-trash" />
                  删除
                </el-button>
              </template>
            </RecordDetailDialog>
          </div>
        </div>
      </MobileDialog>

      <!-- 价格历史对话框 -->
      <MobileDialog
        v-model="showHistoryDialog"
        title="价格历史记录"
        width="900px"
        dialog-class="price-list-history-dialog"
        :show-default-footer="false"
      >
        <div class="history-header">
          <div class="product-info">
            <span class="label">产品：</span>
            <span class="value">{{ currentProduct?.brand_name }} {{ currentProduct?.model_number }}</span>
            <span
              v-if="currentProduct?.color_name"
              class="color"
            >{{ currentProduct.color_name }}</span>
            <span
              v-if="currentProduct?.memory"
              class="memory"
            >{{ currentProduct.memory }}</span>
          </div>
          <div class="history-actions">
            <el-button
              type="danger"
              :disabled="priceHistory.length === 0"
              @click="handleClearHistory"
            >
              <i class="fas fa-trash-alt" />
              清空历史
            </el-button>
          </div>
        </div>
        <el-table
          v-table-double-tap="historyDetailTapOptions"
          class="data-table"
          :data="priceHistory"
          stripe
          border
          max-height="400"
          @row-dblclick="historyDetailDoubleClick"
          @selection-change="handleHistorySelectionChange"
        >
          <el-table-column
            type="selection"
            width="55"
          />
          <el-table-column
            type="index"
            label="序号"
            :width="$getNumberColumnWidth((priceHistory || []).map((_row, $index) => $index + 1), 60)"
          >
            <template #default="{ $index }">
              <span class="table-number-badge">{{ $index + 1 }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="recorded_at"
            label="记录时间"
            width="170"
          >
            <template #default="{ row }">
              {{ formatDateTime(typeof row.recorded_at === 'string' ? row.recorded_at : null) }}
            </template>
          </el-table-column>
          <el-table-column
            prop="retail_price"
            label="零售价"
            width="100"
            align="right"
          >
            <template #default="{ row, $index }">
              <span
                v-if="hasPriceValue(row.retail_price)"
                :class="getPriceChangeClass('retail', $index)"
              >
                ¥{{ formatAmount(row.retail_price) }}
              </span>
              <span
                v-else
                class="text-gray"
              >-</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="wholesale_price"
            label="批发价"
            width="100"
            align="right"
          >
            <template #default="{ row, $index }">
              <span
                v-if="hasPriceValue(row.wholesale_price)"
                :class="getPriceChangeClass('wholesale', $index)"
              >
                ¥{{ formatAmount(row.wholesale_price) }}
              </span>
              <span
                v-else
                class="text-gray"
              >-</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="change_type"
            label="价格变动"
            min-width="160"
            align="center"
          >
            <template #default="{ row, $index }">
              <div class="history-change-cell">
                <template v-if="getHistoryChangeItems(row, $index).length > 0">
                  <span
                    v-for="item in getHistoryChangeItems(row, $index)"
                    :key="item.text"
                    class="history-change-item"
                    :class="item.className"
                  >
                    <span class="history-change-value">{{ item.text }}</span>
                  </span>
                </template>
                <span
                  v-else
                  class="text-gray"
                >-</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column
            prop="change_reason"
            label="更新方式"
            min-width="100"
            align="center"
          >
            <template #default="{ row }">
              <el-tag
                :type="getChangeReasonTagType(row.change_reason)"
                size="small"
                effect="plain"
              >
                {{ getChangeReasonLabel(row.change_reason || '') }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isMobile && (showPriceListDeleteActionColumn)"
            label="操作"
            :width="$getActionColumnWidth(1)"
            align="center"
            class-name="actions-column"
          >
            <template #default="{ row }">
              <div class="action-buttons">
                <el-button
                  v-if="canDelete"
                  type="danger"
                  @click.stop="handleDeleteHistoryItem(row)"
                >
                  <i class="fas fa-trash-alt" />
                  删除
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
        <RecordDetailDialog
          v-model="historyDetailVisible"
          title="报价历史详情"
          :record="historyDetailRow"
          :fields="historyDetailFields"
          :has-actions="canDelete"
        >
          <template #actions="{ row }">
            <el-button
              v-if="canDelete"
              v-permission="'price-list:delete'"
              type="danger"
              @click.stop="historyDetailRunAction(() => handleDeleteHistoryItem(row))"
            >
              <i class="fas fa-trash-alt" />
              删除
            </el-button>
          </template>
        </RecordDetailDialog>

        <DataEmptyState
          v-if="priceHistory.length === 0"
          description="暂无历史记录"
        />
        <div
          v-if="selectedHistoryItems.length > 0"
          class="history-batch-actions"
        >
          <span class="selected-count">已选择 {{ selectedHistoryItems.length }} 条记录</span>
          <el-button
            v-if="canDelete"
            type="danger"
            @click="handleBatchDeleteHistory"
          >
            <i class="fas fa-trash-alt" />
            批量删除
          </el-button>
        </div>
      </MobileDialog>

      <!-- 库存详情对话框 -->
      <MobileDialog
        v-model="showInventoryDialog"
        :title="`${currentInventoryItem?.brand_name || ''} ${currentInventoryItem?.model_number || ''} ${currentInventoryItem?.color_name || ''} ${currentInventoryItem?.memory || ''} - 在库详情`"
        width="950px"
        dialog-class="price-list-inventory-dialog"
        :show-default-footer="false"
      >
        <div class="inventory-dialog-content">
          <SectionLoading
            v-if="inventoryLoading"
            text="正在读取对应库存明细..."
          />

          <template v-else>
            <div class="inventory-header">
              <span class="record-count">共 {{ inventoryTotal }} 条</span>
            </div>
            <el-table
              :data="inventoryData"
              stripe
              border
              max-height="500"
              class="data-table inventory-table"
            >
              <el-table-column
                label="优先"
                :width="$getNumberColumnWidth((inventoryData || []).map((_row, $index) => (inventoryPagination.page - 1) * inventoryPagination.page_size + $index + 1), 60)"
                align="center"
              >
                <template #default="{ $index }">
                  <span
                    v-if="inventoryPagination.page === 1 && $index === 0"
                    class="priority-badge"
                  >
                    <i class="fas fa-star" />
                  </span>
                  <span
                    v-else
                    class="table-number-badge"
                  >{{ (inventoryPagination.page - 1) * inventoryPagination.page_size + $index + 1 }}</span>
                </template>
              </el-table-column>
              <el-table-column
                prop="store_name"
                label="店铺"
                width="100"
              />
              <el-table-column
                prop="model"
                label="型号"
                min-width="120"
              />
              <el-table-column
                prop="color"
                label="颜色"
                width="80"
              />
              <el-table-column
                prop="memory"
                label="内存"
                width="80"
              />
              <el-table-column
                prop="serial_number"
                label="序列号"
                width="120"
              />
              <el-table-column
                prop="imei"
                label="IMEI"
                width="150"
              />
              <el-table-column
                prop="inventory_time"
                label="入库时间"
                width="110"
              >
                <template #default="{ row }">
                  {{ formatInventoryDate(row.inventory_time) }}
                </template>
              </el-table-column>
              <el-table-column
                label="在库天数"
                width="90"
                align="center"
              >
                <template #default="{ row }">
                  <span :class="['days-badge', getInventoryDaysClass(row.inventory_days)]">
                    {{ row.inventory_days }}天
                  </span>
                </template>
              </el-table-column>
            </el-table>
            <DataEmptyState
              v-if="inventoryData.length === 0"
              description="暂无库存数据"
            />
            <Pagination
              v-if="inventoryTotal > inventoryPagination.page_size"
              v-model:current="inventoryPagination.page"
              v-model:page-size="inventoryPagination.page_size"
              :total="inventoryTotal"
              :page-sizes="[20, 50, 100]"
              :show-range="true"
              @change="handleInventoryPaginationChange"
            />
          </template>
        </div>
      </MobileDialog>

      <!-- 价格加价配置对话框 -->
      <PriceMarkupConfig
        v-if="showMarkupConfigDialog"
        v-model="showMarkupConfigDialog"
        :config="markupConfig || undefined"
        @save="handleMarkupConfigSave"
      />
    </PermissionGate>
  </div>
</template>

<script setup lang="ts">
import { usePageShortcuts } from '@/composables/useRouteDialog'
import { confirmAction } from '@/utils/message-box'
import { ref, reactive, onMounted, onUnmounted, watch, computed, defineAsyncComponent } from 'vue'
import { useRouter } from 'vue-router'

import {
  getStockPhones,
  getPriceList,
  upsertPriceItem,
  batchUpdatePriceSettings,
  deletePriceItem,
  getSyncConfigById,
  getAllSyncConfigs,
  createSyncConfig,
  setDefaultSyncConfig,
  deleteSyncConfig,
  updateSyncConfigById,
  triggerSync,
  getPriceHistory,
  getPriceHistoryTrends,
  deletePriceHistory,
  batchDeletePriceHistory,
  clearPriceHistory,
  clearAllPriceHistory,
  clearPrices,
  type PriceMarkupConfig
} from '@/api/price-list'
import { useAuthStore } from '@/stores/auth'
import api from '@/utils/unified-api'
import { extractResponseData, getRequestErrorMessage } from '@/utils/api-response'
import { normalizePriceListRow } from './price-list-row'
import { createPriceBatchForm, buildPriceBatchChanges, formatWholesaleRule } from './price-batch-settings'
import { useImportExport } from '@/composables/useImportExport'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import type { RecordDetailField } from '@/types/component'
import { fieldPermissions, shouldShowActionColumn } from '@/composables/useFieldPermissions'
import { PageHeader, PermissionGate } from '@/components/base'
import Pagination from '@/components/Pagination.vue'
import SectionLoading from '@/components/SectionLoading.vue'
import TableLoadingRow from '@/components/TableLoadingRow.vue'
import UnifiedSearchPanel from '@/components/search/UnifiedSearchPanel.vue'
import ImportExportActions from '@/components/business/ImportExportActions.vue'
import { canAccessRoutePath } from '@/constants/routePermissions'
import { TIME_FORMATS, TimeUtil } from '@/utils/time'
import { logger } from '@/utils/logger'
import { useLoadingState } from '@/composables'
import { getAdaptiveActionColumnWidth, getTextColumnMinWidth } from '@/utils/table-layout'
import { isCurrentMobileViewport } from '@/utils/device-detection'
import { sortOptionsByOrder } from '@/utils/option-sort'
import { formatAmount, formatDateTime } from '@/utils/format'
import { getCachedBrands, getCachedColors, getCachedMemories, getModels } from '@/services/reference-options'
import type {
  PriceHistoryRecord,
  PriceInventoryRow,
  PriceListRow,
  PriceSyncConfig,
  PriceTrendRecord
} from '@/types/price-list'
import type { Brand, Color, MemoryOption, Model } from '@/types'
import { useNotification } from '@/composables/useNotification'
const globalNotifications = useNotification()


type PriceModelOption = Model
type PriceMemoryOption = MemoryOption & { size: string }

const PriceMarkupConfig = defineAsyncComponent(() => import('@/components/PriceMarkupConfig.vue'))

// 权限检查
const { canView, canCreate, canEdit, canDelete, canExport, canImport, canSync, handleNoPermission } = usePagePermissions('price-list')
const priceListOperationFieldVisible = () => fieldPermissions.isFieldVisible(
  'price_list_pricelistview',
  'system_info.operations'
)
const showPriceListActionColumn = computed(() => shouldShowActionColumn(
  priceListOperationFieldVisible(),
  [canEdit.value, canDelete.value]
))
const showPriceListWriteActionColumn = computed(() => shouldShowActionColumn(
  priceListOperationFieldVisible(),
  [canEdit.value, canDelete.value]
))
const showPriceListDeleteActionColumn = computed(() => shouldShowActionColumn(
  priceListOperationFieldVisible(),
  [canDelete.value]
))

// 数据状态
const router = useRouter()
const authStore = useAuthStore()
const { loading } = useLoadingState(true)
const { exportFile, importFile, buildDateFilename } = useImportExport()
const clearingAllHistory = ref(false)
const importingPriceList = ref(false)
const exportingPriceList = ref(false)
const priceListImportInputRef = ref<HTMLInputElement | null>(null)
const loadingOptions = ref(false)
const loadingModels = ref(false)
const priceList = ref<PriceListRow[]>([])
const selectedPriceIds = ref<number[]>([])
const selectedPriceIdSet = computed(() => new Set(selectedPriceIds.value))
const priceListRequest = useLatestRequest()
const getPriceItemId = (row: PriceListRow): number | null => {
  const id = Number(row.price_list_id ?? row.id)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}
const currentSelectablePriceIds = computed(() => canEdit.value
  ? priceList.value.flatMap(row => {
    const id = getPriceItemId(row)
    return id === null ? [] : [id]
  }) : [])
const currentSelectedPriceCount = computed(() => currentSelectablePriceIds.value.filter(id => selectedPriceIdSet.value.has(id)).length)
const isCurrentPricePageSelected = computed(() => currentSelectablePriceIds.value.length > 0 && currentSelectedPriceCount.value === currentSelectablePriceIds.value.length)
const isCurrentPricePageIndeterminate = computed(() => currentSelectedPriceCount.value > 0 && !isCurrentPricePageSelected.value)
const priceHistoryMap = ref<Map<number, PriceHistoryRecord[]>>(new Map())
let trendLoadSeq = 0
const hasInitializedPageData = ref(false)
const pagination = reactive({
  page: 1,
  limit: 100, // 每页100条
  total: 0
})

// 控制搜索筛选区域的显示
const searchExpanded = ref(false) // 搜索区域展开状态（移动端默认折叠）

// 筛选选项数据
const options = reactive({
  brands: [] as string[],
  models: [] as string[],
  allModels: [] as PriceModelOption[], // 存储所有型号数据（包含品牌关联）
  colors: [] as string[],
  memories: [] as string[]
})

// 搜索表单
const searchForm = reactive({
  search: '',
  brand_name: '',
  model_number: '',
  color_name: '',
  memory: '',
  is_collect: undefined as number | undefined,
  status: undefined as number | undefined
})

const buildPriceListParams = (includePagination = true) => {
  const params: Record<string, string | number> = {}

  if (includePagination) {
    params.page = pagination.page
    params.limit = pagination.limit
  }

  if (searchForm.search) params.search = searchForm.search
  if (searchForm.brand_name) params.brand_name = searchForm.brand_name
  if (searchForm.model_number) {
    params.model_number = searchForm.model_number
    params.model_exact = 1
  }
  if (searchForm.color_name) params.color_name = searchForm.color_name
  if (searchForm.memory) params.memory = searchForm.memory
  if (searchForm.is_collect !== undefined) params.is_collect = searchForm.is_collect
  if (searchForm.status !== undefined) params.status = searchForm.status

  return params
}

// 编辑对话框
const showEditDialog = ref(false)
const saving = ref(false)
const editForm = reactive({
  id: 0,
  // 使用ID确保与phones表数据一致
  brand_id: null as number | null,
  model_id: null as number | null,
  color_id: null as number | null,
  memory_id: null as number | null,
  // 外部型号（用于价格采集匹配）
  external_model: '',
  // 价格字段
  retail_price: null as number | null,
  wholesale_price: null as number | null,
  last_sync_time: null as string | null,
  is_collect: 1,
  status: 1,
  show_price: 0,
  remark: '',
  source_config_id: null as number | null,
  is_manual_edit: false
})

const clearLastSyncTime = (): void => {
  editForm.last_sync_time = null
}

// 编辑对话框的选项数据（从数据库加载，确保一致性）
const editOptions = reactive({
  brands: [] as Array<{id: number, name: string}>,
  models: [] as Array<{id: number, name: string}>,
  colors: [] as Array<{id: number, name: string}>,
  memories: [] as PriceMemoryOption[],
  // 当前组合的库存数量
  stockCount: 0
})

const resetEditForm = () => {
  Object.assign(editForm, {
    id: 0,
    brand_id: null,
    model_id: null,
    color_id: null,
    memory_id: null,
    external_model: '',
    retail_price: null,
    wholesale_price: null,
    last_sync_time: null,
    is_collect: 1,
    status: 1,
    show_price: 0,
    remark: '',
    source_config_id: null,
    is_manual_edit: false
  })
  editOptions.stockCount = 0
}

// 同步设置
const showConfigDialog = ref(false)
const savingConfig = ref(false)
const syncing = ref(false)
const clearingPrices = ref(false)
const syncConfigsList = ref<PriceSyncConfig[]>([])
const showBatchSettingsDialog = ref(false)
const { loading: batchSettingsSaving } = useLoadingState()
const batchForm = reactive(createPriceBatchForm())
const batchPriceIds = ref<number[]>([])
const DEFAULT_SOURCE_CONFIG_VALUE = '__default_source__'
const batchSourceConfigId = ref<number | string | null | undefined>(DEFAULT_SOURCE_CONFIG_VALUE)
const syncConfigActionColumnWidth = computed(() => getAdaptiveActionColumnWidth(
  syncConfigsList.value,
  [
    { label: '设为默认', visible: row => canEdit.value && !row.is_default },
    { label: '编辑', visible: canEdit.value },
    { label: '删除', visible: row => canDelete.value && !row.is_default }
  ]
))
const syncConfig = reactive({
  id: null as number | null,
  is_default: false,
  config_name: '',
  source_type: 'account',
  source_url: '',
  login_url: '',
  login_username: '',
  login_password: '',
  sync_interval: 60
})

// 价格历史
const showHistoryDialog = ref(false)
const priceHistory = ref<PriceHistoryRecord[]>([])
const currentProduct = ref<PriceListRow | null>(null)
const selectedHistoryItems = ref<PriceHistoryRecord[]>([])

// 库存详情
const showInventoryDialog = ref(false)
const inventoryLoading = ref(false)
const inventoryData = ref<PriceInventoryRow[]>([])

// 价目表库存详情只向页面内部暴露规范入库时间。
const normalizePriceListInventory = (item: PriceInventoryRow): PriceInventoryRow => ({
  ...item,
  inventory_time: item.inventory_time ?? null
})
const inventoryTotal = ref(0)
const inventoryPagination = reactive({
  page: 1,
  page_size: 20
})
const currentInventoryItem = ref<PriceListRow | null>(null)
const isMobile = ref(false)

type PriceListAdaptiveField =
  | 'brand_name'
  | 'model_number'
  | 'color_name'
  | 'memory'
  | 'retail_price'
  | 'price_trend'
  | 'wholesale_price'
  | 'stock_quantity'
  | 'last_sync_time'
  | 'is_collect'
  | 'show_price'

const getPriceListColumnWidth = (field: PriceListAdaptiveField) => {
  const labels: Record<PriceListAdaptiveField, string> = {
    brand_name: '品牌',
    model_number: '型号',
    color_name: '颜色',
    memory: '内存',
    retail_price: '零售价',
    price_trend: '价格趋势',
    wholesale_price: '批发价格',
    stock_quantity: '库存数',
    last_sync_time: '同步时间',
    is_collect: '采集状态',
    show_price: '报价'
  }
  const minimumWidths: Record<PriceListAdaptiveField, number> = {
    brand_name: 68,
    model_number: isMobile.value ? 104 : 120,
    color_name: isMobile.value ? 56 : 70,
    memory: isMobile.value ? 64 : 70,
    retail_price: 84,
    price_trend: isMobile.value ? 82 : 88,
    wholesale_price: isMobile.value ? 84 : 92,
    stock_quantity: 72,
    last_sync_time: 132,
    is_collect: 82,
    show_price: 62
  }
  const values = priceList.value.map((row) => {
    if (field === 'retail_price' || field === 'wholesale_price') {
      return row[field] ? `¥${formatAmount(row[field])}` : '-'
    }
    if (field === 'price_trend') {
      return row.price_change_amount && row.price_change_amount !== '='
        ? `¥${formatAmount(row.price_change_amount)}`
        : '='
    }
    if (field === 'stock_quantity') return `${row.stock_quantity || 0}台`
    if (field === 'last_sync_time') return row.last_sync_time ? formatDateTime(typeof row.last_sync_time === 'string' ? row.last_sync_time : null) : '未同步'
    if (field === 'is_collect') return row.is_collect === 0 ? '不采集' : '采集'
    if (field === 'show_price') return '报价'
    return row[field] || '-'
  })

  return getTextColumnMinWidth([labels[field], ...values], {
    minWidth: minimumWidths[field],
    horizontalPadding: 20,
    asciiCharacterWidth: 7,
    wideCharacterWidth: 12
  })
}

const getPriceListRowKey = (row: PriceListRow) => {
  return String(row.price_list_id || row.id || `${row.model_number}-${row.color_name}-${row.memory}`)
}

const clearPriceSelection = () => {
  selectedPriceIds.value = []
}

const handlePriceRowSelection = (row: PriceListRow, checked: boolean) => {
  if (loading.value || !canEdit.value) return
  const id = getPriceItemId(row)
  if (id === null) return
  selectedPriceIds.value = checked
    ? [...new Set([...selectedPriceIds.value, id])]
    : selectedPriceIds.value.filter(selectedId => selectedId !== id)
}

const handlePricePageSelection = (checked: boolean) => {
  if (loading.value || !canEdit.value) return
  const currentIds = new Set(currentSelectablePriceIds.value)
  selectedPriceIds.value = checked
    ? [...new Set([...selectedPriceIds.value, ...currentIds])]
    : selectedPriceIds.value.filter(id => !currentIds.has(id))
}

const openBatchSettingsDialog = async () => {
  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }
  const ids = [...selectedPriceIds.value]
  if (!ids.length || ids.some(id => !Number.isSafeInteger(id) || id <= 0) || ids.length > 500) {
    globalNotifications.warning('请选择 1 至 500 条有效价格记录')
    return
  }
  batchPriceIds.value = ids
  Object.assign(batchForm, createPriceBatchForm())
  batchSourceConfigId.value = DEFAULT_SOURCE_CONFIG_VALUE
  showBatchSettingsDialog.value = true
  await fetchSyncConfigsList()
}

const handleBatchSettingsSave = async () => {
  if (batchSettingsSaving.value) return
  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }
  batchSettingsSaving.value = true
  try {
    batchForm.source_config_id = batchSourceConfigId.value === DEFAULT_SOURCE_CONFIG_VALUE
      ? null : Number(batchSourceConfigId.value)
    const changes = buildPriceBatchChanges(batchForm)
    const ids = [...batchPriceIds.value]
    await confirmAction(`确定更新选中的 ${ids.length} 条规格吗？未勾选的项目保持原值，加价规则保存后重新读取报价即生效。`, '批量设置', { type: 'warning' })
    if (!canEdit.value) {
      handleNoPermission('edit')
      return
    }
    const res = await batchUpdatePriceSettings({ price_list_ids: ids, changes })
    if (!res.success) {
      globalNotifications.error(res.message || '批量设置失败')
      return
    }
    globalNotifications.success(res.message || '批量设置成功')
    clearPriceSelection()
    showBatchSettingsDialog.value = false
    await fetchPriceList()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      logger.error('批量设置失败', error)
      globalNotifications.error(getRequestErrorMessage(error, '批量设置失败，请重试'))
    }
  } finally {
    batchSettingsSaving.value = false
  }
}

const getSourceNameClass = (row: PriceListRow) => {
  const sourceNameClasses = [
    'source-name--purple',
    'source-name--blue'
  ] as const
  const sourceId = Number(
    row.source_config_id
    ?? syncConfigsList.value.find(source => source.is_default)?.id
  )
  const sourceIndex = Number.isInteger(sourceId)
    ? syncConfigsList.value.findIndex(source => Number(source.id) === sourceId)
    : -1

  if (sourceIndex >= 0) {
    return sourceNameClasses[sourceIndex % sourceNameClasses.length]
  }

  return sourceNameClasses[0]
}

const updateMobileState = () => {
  if (typeof window === 'undefined') return
  isMobile.value = isCurrentMobileViewport()

}




// 列表请求独立于跨页选择，仅最新响应可更新展示。
const fetchPriceList = async () => {
  if (!canView.value) {
    priceListRequest.cancelLatest()
    clearPriceSelection()
    priceList.value = []
    pagination.total = 0
    loading.value = false
    return
  }

  const request = priceListRequest.nextRequest()
  loading.value = true
  try {
    const res = await getPriceList(buildPriceListParams(true), { signal: request.signal, useCache: false, showError: false })
    if (!request.isLatest()) return

    if (res.success && res.data) {
      const data = res.data
      const list = Array.isArray(data.list) ? data.list : []

      const formattedList = list.map(normalizePriceListRow)
      priceList.value = formattedList
      // 确保 total 是数字类型
      pagination.total = Number(data.total) || formattedList.length || 0

      // 加载价格趋势数据（不阻塞首屏）
      const currentTrendSeq = ++trendLoadSeq
      loadPriceTrends(formattedList, currentTrendSeq)
    } else {
      priceList.value = []
      pagination.total = 0
    }
  } catch (error) {
    if (!request.isLatest() || priceListRequest.isCanceledError(error)) return
    logger.error('获取价格列表失败:', error)
    globalNotifications.error('获取价格列表失败')
  } finally {
    if (request.isLatest()) loading.value = false
  }
}

const initializePageData = () => {
  if (!canView.value) {
    loading.value = false
    return
  }
  if (hasInitializedPageData.value) {
    return
  }

  hasInitializedPageData.value = true
  loadFilterOptions()
  fetchPriceList()
}

const handleExportPriceList = async () => {
  await exportFile({
    url: '/price-list/export',
    filename: buildDateFilename('报价管理', 'xlsx'),
    params: buildPriceListParams(false),
    allowed: canExport,
    loading: exportingPriceList,
    onNoPermission: () => handleNoPermission('export'),
    successMessage: '报价管理导出成功',
    errorMessage: '报价管理导出失败'
  })
}

const triggerPriceListImport = () => {
  if (!canImport.value) {
    handleNoPermission('import')
    return
  }

  priceListImportInputRef.value?.click()
}

const handlePriceListImportChange = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) {
    return
  }

  try {
    const result = await importFile({
      url: '/price-list/import',
      file,
      allowed: canImport,
      loading: importingPriceList,
      onNoPermission: () => handleNoPermission('import'),
      successMessage: '报价管理导入成功',
      errorMessage: '报价管理导入失败'
    })

    if (result?.success) {
      pagination.page = 1
      await fetchPriceList()
    }
  } finally {
    input.value = ''
  }
}

// 搜索
const handleSearch = () => {
  if (pagination.page === 1) fetchPriceList()
  else pagination.page = 1
}

// 重置
const handleReset = () => {
  searchForm.search = ''
  searchForm.brand_name = ''
  searchForm.model_number = ''
  searchForm.color_name = ''
  searchForm.memory = ''
  searchForm.is_collect = undefined
  searchForm.status = undefined
  handleSearch()
}

const guardedPush = (target: string) => {
  if (!canAccessRoutePath(target, authStore)) {
    globalNotifications.warning('您没有访问此页面的权限')
    return false
  }

  router.push(target)
  return true
}

const handleQuoteCommand = (command: 'wholesale' | 'sales') => {
  if (command === 'wholesale') {
    router.push('/price-query')
    return
  }

  if (command === 'sales') {
    router.push('/sales-price-display')
  }
}

const handleDataCleanupCommand = async (command: 'clear_prices' | 'clear_history') => {
  if (command === 'clear_prices') {
    await handleClearPrices()
    return
  }

  if (command === 'clear_history') {
    await handleClearAllPriceHistory()
  }
}

const handleSyncSettingsCommand = (command: 'sync_logs' | 'sync_config' | 'markup_config') => {
  if (command === 'sync_logs') {
    guardedPush('/price-list/sync-logs')
    return
  }

  if (command === 'sync_config') {
    openConfigDialog()
    return
  }

  if (command === 'markup_config') {
    openMarkupConfigDialog()
  }
}

// 加载编辑选项（品牌、型号、颜色、内存）
const loadEditOptions = async () => {
  if (!canView.value) {
    editOptions.brands = []
    editOptions.models = []
    editOptions.colors = []
    editOptions.memories = []
    return
  }

  try {
    // 确保初始化为数组
    editOptions.brands = []
    editOptions.models = []
    editOptions.colors = []
    editOptions.memories = []

    // 使用 shop-public API 加载基础数据
    // 价格表管理不应该受库存限制，需要获取所有品牌、型号、颜色
    const [brandsRes, modelsRes, colorsRes, memoriesRes] = await Promise.all([
      api.get('/public/brands', { params: { include_empty: 'true' } }),
      api.get('/public/models', { params: { include_empty: 'true' } }),
      api.get('/public/colors', { params: { include_empty: 'true' } }),
      api.get('/public/memories')
    ])

    // 新增/编辑弹窗与检索共用同一套基础选项排序，兼容数组和包装响应。
    editOptions.brands = sortOptionsByOrder(extractResponseData<Brand[]>(brandsRes))
    editOptions.models = sortOptionsByOrder(extractResponseData<PriceModelOption[]>(modelsRes))
    editOptions.colors = sortOptionsByOrder(extractResponseData<Color[]>(colorsRes))
    editOptions.memories = sortOptionsByOrder(
      extractResponseData<PriceMemoryOption[]>(memoriesRes),
      { labelKeys: ['size', 'capacity', 'name'] }
    )
  } catch (error) {
    logger.error('加载编辑选项失败:', error)
    // 确保即使失败也是数组
    editOptions.brands = []
    editOptions.models = []
    editOptions.colors = []
    editOptions.memories = []
  }
}

// 编辑对话框中的品牌变化
const handleBrandChangeInEdit = async (brandId: number) => {
  editForm.model_id = null
  editForm.color_id = null
  editForm.memory_id = null
  editOptions.stockCount = 0

  if (brandId) {
    try {
      // 筛选该品牌的型号（包括没有库存的）
      const modelsRes = await api.get('/public/models', {
        params: { brand_id: brandId, include_empty: 'true' }
      })
      editOptions.models = sortOptionsByOrder(extractResponseData<PriceModelOption[]>(modelsRes))
    } catch (error) {
      logger.error('加载型号失败:', error)
      editOptions.models = []
    }
  }
}

// 编辑对话框中的型号变化
const handleModelChangeInEdit = async (_modelId: number) => {
  // 清空当前选择
  editForm.color_id = null
  editForm.memory_id = null
  editOptions.stockCount = 0

  // 不再根据库存过滤颜色和内存，编辑时应该显示所有选项
  // 价格表管理不应该受库存限制
}

// 获取当前选择的显示名称
const getSelectedDisplayName = () => {
  const brand = editOptions.brands.find(b => b.id === editForm.brand_id)
  const model = editOptions.models.find(m => m.id === editForm.model_id)
  const color = editOptions.colors.find(c => c.id === editForm.color_id)
  const memory = editOptions.memories.find(m => m.id === editForm.memory_id)

  return `${brand?.name || ''} ${model?.name || ''} ${color?.name || ''} ${memory?.name || memory?.size || ''}`.trim()
}

// 获取当前组合的库存数量
const getStockCount = () => {
  // 这个值会在用户选择组合时更新
  return editOptions.stockCount
}

// 监听选择变化，更新库存数量
watch([() => editForm.brand_id, () => editForm.model_id, () => editForm.color_id, () => editForm.memory_id],
  async ([brandId, modelId, colorId, memoryId]) => {
    if (brandId && modelId && colorId && memoryId) {
      try {
        const res = await getStockPhones({
          brand_id: brandId,
          model_id: modelId,
          color_id: colorId,
          memory_id: memoryId,
          is_new: 1,
          status: 'in_stock'
        })
        const phones = Array.isArray(res.data) ? res.data : []
        editOptions.stockCount = Number(res.pagination?.total) || phones.length
      } catch (error) {
        editOptions.stockCount = 0
      }
    } else {
      editOptions.stockCount = 0
    }
  }
)

// 编辑
const handleEdit = async (row: PriceListRow) => {
  if (!canSync.value) {
    handleNoPermission('sync')
    return
  }

  resetEditForm()

  // 先加载选项数据
  await Promise.all([loadEditOptions(), fetchSyncConfigsList()])

  // 确保数据是数组
  if (!Array.isArray(editOptions.brands)) editOptions.brands = []
  if (!Array.isArray(editOptions.models)) editOptions.models = []
  if (!Array.isArray(editOptions.colors)) editOptions.colors = []
  if (!Array.isArray(editOptions.memories)) editOptions.memories = []

  // 转换时间为北京时间格式
  const formatDateTimeForEdit = (dateStr?: string | null) => {
    if (!dateStr) return ''
    return TimeUtil.format(dateStr, TIME_FORMATS.DATETIME)
  }

  // 查找对应的ID（通过名称匹配）
  const brand = editOptions.brands.find(b => b.name === row.brand_name)

  // 先通过品牌筛选型号，然后再查找
  if (brand) {
    await handleBrandChangeInEdit(brand.id)
  }

  // 现在可以从筛选后的型号列表中查找
  const model = editOptions.models.find(m => m.name === row.model_number)
  const color = editOptions.colors.find(c => c.name === row.color_name)
  const memory = editOptions.memories.find(m => m.name === row.memory || m.size === row.memory)

  Object.assign(editForm, {
    id: row.id || row.price_list_id,
    brand_id: brand?.id || null,
    model_id: model?.id || null,
    color_id: color?.id || null,
    memory_id: memory?.id || null,
    external_model: row.external_model || '',
    retail_price: row.retail_price,
    wholesale_price: row.wholesale_price,
    last_sync_time: formatDateTimeForEdit(row.last_sync_time),
    is_collect: row.is_collect !== undefined ? row.is_collect : 1,
    status: row.status !== undefined ? row.status : 1,
    show_price: row.show_price !== undefined ? row.show_price : 1,
    remark: row.remark || '',
    source_config_id: row.source_config_id ?? null
  })
  editOptions.stockCount = Number(row.stock_quantity) || 0
  showEditDialog.value = true
}

const handleCreate = async () => {
  if (!canCreate.value) {
    handleNoPermission('create')
    return
  }

  resetEditForm()
  await Promise.all([loadEditOptions(), fetchSyncConfigsList()])
  showEditDialog.value = true
}

// 保存
const handleSave = async () => {
  if (saving.value) return

  const action = editForm.id ? 'edit' : 'create'
  const allowed = editForm.id ? canEdit.value : canCreate.value
  if (!allowed) {
    handleNoPermission(action)
    return
  }

  if (!editForm.brand_id || !editForm.model_id || !editForm.color_id || !editForm.memory_id) {
    globalNotifications.warning('请选择品牌、型号、颜色和内存')
    return
  }

  saving.value = true
  try {
    // 将 ID 转换为名称（后端 API 需要名称）
    const brand = editOptions.brands.find(b => b.id === editForm.brand_id)
    const model = editOptions.models.find(m => m.id === editForm.model_id)
    const color = editOptions.colors.find(c => c.id === editForm.color_id)
    const memory = editOptions.memories.find(m => m.id === editForm.memory_id)

    if (!brand || !model) {
      globalNotifications.error('品牌或型号不存在')
      return
    }

    const rawWholesalePrice = editForm.wholesale_price
    const normalizedWholesalePrice = rawWholesalePrice === null || rawWholesalePrice === undefined
      ? null
      : Number.isFinite(Number(rawWholesalePrice)) ? Number(rawWholesalePrice) : null

    const data = {
      id: editForm.id,
      // 后端需要名称，从选项中获取
      brand_name: brand.name,
      model_number: model.name,
      color_name: color?.name || null,
      // 注意：API返回的内存数据是 { id, name }，其中 name 是实际的内存规格
      // 因为后端 getMemories 使用了 "size as name"
      memory: memory?.name || memory?.size || null,
      external_model: editForm.external_model,
      wholesale_price: normalizedWholesalePrice,
      last_sync_time: editForm.last_sync_time,
      is_collect: Number(editForm.is_collect) === 1 ? 1 : 0,
      status: Number(editForm.status) === 1 ? 1 : 0,
      show_price: Number(editForm.show_price) === 1 ? 1 : 0,
      remark: editForm.remark,
      source_config_id: editForm.source_config_id,
      is_manual_edit: true
    }

    // 零售价字段：不发送，让后端自动计算
    // 零售价字段未包含在提交载荷中，由后端统一计算。

    // 处理同步时间
    if (!data.last_sync_time || data.last_sync_time === '' || data.last_sync_time.trim() === '') {
      data.last_sync_time = null
    }

    const res = await upsertPriceItem(data)
    if (res.success) {
      globalNotifications.success('保存成功')
      showEditDialog.value = false
      fetchPriceList()
    } else {
      globalNotifications.error(res.message || '保存失败，请重试')
    }
  } catch (error) {
    logger.error('保存失败:', error)
    globalNotifications.error('保存失败')
  } finally {
    saving.value = false
  }
}

// 删除
const handleDelete = async (row: PriceListRow) => {
  if (!canDelete.value) {
    handleNoPermission('delete')
    return
  }

  const priceItemId = row.id ?? row.price_list_id
  if (priceItemId === null || priceItemId === undefined) {
    globalNotifications.warning('价格记录缺少有效ID')
    return
  }

  try {
    await confirmAction('确定要删除这条价格记录吗？', '提示', {
      type: 'warning'
    })
    const res = await deletePriceItem(priceItemId)
    if (res.success) {
      globalNotifications.success('删除成功')
      selectedPriceIds.value = selectedPriceIds.value.filter(id => id !== priceItemId)
      fetchPriceList()
    }
  } catch (error) {
    if (error !== 'cancel') {
      globalNotifications.error('删除失败')
    }
  }
}

// 切换报价显示状态
const handleToggleShowPrice = async (row: PriceListRow) => {
  if (!canEdit.value) {
    row.show_price = row.show_price ? 0 : 1
    handleNoPermission('edit')
    return
  }

  try {
    const res = await upsertPriceItem({
      id: row.id,
      brand_name: row.brand_name,
      model_number: row.model_number,
      color_name: row.color_name,
      memory: row.memory,
      show_price: row.show_price,
      is_manual_edit: true
    })
    if (res.success) {
      globalNotifications.success(row.show_price ? '已开启报价显示' : '已关闭报价显示')
      // 不重新获取数据，保持用户操作的状态
    } else {
      // 如果保存失败，恢复原值
      row.show_price = row.show_price ? 0 : 1
      globalNotifications.error('操作失败')
    }
  } catch (error) {
    // 如果出错，恢复原值
    row.show_price = row.show_price ? 0 : 1
    globalNotifications.error('操作失败')
  }
}

// 同步
const handleSync = async () => {
  if (syncing.value) return

  if (!canSync.value) {
    handleNoPermission('sync')
    return
  }

  syncing.value = true
  try {
    const res = await triggerSync('all')
    if (!res.success || !res.data) return
    await fetchPriceList()
    const failedSources = res.data.sources.filter(source => !source.success).length
    const summary = `共 ${res.data.total} 条，成功 ${res.data.success} 条`
    if (!res.data.sources.length) globalNotifications.warning('尚未配置价格采集来源')
    else if (failedSources || res.data.failed) globalNotifications.warning(`同步结束，${summary}，请查看同步日志`)
    else globalNotifications.success(`全部来源同步完成，${summary}`)
  } catch (error) {
    logger.error('同步报价失败:', error)
  } finally {
    syncing.value = false
  }
}

// 一键清零采集价格
const handleClearPrices = async () => {
  if (clearingPrices.value) return

  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }

  // 二次确认
  try {
    await confirmAction(
      '确定要清零所有采集的价格吗？此操作将把批发价和零售价都设置为0。',
      '清零价格确认',
      {
        confirmButtonText: '确定清零',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    )
  } catch {
    return // 用户取消
  }

  clearingPrices.value = true
  try {
    const res = await clearPrices()
    if (res.success) {
      globalNotifications.success(res.message || `已清零 ${res.data.updatedCount} 条价格记录`)
      fetchPriceList()
    }
  } catch (error) {
    globalNotifications.error('清零价格失败')
  } finally {
    clearingPrices.value = false
  }
}

// 一键清理全部历史价格
const handleClearAllPriceHistory = async () => {
  if (clearingAllHistory.value) return

  if (!canDelete.value) {
    handleNoPermission('delete')
    return
  }

  try {
    await confirmAction(
      '确定要清理所有历史价格记录吗？此操作会删除全部商品的历史价格，且不可恢复。',
      '清理历史价格确认',
      {
        confirmButtonText: '确定清理',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    )
  } catch {
    return
  }

  clearingAllHistory.value = true
  try {
    const res = await clearAllPriceHistory()
    if (res.success) {
      priceHistory.value = []
      priceHistoryMap.value.clear()
      globalNotifications.success(res.message || `已清理 ${res.data?.deletedCount || 0} 条历史记录`)
    }
  } catch (error) {
    logger.error('清理全部历史价格失败:', error)
    globalNotifications.error('清理失败')
  } finally {
    clearingAllHistory.value = false
  }
}

// 打开配置对话框
const openConfigDialog = () => {
  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }

  // 清空表单，准备添加新配置
  resetConfigForm()
  showConfigDialog.value = true
}

// ============ 价格加价配置 ============
const showMarkupConfigDialog = ref(false)
const markupConfig = ref<PriceMarkupConfig | null>(null)

// 保存同步配置（支持添加新配置和更新现有配置）
const handleSaveConfig = async () => {
  if (savingConfig.value) return

  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }

  // 验证必填字段
  if (!syncConfig.config_name || !syncConfig.source_url) {
    globalNotifications.warning('请填写配置名称和数据源URL')
    return
  }
  if (syncConfig.source_type === 'account' && !syncConfig.login_username) {
    globalNotifications.warning('登录来源请填写用户名')
    return
  }

  savingConfig.value = true
  try {
    const dataToSend: Partial<typeof syncConfig> = { ...syncConfig }

    // 如果是更新操作且密码为空，不发送密码字段（保持原有密码）
    if (dataToSend.id && (!dataToSend.login_password || dataToSend.login_password === '')) {
      delete dataToSend.login_password
    }

    // 如果是添加新配置，必须有密码
    if (dataToSend.source_type === 'account' && !dataToSend.id && !dataToSend.login_password) {
      globalNotifications.warning('请填写登录密码')
      savingConfig.value = false
      return
    }
    if (dataToSend.source_type === 'public') {
      dataToSend.login_url = ''
      dataToSend.login_username = ''
      dataToSend.login_password = ''
    }

    let res
    if (dataToSend.id) {
      // 更新现有配置
      res = await updateSyncConfigById(dataToSend.id, dataToSend)
    } else {
      // 创建新配置
      res = await createSyncConfig(dataToSend)
    }

    if (res.success) {
      globalNotifications.success(dataToSend.id ? '配置更新成功' : '配置添加成功')
      // 清空表单
      resetConfigForm()
      // 刷新列表
      await fetchSyncConfigsList()
    }
  } catch (error) {
    logger.error('保存配置失败', error)
    globalNotifications.error('保存配置失败')
  } finally {
    savingConfig.value = false
  }
}

// 获取所有同步配置列表
const fetchSyncConfigsList = async () => {
  if (!canView.value) {
    syncConfigsList.value = []
    return
  }

  try {
    const res = await getAllSyncConfigs()
    if (res.success) {
      syncConfigsList.value = (Array.isArray(res.data) ? res.data : []).map((source: PriceSyncConfig) => ({
        ...source,
        id: Number(source.id),
        source_type: source.source_type === 'public' ? 'public' : 'account'
      }))
    }
  } catch (error) {
    logger.error('获取同步配置列表失败', error)
  }
}

const formatPriceSourceLabel = (source: PriceSyncConfig) => {
  if (source?.source_type === 'public') {
    return `${source.config_name || '公开来源'}（公开未登录）`
  }
  return `${source?.config_name || '登录来源'}（${source?.login_username || '登录账户'}）`
}

// 设置默认同步配置
const handleSetDefaultConfig = async (configId: number) => {
  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }

  try {
    await confirmAction('确定要将此配置设为默认采集源吗？', '确认', {
      type: 'warning'
    })

    const res = await setDefaultSyncConfig(configId)
    if (res.success) {
      globalNotifications.success('已设置为默认采集源')
      // 刷新列表
      await fetchSyncConfigsList()
    }
  } catch (error) {
    if (error !== 'cancel') {
      logger.error('设置默认配置失败', error)
      globalNotifications.error('设置失败')
    }
  }
}

// 删除同步配置
const handleDeleteConfig = async (configId: number) => {
  if (!canDelete.value) {
    handleNoPermission('delete')
    return
  }

  try {
    await confirmAction('确定要删除此同步源吗？', '确认', {
      type: 'warning'
    })

    const res = await deleteSyncConfig(configId)
    if (res.success) {
      globalNotifications.success('删除成功')
      await fetchSyncConfigsList()
    }
  } catch (error) {
    if (error !== 'cancel') {
      logger.error('删除配置失败', error)
      globalNotifications.error('删除失败')
    }
  }
}

// 编辑同步配置
const handleEditConfig = async (row: PriceSyncConfig) => {
  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }

  // 获取配置详情；后端只返回密码存在状态，明文永不回显。
  try {
    const res = await getSyncConfigById(row.id)
    if (res.success && res.data) {
      Object.assign(syncConfig, {
        id: res.data.id,
        is_default: res.data.is_default,
        config_name: res.data.config_name || '',
        source_type: res.data.source_type === 'public' ? 'public' : 'account',
        source_url: res.data.source_url || '',
        login_url: res.data.login_url || '',
        login_username: res.data.login_username || '',
        login_password: '',
        sync_interval: res.data.sync_interval || 60
      })
    } else {
      // 如果获取失败，使用列表中的数据
      Object.assign(syncConfig, {
        id: row.id,
        is_default: row.is_default,
        config_name: row.config_name,
        source_type: row.source_type === 'public' ? 'public' : 'account',
        source_url: row.source_url,
        login_url: row.login_url,
        login_username: row.login_username,
        login_password: '',
        sync_interval: row.sync_interval
      })
    }
  } catch (error) {
    logger.error('获取配置详情失败', error)
    globalNotifications.error('获取配置详情失败')
  }
}

// 清空配置表单（用于添加新配置）
const resetConfigForm = () => {
  Object.assign(syncConfig, {
    id: null,
    is_default: false,
    config_name: '',
    source_type: 'account',
    source_url: '',
    login_url: '',
    login_username: '',
    login_password: '',
    sync_interval: 60
  })
}

// ============ 价格加价配置相关函数 ============
// 打开价格加价配置对话框
const openMarkupConfigDialog = () => {
  if (!canEdit.value) {
    handleNoPermission('edit')
    return
  }

  showMarkupConfigDialog.value = true
}

// 处理价格加价配置保存
const handleMarkupConfigSave = (config: PriceMarkupConfig) => {
  markupConfig.value = config
  globalNotifications.success('价格加价配置已更新')
}

// 查看历史
const handleViewHistory = async (row: PriceListRow) => {
  if (!canView.value) {
    handleNoPermission('view')
    return
  }

  const priceListId = row.id ?? row.price_list_id
  if (priceListId === null || priceListId === undefined) {
    globalNotifications.warning('价格记录缺少有效ID')
    return
  }

  currentProduct.value = row
  try {
    const res = await getPriceHistory(priceListId, undefined, { useCache: false })
    if (res.success) {
      priceHistory.value = res.data || []
      showHistoryDialog.value = true
    }
  } catch (error) {
    globalNotifications.error('获取历史记录失败')
  }
}

// 历史记录选择变化
const handleHistorySelectionChange = (selection: PriceHistoryRecord[]) => {
  selectedHistoryItems.value = selection
}

// 删除单条历史记录
const handleDeleteHistoryItem = async (row: PriceHistoryRecord) => {
  if (!canDelete.value) {
    handleNoPermission('delete')
    return
  }

  const product = currentProduct.value
  const priceListId = product?.price_list_id ?? product?.id
  if (!product || priceListId === null || priceListId === undefined) {
    globalNotifications.warning('请先选择价格记录')
    return
  }

  try {
    await confirmAction('确定要删除这条历史记录吗？', '提示', {
      type: 'warning'
    })

    const res = await deletePriceHistory(priceListId, row.id)

    if (res.success) {
      globalNotifications.success('删除成功')
      // 重新加载历史记录
      await handleViewHistory(product)
    }
  } catch (error) {
    if (error !== 'cancel') {
      globalNotifications.error('删除失败')
    }
  }
}

// 批量删除历史记录
const handleBatchDeleteHistory = async () => {
  if (!canDelete.value) {
    handleNoPermission('delete')
    return
  }

  if (selectedHistoryItems.value.length === 0) {
    globalNotifications.warning('请选择要删除的记录')
    return
  }

  const product = currentProduct.value
  const priceListId = product?.price_list_id ?? product?.id
  if (!product || priceListId === null || priceListId === undefined) {
    globalNotifications.warning('请先选择价格记录')
    return
  }

  try {
    await confirmAction(`确定要删除选中的 ${selectedHistoryItems.value.length} 条历史记录吗？`, '提示', {
      type: 'warning',
      customClass: 'message-box-unified'
    })

    const historyIds = selectedHistoryItems.value.map(item => item.id)

    const res = await batchDeletePriceHistory(priceListId, historyIds)

    if (res.success) {
      globalNotifications.success(`成功删除 ${selectedHistoryItems.value.length} 条记录`)
      selectedHistoryItems.value = []
      // 重新加载历史记录
      await handleViewHistory(product)
    }
  } catch (error) {
    if (error !== 'cancel') {
      globalNotifications.error('批量删除失败')
    }
  }
}

// 清空历史记录
const handleClearHistory = async () => {
  if (!canDelete.value) {
    handleNoPermission('delete')
    return
  }

  const priceListId = currentProduct.value?.price_list_id ?? currentProduct.value?.id
  if (priceListId === null || priceListId === undefined) {
    globalNotifications.warning('请先选择价格记录')
    return
  }

  try {
    await confirmAction('确定要清空所有历史记录吗？此操作不可恢复！', '警告', {
      type: 'error',
      confirmButtonText: '确定清空',
      cancelButtonText: '取消'
    })

    const res = await clearPriceHistory(priceListId)

    if (res.success) {
      globalNotifications.success('已清空所有历史记录')
      priceHistory.value = []
      selectedHistoryItems.value = []
    }
  } catch (error) {
    if (error !== 'cancel') {
      globalNotifications.error('清空失败')
    }
  }
}

const fetchInventoryDetails = async (row: PriceListRow) => {
  const brandId = Number(row.brand_id)
  const modelId = Number(row.model_id)
  const colorId = Number(row.color_id)
  const memoryId = Number(row.memory_id)
  if (![brandId, modelId, colorId, memoryId].every(id => Number.isInteger(id) && id > 0)) {
    globalNotifications.warning('价格记录缺少完整的基础资料ID，无法查询库存详情')
    return
  }

  inventoryLoading.value = true
  inventoryData.value = []

  try {
    const res = await getStockPhones({
      brand_id: brandId,
      model_id: modelId,
      color_id: colorId,
      memory_id: memoryId,
      status: 'in_stock',
      is_new: 1,
      page: inventoryPagination.page,
      page_size: inventoryPagination.page_size
    })

    if (res.success && res.data && res.data.list) {
      // 计算在库天数并按在库天数排序
      inventoryData.value = (res.data.list as PriceInventoryRow[])
        .map(item => ({
          ...normalizePriceListInventory(item),
          inventory_days: calculateInventoryDays(item.inventory_time)
        }))
        .sort((a, b) => b.inventory_days - a.inventory_days) // 按在库天数降序排序
      inventoryTotal.value = Number(res.pagination?.total) || inventoryData.value.length
    } else if (res.success && res.data) {
      // 处理直接返回数组的情况
      inventoryData.value = (res.data as PriceInventoryRow[])
        .map(item => ({
          ...normalizePriceListInventory(item),
          inventory_days: calculateInventoryDays(item.inventory_time)
        }))
        .sort((a, b) => b.inventory_days - a.inventory_days)
      inventoryTotal.value = Number(res.pagination?.total) || inventoryData.value.length
    }
  } catch (error) {
    logger.error('获取库存详情失败:', error)
    globalNotifications.error('获取库存详情失败')
  } finally {
    inventoryLoading.value = false
  }
}

// 查看库存详情（按在库时间从早到晚分页展示）
const handleViewInventory = async (row: PriceListRow) => {
  if (!canView.value) {
    handleNoPermission('view')
    return
  }

  currentInventoryItem.value = row
  inventoryPagination.page = 1
  inventoryTotal.value = 0
  showInventoryDialog.value = true
  await fetchInventoryDetails(row)
}

const handleInventoryPaginationChange = async (page: number, pageSize: number) => {
  const row = currentInventoryItem.value
  if (!row) return
  inventoryPagination.page = page
  inventoryPagination.page_size = pageSize
  await fetchInventoryDetails(row)
}

// 计算在库天数
const calculateInventoryDays = (inventoryTime?: string | null) => {
  if (!inventoryTime) return 0
  const inventoryDate = TimeUtil.parse(inventoryTime)
  if (!inventoryDate || !inventoryDate.isValid()) return 0
  const today = TimeUtil.now()
  return Math.max(TimeUtil.diff(today.startOf('day'), inventoryDate.startOf('day'), 'day'), 0)
}

// 加载价格趋势数据
const loadPriceTrends = async (list: PriceListRow[], seq: number) => {
  if (seq !== trendLoadSeq) return
  const itemsWithId = list.filter(
    (item): item is PriceListRow & { price_list_id: number } => typeof item.price_list_id === 'number'
  )

  if (itemsWithId.length === 0) {
    return
  }

  try {
    const res = await getPriceHistoryTrends(
      itemsWithId.map(item => item.price_list_id),
      { useCache: false }
    )
    if (seq !== trendLoadSeq) return

    const trendByPriceListId = new Map(
      (res.success && Array.isArray(res.data) ? res.data : [])
        .map((item: PriceTrendRecord) => [Number(item.price_list_id), item] as const)
    )

    itemsWithId.forEach(item => {
      const trend = trendByPriceListId.get(Number(item.price_list_id))
      item.price_trend = trend?.price_trend || 'neutral'
      item.price_change_amount = trend?.price_change_amount || '='
    })
  } catch (error) {
    logger.error('批量获取价格趋势失败:', error)
    itemsWithId.forEach(item => {
      item.price_trend = 'neutral'
      item.price_change_amount = '='
    })
  }

  // 强制触发响应式更新
  priceList.value = [...priceList.value]
}

// 格式化入库时间
const formatInventoryDate = (dateStr: string) => {
  if (!dateStr) return '-'
  return TimeUtil.toDateInputValue(dateStr) || '-'
}

// 获取在库天数对应的样式类
const getInventoryDaysClass = (days: number) => {
  if (days >= 30) return 'days-critical'
  if (days >= 20) return 'days-warning'
  if (days >= 10) return 'days-caution'
  return 'days-normal'
}

// 获取价格变化样式类名
const getPriceChangeClass = (priceType: string, index: number) => {
  if (index >= priceHistory.value.length - 1) return ''
  const current = priceHistory.value[index]
  const previous = priceHistory.value[index + 1]

  const currentPrice = Number(current[`${priceType}_price`])
  const previousPrice = Number(previous[`${priceType}_price`])

  if (!Number.isFinite(currentPrice) || !Number.isFinite(previousPrice)) return ''

  if (currentPrice > previousPrice) return 'price-up'
  if (currentPrice < previousPrice) return 'price-down'
  return ''
}

const hasPriceValue = (price: unknown) => price !== null && price !== undefined && price !== ''

const normalizeHistoryPrice = (price: unknown) => {
  if (!hasPriceValue(price)) return null
  const num = Number(price)
  return Number.isNaN(num) ? null : num
}

const formatPriceAmount = (amount: number) => {
  return formatAmount(Math.abs(amount))
}

const getHistoryChangeItems = (row: PriceHistoryRecord, index: number) => {
  if (index >= priceHistory.value.length - 1) return []

  const previous = priceHistory.value[index + 1]
  const currentPrice = normalizeHistoryPrice(row.wholesale_price)
  const previousPrice = normalizeHistoryPrice(previous?.wholesale_price)

  if (currentPrice === previousPrice) {
    return []
  }

  if (previousPrice === null && currentPrice !== null) {
    return [{
      text: `价格上涨${formatPriceAmount(currentPrice)}`,
      className: 'is-up'
    }]
  }

  if (previousPrice !== null && currentPrice === null) {
    return [{
      text: `价格下跌${formatPriceAmount(previousPrice)}`,
      className: 'is-down'
    }]
  }

  if (currentPrice !== null && previousPrice !== null) {
    const diff = currentPrice - previousPrice
    if (diff !== 0) {
      return [{
        text: `价格${diff > 0 ? '上涨' : '下跌'}${formatPriceAmount(diff)}`,
        className: diff > 0 ? 'is-up' : 'is-down'
      }]
    }
  }

  return []
}

// 获取价格变动标签
const _getChangeTypeLabel = (type: string) => {
  const labels: Record<string, string> = {
    create: '新建',
    new_price: '首次定价',
    price_increased: '价格上涨',
    price_decreased: '价格下降',
    price_dropped: '价格清空',
    unchanged: '价格未变'
  }
  return labels[type] || type || '-'
}

const _getChangeTypeTagType = (type: string) => {
  const tagTypes: Record<string, string> = {
    create: 'success',
    new_price: 'success',
    price_increased: 'danger',
    price_decreased: 'success',
    price_dropped: 'warning',
    unchanged: 'info'
  }
  return tagTypes[type] || 'info'
}

// 获取更新方式标签
const getChangeReasonLabel = (reason: string) => {
  const labels: Record<string, string> = {
    manual: '手动更新',
    sync: '自动更新'
  }
  return labels[reason] || reason || '-'
}

const getChangeReasonTagType = (reason: string): 'success' | 'warning' | 'info' | 'primary' | 'danger' => {
  const tagTypes: Record<string, 'success' | 'warning' | 'info' | 'primary' | 'danger'> = {
    manual: 'warning',
    sync: 'info'
  }
  return tagTypes[reason] || 'info'
}

// 格式化数据源URL - 精简显示
const formatSourceUrl = (url: string) => {
  if (!url) return '-'

  try {
    // 如果是完整URL，提取域名
    if (url.startsWith('http')) {
      const urlObj = new URL(url)
      const hostname = urlObj.hostname

      // 精简显示：例如 81119.byb2b.cn
      return hostname
    }

    // 如果不是完整URL，直接返回（可能是相对路径或其他格式）
    return url.length > 30 ? url.substring(0, 30) + '...' : url
  } catch (e) {
    // URL解析失败，直接截断显示
    return url.length > 30 ? url.substring(0, 30) + '...' : url
  }
}

// 监听分页变化
watch(() => [pagination.page, pagination.limit], ([, limit], [, previousLimit]) => {
  if (limit !== previousLimit && pagination.page !== 1) {
    pagination.page = 1
    return
  }
  fetchPriceList()
})

// 加载筛选选项数据
const loadFilterOptions = async () => {
  if (!canView.value) {
    options.brands = []
    options.models = []
    options.allModels = []
    options.colors = []
    options.memories = []
    return
  }

  loadingOptions.value = true
  try {
    // 并行加载所有选项数据
    const [brandsRes, modelsRes, colorsRes, memoriesRes] = await Promise.all([
      getCachedBrands(),
      getModels(),
      getCachedColors(),
      getCachedMemories()
    ])

    // 处理品牌数据
    if (brandsRes.success) {
      options.brands = sortOptionsByOrder(extractResponseData<Brand[]>(brandsRes))
        .map(brand => brand.name)
    }

    // 处理型号数据（存储完整数据用于品牌联动）
    if (modelsRes.success) {
      options.allModels = sortOptionsByOrder(extractResponseData<PriceModelOption[]>(modelsRes))
    }

    // 处理颜色数据
    if (colorsRes.success) {
      options.colors = sortOptionsByOrder(extractResponseData<Color[]>(colorsRes))
        .map(color => color.name)
    }

    // 处理内存数据
    if (memoriesRes.success) {
      options.memories = sortOptionsByOrder(extractResponseData<PriceMemoryOption[]>(memoriesRes), { labelKeys: ['size', 'capacity', 'name'] })
        .map(memory => memory.size)
        .filter(Boolean)
    }

  } catch (error) {
    logger.error('加载筛选选项失败:', error)
    options.brands = []
    options.models = []
    options.allModels = []
    options.colors = []
    options.memories = []
  } finally {
    loadingOptions.value = false
  }
}

// 品牌变化处理 - 加载对应的型号列表
const handleBrandChange = async () => {
  // 清空型号选择
  searchForm.model_number = ''

  if (!searchForm.brand_name) {
    options.models = []
    handleSearch()
    return
  }

  loadingModels.value = true
  try {
    // 调试：输出品牌名称和型号数据

    // 根据选择的品牌筛选型号 - 尝试多种匹配方式
    const filteredModels = sortOptionsByOrder(options.allModels
      .filter((model: PriceModelOption) => {
        // 尝试匹配 brand_name 字段
        if (model.brand_name === searchForm.brand_name) return true
        // 尝试包含匹配（处理可能的大小写或空格问题）
        if (model.brand_name && model.brand_name.includes(searchForm.brand_name)) return true
        return false
      }))

    options.models = filteredModels.map(model => model.name)

  } catch (error) {
    logger.error('加载型号失败:', error)
    options.models = []
  } finally {
    loadingModels.value = false
  }

  handleSearch()
}

onMounted(() => {
  updateMobileState()
  window.addEventListener('resize', updateMobileState)

  initializePageData()
})

watch(canView, (value) => {
  if (value) {
    initializePageData()
  } else {
    priceListRequest.cancelLatest()
    clearPriceSelection()
    showBatchSettingsDialog.value = false
    hasInitializedPageData.value = false
    priceList.value = []
    pagination.total = 0
    loading.value = false
  }
}, { immediate: true })

watch(canEdit, (value) => {
  if (!value) {
    clearPriceSelection()
    showBatchSettingsDialog.value = false
  }
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updateMobileState)
  }
})
const { detailRow: mobileDetailRow, detailVisible: mobileDetailVisible, doubleTapOptions: mobileDetailTapOptions,
  handleRowDoubleClick: mobileDetailDoubleClick, runDetailAction: mobileDetailRunAction } = useMobileTableDetail<PriceListRow>({
    enabled: () => isMobile.value && canView.value, rows: () => priceList.value, getKey: getPriceListRowKey
  })
const mobileDetailFields = computed<RecordDetailField[]>(() => {
  const row = mobileDetailRow.value
  if (!row) return []
  return [
    { key: 'brand_name', label: '品牌', value: row.brand_name, visible: canView.value },
    { key: 'model_number', label: '型号', value: row.model_number, visible: canView.value },
    { key: 'color_name', label: '颜色', value: row.color_name, visible: canView.value },
    { key: 'memory', label: '内存', value: row.memory, visible: canView.value },
    { key: 'retail_price', label: '零售价', value: formatAmount(row.sales_display_price), visible: canView.value },
    { key: 'wholesale_price', label: '批发价格', value: formatAmount(row.wholesale_display_price), visible: canView.value },
    { key: 'wholesale_rule', label: '加价规则', value: formatWholesaleRule(row), visible: canView.value },
    { key: 'stock_quantity', label: '库存数', value: row.stock_quantity, visible: canView.value },
    { key: 'last_sync_time', label: '同步时间', value: formatDateTime(typeof row.last_sync_time === 'string' ? row.last_sync_time : null), visible: canView.value, wide: true },
    { key: 'source_name', label: '采集来源', value: row.source_name || '默认来源', visible: canView.value }
  ]
})

const { detailRow: configDetailRow, detailVisible: configDetailVisible, doubleTapOptions: configDetailTapOptions, handleRowDoubleClick: configDetailDoubleClick, runDetailAction: configDetailRunAction } = useMobileTableDetail<(typeof syncConfigsList.value)[number]>({
  enabled: () => isMobile.value, rows: () => syncConfigsList.value, getKey: row => row.id
})
const configDetailFields = computed<RecordDetailField[]>(() => {
  const row = configDetailRow.value
  if (!row) return []
  return [
    { key: 'config_name', label: '配置名称', value: row.config_name, visible: true },
    { key: 'field1', label: '来源', value: row.source_type === 'public' ? '公开未登录' : (row.login_username || '登录账户'), visible: true, wide: true },
    { key: 'login_username', label: '用户名', value: row.login_username, visible: true },
    { key: 'source_url', label: '数据源', value: formatSourceUrl(row.source_url), visible: true, wide: true },
    { key: 'last_sync_time', label: '最后同步', value: row.last_sync_time ? formatDateTime(typeof row.last_sync_time === 'string' ? row.last_sync_time : null) : '-', visible: true }
  ]
})

const { detailRow: historyDetailRow, detailVisible: historyDetailVisible, doubleTapOptions: historyDetailTapOptions, handleRowDoubleClick: historyDetailDoubleClick, runDetailAction: historyDetailRunAction } = useMobileTableDetail<(typeof priceHistory.value)[number]>({
  enabled: () => isMobile.value, rows: () => priceHistory.value, getKey: row => row.id
})
const historyDetailFields = computed<RecordDetailField[]>(() => {
  const row = historyDetailRow.value
  if (!row) return []
  return [
    { key: 'recorded_at', label: '记录时间', value: formatDateTime(typeof row.recorded_at === 'string' ? row.recorded_at : null), visible: true, wide: true },
    { key: 'retail_price', label: '零售价', value: formatAmount(row.retail_price), visible: true },
    { key: 'wholesale_price', label: '批发价', value: formatAmount(row.wholesale_price), visible: true },
    { key: 'change_reason', label: '更新方式', value: getChangeReasonLabel(row.change_reason || ''), visible: true }
  ]
})

usePageShortcuts('/price-list', {
  'price-create': { open: handleCreate },
  'price-source-settings': { open: openConfigDialog },
  'price-markup-settings': { open: openMarkupConfigDialog }
})
</script>

<style scoped lang="scss">

.section-title {
  flex-wrap: wrap;

  .section-actions {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    max-width: 100%;
    gap: var(--tf-space-2);
    margin-left: auto;
  }

  .selection-count {
    color: var(--color-text-regular);
    font-size: var(--tf-type-scale-13);
    white-space: nowrap;
  }
}

// 同步设置样式
.sync-settings-container {
  .edit-section {
    padding: 16px;
    background: var(--tf-color-surface-muted);
    border-radius: 8px;
    margin-bottom: 16px;

    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;

      h3 {
        margin: 0;
        font-size: var(--tf-type-scale-16);
        font-weight: 600;
        color: var(--color-text-primary);
      }
    }

    .config-form {
      background: var(--color-bg-white);
      padding: 16px;
      border-radius: 6px;
    }

    .form-actions {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 12px;
    }
  }

  .list-section {
    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
      gap: 16px;

      h3 {
        margin: 0;
        font-size: var(--tf-type-scale-14);
        font-weight: 600;
        color: var(--color-text-regular);
      }
    }

    // 操作按钮样式
    .action-buttons {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      flex-wrap: nowrap;

    }
  }
}

.table-card {
  .pagination-container {
    margin-top: 20px;
    display: flex;
    justify-content: flex-end;
  }
}

.text-gray {
  color: var(--color-info);
}

.ml-2 {
  margin-left: 8px;
}

.text-gray-500 {
  color: var(--color-info);
}

</style>

<style scoped lang="scss">

.source-tag-group {
  display: inline-flex;
  align-items: center;
  gap: var(--tf-space-1);
}

.source-tag-separator {
  color: var(--tf-color-gray-ui-alt);
  font-size: var(--tf-type-scale-12);
  font-weight: 600;
}

.source-config-tag.source-name--purple {
  color: var(--tf-color-violet-500);
  background-color: var(--tf-color-violet-100);
  border-color: var(--tf-color-violet-500);
}

.source-config-tag.source-name--blue {
  color: var(--tf-color-blue-500);
  background-color: var(--tf-color-blue-100);
  border-color: var(--tf-color-blue-500);
}

// 价格历史对话框样式
.history-header {
  margin-bottom: 16px;
  padding: 12px 16px;
  background: var(--tf-color-surface);
  border-radius: 8px;
  display: flex;
  justify-content: space-between;
  align-items: center;

  .product-info {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--tf-type-scale-14);

    .label {
      font-weight: 600;
      color: var(--color-text-primary);
    }

    .value {
      font-weight: 500;
      color: var(--color-primary);
    }

    .color {
      padding: 2px 8px;
      background: var(--tf-color-primary-surface-element);
      color: var(--color-primary);
      border-radius: 4px;
      font-size: var(--tf-type-scale-12);
    }

    .memory {
      padding: 2px 8px;
      background: var(--tf-color-blue-50);
      color: var(--color-success);
      border-radius: 4px;
      font-size: var(--tf-type-scale-12);
    }
  }

  .history-actions {
    display: flex;
    gap: 8px;
  }
}

.history-batch-actions {
  margin-top: 12px;
  padding: 10px 16px;
  background: var(--tf-color-red-surface);
  border: 1px solid var(--tf-color-red-pastel);
  border-radius: 6px;
  display: flex;
  justify-content: space-between;
  align-items: center;

  .selected-count {
    font-size: var(--tf-type-scale-14);
    color: var(--color-danger);
    font-weight: 500;
  }
}

// 批发价格紫色渐变样式
.wholesale-price-tag {
  display: inline-block;
  padding: 2px 8px;
  background: linear-gradient(135deg, var(--tf-color-violet-500) 0%, var(--tf-color-violet-500) 100%);
  color: var(--color-bg-white);
  border-radius: 4px;
  font-size: var(--tf-type-scale-13);
  font-weight: 600;
}

// 零售价格蓝色渐变样式
.retail-price-tag {
  display: inline-block;
  padding: 2px 8px;
  background: linear-gradient(135deg, var(--tf-color-blue-500) 0%, var(--tf-color-blue-400) 100%);
  color: var(--color-bg-white);
  border-radius: 4px;
  font-size: var(--tf-type-scale-13);
  font-weight: 600;
}

// 价格变化样式
.price-up {
  color: var(--color-danger);
  font-weight: 600;
  &::after {
    content: ' ↑';
  }
}

.price-down {
  color: var(--color-success);
  font-weight: 600;
  &::after {
    content: ' ↓';
  }
}

.history-change-cell {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

.history-change-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: var(--tf-type-scale-12);
  font-weight: 600;
  line-height: 1.4;
}

.history-change-item.is-up {
  color: var(--color-danger);
  background: rgba(245, 108, 108, 0.12);
}

.history-change-item.is-down {
  color: var(--color-success);
  background: rgba(103, 194, 58, 0.12);
}

.history-change-value {
  white-space: nowrap;
}

// 价格趋势列样式
.price-trend-up,
.price-trend-down,
.price-trend-neutral {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  transition: all 0.2s;
  font-weight: 600;
  font-size: var(--tf-type-scale-13);
  line-height: 1.2;

  &:hover {
    transform: scale(1.1);
  }
}

.price-trend-up {
  color: var(--color-danger);
  background: rgba(245, 108, 108, 0.1);

  i {
    font-size: var(--tf-type-scale-12);
  }
}

.price-trend-down {
  color: var(--color-success);
  background: rgba(103, 194, 58, 0.1);

  i {
    font-size: var(--tf-type-scale-12);
  }
}

.price-trend-neutral {
  color: var(--color-info);
  background: rgba(144, 147, 153, 0.1);

  i {
    font-size: var(--tf-type-scale-12);
  }
}

@media (max-width: 767px) {
  .table-card {
    .pagination-container {
      justify-content: center;
      margin-top: 14px;
    }
  }
}
</style>

<style scoped lang="scss">

// 库存对话框样式
.inventory-dialog-content {
  .inventory-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--color-border-light);

    .record-count {
      color: var(--color-text-regular);
      font-size: var(--tf-type-scale-14);
    }
  }

  .inventory-table {
    :deep(.el-table__row) {
      &:nth-child(1) {
        background: var(--tf-color-orange-ant-surface) !important;

        .priority-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 3px;
          width: 24px;
          height: 24px;
          background: linear-gradient(135deg, var(--tf-color-orange) 0%, var(--tf-color-coral) 100%);
          color: white;
          border-radius: 50%;
          font-size: var(--tf-type-scale-11);
          box-shadow: 0 2px 4px rgba(255, 107, 107, 0.3);

          i {
            font-size: var(--tf-type-scale-10);
          }
        }
      }
    }

  }

  .days-badge {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 12px;
    font-weight: 600;
    font-size: var(--tf-type-scale-13);

    &.days-normal {
      background: var(--tf-color-surface-green);
      color: var(--tf-color-green-material-800);
    }

    &.days-caution {
      background: var(--tf-color-orange-material-50);
      color: var(--tf-color-orange-material-900);
    }

    &.days-warning {
      background: var(--tf-color-amber-material-50);
      color: var(--tf-color-amber-material-900);
    }

    &.days-critical {
      background: var(--tf-color-red-50);
      color: var(--tf-color-red-material-800);
    }
  }

}
</style>
