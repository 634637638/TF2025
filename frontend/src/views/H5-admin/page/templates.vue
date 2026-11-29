<template>
  <PermissionGate
    :can-view="canView"
    mode="denied"
    module-key="h5-admin-templates"
    module-name="商城模板"
    permission-code="h5-templates:view"
  >
    <div class="template-management-page admin-page-content">
      <UnifiedSearchPanel
        :expanded="true"
        :loading="loading"
        :show-loading="false"
        @search="handleTemplateSearch"
        @reset="resetTemplateSearch"
      >
        <template #primary>
          <el-input
            v-model="keyword"
            placeholder="输入品牌、型号或颜色关键词"
            clearable
            @click.stop
          >
            <template #prefix>
              <i class="fas fa-search" />
            </template>
          </el-input>
        </template>
      </UnifiedSearchPanel>

      <el-card
        v-tf-loading="{ active: loading, text: '正在刷新商品模板...' }"
        v-table-double-tap="recordTapOptions"
        class="table-card"
        shadow="never"
      >
        <TableLoadingRow
          v-if="loading && groupedTemplates.length === 0"
          mode="block"
          text="正在读取商品模板..."
        />

        <template v-else>
          <div
            v-if="keyword"
            class="sort-tip"
          >
            搜索结果仅用于筛选查看，清空搜索后可拖拽排序母模板。
          </div>

          <div
            v-if="filteredGroups.length > 0"
            class="group-table-header"
          >
            <div v-if="canViewField('template.product_info')">
              商品
            </div>
            <div
              v-if="canViewField('template.color_count')"
              class="center"
            >
              颜色数
            </div>
            <div
              v-if="canViewField('template.active_count')"
              class="center"
            >
              启用
            </div>
            <div
              v-if="canViewField('template.stock_count')"
              class="center"
            >
              在库
            </div>
            <div
              v-if="canViewField('template.sort_order')"
              class="center"
            >
              排序参考
            </div>
            <div
              v-if="!isMobile && showActionColumn"
              class="center"
            >
              操作
            </div>
          </div>

          <draggable
            v-if="!keyword && groupedTemplates.length > 0"
            v-model="groupedTemplates"
            item-key="groupKey"
            handle=".group-drag-handle"
            :disabled="!canEdit"
            class="group-list"
            @end="handleGroupDragEnd"
          >
            <template #item="{ element: row }">
              <div
                class="group-row"
                data-mobile-record
                @dblclick="openRecordDetail(row, null, $event)"
              >
                <div class="group-main">
                  <div
                    class="group-drag-handle"
                    title="拖拽排序"
                  >
                    <i class="fas fa-grip-vertical" />
                  </div>
                  <div
                    v-if="canViewField('template.product_info')"
                    class="product-cell"
                  >
                    <img
                      v-if="row.main_image && !isVideoMedia({ image_url: row.main_image, image_type: row.main_media_type })"
                      :src="getImageUrl(row.main_image)"
                      :alt="row.display_name"
                      class="product-cover"
                    >
                    <video
                      v-else-if="row.main_image"
                      :src="getImageUrl(row.main_image)"
                      class="product-cover"
                      muted
                      autoplay
                      playsinline
                      preload="metadata"
                    />
                    <div
                      v-else
                      class="product-cover placeholder"
                    >
                      <i class="fas fa-mobile-alt" />
                    </div>
                    <div class="product-meta">
                      <div class="product-title">
                        {{ row.display_name }}
                      </div>
                      <div class="product-subtitle">
                        品牌 {{ row.brand_name || '-' }} / 型号 {{ row.model_name || '-' }}
                      </div>
                      <div class="color-tags">
                        <el-tag
                          v-for="child in row.templates"
                          :key="child.localKey"
                          size="small"
                          :type="child.is_active ? 'success' : 'info'"
                        >
                          {{ child.color_name || `颜色#${child.color_id}` }}
                        </el-tag>
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  v-if="canViewField('template.color_count')"
                  class="group-stat center"
                  data-label="颜色数"
                >
                  <strong>{{ row.templates.length }}</strong>
                </div>
                <div
                  v-if="canViewField('template.active_count')"
                  class="group-stat center"
                  data-label="启用"
                >
                  {{ row.active_count }}/{{ row.templates.length }}
                </div>
                <div
                  v-if="canViewField('template.stock_count')"
                  class="group-stat center"
                  data-label="在库"
                >
                  {{ row.total_stock }}
                </div>
                <div
                  v-if="canViewField('template.sort_order')"
                  class="group-stat center"
                  data-label="排序"
                >
                  <span class="table-number-badge">{{ row.sort_order }}</span>
                </div>
                <div
                  v-if="!isMobile && showActionColumn"
                  class="group-actions center"
                >
                  <div class="action-buttons">
                    <el-button
                      v-if="canEdit"
                      link
                      type="primary"
                      @click="openEditDialog(row)"
                    >
                      编辑
                    </el-button>
                    <el-button
                      v-if="canDelete"
                      link
                      type="danger"
                      @click="handleDeleteGroup(row)"
                    >
                      删除整组
                    </el-button>
                  </div>
                </div>
              </div>
            </template>
          </draggable>

          <div
            v-else-if="filteredGroups.length > 0"
            class="group-list"
          >
            <div
              v-for="row in filteredGroups"
              :key="row.groupKey"
              class="group-row"
              data-mobile-record
              @dblclick="openRecordDetail(row, null, $event)"
            >
              <div class="group-main">
                <div
                  class="group-drag-handle disabled"
                  title="清空搜索后可拖拽"
                >
                  <i class="fas fa-grip-vertical" />
                </div>
                <div
                  v-if="canViewField('template.product_info')"
                  class="product-cell"
                >
                  <img
                    v-if="row.main_image && !isVideoMedia({ image_url: row.main_image, image_type: row.main_media_type })"
                    :src="getImageUrl(row.main_image)"
                    :alt="row.display_name"
                    class="product-cover"
                  >
                  <video
                    v-else-if="row.main_image"
                    :src="getImageUrl(row.main_image)"
                    class="product-cover"
                    muted
                    autoplay
                    playsinline
                    preload="metadata"
                  />
                  <div
                    v-else
                    class="product-cover placeholder"
                  >
                    <i class="fas fa-mobile-alt" />
                  </div>
                  <div class="product-meta">
                    <div class="product-title">
                      {{ row.display_name }}
                    </div>
                    <div class="product-subtitle">
                      品牌 {{ row.brand_name || '-' }} / 型号 {{ row.model_name || '-' }}
                    </div>
                    <div class="color-tags">
                      <el-tag
                        v-for="child in row.templates"
                        :key="child.localKey"
                        size="small"
                        :type="child.is_active ? 'success' : 'info'"
                      >
                        {{ child.color_name || `颜色#${child.color_id}` }}
                      </el-tag>
                    </div>
                  </div>
                </div>
              </div>

              <div
                v-if="canViewField('template.color_count')"
                class="group-stat center"
                data-label="颜色数"
              >
                <strong>{{ row.templates.length }}</strong>
              </div>
              <div
                v-if="canViewField('template.active_count')"
                class="group-stat center"
                data-label="启用"
              >
                {{ row.active_count }}/{{ row.templates.length }}
              </div>
              <div
                v-if="canViewField('template.stock_count')"
                class="group-stat center"
                data-label="在库"
              >
                {{ row.total_stock }}
              </div>
              <div
                v-if="canViewField('template.sort_order')"
                class="group-stat center"
                data-label="排序"
              >
                <span class="table-number-badge">{{ row.sort_order }}</span>
              </div>
              <div
                v-if="!isMobile && showActionColumn"
                class="group-actions center"
              >
                <div class="action-buttons">
                  <el-button
                    v-if="canEdit"
                    link
                    type="primary"
                    @click="openEditDialog(row)"
                  >
                    编辑
                  </el-button>
                  <el-button
                    v-if="canDelete"
                    link
                    type="danger"
                    @click="handleDeleteGroup(row)"
                  >
                    删除整组
                  </el-button>
                </div>
              </div>
            </div>
          </div>

          <DataEmptyState
            v-if="filteredGroups.length === 0"
            description="暂无母模板"
          >
            <el-button
              v-if="canCreate"
              type="primary"
              @click="openCreateDialog"
            >
              新增
            </el-button>
          </DataEmptyState>
        </template>
      </el-card>

      <MobileDialog
        :model-value="showDialog"
        :title="dialogTitle"
        :close-on-click-modal="false"
        :close-on-press-escape="false"
        :show-close="!saving && !imageUploading"
        :before-close="handleCancelDialog"
        dialog-class="template-dialog"
        :show-default-footer="false"
        :mobile-breakpoint="768"
        :tablet-breakpoint="1024"
        destroy-on-close
        @update:model-value="!$event && handleCancelDialog()"
        @close="resetDialogState"
      >
        <div class="dialog-shell tf-form-layout">
          <div class="dialog-header-form tf-form-row">
            <div
              v-if="canViewField('template.brand_model')"
              class="header-form-item form-group"
            >
              <span class="form-label">品牌</span>
              <el-select
                v-model="groupForm.brand_id"
                placeholder="选择品牌"
                filterable
                :disabled="isEditMode"
                @change="handleBrandChange"
              >
                <el-option
                  v-for="brand in brands"
                  :key="brand.id"
                  :label="brand.name"
                  :value="brand.id"
                />
              </el-select>
            </div>

            <div
              v-if="canViewField('template.brand_model')"
              class="header-form-item form-group"
            >
              <span class="form-label">型号</span>
              <el-select
                v-model="groupForm.model_id"
                placeholder="选择型号"
                filterable
                :disabled="isEditMode || !groupForm.brand_id"
              >
                <el-option
                  v-for="model in availableModels"
                  :key="model.id"
                  :label="model.name"
                  :value="model.id"
                />
              </el-select>
            </div>

            <div
              v-if="groupForm.brand_id && groupForm.model_id"
              class="header-form-summary tf-form-field--wide"
            >
              <span class="summary-title">{{ currentBrandName }} {{ currentModelName }}</span>
            </div>
          </div>

          <div class="child-template-selector">
            <div class="add-child-box">
              <el-select
                v-model="pendingColorId"
                placeholder="新增颜色子模板"
                filterable
                :disabled="!groupForm.brand_id || !groupForm.model_id"
              >
                <el-option
                  v-for="color in availableColors"
                  :key="color.id"
                  :label="color.name"
                  :value="color.id"
                />
              </el-select>
              <el-button
                type="primary"
                :disabled="!canWriteDialog || !pendingColorId || !groupForm.brand_id || !groupForm.model_id"
                @click="handleAddChild"
              >
                新增
              </el-button>
            </div>

            <el-tabs
              v-if="childDrafts.length"
              v-model="selectedChildKey"
              class="tf-page-tabs tf-page-tabs--inline"
            >
              <el-tab-pane
                v-for="child in childDrafts"
                :key="child.localKey"
                :label="child.color_name || `颜色#${child.color_id}`"
                :name="child.localKey"
                class="tf-tab-panel"
              />
            </el-tabs>
          </div>
          <div class="editor-layout">
            <section class="editor-panel">
              <template v-if="currentChild">
                <div class="editor-title-row">
                  <div>
                    <h3>{{ currentBrandName }} {{ currentModelName }} · {{ currentChild.color_name || `颜色#${currentChild.color_id}` }}</h3>
                    <p>当前颜色子模板独立保存，H5 仍按子模板 ID 读取图片和价格</p>
                  </div>
                  <el-button
                    v-if="canDelete || canWriteDialog"
                    type="danger"
                    plain
                    :disabled="saving || imageUploading"
                    @click="handleRemoveChild(currentChild)"
                  >
                    删除当前颜色
                  </el-button>
                </div>

                <div class="editor-form-grid">
                  <div class="editor-block">
                    <div class="block-title">
                      基础信息
                    </div>
                    <el-form
                      class="tf-form-layout tf-form-grid"
                      label-position="top"
                      :disabled="!canWriteDialog"
                    >
                      <el-form-item
                        v-if="canViewField('template.color')"
                        label="颜色"
                      >
                        <el-input
                          :model-value="currentChild.color_name || `颜色#${currentChild.color_id}`"
                          disabled
                        />
                      </el-form-item>
                      <el-form-item
                        v-if="canViewField('template.memory')"
                        label="支持内存"
                      >
                        <el-select
                          v-model="currentChild.memory_ids"
                          multiple
                          filterable
                          placeholder="选择可用内存"
                          class="memory-select"
                        >
                          <el-option
                            v-for="memory in memories"
                            :key="memory.id"
                            :label="memory.size"
                            :value="memory.id"
                          />
                        </el-select>
                      </el-form-item>
                      <el-form-item
                        v-if="canViewField('template.description')"
                        class="tf-form-field--wide"
                        label="商品描述"
                      >
                        <el-input
                          v-model="currentChild.description"
                          class="tf-textarea"
                          type="textarea"
                          :rows="5"
                          placeholder="填写当前颜色的商品描述"
                        />
                      </el-form-item>
                    </el-form>
                  </div>

                  <div class="editor-block">
                    <div class="block-title">
                      价格与状态
                    </div>
                    <el-form
                      class="tf-form-layout tf-form-grid"
                      label-position="top"
                    >
                      <el-form-item
                        v-if="canViewField('template.price_markup')"
                        class="tf-form-field--wide"
                        label="加价设置"
                      >
                        <div class="markup-settings">
                          <el-select
                            v-model="currentChild.price_markup_type"
                            class="markup-type-select"
                          >
                            <el-option
                              label="固定金额"
                              value="fixed"
                            />
                            <el-option
                              label="百分比"
                              value="percentage"
                            />
                          </el-select>
                          <div class="markup-row">
                            <div
                              v-if="currentChild.price_markup_type === 'fixed'"
                              class="markup-input-frame"
                            >
                              <AmountInput
                                :model-value="currentChild.price_markup"
                                :min="0"
                                :step="100"
                                class="markup-input"
                                @update:model-value="handleFixedMarkupChange(currentChild, $event)"
                              >
                                <template #prefix>
                                  ¥
                                </template>
                              </AmountInput>
                            </div>
                            <div
                              v-else
                              class="markup-input-frame markup-input-with-unit"
                            >
                              <el-input-number
                                :model-value="currentChild.price_markup"
                                :min="0"
                                :max="100"
                                :precision="2"
                                :step="1"
                                :controls="false"
                                class="markup-input"
                                @update:model-value="handlePercentageMarkupChange(currentChild, $event)"
                              />
                              <span class="markup-unit">%</span>
                            </div>
                          </div>
                        </div>
                      </el-form-item>
                      <el-form-item
                        v-if="canViewField('template.is_active')"
                        label="启用状态"
                      >
                        <el-switch
                          v-model="currentChild.is_active"
                          active-text="启用"
                          inactive-text="停用"
                        />
                      </el-form-item>
                      <el-form-item
                        v-if="canViewField('template.sort_order')"
                        label="排序"
                      >
                        <el-input-number
                          v-model="currentChild.sort_order"
                          :min="0"
                          :step="1"
                          :controls="false"
                          style="width: 100%"
                        />
                      </el-form-item>
                      <div class="stock-line">
                        当前在库：<strong>{{ currentChild.stock_count || 0 }}</strong>
                      </div>
                    </el-form>
                  </div>
                </div>

                <div
                  v-if="canViewField('template.images') || shouldShowActionColumn(canViewField('system_info.operations'), [canEdit, canDelete])"
                  class="editor-block image-block"
                >
                  <div class="image-block-header">
                    <div>
                      <div class="block-title">
                        图片管理
                      </div>
                      <p>支持多选上传图片和视频，按颜色子模板 ID 独立保存</p>
                    </div>
                    <el-upload
                      :show-file-list="false"
                      multiple
                      :disabled="!currentChild.id"
                      :accept="MEDIA_UPLOAD_ACCEPT"
                      :http-request="handleImageUpload"
                      :before-upload="beforeImageUpload"
                    >
                      <el-button
                        type="primary"
                        :loading="imageUploading"
                        :disabled="!currentChild.id || !canEdit"
                      >
                        上传图片
                      </el-button>
                    </el-upload>
                  </div>

                  <div
                    v-if="!currentChild.id"
                    class="unsaved-tip"
                  >
                    请先保存该颜色子模板，再上传对应媒体文件。
                  </div>

                  <draggable
                    v-if="currentChild.images.length > 0"
                    :list="currentChild.images"
                    item-key="id"
                    class="image-grid"
                    handle=".tf-media-thumbnail-drag-handle"
                    :disabled="!canEdit"
                    @end="handleImageDragEnd(currentChild)"
                  >
                    <template #item="{ element: image, index }">
                      <div class="image-card">
                        <div class="image-card-thumbnail">
                          <el-button
                            v-if="canViewField('template.images')"
                            native-type="button"
                            class="tf-button--content tf-button--media-tile tf-button--media-tile-cover"
                            :disabled="false"
                            :aria-label="`查看${currentChild.color_name}素材 ${index + 1}`"
                            @click="openTemplateMedia(index)"
                          >
                            <video
                              v-if="isVideoMedia(image)"
                              :src="getImageUrl(image.image_url)"
                              muted
                              playsinline
                              preload="metadata"
                            />
                            <img
                              v-else
                              :src="getImageUrl(image.image_url)"
                              :alt="`${currentChild.color_name}-${index + 1}`"
                            >
                          </el-button>
                          <div class="image-card-meta">
                            <el-tag
                              v-if="image.is_primary && canViewField('template.images')"
                              type="success"
                              size="small"
                            >
                              主图
                            </el-tag>
                            <el-tag
                              v-if="isVideoMedia(image)"
                              type="info"
                              size="small"
                            >
                              视频
                            </el-tag>
                          </div>
                          <MediaThumbnailActions
                            :sortable="canEdit"
                            :can-set-primary="canEdit && !image.is_primary && !isVideoMedia(image)"
                            :removable="canDelete"
                            @set-primary="handleSetPrimaryImage(currentChild, image)"
                            @remove="handleDeleteImage(currentChild, image)"
                          />
                        </div>
                      </div>
                    </template>
                  </draggable>

                  <DataEmptyState
                    v-else
                    description="暂无媒体"
                    :image-size="90"
                  />
                </div>
              </template>

              <DataEmptyState
                v-else
                description="请选择或新增一个颜色子模板"
                :image-size="100"
              />
            </section>
          </div>
        </div>

        <template #footer>
          <div class="tf-dialog-actions">
            <el-button
              type="default"
              :disabled="saving || imageUploading"
              @click="handleCancelDialog"
            >
              取消
            </el-button>
            <el-button
              v-if="canWriteDialog"
              type="primary"
              :loading="saving"
              :disabled="imageUploading"
              @click="handleSaveGroup"
            >
              保存母模板
            </el-button>
          </div>
        </template>
      </MobileDialog>
      <MediaPreviewViewer
        v-model="templateMediaVisible"
        :items="templateMediaItems"
        :initial-index="templateMediaIndex"
      />
      <RecordDetailDialog
        v-model="recordVisible"
        title="商品模板详情"
        :fields="recordFields"
        :record="recordRow"
        :has-actions="canEdit || canDelete"
      >
        <template #actions>
          <el-button
            v-if="canEdit"
            v-permission="'h5-admin-templates:edit'"
            type="primary"
            @click.stop="runRecordAction(openEditDialog)"
          >
            编辑
          </el-button>
          <el-button
            v-if="canDelete"
            v-permission="'h5-admin-templates:delete'"
            type="danger"
            @click.stop="runRecordAction(handleDeleteGroup)"
          >
            删除整组
          </el-button>
        </template>
      </RecordDetailDialog>
    </div>
  </PermissionGate>
</template>

<script setup lang="ts">
import { usePageShortcuts } from '@/composables/useRouteDialog'
import { useMobile } from '@/composables/mobile'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import type { RecordDetailField } from '@/types/component'

import { confirmAction } from '@/utils/message-box'
import { computed, onMounted, onUnmounted, onActivated, ref, inject, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { Refresh, Plus } from '@element-plus/icons-vue'
import { type UploadRequestOptions } from 'element-plus'
import { UploadAjaxError } from 'element-plus/es/components/upload/src/ajax'
import draggable from 'vuedraggable'
import { PermissionGate } from '@/components/base/index'
import TableLoadingRow from '@/components/TableLoadingRow.vue'
import UnifiedSearchPanel from '@/components/search/UnifiedSearchPanel.vue'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { fieldPermissions, shouldShowActionColumn } from '@/composables/useFieldPermissions'
import { useLoadingState } from '@/composables'
import { formatImageUrl } from '@/utils/format'
import { isVideoMedia } from '@/utils/media'
import {
  getTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  reorderTemplates,
  uploadTemplateImage,
  commitTemplateImageUploads,
  discardTemplateImageUploads,
  deleteTemplateImage,
  setTemplatePrimaryImage,
  reorderTemplateImages,
  type NewTemplate,
  type TemplateImage
} from '@/api/shop'
import { baseDataApi, type Brand, type Model, type Color, type Memory } from '@/api/base-data'
import { logger } from '@/utils/logger'
import { MEDIA_UPLOAD_ACCEPT, prepareMediaFile, validateMediaFile } from '@/utils/upload-media'
import type { HeaderAction } from '@/types'
import { useNotification } from '@/composables/useNotification'
const globalNotifications = useNotification()

interface EditableChildTemplate extends Omit<NewTemplate, 'memory_ids' | 'images'> {
  localKey: string
  isNew: boolean
  memory_ids: number[]
  images: TemplateImage[]
  is_active: boolean
  price_markup: number
  sort_order: number
  price_markup_type: 'fixed' | 'percentage'
  stock_count: number
}

interface TemplateGroup {
  groupKey: string
  brand_id: number
  model_id: number
  brand_name: string
  model_name: string
  display_name: string
  templates: EditableChildTemplate[]
  total_stock: number
  active_count: number
  sort_order: number
  main_image: string
  main_media_type?: TemplateImage['image_type']
}

const templatePermissions = usePagePermissions('h5-admin-templates')
const { handleNoPermission } = templatePermissions
const canView = computed(() => templatePermissions.canView.value)
const canCreate = computed(() => templatePermissions.canCreate.value)
const canEdit = computed(() => templatePermissions.canEdit.value)
const canDelete = computed(() => templatePermissions.canDelete.value)
const TEMPLATES_MODULE_KEY = 'h5_admin_templatesview'
const canViewField = (fieldKey: string) => fieldPermissions.isFieldVisible(TEMPLATES_MODULE_KEY, fieldKey)
const showActionColumn = computed(() => shouldShowActionColumn(
  canViewField('system_info.operations'),
  [canEdit.value, canDelete.value]
))

// 注入父组件提供的注册方法
const registerHeaderActions = inject<(_actions: HeaderAction[]) => void>('registerHeaderActions')
const clearHeaderActions = inject<() => void>('clearHeaderActions')

const { loading } = useLoadingState(true)
const saving = ref(false)
const hasInitializedPageData = ref(false)
const mediaUploadingCount = ref(0)
const sortingGroups = ref(false)
const keyword = ref('')
const showDialog = ref(false)
const isEditMode = ref(false)
const templates = ref<EditableChildTemplate[]>([])
const brands = ref<Brand[]>([])
const models = ref<Model[]>([])
const colors = ref<Color[]>([])
const memories = ref<Memory[]>([])

const pendingMediaUploads = new Map<number, number[]>()
const pendingPrimaryMedia = new Map<number, number>()

const groupForm = ref({
  brand_id: undefined as number | undefined,
  model_id: undefined as number | undefined
})

const childDrafts = ref<EditableChildTemplate[]>([])
const selectedChildKey = ref('')
const pendingColorId = ref<number | undefined>()

const currentBrandName = computed(() => brands.value.find(item => item.id === groupForm.value.brand_id)?.name || '')
const currentModelName = computed(() => models.value.find(item => item.id === groupForm.value.model_id)?.name || '')
const imageUploading = computed(() => mediaUploadingCount.value > 0)

const availableModels = computed(() => {
  if (!groupForm.value.brand_id) {
    return []
  }
  return models.value.filter(item => item.brand_id === groupForm.value.brand_id)
})

const usedColorIds = computed(() => new Set(childDrafts.value.map(item => item.color_id)))

const availableColors = computed(() => {
  return colors.value.filter(item => !usedColorIds.value.has(item.id))
})

const currentChild = computed(() => {
  return childDrafts.value.find(item => item.localKey === selectedChildKey.value) || null
})
const templateMediaVisible = ref(false)
const templateMediaIndex = ref(0)
const templateMediaItems = computed(() => {
  if (!showDialog.value || !canViewField('template.images')) return []
  return (currentChild.value?.images ?? []).map((image, index) => ({
    id: image.id,
    url: image.image_url,
    type: isVideoMedia(image) ? 'video' : 'image',
    label: `${currentChild.value?.color_name ?? ''}素材 ${index + 1}`
  }))
})
const openTemplateMedia = (index: number) => {
  if (!templateMediaItems.value[index]) return
  templateMediaIndex.value = index
  templateMediaVisible.value = true
}

const dialogTitle = computed(() => {
  return isEditMode.value ? `编辑母模板 - ${currentBrandName.value} ${currentModelName.value}` : '新增母模板'
})
const canWriteDialog = computed(() => (isEditMode.value ? canEdit.value : canCreate.value))

const ensureTemplatePermission = (action: 'create' | 'edit' | 'delete') => {
  const permitted = action === 'create'
    ? canCreate.value
    : action === 'delete'
      ? canDelete.value
      : canEdit.value

  if (permitted) {
    return true
  }

  handleNoPermission(action)
  return false
}

const getPreferredCoverMedia = (images: TemplateImage[] = []) => {
  return images.find(item => !isVideoMedia(item)) || images[0] || null
}

const buildTemplateGroups = (templateList: EditableChildTemplate[]): TemplateGroup[] => {
  const groups = new Map<string, EditableChildTemplate[]>()

  templateList.forEach(template => {
    const key = `${template.brand_id}-${template.model_id}`
    const list = groups.get(key) || []
    list.push(template)
    groups.set(key, list)
  })

  return Array.from(groups.entries()).map(([groupKey, items]) => {
    const sortedItems = [...items].sort((a, b) => {
      const sortDiff = (a.sort_order || 0) - (b.sort_order || 0)
      if (sortDiff !== 0) {
        return sortDiff
      }
      return (a.id || 0) - (b.id || 0)
    })

    const first = sortedItems[0]
    const brandName = first.brand_name || brands.value.find(item => item.id === first.brand_id)?.name || ''
    const modelName = first.model_name || models.value.find(item => item.id === first.model_id)?.name || ''
    const totalStock = sortedItems.reduce((sum, item) => sum + Number(item.stock_count || 0), 0)
    const activeCount = sortedItems.filter(item => item.is_active).length
    const mainMedia = sortedItems
      .map(item => getPreferredCoverMedia(item.images))
      .find(Boolean) || null

    return {
      groupKey,
      brand_id: first.brand_id,
      model_id: first.model_id,
      brand_name: brandName,
      model_name: modelName,
      display_name: `${brandName} ${modelName}`.trim(),
      templates: sortedItems,
      total_stock: totalStock,
      active_count: activeCount,
      sort_order: Math.min(...sortedItems.map(item => item.sort_order || 0)),
      main_image: mainMedia?.image_url || '',
      main_media_type: mainMedia?.image_type
    }
  }).sort((a, b) => {
    const sortDiff = a.sort_order - b.sort_order
    if (sortDiff !== 0) {
      return sortDiff
    }
    return a.display_name.localeCompare(b.display_name, 'zh-CN')
  })
}

const groupedTemplates = ref<TemplateGroup[]>([])

const filteredGroups = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  if (!text) {
    return groupedTemplates.value
  }

  return groupedTemplates.value.filter(group => {
    const groupText = [
      group.brand_name,
      group.model_name,
      group.display_name,
      ...group.templates.map(item => item.color_name || '')
    ].join(' ').toLowerCase()
    return groupText.includes(text)
  })
})

const handleTemplateSearch = () => {
  keyword.value = keyword.value.trim()
}

const resetTemplateSearch = () => {
  keyword.value = ''
}

const parseMemoryIds = (value: NewTemplate['memory_ids']): number[] => {
  if (!value) {
    return []
  }

  if (Array.isArray(value)) {
    return value.map(item => Number(item)).filter(item => !Number.isNaN(item))
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) {
        return parsed.map(item => Number(item)).filter(item => !Number.isNaN(item))
      }
    } catch {
      return []
    }
  }

  return []
}

const sortImages = (images: TemplateImage[] = []) => {
  return [...images].sort((a, b) => {
    const sortDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0)
    if (sortDiff !== 0) {
      return sortDiff
    }
    return a.id - b.id
  })
}

const normalizeTemplate = (template: NewTemplate): EditableChildTemplate => {
  const images = sortImages(template.images || [])

  return {
    ...template,
    localKey: `template-${template.id || `${template.brand_id}-${template.model_id}-${template.color_id}`}`,
    isNew: false,
    memory_ids: parseMemoryIds(template.memory_ids),
    images,
    is_active: template.is_active === undefined ? true : Boolean(Number(template.is_active)),
    price_markup: Number(template.price_markup || 0),
    sort_order: Number(template.sort_order || 0),
    price_markup_type: template.price_markup_type || 'fixed',
    stock_count: Number(template.stock_count || 0),
    description: template.description || '',
    template_name: template.template_name || '',
    main_image: template.main_image || images[0]?.image_url || '',
    brand_name: template.brand_name || '',
    model_name: template.model_name || '',
    color_name: template.color_name || ''
  }
}

const cloneChildDraft = (template: EditableChildTemplate): EditableChildTemplate => {
  return {
    ...template,
    memory_ids: [...template.memory_ids],
    images: sortImages(template.images || []).map(image => ({ ...image }))
  }
}

const createEmptyChildDraft = (colorId: number): EditableChildTemplate => {
  const colorName = colors.value.find(item => item.id === colorId)?.name || ''
  const modelName = currentModelName.value
  const brandName = currentBrandName.value

  return {
    localKey: `new-${Date.now()}-${colorId}-${Math.random().toString(36).slice(2, 8)}`,
    isNew: true,
    brand_id: groupForm.value.brand_id as number,
    model_id: groupForm.value.model_id as number,
    color_id: colorId,
    color_name: colorName,
    brand_name: brandName,
    model_name: modelName,
    memory_ids: [],
    template_name: `${brandName} ${modelName} ${colorName}`.trim(),
    description: '',
    price_markup: 0,
    price_markup_type: 'fixed',
    is_active: true,
    sort_order: childDrafts.value.length > 0 ? Math.max(...childDrafts.value.map(item => item.sort_order || 0)) + 1 : 0,
    images: [],
    main_image: '',
    stock_count: 0
  }
}

const getImageUrl = (path: string) => formatImageUrl(path)

const buildTemplateName = (child: EditableChildTemplate) => {
  const brandName = currentBrandName.value || child.brand_name || ''
  const modelName = currentModelName.value || child.model_name || ''
  const colorName = child.color_name || colors.value.find(item => item.id === child.color_id)?.name || ''
  return `${brandName} ${modelName} ${colorName}`.trim()
}

const handleFixedMarkupChange = (child: EditableChildTemplate, value: number | string | null | undefined) => {
  if (child.price_markup_type !== 'fixed') {
    return
  }
  child.price_markup = Number(value || 0)
}

const handlePercentageMarkupChange = (child: EditableChildTemplate, value: number | string | undefined) => {
  if (child.price_markup_type !== 'percentage') {
    return
  }
  child.price_markup = Number(value || 0)
}

const unwrapResponseData = <T>(response: unknown, fallback: T): T => {
  if (response === undefined || response === null) {
    return fallback
  }
  if (typeof response === 'object' && 'data' in response) {
    const data = (response as { data?: unknown }).data
    if (data !== undefined) return data as T
  }
  return response as T
}

const loadPageData = async () => {
  if (!canView.value) {
    templates.value = []
    brands.value = []
    models.value = []
    colors.value = []
    memories.value = []
    groupedTemplates.value = []
    loading.value = false
    return
  }

  loading.value = true
  try {
    const [templateResponse, brandList, modelList, colorList, memoryList] = await Promise.all([
      getTemplates(),
      baseDataApi.getAdminBrands(),
      baseDataApi.getAdminModels(),
      baseDataApi.getAdminColors(),
      baseDataApi.getAdminMemories()
    ])

    const templateList = unwrapResponseData<NewTemplate[]>(templateResponse, [])

    templates.value = (Array.isArray(templateList) ? templateList : []).map(normalizeTemplate)
    brands.value = Array.isArray(brandList) ? brandList : []
    models.value = Array.isArray(modelList) ? modelList : []
    colors.value = Array.isArray(colorList) ? colorList : []
    memories.value = Array.isArray(memoryList) ? memoryList : []
    groupedTemplates.value = buildTemplateGroups(templates.value)
  } catch (error: unknown) {
    logger.error('loadPageData error:', error)
    globalNotifications.error(error instanceof Error ? error.message : '加载模板数据失败')
  } finally {
    loading.value = false
  }
}

const clearDialogFormState = () => {
  groupForm.value = {
    brand_id: undefined,
    model_id: undefined
  }
  childDrafts.value = []
  selectedChildKey.value = ''
  pendingColorId.value = undefined
  isEditMode.value = false
}

const resetDialogState = async () => {
  try {
    await cleanupPendingMediaUploads()
  } catch (error) {
    logger.error('对话框关闭时清理未保存模板媒体失败:', error)
  }
  clearDialogFormState()
}

const prepareDialog = async () => {
  if (saving.value || imageUploading.value) return false
  try {
    await cleanupPendingMediaUploads()
    clearDialogFormState()
    return true
  } catch (error: unknown) {
    logger.error('清理上次未保存模板媒体失败:', error)
    globalNotifications.error(error instanceof Error ? error.message : '清理上次未保存媒体失败')
    return false
  }
}

const openCreateDialog = async () => {
  if (!ensureTemplatePermission('create')) {
    return
  }

  if (!await prepareDialog()) return
  showDialog.value = true
}

const openEditDialog = async (group: TemplateGroup) => {
  if (!ensureTemplatePermission('edit')) {
    return
  }

  if (!await prepareDialog()) return
  isEditMode.value = true
  groupForm.value = {
    brand_id: group.brand_id,
    model_id: group.model_id
  }
  childDrafts.value = group.templates.map(cloneChildDraft)
  selectedChildKey.value = childDrafts.value[0]?.localKey || ''
  showDialog.value = true
}

const cleanupPendingMediaUploads = async (templateId?: number) => {
  const entries = [...pendingMediaUploads.entries()]
    .filter(([id]) => templateId === undefined || id === templateId)

  const discardEntries = entries
    .filter(([, imageIds]) => imageIds.length > 0)
    .map(([id, imageIds]) => ({ template_id: id, image_ids: imageIds }))
  if (discardEntries.length > 0) {
    await discardTemplateImageUploads(discardEntries)
  }
  for (const [id] of entries) {
    pendingMediaUploads.delete(id)
    pendingPrimaryMedia.delete(id)
  }
}

const handleCancelDialog = async () => {
  if (saving.value || imageUploading.value) return
  try {
    await cleanupPendingMediaUploads()
    showDialog.value = false
  } catch (error: unknown) {
    logger.error('清理未保存模板媒体失败:', error)
    globalNotifications.error(error instanceof Error ? error.message : '未保存媒体清理失败，请重试')
  }
}

const handleBrandChange = () => {
  if (isEditMode.value) {
    return
  }
  groupForm.value.model_id = undefined
  childDrafts.value = []
  selectedChildKey.value = ''
  pendingColorId.value = undefined
}

const handleAddChild = () => {
  if (!canWriteDialog.value) {
    handleNoPermission(isEditMode.value ? 'edit' : 'create')
    return
  }

  if (!groupForm.value.brand_id || !groupForm.value.model_id) {
    globalNotifications.warning('请先选择品牌和型号')
    return
  }

  if (!pendingColorId.value) {
    globalNotifications.warning('请选择颜色')
    return
  }

  const draft = createEmptyChildDraft(pendingColorId.value)
  childDrafts.value.push(draft)
  selectedChildKey.value = draft.localKey
  pendingColorId.value = undefined
}

const handleRemoveChild = async (child: EditableChildTemplate) => {
  if (child.id) {
    if (!ensureTemplatePermission('delete')) {
      return
    }
  } else if (!canWriteDialog.value) {
    handleNoPermission(isEditMode.value ? 'edit' : 'create')
    return
  }

  const message = child.id
    ? `确认删除颜色「${child.color_name}」？删除后该子模板 ID 将失效。`
    : `确认移除未保存的颜色「${child.color_name}」？`

  try {
    await confirmAction(message, '删除颜色', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }

  if (child.id) {
    try {
      await cleanupPendingMediaUploads(child.id)
      await deleteTemplate(child.id)
      globalNotifications.success('颜色子模板已删除')
    } catch (error: unknown) {
      globalNotifications.error(error instanceof Error ? error.message : '删除颜色子模板失败')
      return
    }
  }

  childDrafts.value = childDrafts.value.filter(item => item.localKey !== child.localKey)
  if (selectedChildKey.value === child.localKey) {
    selectedChildKey.value = childDrafts.value[0]?.localKey || ''
  }

  if (childDrafts.value.length === 0 && isEditMode.value) {
    showDialog.value = false
    await loadPageData()
  }
}

const handleDeleteGroup = async (group: TemplateGroup) => {
  if (!ensureTemplatePermission('delete')) {
    return
  }

  try {
    await confirmAction(
      `确认删除母模板「${group.display_name}」？将一并删除 ${group.templates.length} 个颜色子模板。`,
      '删除母模板',
      {
        type: 'warning',
        confirmButtonText: '删除整组',
        cancelButtonText: '取消'
      }
    )
  } catch {
    return
  }

  try {
    for (const child of group.templates) {
      if (child.id) {
        await cleanupPendingMediaUploads(child.id)
        await deleteTemplate(child.id)
      }
    }
    globalNotifications.success('母模板已删除')
    await loadPageData()
  } catch (error: unknown) {
    globalNotifications.error(error instanceof Error ? error.message : '删除母模板失败')
  }
}

const handleGroupDragEnd = async () => {
  if (!ensureTemplatePermission('edit')) {
    await loadPageData()
    return
  }

  if (sortingGroups.value || keyword.value.trim()) {
    return
  }

  sortingGroups.value = true
  const orders: Array<{ id: number; sort_order: number }> = []
  const nextSortMap = new Map<number, number>()

  groupedTemplates.value.forEach((group, groupIndex) => {
    const sortedChildren = [...group.templates].sort((a, b) => {
      const sortDiff = (a.sort_order || 0) - (b.sort_order || 0)
      if (sortDiff !== 0) {
        return sortDiff
      }
      return (a.id || 0) - (b.id || 0)
    })

    sortedChildren.forEach((child, childIndex) => {
      if (!child.id) {
        return
      }
      const sortOrder = groupIndex * 100 + childIndex
      orders.push({
        id: child.id,
        sort_order: sortOrder
      })
      nextSortMap.set(child.id, sortOrder)
    })
  })

  try {
    await reorderTemplates(orders)
    templates.value = templates.value.map(template => ({
      ...template,
      sort_order: template.id ? (nextSortMap.get(template.id) ?? template.sort_order) : template.sort_order
    }))
    groupedTemplates.value = buildTemplateGroups(templates.value)
    globalNotifications.success('母模板排序已更新')
  } catch (error: unknown) {
    globalNotifications.error(error instanceof Error ? error.message : '更新模板排序失败')
    await loadPageData()
  } finally {
    sortingGroups.value = false
  }
}

const validateGroupBeforeSave = () => {
  if (!groupForm.value.brand_id || !groupForm.value.model_id) {
    globalNotifications.warning('请先选择品牌和型号')
    return false
  }

  if (childDrafts.value.length === 0) {
    globalNotifications.warning('请至少新增一个颜色子模板')
    return false
  }

  const missingColor = childDrafts.value.find(item => !item.color_id)
  if (missingColor) {
    globalNotifications.warning('存在未设置颜色的子模板')
    return false
  }

  const colorIds = childDrafts.value.map(item => item.color_id)
  if (new Set(colorIds).size !== colorIds.length) {
    globalNotifications.warning('同一母模板下颜色不能重复')
    return false
  }

  return true
}

const handleSaveGroup = async () => {
  if (saving.value || imageUploading.value) return

  if (!canWriteDialog.value) {
    handleNoPermission(isEditMode.value ? 'edit' : 'create')
    return
  }

  if (!validateGroupBeforeSave()) {
    return
  }

  saving.value = true
  try {
    for (const child of childDrafts.value) {
      const payload: Partial<NewTemplate> = {
        brand_id: groupForm.value.brand_id as number,
        model_id: groupForm.value.model_id as number,
        color_id: child.color_id,
        memory_ids: child.memory_ids,
        template_name: buildTemplateName(child),
        description: child.description || '',
        price_markup: Number(child.price_markup || 0),
        price_markup_type: child.price_markup_type || 'fixed',
        is_active: child.is_active,
        sort_order: Number(child.sort_order || 0)
      }

      const templateFieldMap: Array<[keyof NewTemplate, string]> = [
        ['brand_id', 'template.brand_model'],
        ['model_id', 'template.brand_model'],
        ['color_id', 'template.color'],
        ['memory_ids', 'template.memory'],
        ['template_name', 'template.brand_model'],
        ['description', 'template.description'],
        ['price_markup', 'template.price_markup'],
        ['price_markup_type', 'template.price_markup'],
        ['is_active', 'template.is_active'],
        ['sort_order', 'template.sort_order']
      ]
      templateFieldMap.forEach(([key, fieldKey]) => {
        if (!canViewField(fieldKey)) {
          delete payload[key]
        }
      })

      if (child.id) {
        await updateTemplate(child.id, payload)
      } else {
        if (!payload.brand_id || !payload.model_id || !payload.color_id) {
          throw new Error('创建商品模板缺少品牌、型号或颜色')
        }
        const createdTemplate = await createTemplate({
          ...payload,
          brand_id: payload.brand_id,
          model_id: payload.model_id,
          color_id: payload.color_id
        })
        child.id = Number(createdTemplate.id)
      }
    }

    const mediaCommitEntries = childDrafts.value.flatMap(child => {
      if (!child.id) return []
      const draftImages = child.images
        .filter(image => image.is_draft && pendingMediaUploads.get(child.id as number)?.includes(Number(image.id)))
      const imageIds = draftImages.map(image => Number(image.id))
      return imageIds.length > 0
        ? [{
          template_id: child.id,
          image_ids: imageIds,
          primary_image_id: pendingPrimaryMedia.get(child.id),
          orders: child.images.map((image, sort_order) => ({
            id: Number(image.id),
            is_draft: image.is_draft === true,
            sort_order
          }))
        }]
        : []
    })
    if (mediaCommitEntries.length > 0) {
      const response = await commitTemplateImageUploads(mediaCommitEntries)
      const savedDrafts = unwrapResponseData<Array<{ draft_id: number; image_id: number; image_url: string }>>(response, [])
      const savedByDraftId = new Map(savedDrafts.map(item => [Number(item.draft_id), item]))
      for (const child of childDrafts.value) {
        child.images = child.images.map(image => {
          const saved = savedByDraftId.get(Number(image.id))
          return saved
            ? { ...image, id: Number(saved.image_id), image_url: saved.image_url, is_draft: false }
            : image
        })
        if (child.id) {
          pendingMediaUploads.delete(child.id)
          pendingPrimaryMedia.delete(child.id)
        }
      }
    }

    pendingMediaUploads.clear()
    pendingPrimaryMedia.clear()

    globalNotifications.success('母模板已保存')
    showDialog.value = false
    await loadPageData()
  } catch (error: unknown) {
    logger.error('handleSaveGroup error:', error)
    globalNotifications.error(error instanceof Error ? error.message : '保存母模板失败')
  } finally {
    saving.value = false
  }
}

const beforeImageUpload = async (file: File) => {
  if (!ensureTemplatePermission('edit')) {
    return false
  }

  const validationMessage = validateMediaFile(file, {
    maxImageSizeMb: 10,
    maxVideoSizeMb: 50,
    maxPdfSizeMb: 10
  })
  if (validationMessage) {
    globalNotifications.error(validationMessage)
    return false
  }

  try {
    return await prepareMediaFile(file, { maxImageSizeMb: 10, maxVideoSizeMb: 50, maxPdfSizeMb: 10 })
  } catch (error) {
    logger.error('文件处理失败:', error)
    globalNotifications.error(error instanceof Error ? error.message : '文件处理失败')
    return false
  }
}

const syncChildImageState = (child: EditableChildTemplate, images: TemplateImage[]) => {
  child.images = images.map((item, index) => ({
    ...item,
    sort_order: item.sort_order ?? index
  }))
  child.main_image = getPreferredCoverMedia(child.images)?.image_url || ''
}

const handleImageUpload = async (options: UploadRequestOptions) => {
  if (!ensureTemplatePermission('edit')) {
    options.onError?.(new UploadAjaxError('permission_denied', 403, options.method, options.action))
    return
  }

  const child = currentChild.value
  if (!child?.id) {
    globalNotifications.warning('请先保存当前颜色子模板')
    options.onError?.(new UploadAjaxError('template_not_saved', 400, options.method, options.action))
    return
  }

  mediaUploadingCount.value += 1
  try {
    const uploadFile = await prepareMediaFile(options.file as File, {
      maxImageSizeMb: 10,
      maxVideoSizeMb: 50,
      maxPdfSizeMb: 10
    })
    const response = await uploadTemplateImage(child.id, uploadFile)
    const image = unwrapResponseData<TemplateImage | null>(response, null)
    if (!image) {
      throw new Error('上传成功但未返回媒体数据')
    }
    syncChildImageState(child, [
      ...child.images,
      {
        ...image,
        sort_order: Number(image.sort_order ?? child.images.length)
      }
    ])
    const pendingIds = pendingMediaUploads.get(child.id) || []
    pendingIds.push(Number(image.id))
    pendingMediaUploads.set(child.id, pendingIds)
    globalNotifications.success(isVideoMedia(image) ? '视频上传成功' : '图片上传成功')
    options.onSuccess?.(image)
  } catch (error: unknown) {
    globalNotifications.error(error instanceof Error ? error.message : '媒体上传失败')
    const uploadError = error instanceof Error ? error : new Error('媒体上传失败')
    options.onError?.(new UploadAjaxError(uploadError.message, 500, options.method, options.action))
  } finally {
    mediaUploadingCount.value = Math.max(0, mediaUploadingCount.value - 1)
  }
}

const handleDeleteImage = async (child: EditableChildTemplate, image: TemplateImage) => {
  if (!ensureTemplatePermission('delete')) {
    return
  }

  if (!child.id) {
    return
  }

  try {
    await confirmAction('确认删除这个媒体文件？', '删除媒体', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }

  try {
    const pendingIds = pendingMediaUploads.get(child.id) || []
    if (image.is_draft && pendingIds.includes(Number(image.id))) {
      await discardTemplateImageUploads([{
        template_id: child.id,
        image_ids: [Number(image.id)]
      }])
      pendingMediaUploads.set(child.id, pendingIds.filter(id => id !== Number(image.id)))
      if (pendingPrimaryMedia.get(child.id) === Number(image.id)) {
        pendingPrimaryMedia.delete(child.id)
      }
    } else {
      await deleteTemplateImage(child.id, image.id)
    }
    syncChildImageState(child, child.images.filter(item => item.id !== image.id))
    globalNotifications.success(isVideoMedia(image) ? '视频已删除' : '图片已删除')
  } catch (error: unknown) {
    globalNotifications.error(error instanceof Error ? error.message : '删除媒体失败')
  }
}

const handleSetPrimaryImage = async (child: EditableChildTemplate, image: TemplateImage) => {
  if (!ensureTemplatePermission('edit')) {
    return
  }

  if (!child.id) {
    return
  }

  try {
    const isDraft = image.is_draft === true && (pendingMediaUploads.get(child.id) || []).includes(Number(image.id))
    if (isDraft) {
      pendingPrimaryMedia.set(child.id, Number(image.id))
    } else {
      await setTemplatePrimaryImage(child.id, image.id)
      pendingPrimaryMedia.delete(child.id)
    }
    syncChildImageState(
      child,
      child.images.map(item => ({
        ...item,
        is_primary: item.id === image.id
      }))
    )
    globalNotifications.success('主图已更新')
  } catch (error: unknown) {
    globalNotifications.error(error instanceof Error ? error.message : '设置主图失败')
  }
}

const handleImageDragEnd = async (child: EditableChildTemplate) => {
  if (!ensureTemplatePermission('edit')) {
    return
  }

  if (!child.id) {
    return
  }

  const reordered = child.images.map((item, idx) => ({
    ...item,
    sort_order: idx
  }))

  const pendingIds = new Set(pendingMediaUploads.get(child.id) || [])
  const orders = reordered
    .filter(item => !pendingIds.has(Number(item.id)))
    .map(item => ({
      id: item.id,
      sort_order: item.sort_order
    }))

  try {
    if (orders.length > 0) await reorderTemplateImages(child.id, orders)
    syncChildImageState(child, reordered)
  } catch (error: unknown) {
    globalNotifications.error(error instanceof Error ? error.message : '媒体排序更新失败')
    await loadPageData()
    const reloadedGroup = groupedTemplates.value.find(group => group.brand_id === child.brand_id && group.model_id === child.model_id)
    if (reloadedGroup) {
      childDrafts.value = reloadedGroup.templates.map(cloneChildDraft)
      selectedChildKey.value = childDrafts.value.find(item => item.color_id === child.color_id)?.localKey || childDrafts.value[0]?.localKey || ''
    }
  }
}

const initializePageData = async () => {
  if (!canView.value) {
    loading.value = false
    return
  }

  if (hasInitializedPageData.value) {
    return
  }

  hasInitializedPageData.value = true
  await loadPageData()
}

const registerPageHeaderActions = () => {
  if (registerHeaderActions) {
    registerHeaderActions([
      ...(canCreate.value ? [{
        label: '新增',
        type: 'primary' as const,
        icon: Plus,
        handler: () => openCreateDialog()
      }] : []),
      {
        label: '刷新',
        type: 'default',
        icon: Refresh,
        disabled: () => loading.value,
        handler: () => loadPageData()
      }
    ])
  }
}

watch(canView, (allowed) => {
  if (allowed) {
    void initializePageData()
  }
})

watch(canCreate, () => {
  registerPageHeaderActions()
})

onMounted(() => {
  void fieldPermissions.init()
  void initializePageData()
  registerPageHeaderActions()
})

// KeepAlive 切换回来时重新注册当前页面的头部操作
onActivated(() => {
  registerPageHeaderActions()
})

// 路由守卫：页面离开时清理临时文件
onBeforeRouteLeave(async () => {
  try {
    await cleanupPendingMediaUploads()
    return true
  } catch (error: unknown) {
    logger.error('离开模板编辑页时清理未保存媒体失败:', error)
    globalNotifications.error(error instanceof Error ? error.message : '未保存媒体清理失败，请重试')
    return false
  }
})

onUnmounted(() => {
  void cleanupPendingMediaUploads().catch(error => {
    logger.error('卸载模板编辑页时清理未保存媒体失败:', error)
  })
  if (clearHeaderActions) {
    clearHeaderActions()
  }
})

const { isMobile } = useMobile()
const { detailRow: recordRow, detailVisible: recordVisible, doubleTapOptions: recordTapOptions,
  handleRowDoubleClick: openRecordDetail, runDetailAction: runRecordAction } = useMobileTableDetail({
  enabled: () => isMobile.value && canView.value, rows: filteredGroups, getKey: row => row.groupKey,
  rowSelector: '[data-mobile-record]'
})
const recordFields = computed<RecordDetailField[]>(() => {
  const row = recordRow.value
  return row ? [
    { key: 'product', label: '商品', value: row.display_name, visible: canViewField('template.product_info'), wide: true },
    { key: 'colors', label: '颜色数', value: row.templates.length, visible: canViewField('template.color_count') },
    { key: 'enabled', label: '启用数', value: row.active_count, visible: canViewField('template.active_count') },
    { key: 'stock', label: '在库', value: row.total_stock, visible: canViewField('template.stock_count') },
    { key: 'sort', label: '排序', value: row.sort_order, visible: canViewField('template.sort_order') },
    { key: 'variants', label: '颜色', value: row.templates.map(child => child.color_name || `颜色#${child.color_id}`).join('、'), visible: canViewField('template.product_info'), wide: true }
  ] : []
})


usePageShortcuts('/H5-admin/page/templates', {
  'shop-template-create': { open: openCreateDialog }
})
</script>

<style scoped src="./styles/templates/overview.css"></style>
<style scoped src="./styles/templates/editor.css"></style>
<style scoped src="./styles/templates/media.css"></style>
<style scoped src="./styles/templates/wide-responsive.css"></style>
<style scoped src="./styles/templates/mobile.css"></style>
<style scoped src="./styles/templates/tablet.css"></style>
