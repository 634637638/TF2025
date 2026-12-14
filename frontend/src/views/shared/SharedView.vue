<template>
  <div class="shared-view admin-page safe-area-top safe-area-bottom">
    <PermissionGate
      :can-view="canView"
      mode="denied"
      module-key="shared"
      module-name="经验分享"
      permission-code="shared:view"
    >
      <PageHeader
        icon="fas fa-lightbulb"
        title="经验分享"
      >
        <template #actions>
          <el-button
            v-if="canCreate"
            type="primary"
            @click="openCreate"
          >
            <i class="fas fa-plus" />发布经验
          </el-button>
          <el-button
            v-if="canManage"
            @click="openCategoryManager"
          >
            <i class="fas fa-tags" />分类管理
          </el-button>
          <el-button
            class="tf-button--refresh"
            :disabled="loading"
            @click="loadPosts"
          >
            <i class="fas fa-refresh" />刷新
          </el-button>
        </template>
      </PageHeader>

      <div class="shared-content admin-page-content">
        <UnifiedSearchPanel
          v-model:expanded="searchExpanded"
          :loading="loading"
          :show-loading="false"
          @search="search"
          @reset="resetSearch"
        >
          <template #primary>
            <el-input
              v-if="canViewSharedField('title') || canViewSharedField('content')"
              v-model="keyword"
              clearable
              placeholder="搜索标题或内容"
              @click.stop
            >
              <template #prefix>
                <i class="fas fa-search" />
              </template>
            </el-input>
          </template>
          <div
            v-if="canViewSharedField('category')"
            class="filter-item"
          >
            <el-select
              v-model="categoryFilter"
              clearable
              placeholder="全部分类"
              @change="search"
            >
              <el-option
                v-for="item in categories"
                :key="item.name"
                :label="`${item.name} (${item.total})`"
                :value="item.name"
              />
            </el-select>
          </div>
          <div
            v-if="canManage && canViewSharedField('visibility')"
            class="filter-item"
          >
            <el-select
              v-model="visibilityFilter"
              placeholder="可见范围"
              @change="search"
            >
              <el-option
                label="全部可见内容"
                value=""
              />
              <el-option
                label="公开分享"
                value="public"
              />
              <el-option
                label="我的私有"
                value="private"
              />
            </el-select>
          </div>
        </UnifiedSearchPanel>

        <div
          v-tf-loading="{ active: loading && posts.length > 0, text: '正在刷新经验分享...' }"
          v-table-double-tap="postDetailTapOptions"
          class="shared-feed"
        >
          <div
            v-if="loading && posts.length === 0"
            class="shared-loading"
          >
            <SectionLoading text="正在加载经验分享..." />
          </div>
          <DataEmptyState
            v-else-if="posts.length === 0"
            class="shared-feed-status"
            description="还没有经验分享"
          >
            <el-button
              v-if="canCreate"
              type="primary"
              @click="openCreate"
            >
              发布第一条经验
            </el-button>
          </DataEmptyState>
          <article
            v-for="post in posts"
            v-else
            :key="post.id"
            class="shared-post"
            data-mobile-record
            @click="!isMobile && openDetail(post.id)"
            @dblclick="postDetailDoubleClick(post, null, $event)"
          >
            <div class="post-accent" />
            <div class="post-main">
              <div class="post-heading">
                <div class="post-labels">
                  <span
                    v-if="canViewSharedField('is_pinned') && post.is_pinned"
                    class="pin-badge"
                  ><i class="fas fa-thumbtack" />置顶</span>
                  <span
                    v-if="canViewSharedField('category')"
                    class="category-badge"
                  >{{ post.category }}</span>
                  <span
                    v-if="canViewSharedField('visibility')"
                    :class="post.visibility === 'private' ? 'private-badge' : 'public-badge'"
                  >
                    <i :class="post.visibility === 'private' ? 'fas fa-lock' : 'fas fa-globe'" />
                    {{ post.visibility === 'private' ? '私有' : '公开' }}
                  </span>
                </div>
                <div
                  v-if="!isMobile && showPostActionColumn"
                  class="post-actions action-buttons tf-action-row--compact"
                  @click.stop
                >
                  <el-button
                    v-if="canEditPost(post)"
                    class="table-action table-action--edit"
                    title="编辑"
                    @click="openEdit(post.id)"
                  >
                    <i class="fas fa-edit" />编辑
                  </el-button>
                  <el-button
                    v-if="canDeletePost(post)"
                    class="table-action table-action--delete"
                    title="删除"
                    @click="removePost(post)"
                  >
                    <i class="fas fa-trash" />删除
                  </el-button>
                  <el-button
                    v-if="canPinPost(post)"
                    class="table-action table-action--pin"
                    title="置顶"
                    @click="togglePin(post)"
                  >
                    <i class="fas fa-thumbtack" />{{ post.is_pinned ? '取消置顶' : '置顶' }}
                  </el-button>
                </div>
              </div>
              <h2
                v-if="canViewSharedField('title')"
                class="post-title"
              >
                {{ post.title }}
              </h2>
              <p
                v-if="canViewSharedField('content')"
                class="post-excerpt"
              >
                {{ excerpt(post.content) }}
              </p>
              <div
                v-if="canViewSharedField('attachments') && post.attachments.length"
                class="post-attachment-summary"
              >
                <span v-if="attachmentCount(post, 'image')"><i class="fas fa-image" />{{ attachmentCount(post, 'image') }} 张图片</span>
                <span v-if="attachmentCount(post, 'video')"><i class="fas fa-video" />{{ attachmentCount(post, 'video') }} 个视频</span>
                <span v-if="attachmentCount(post, 'audio')"><i class="fas fa-music" />{{ attachmentCount(post, 'audio') }} 个音频</span>
                <span v-if="attachmentCount(post, 'file')"><i class="fas fa-paperclip" />{{ attachmentCount(post, 'file') }} 个文件</span>
              </div>
              <div class="post-meta">
                <span
                  v-if="canViewSharedField('author')"
                  class="author-avatar"
                >{{ authorInitial(post) }}</span>
                <strong v-if="canViewSharedField('author')">{{ post.author.name }}</strong>
                <span v-if="canViewSharedField('created_at')">{{ formatDateTime(post.created_at) }}</span>
                <span v-if="canViewSharedField('updated_at') && post.updated_at !== post.created_at">已更新</span>
              </div>
            </div>
            <i class="fas fa-chevron-right post-open-icon" />
          </article>
        </div>

        <Pagination
          v-model:current="pagination.page"
          v-model:page-size="pagination.page_size"
          :total="pagination.total"
          :page-sizes="[12, 24, 48]"
          :disabled="loading"
          @change="pageChanged"
        />
      </div>

      <MobileDialog
        v-model="editorVisible"
        :show-default-footer="false"
        :title="editingId ? '编辑经验分享' : '发布经验分享'"
        width="1080px"
        dialog-class="shared-editor-dialog"
        :close-on-click-modal="false"
        @opened="handleEditorDialogOpened"
        @closed="cleanupUnsavedInlineUploads"
      >
        <el-form
          ref="formRef"
          class="tf-dialog-form tf-dialog-form--stacked tf-form-layout tf-form-grid"
          :model="form"
          :rules="rules"
          label-position="top"
        >
          <el-form-item
            v-if="canViewSharedField('title')"
            label="标题"
            prop="title"
          >
            <el-input
              v-model="form.title"
              :disabled="!canEditSharedField('title')"
              maxlength="200"
              show-word-limit
              placeholder="清楚描述遇到的问题或经验主题"
            />
          </el-form-item>
          <div
            class="shared-meta-fields tf-form-row"
            :class="{ 'shared-meta-fields--single': !canChooseVisibility }"
          >
            <el-form-item
              v-if="canViewSharedField('category')"
              label="分类"
              prop="category"
            >
              <el-select
                v-model="form.category"
                :disabled="!canEditSharedField('category')"
                filterable
                placeholder="选择分类"
              >
                <el-option
                  v-for="name in categoryOptions"
                  :key="name"
                  :label="name"
                  :value="name"
                />
              </el-select>
            </el-form-item>
            <el-form-item
              v-if="canChooseVisibility && canViewSharedField('visibility')"
              label="可见范围"
              prop="visibility"
            >
              <el-radio-group
                v-model="form.visibility"
                :disabled="!canEditSharedField('visibility')"
                class="visibility-control tf-state-selector"
              >
                <el-radio-button value="public">
                  <span class="visibility-option"><i class="fas fa-globe" /><span>公开</span></span>
                </el-radio-button>
                <el-radio-button value="private">
                  <span class="visibility-option"><i class="fas fa-lock" /><span>私有</span></span>
                </el-radio-button>
              </el-radio-group>
            </el-form-item>
          </div>
          <el-form-item
            v-if="canViewSharedField('content')"
            class="content-form-item tf-form-field--wide"
            label="内容"
            prop="content"
          >
            <div
              class="rich-editor"
              :class="{ 'is-initializing': !editorReady }"
              @pointerdown="requestEditorFocus"
            >
              <RichContent
                v-if="!canEditSharedField('content')"
                class="detail-content"
                :content="prepareSharedRichContent(form.content)"
              />
              <RichTextEditor
                v-else
                v-model="form.content"
                :upload-media="uploadInlineMedia"
                placeholder="请输入文章内容"
                @ready="handleEditorCreated"
              >
                <template #tools>
                  <div class="rich-editor-sizebar">
                    <span>字号</span>
                    <el-input-number
                      v-model="customFontSize"
                      :min="8"
                      :max="72"
                      :step="1"
                      :controls="false"
                      size="small"
                      class="font-size-input"
                      @keyup.enter="applyCustomFontSize"
                    />
                    <span>px</span>
                    <el-button
                      text
                      @click="applyCustomFontSize"
                    >
                      应用
                    </el-button>
                  </div>
                </template>
                <template #append>
                  <div class="rich-editor-filebar">
                    <input
                      ref="fileInputRef"
                      type="file"
                      :accept="acceptedDocuments"
                      hidden
                      @change="uploadInlineDocument"
                    >
                    <el-button
                      v-if="canEditSharedField('attachments')"
                      text
                      :loading="uploadingFile"
                      @click="fileInputRef?.click()"
                    >
                      <i class="fas fa-paperclip" />插入文件
                    </el-button>
                  </div>
                </template>
              </RichTextEditor>
            </div>
          </el-form-item>
        </el-form>
        <template #footer>
          <div class="tf-dialog-actions">
            <el-button @click="editorVisible=false">
              取消
            </el-button><el-button
              type="primary"
              :loading="saving"
              :disabled="!canSavePost"
              @click="savePost"
            >
              保存发布
            </el-button>
          </div>
        </template>
      </MobileDialog>

      <MobileDialog
        v-model="categoryManagerVisible"
        :show-default-footer="false"
        title="分享分类管理"
        width="640px"
        dialog-class="category-manager-dialog"
        :close-on-click-modal="false"
      >
        <div
          v-if="canEditSharedField('category_name')"
          class="category-create-row"
        >
          <el-input
            v-model="newCategoryName"
            maxlength="60"
            clearable
            placeholder="输入新分类名称"
            @keyup.enter="createCategory"
          />
          <el-button
            type="primary"
            :loading="categorySaving"
            @click="createCategory"
          >
            <i class="fas fa-plus" />新增
          </el-button>
        </div>
        <el-table
          v-table-double-tap="categoryDetailTapOptions"
          :data="categories"
          border
          stripe
          class="data-table compact-fit-table"
          table-layout="auto"
          :fit="true"
          empty-text="暂无分类"
          @row-dblclick="categoryDetailDoubleClick"
        >
          <el-table-column
            v-if="canViewSharedField('category_name')"
            label="分类名称"
            min-width="120"
          >
            <template #default="{ row }">
              <el-input
                v-if="editingCategoryId === row.id"
                v-model="editingCategoryName"
                maxlength="60"
                @keyup.enter="saveCategory(row)"
              />
              <span
                v-else
                class="category-name"
              >{{ row.name }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="canViewSharedField('category_total')"
            prop="total"
            label="内容"
            align="center"
            width="72"
          />
          <el-table-column
            v-if="!isMobile && (canManage)"
            label="操作"
            align="center"
            :width="$getActionColumnWidth(2)"
            class-name="actions-column"
          >
            <template #default="{ row }">
              <div class="action-buttons">
                <template v-if="editingCategoryId === row.id">
                  <el-button
                    type="primary"
                    text
                    :loading="categorySaving"
                    @click.stop="saveCategory(row)"
                  >
                    保存
                  </el-button>
                  <el-button
                    text
                    @click.stop="cancelCategoryEdit"
                  >
                    取消
                  </el-button>
                </template>
                <template v-else>
                  <el-button
                    class="table-action table-action--edit"
                    :disabled="row.name === '未分类' || !canEditSharedField('category_name')"
                    @click.stop="startCategoryEdit(row)"
                  >
                    编辑
                  </el-button>
                  <el-button
                    class="table-action table-action--delete"
                    :disabled="row.name === '未分类'"
                    @click.stop="deleteCategory(row)"
                  >
                    删除
                  </el-button>
                </template>
              </div>
            </template>
          </el-table-column>
        </el-table>
        <RecordDetailDialog
          v-model="categoryDetailVisible"
          :editing="editingCategoryId === categoryDetailRow?.id"
          title="分享分类详情"
          :record="categoryDetailRow"
          :fields="categoryDetailFields"
          :has-actions="canManage"
        >
          <el-form
            v-if="editingCategoryId === categoryDetailRow?.id"
            class="tf-form-layout tf-form-grid"
          >
            <el-form-item label="分类名称">
              <el-input
                v-model="editingCategoryName"
                maxlength="60"
                @keyup.enter="categoryDetailRow && saveCategory(categoryDetailRow)"
              />
            </el-form-item>
          </el-form><template #actions="{ row }">
            <template v-if="editingCategoryId === row.id">
              <el-button
                v-permission="'shared:manage'"
                type="primary"
                text
                :loading="categorySaving"
                @click.stop="saveCategory(row)"
              >
                保存
              </el-button>
              <el-button
                v-permission="'shared:manage'"
                text
                @click.stop="cancelCategoryEdit"
              >
                取消
              </el-button>
            </template>
            <template v-else>
              <el-button
                v-permission="'shared:manage'"
                class="table-action table-action--edit"
                :disabled="row.name === '未分类' || !canEditSharedField('category_name')"
                @click.stop="startCategoryEdit(row)"
              >
                编辑
              </el-button>
              <el-button
                v-permission="'shared:manage'"
                class="table-action table-action--delete"
                :disabled="row.name === '未分类'"
                @click.stop="categoryDetailRunAction(() => deleteCategory(row))"
              >
                删除
              </el-button>
            </template>
          </template>
        </RecordDetailDialog>
      </MobileDialog>

      <MobileDialog
        v-model="detailVisible"
        :show-default-footer="false"
        title="经验分享详情"
        width="920px"
        dialog-class="shared-detail-dialog"
      >
        <div
          v-if="detail"
          class="shared-detail"
        >
          <div class="detail-heading">
            <div class="detail-labels">
              <span
                v-if="canViewSharedField('is_pinned') && detail.is_pinned"
                class="pin-badge"
              ><i class="fas fa-thumbtack" />置顶</span>
              <span
                v-if="canViewSharedField('category')"
                class="category-badge"
              >{{ detail.category }}</span>
              <span
                v-if="canViewSharedField('visibility') && detail.visibility === 'private'"
                class="private-badge"
              ><i class="fas fa-lock" />仅自己可见</span>
              <span
                v-else-if="canViewSharedField('visibility')"
                class="public-badge"
              ><i class="fas fa-globe" />公开</span>
            </div>
            <h2 v-if="canViewSharedField('title')">
              {{ detail.title }}
            </h2>
            <div
              v-if="canViewSharedField('author') || canViewSharedField('created_at')"
              class="detail-author"
            >
              <span
                v-if="canViewSharedField('author')"
                class="author-avatar"
              >{{ authorInitial(detail) }}</span><div><strong v-if="canViewSharedField('author')">{{ detail.author.name }}</strong><small v-if="canViewSharedField('created_at')">发布于 {{ formatDateTime(detail.created_at) }}</small></div>
            </div>
          </div>
          <RichContent
            v-if="canViewSharedField('content')"
            class="detail-content"
            :content="prepareSharedRichContent(detail.content)"
            @click="handleRichContentClick"
          />
          <div
            v-if="canViewSharedField('attachments') && detachedAttachments(detail).length"
            class="detail-attachments"
          >
            <template
              v-for="file in detachedAttachments(detail)"
              :key="file.url"
            >
              <a
                v-if="isImage(file)"
                class="media-image"
                :href="fileUrl(file.url)"
                @click.prevent="openImagePreview(fileUrl(file.url), detachedAttachments(detail).filter(isImage).map(item => fileUrl(item.url)))"
              ><img
                :src="fileUrl(file.url)"
                :alt="file.name"
              ></a>
              <video
                v-else-if="isVideo(file)"
                class="media-video"
                controls
                preload="metadata"
              ><source
                :src="fileUrl(file.url)"
                :type="file.type"
              ></video>
              <audio
                v-else-if="isAudio(file)"
                class="media-audio"
                controls
                preload="metadata"
              ><source
                :src="fileUrl(file.url)"
                :type="file.type"
              ></audio>
              <a
                v-else
                class="document-file"
                :href="fileUrl(file.url)"
                target="_blank"
                download
              ><i :class="attachmentIcon(file)" /><span><strong>{{ file.name }}</strong><small>{{ formatSize(file.size) }}</small></span><i class="fas fa-download" /></a>
            </template>
          </div>
        </div>
        <template
          v-if="detail && (canEditPost(detail) || canDeletePost(detail) || canPinPost(detail))"
          #footer
        >
          <div class="tf-dialog-actions">
            <el-button
              v-if="canEditPost(detail)"
              type="primary"
              @click.stop="runPostDetailAction(row => openEdit(row.id))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canDeletePost(detail)"
              type="danger"
              @click.stop="runPostDetailAction(removePost)"
            >
              删除
            </el-button>
            <el-button
              v-if="canPinPost(detail)"
              @click.stop="runPostDetailAction(togglePin)"
            >
              {{ detail.is_pinned ? '取消置顶' : '置顶' }}
            </el-button>
          </div>
        </template>
      </MobileDialog>
      <MediaPreviewViewer
        v-model="imagePreviewVisible"
        :items="imagePreviewItems"
        :initial-index="imagePreviewIndex"
      />
    </PermissionGate>
  </div>
</template>

<script setup lang="ts">
import { usePageShortcuts } from '@/composables/useRouteDialog'
import { watch } from 'vue'
import { useMobile } from '@/composables/mobile'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import type { RecordDetailField } from '@/types/component'
import { getRequestErrorMessage } from '@/utils/api-response'
import { confirmAction, isMessageBoxCanceled } from '@/utils/message-box'
import { reactive, ref, computed, shallowRef, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { type FormInstance, type FormRules } from 'element-plus'
import type { IDomEditor } from '@wangeditor/editor'
import { PageHeader, PermissionGate } from '@/components/base'
import Pagination from '@/components/Pagination.vue'
import UnifiedSearchPanel from '@/components/search/UnifiedSearchPanel.vue'
import { unifiedApi as api } from '@/utils/unified-api'
import { deleteTempFiles } from '@/utils/temp-file-cleaner'
import { useAuthStore } from '@/stores/auth'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { fieldPermissions, shouldShowActionColumn } from '@/composables/useFieldPermissions'
import { canViewSharedField, canEditSharedField, pickVisibleSharedFields, type SharedFieldName } from './shared-field-permissions'
import { formatDateTime as formatGlobalDateTime } from '@/utils/format'
import { TIME_FORMATS } from '@/utils/time'
import type {
  SharedAttachment,
  SharedCategory,
  SharedPost,
  SharedPostForm
} from '@/types/shared'
import { useNotification } from '@/composables/useNotification'
import SectionLoading from '@/components/SectionLoading.vue'
import RichTextEditor, { type RichTextMediaResult } from '@/components/RichTextEditor.vue'
import RichContent from '@/components/RichContent.vue'
const globalNotifications = useNotification()


const authStore = useAuthStore()
const { canView, canCreate, canEdit, canDelete, canManage } = usePagePermissions('shared')
const loading = ref(true), saving = ref(false), editorVisible = ref(false), detailVisible = ref(false)
const searchExpanded = ref(false)
const posts = ref<SharedPost[]>([]), detail = ref<SharedPost|null>(null), editingId = ref<number|null>(null), keyword = ref('')
const categories = ref<SharedCategory[]>([])
const categoryFilter = ref('')
const visibilityFilter = ref('')
const categoryManagerVisible = ref(false)
const categorySaving = ref(false)
const newCategoryName = ref('')
const editingCategoryId = ref<number|null>(null)
const editingCategoryName = ref('')
const editingAuthorId = ref<number|null>(null)
const formRef = ref<FormInstance>()
const editorInstance = shallowRef<IDomEditor | null>(null)
const editorReady = ref(false)
const editorFocusPending = ref(false)
const inlineUploaded = ref<SharedAttachment[]>([])
const originalInlineUrls = ref<Set<string>>(new Set())
const fileInputRef = ref<HTMLInputElement>()
const uploadingFile = ref(false)
const customFontSize = ref(14)
const imagePreviewVisible = ref(false)
const imagePreviewUrls = ref<string[]>([])
const imagePreviewItems = computed(() => imagePreviewUrls.value.map(url => ({ url, type: 'image' as const })))
const imagePreviewIndex = ref(0)
const pagination = reactive({ page:1, page_size:12, total:0 })
const form = reactive<SharedPostForm>({ title:'', content:'', category:'未分类', visibility:'public', attachments:[] })
const rules:FormRules = { title:[{ required:true,message:'请输入经验标题',trigger:'blur' }], category:[{ required:true,message:'请选择或输入分类',trigger:'change' }], content:[{ required:true,message:'请输入内容',trigger:'blur' }] }
const acceptedDocuments = '.pdf,.ofd,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.wps,.et,.dps,.txt,.md,.rtf,.log,.json,.xml,.zip,.rar,.7z,.tar,.gz,.tgz,.bz2,.epub,.mp3,.wav,.m4a,.aac,.flac'
const sharedPayloadFieldMap: Partial<Record<keyof SharedPostForm, SharedFieldName>> = { title:'title', content:'content', category:'category', visibility:'visibility', attachments:'attachments' }
const showPostActionColumn = computed(() => shouldShowActionColumn(canViewSharedField('operations'), [canEdit.value, canDelete.value, canManage.value]))
const canSavePost = computed(() => editingId.value
  ? (['title', 'content', 'category'] as const).some(canEditSharedField) || (canChooseVisibility.value && canEditSharedField('visibility'))
  : canEditSharedField('title') && canEditSharedField('content') && canEditSharedField('category'))

const currentUserId = computed(() => Number(authStore.user?.id || 0))
const canChooseVisibility = computed(() => canManage.value && (editingId.value === null || editingAuthorId.value === currentUserId.value))
const isOwnPost = (post:SharedPost) => Number(post.author_id) === currentUserId.value
const canEditPost = (post:SharedPost) => canManage.value || (canEdit.value && isOwnPost(post))
const canDeletePost = (post:SharedPost) => canManage.value || (canDelete.value && isOwnPost(post))
const canPinPost = (post:SharedPost) => canManage.value && canEditSharedField('is_pinned') && post.visibility === 'public'
const categoryOptions = computed(() => categories.value.map(item => item.name))
const isImage = (file:SharedAttachment) => file.type.startsWith('image/')
const isVideo = (file:SharedAttachment) => file.type.startsWith('video/')
const isAudio = (file:SharedAttachment) => file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac)$/i.test(file.name)
const attachmentKind = (file:SharedAttachment) => isImage(file) ? 'image' : isVideo(file) ? 'video' : isAudio(file) ? 'audio' : 'file'
const attachmentCount = (post:SharedPost, kind:string) => post.attachments.filter(file => attachmentKind(file) === kind).length
const detachedAttachments = (post:SharedPost) => post.attachments.filter(file => !post.content.includes(file.url))
const attachmentIcon = (file:SharedAttachment) => isImage(file) ? 'fas fa-image' : isVideo(file) ? 'fas fa-video' : isAudio(file) ? 'fas fa-music' : file.type.includes('pdf') ? 'fas fa-file-pdf' : file.type.includes('sheet') || file.name.match(/\.xlsx?$/i) ? 'fas fa-file-excel' : file.type.includes('word') || file.name.match(/\.docx?$/i) ? 'fas fa-file-word' : 'fas fa-file'
const authorInitial = (post:SharedPost) => (post.author?.name || post.author?.username || '用').trim().slice(0, 1)
const richTextToPlain = (content:string) => { const container = document.createElement('div'); container.innerHTML = content || ''; return (container.textContent || '').replace(/\s+/g, ' ').trim() }
const hasRichContent = (content:string) => Boolean(richTextToPlain(content) || /<(img|video|audio|table)\b/i.test(content || ''))
const excerpt = (content:string) => { const plain=richTextToPlain(content); if(!plain)return /<(img|video)\b/i.test(content || '') ? '图片或视频内容' : '富文本内容'; return plain.length>96 ? `${plain.slice(0,96)}...` : plain }
const protectRichTextUrls = (content:string) => {
  const container=document.createElement('div')
  container.innerHTML=content || ''
  container.querySelectorAll('[src],a[href]').forEach(element=>{
    const attribute=element.hasAttribute('src')?'src':'href'
    const value=element.getAttribute(attribute)||''
    if(value.startsWith('/uploads/shared/'))element.setAttribute(attribute,fileUrl(value))
  })
  return container.innerHTML
}
const prepareSharedRichContent = (content:string) => {
  const container=document.createElement('div')
  container.innerHTML=protectRichTextUrls(content)
  container.querySelectorAll('a[href]').forEach(link=>{const href=link.getAttribute('href')||'';if(!/\.(mp3|wav|m4a|aac|flac)(?:[?#].*)?$/i.test(href))return;const wrapper=document.createElement('div');wrapper.className='inline-audio-player';const label=document.createElement('strong');label.textContent=(link.textContent||'音频').replace(/^文件[：:]\s*/,'');const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.src=href;wrapper.append(label,audio);link.replaceWith(wrapper)})
  return container.innerHTML
}
const formatSize = (bytes:number) => { if(!bytes)return '0 B'; const units=['B','KB','MB','GB']; const index=Math.min(Math.floor(Math.log(bytes)/Math.log(1024)),units.length-1); return `${(bytes/Math.pow(1024,index)).toFixed(index?1:0)} ${units[index]}` }
const formatDateTime = (value?: string) => formatGlobalDateTime(value, TIME_FORMATS.DATETIME_MINUTE)
const fileUrl = (url:string) => {
  return url.startsWith('http') ? url : url.startsWith('/') ? url : `/${url}`
}
const storageUrl = (file:SharedAttachment) => {
  if (file.storage_url?.startsWith('/uploads/shared/')) return file.storage_url
  const match=String(file.url||'').match(/\/api\/shared\/files\/([^?#/]+)/)
  if(match){try{return `/uploads/shared/${decodeURIComponent(match[1])}`}catch{return ''}}
  return file.url.startsWith('/uploads/shared/') ? file.url : ''
}
const persistableAttachment = (file:SharedAttachment):SharedAttachment => ({
  url: storageUrl(file),
  name: file.name,
  type: file.type,
  size: file.size
})
const normalizeRichTextForStorage = (content:string) => {
  const container=document.createElement('div')
  container.innerHTML=content
  container.querySelectorAll('[src],a[href]').forEach(element=>{
    const attribute=element.hasAttribute('src')?'src':'href'
    const value=element.getAttribute(attribute)||''
    const match=value.match(/\/api\/shared\/files\/([^?#/]+)/)
    if(match)element.setAttribute(attribute,`/uploads/shared/${decodeURIComponent(match[1])}`)
  })
  return container.innerHTML
}
const openImagePreview = (selected:string, urls:string[]) => { imagePreviewUrls.value=urls;imagePreviewIndex.value=Math.max(0,urls.indexOf(selected));imagePreviewVisible.value=urls.length>0 }
const handleRichContentClick = (event:MouseEvent) => { const target=event.target as HTMLElement;if(target.tagName!=='IMG')return;event.preventDefault();const container=event.currentTarget as HTMLElement;const urls=Array.from(container.querySelectorAll('img')).map(image=>image.src).filter(Boolean);openImagePreview((target as HTMLImageElement).src,urls) }

const isHeicImage = (file:File) => /\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type)
const toUploadableImageFile = async (file:File) => {
  if (!isHeicImage(file)) return file

  try {
    globalNotifications.info('正在转换 HEIC 图片，请稍候')
    const { default: heic2any } = await import('heic2any')
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 })
    const blob = Array.isArray(converted) ? converted[0] : converted
    const convertedName = file.name.replace(/\.(heic|heif)$/i, '.jpg')
    return new File([blob], convertedName === file.name ? `${file.name}.jpg` : convertedName, {
      type: 'image/jpeg',
      lastModified: file.lastModified
    })
  } catch {
    globalNotifications.warning('图片正在转化中....')
    return file
  }
}

const applyCustomFontSize = () => {
  const editor = editorInstance.value
  const size = Number(customFontSize.value)

  if (!editor) {
    globalNotifications.warning('编辑器还在加载中')
    return
  }

  if (!Number.isFinite(size) || size < 8 || size > 72) {
    globalNotifications.warning('字号请输入 8 到 72 之间的数字')
    return
  }

  editor.focus()
  editor.addMark?.('fontSize', `${size}px`)
}

const loadPosts = async () => {
  loading.value = true
  try {
    const params: Record<string, unknown> = {
      page: pagination.page,
      page_size: pagination.page_size
    }
    if ((canViewSharedField('title') || canViewSharedField('content')) && keyword.value) {
      params.keyword = keyword.value
    }
    if (canViewSharedField('category') && categoryFilter.value) params.category = categoryFilter.value
    if (canViewSharedField('visibility') && visibilityFilter.value) params.visibility = visibilityFilter.value

    const response = await api.get<SharedPost[]>('/shared', { params })
    if (response.success) {
      posts.value = Array.isArray(response.data) ? response.data : []
      pagination.total = Number(response.pagination?.total || 0)
    }
  } catch {
    globalNotifications.error('加载经验分享失败')
  } finally {
    loading.value = false
  }
}
const loadCategories = async () => {
  try {
    const response = await api.get<SharedCategory[]>('/shared/categories')
    categories.value = response.success && Array.isArray(response.data) ? response.data : []
  } catch {
    categories.value = []
  }
}
const openCategoryManager = async () => { cancelCategoryEdit();newCategoryName.value='';categoryManagerVisible.value=true;await loadCategories() }
const createCategory = async () => {
  if (!canEditSharedField('category_name')) return
  const name = newCategoryName.value.trim()
  if (!name) { globalNotifications.warning('请输入分类名称'); return }
  categorySaving.value = true
  try {
    const response = await api.post<SharedCategory>('/shared/categories', { name })
    if (response.success) { globalNotifications.success('分类已新增');newCategoryName.value='';await loadCategories() }
  } catch (error) { globalNotifications.error(getRequestErrorMessage(error, '新增分类失败')) }
  finally { categorySaving.value=false }
}
const startCategoryEdit = (category:SharedCategory) => { editingCategoryId.value=category.id;editingCategoryName.value=category.name }
const cancelCategoryEdit = () => { editingCategoryId.value=null;editingCategoryName.value='' }
const saveCategory = async (category:SharedCategory) => {
  if (!canEditSharedField('category_name')) return
  const name = editingCategoryName.value.trim()
  if (!name) { globalNotifications.warning('请输入分类名称'); return }
  categorySaving.value=true
  try {
    const response = await api.put<SharedCategory>(`/shared/categories/${category.id}`, { name })
    if(response.success){globalNotifications.success('分类已更新');if(categoryFilter.value===category.name)categoryFilter.value=name;if(form.category===category.name)form.category=name;cancelCategoryEdit();await Promise.all([loadCategories(),loadPosts()])}
  } catch(error){globalNotifications.error(getRequestErrorMessage(error, '更新分类失败'))}
  finally{categorySaving.value=false}
}
const deleteCategory = async (category:SharedCategory) => {
  try {
    await confirmAction(`确定删除分类“${category.name}”吗？该分类下的内容将归入“未分类”。`,'删除分类',{ type:'warning' })
    const response = await api.delete<null>(`/shared/categories/${category.id}`)
    if(response.success){globalNotifications.success('分类已删除');if(categoryFilter.value===category.name)categoryFilter.value='';if(form.category===category.name)form.category='未分类';await Promise.all([loadCategories(),loadPosts()])}
  } catch(error){if(!isMessageBoxCanceled(error))globalNotifications.error(getRequestErrorMessage(error, '删除分类失败'))}
}
const search = () => { pagination.page=1;loadPosts() }
const resetSearch = () => { keyword.value='';categoryFilter.value='';visibilityFilter.value='';pagination.page=1;loadPosts() }
const pageChanged = (page:number,size:number) => { pagination.page=page;pagination.page_size=size;loadPosts() }
const uploadInlineMedia = async (file:File, kind: 'image' | 'video'): Promise<RichTextMediaResult> => {
  if (!canEditSharedField('attachments') || !canEditSharedField('content')) throw new Error('没有上传附件权限')
  if (file.size > 100 * 1024 * 1024) throw new Error(`${file.name} 超过100MB`)
  if (form.attachments.length + inlineUploaded.value.length >= 10) throw new Error('正文图片和视频最多上传10个')
  try {
    const uploadFile = kind === 'video' ? file : await toUploadableImageFile(file)
    const data = new FormData(); data.append('files', uploadFile)
    const response = await api.upload<SharedAttachment[]>('/shared/upload', data, { showError: false })
    if (!response.success || !Array.isArray(response.data) || !response.data[0]) throw new Error(response.message || '媒体上传失败')
    const uploaded = response.data[0]
    inlineUploaded.value.push(uploaded)
    const url = fileUrl(uploaded.url)
    return kind === 'video' ? { url } : { url, alt: uploaded.name, href: url }
  } catch (error) {
    throw error
  }
}
const focusEditor = () => { if(!editorInstance.value)return; editorInstance.value.focus(false); editorFocusPending.value=false }
const requestEditorFocus = () => { if(!editorReady.value)editorFocusPending.value=true }
const handleEditorDialogOpened = () => { if(editorFocusPending.value&&editorReady.value)nextTick(focusEditor) }
const handleEditorCreated = (editor: IDomEditor) => { editorInstance.value=editor; nextTick(()=>{ editorReady.value=true; if(editorFocusPending.value)focusEditor() }) }
const escapeHtml = (value:string) => value.replace(/[&<>"']/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char] || char))
const uploadInlineDocument = async (event:Event) => {
  if (!canEditSharedField('attachments') || !canEditSharedField('content')) throw new Error('没有上传附件权限')
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 100 * 1024 * 1024) { globalNotifications.error(`${file.name} 超过100MB`); return }
  if (form.attachments.length + inlineUploaded.value.length >= 10) { globalNotifications.error('正文媒体和文件最多上传10个'); return }
  uploadingFile.value = true
  try {
    const data = new FormData(); data.append('files', file)
    const response = await api.upload<SharedAttachment[]>('/shared/upload', data)
    if (!response.success || !Array.isArray(response.data) || !response.data[0]) throw new Error(response.message || '文件上传失败')
    const uploaded = response.data[0]
    inlineUploaded.value.push(uploaded)
    const url = fileUrl(uploaded.url)
    editorInstance.value?.focus()
    if (isAudio(uploaded)) editorInstance.value?.dangerouslyInsertHtml(`<p><a href="${url}" target="_blank">音频：${escapeHtml(uploaded.name)}</a></p>`)
    else editorInstance.value?.dangerouslyInsertHtml(`<p><a href="${url}" target="_blank">文件：${escapeHtml(uploaded.name)}（${formatSize(uploaded.size)}）</a></p>`)
  } catch (error) {
    globalNotifications.error(getRequestErrorMessage(error, '文件上传失败'))
  } finally {
    uploadingFile.value = false
  }
}
const cleanupUnsavedInlineUploads = async () => {
  const urls = inlineUploaded.value.map(storageUrl).filter(Boolean)
  inlineUploaded.value = []
  if (urls.length) await deleteTempFiles(urls)
}

const resetForm = () => {
  editingId.value = null
  editingAuthorId.value = null
  form.title = ''
  form.content = ''
  form.category = categoryOptions.value.includes('未分类') ? '未分类' : (categoryOptions.value[0] || '')
  form.visibility = 'public'
  form.attachments = []
  inlineUploaded.value = []
  originalInlineUrls.value = new Set()
  formRef.value?.clearValidate()
}

const openCreate = async () => {
  await cleanupUnsavedInlineUploads()
  resetForm()
  editorVisible.value = true
}

const fetchPost = async (id: number) => {
  const response = await api.get<SharedPost>(`/shared/${id}`)
  return response.success && response.data ? response.data : null
}

const openDetail = async (id: number) => {
  const post = await fetchPost(id)
  if (post) {
    detail.value = post
    detailVisible.value = true
  }
}

const openEdit = async (id: number) => {
  await cleanupUnsavedInlineUploads()

  const post = await fetchPost(id)
  if (!post) return

  editingId.value = id
  editingAuthorId.value = Number(post.author_id)
  form.title = post.title || ''
  form.content = protectRichTextUrls(post.content || '')
  form.category = post.category || '未分类'
  form.visibility = post.visibility || 'public'
  form.attachments = [...(post.attachments || [])]
  inlineUploaded.value = []
  originalInlineUrls.value = new Set(
    form.attachments.filter(file => post.content?.includes(file.url)).map(storageUrl).filter(Boolean)
  )
  detailVisible.value = false
  editorVisible.value = true
}

const savePost = async () => {
  if (!formRef.value || !canSavePost.value) return
  await formRef.value.validate()

  if (canEditSharedField('content') && !hasRichContent(form.content)) {
    globalNotifications.error('请输入内容')
    return
  }

  const storageContent = normalizeRichTextForStorage(form.content)
  saving.value = true
  try {
    const retainedExisting = form.attachments.filter(
      file => !originalInlineUrls.value.has(storageUrl(file)) || storageContent.includes(storageUrl(file))
    )
    const retainedInline = inlineUploaded.value.filter(file => storageContent.includes(storageUrl(file)))
    const removedInline = inlineUploaded.value.filter(file => !storageContent.includes(storageUrl(file)))
    const payload = fieldPermissions.pickEditableFields('shared', pickVisibleSharedFields({
      ...form,
      content: storageContent,
      visibility: canChooseVisibility.value ? form.visibility : 'public',
      category: form.category.trim(),
      attachments: [...retainedExisting, ...retainedInline].map(persistableAttachment)
    }, sharedPayloadFieldMap))
    if (!canChooseVisibility.value) delete payload.visibility
    if (!canEditSharedField('content')) delete payload.attachments
    const response = editingId.value
      ? await api.put<SharedPost>(`/shared/${editingId.value}`, payload)
      : await api.post<SharedPost>('/shared', payload)

    if (removedInline.length) {
      await deleteTempFiles(removedInline.map(storageUrl).filter(Boolean))
    }
    if (response.success) {
      globalNotifications.success(editingId.value ? '经验分享已更新' : '经验分享已发布')
      inlineUploaded.value = []
      originalInlineUrls.value = new Set()
      editorVisible.value = false
      await Promise.all([loadPosts(), loadCategories()])
    }
  } catch (error) {
    globalNotifications.error(getRequestErrorMessage(error, '保存失败'))
  } finally {
    saving.value = false
  }
}

const togglePin = async (post: SharedPost) => {
  const response = await api.patch<SharedPost>(`/shared/${post.id}/pin`, { pinned: !post.is_pinned })
  if (response.success) {
    globalNotifications.success(post.is_pinned ? '已取消置顶' : '已置顶')
    loadPosts()
  }
}

const removePost = async (post: SharedPost) => {
  try {
    await confirmAction(`确定删除“${post.title}”吗？附件也会一并删除。`, '删除确认', { type: 'warning' })
    const response = await api.delete<null>(`/shared/${post.id}`)
    if (response.success) {
      globalNotifications.success('经验分享已删除')
      if (detail.value?.id === post.id) detailVisible.value = false
      loadPosts()
    }
  } catch (error) {
    if (!isMessageBoxCanceled(error)) globalNotifications.error('删除失败')
  }
}

onMounted(async () => {
  await fieldPermissions.init()
  if (!canView.value) {
    loading.value = false
    return
  }
  void Promise.all([loadPosts(), loadCategories()])
})
onBeforeUnmount(() => {
  void cleanupUnsavedInlineUploads()
  editorInstance.value?.destroy()
})

const { isMobile } = useMobile()
const { doubleTapOptions: postDetailTapOptions, handleRowDoubleClick: postDetailDoubleClick } = useMobileTableDetail({
  enabled: () => isMobile.value && canView.value, rows: posts, getKey: row => row.id,
  rowSelector: '[data-mobile-record]', onOpen: row => { void openDetail(row.id) }
})
const runPostDetailAction = (action: (row: SharedPost) => unknown) => {
  const row = detail.value
  if (!row || !detailVisible.value) return
  detailVisible.value = false
  return action(row)
}
const { detailRow: categoryDetailRow, detailVisible: categoryDetailVisible, doubleTapOptions: categoryDetailTapOptions, handleRowDoubleClick: categoryDetailDoubleClick, runDetailAction: categoryDetailRunAction } = useMobileTableDetail<(typeof categories.value)[number]>({
  enabled: () => isMobile.value, rows: () => categories.value, getKey: row => row.id
})
const categoryDetailFields = computed<RecordDetailField[]>(() => {
  const row = categoryDetailRow.value
  if (!row) return []
  return [
    { key: 'field0', label: '分类名称', value: row.name, visible: canViewSharedField('category_name') },
    { key: 'total', label: '内容', value: row.total, visible: canViewSharedField('category_total') }
  ]
})
watch(categoryDetailVisible, visible => { if (!visible) cancelCategoryEdit() })

usePageShortcuts('/shared', {
  'shared-create': { open: openCreate },
  'shared-categories': { open: openCategoryManager }
})
</script>

<style scoped lang="scss">
.shared-view{min-height:100%}.shared-search{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:var(--admin-search-panel-padding-y) var(--admin-search-panel-padding-x)}.shared-feed{display:grid;gap:var(--admin-panel-gap);opacity:1;transition:opacity .2s}.shared-loading{padding:0;text-align:center;color:var(--tf-color-slate-500)}.shared-post{position:relative;display:grid;grid-template-columns:4px minmax(0,1fr) 24px;gap:14px;align-items:center;padding:16px;background:var(--color-bg-white);border:1px solid var(--tf-color-slate-200);border-radius:8px;cursor:pointer;overflow:hidden;transition:border-color .18s,box-shadow .18s}.shared-post:hover{border-color:var(--admin-interactive-hover-border,var(--tf-color-slate-400));box-shadow:var(--admin-interactive-hover-shadow,0 5px 16px rgba(15,23,42,.08))}.post-accent{align-self:stretch;background:var(--tf-color-teal-tailwind-500);border-radius:4px}.post-heading{display:flex;justify-content:space-between;gap:12px}.post-labels{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}.post-title{margin:8px 0 0;color:var(--tf-color-slate-custom);font-size:var(--tf-type-scale-17);line-height:1.4;letter-spacing:0;overflow-wrap:anywhere}.pin-badge{display:inline-flex;align-items:center;gap:5px;flex:none;padding:3px 7px;border-radius:4px;color:var(--tf-color-amber-700);background:var(--tf-color-amber-50);border:1px solid var(--tf-color-amber-200);font-size:var(--tf-type-scale-12);font-weight:700}.post-actions{display:flex;flex:none}.post-excerpt{margin:8px 0;color:var(--tf-color-slate-600);line-height:1.65;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.post-attachment-summary,.post-meta{display:flex;align-items:center;flex-wrap:wrap;gap:12px;color:var(--tf-color-slate-500);font-size:var(--tf-type-scale-12)}.post-attachment-summary{margin-bottom:10px}.post-attachment-summary span{display:inline-flex;align-items:center;gap:5px}.post-meta{gap:8px}.author-avatar{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:var(--tf-color-sky-100);color:var(--tf-color-sky-700);font-weight:800}.post-meta strong{color:var(--tf-color-slate-700)}.post-open-icon{color:var(--tf-color-slate-400)}.rich-editor,.attachment-editor{width:100%;min-width:0}.rich-editor{overflow:hidden;border:1px solid var(--color-border);border-radius:6px;background:var(--color-bg-white);transition:border-color .18s,box-shadow .18s}.rich-editor:focus-within{border-color:var(--color-primary);box-shadow:0 0 0 1px var(--color-primary) inset}.rich-editor-input{min-height:260px;max-height:50vh;padding:12px 14px;overflow:auto;color:var(--tf-color-neutral-800);line-height:1.7;outline:0;overflow-wrap:anywhere}.rich-editor-input:empty::before{color:var(--tf-color-gray-element-400);content:attr(data-placeholder);pointer-events:none}.rich-editor-input :deep(h3){margin:16px 0 8px;font-size:var(--tf-type-scale-18);line-height:1.5}.rich-editor-input :deep(p){margin:8px 0}.rich-editor-input :deep(blockquote){margin:10px 0;padding:8px 12px;border-left:3px solid var(--tf-color-teal-tailwind-500);background:var(--tf-color-teal-50);color:var(--tf-color-slate-600)}.rich-editor-input :deep(ul),.rich-editor-input :deep(ol){padding-left:24px}.rich-editor-meta{padding:5px 10px;border-top:1px solid var(--tf-color-surface-cool);background:var(--tf-color-neutral-25);color:var(--tf-color-gray-ui-alt);font-size:var(--tf-type-scale-12)}.upload-tip{display:block;margin-top:7px;color:var(--tf-color-slate-500)}.detail-heading{padding-bottom:16px;border-bottom:1px solid var(--tf-color-slate-200)}.detail-heading h2{margin:10px 0 14px;font-size:var(--tf-type-scale-24);color:var(--tf-color-slate-custom);letter-spacing:0;overflow-wrap:anywhere}.detail-author{display:flex;align-items:center;gap:10px}.detail-author div{display:flex;flex-direction:column}.detail-author small{margin-top:3px;color:var(--tf-color-slate-500)}.detail-content{padding:20px 0;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--tf-color-slate-700);line-height:1.8}.detail-content :deep(h2),.detail-content :deep(h3),.detail-content :deep(h4){margin:20px 0 8px;color:var(--tf-color-slate-custom);line-height:1.45}.detail-content :deep(p){margin:8px 0}.detail-content :deep(ul),.detail-content :deep(ol){margin:10px 0;padding-left:26px}.detail-content :deep(blockquote){margin:14px 0;padding:10px 14px;border-left:4px solid var(--tf-color-teal-tailwind-500);background:var(--tf-color-teal-50);color:var(--tf-color-slate-600)}.detail-content :deep(a){color:var(--tf-color-emerald-700);text-decoration:underline}.detail-content :deep(pre){max-width:100%;padding:12px;overflow:auto;border-radius:6px;background:var(--tf-color-slate-custom);color:var(--tf-color-slate-50)}.detail-attachments{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.media-image{display:block;aspect-ratio:4/3;overflow:hidden;border:1px solid var(--tf-color-slate-200);border-radius:6px;background:var(--tf-color-slate-50)}.media-image img{width:100%;height:100%;object-fit:contain}.media-video{grid-column:1/-1;width:100%;max-height:480px;background:var(--tf-color-neutral-900);border-radius:6px}.document-file{display:grid;grid-template-columns:28px minmax(0,1fr) 20px;align-items:center;gap:10px;padding:12px;color:var(--tf-color-slate-700);text-decoration:none;border:1px solid var(--tf-color-slate-200);border-radius:6px;background:var(--tf-color-slate-50)}.document-file>i:first-child{font-size:var(--tf-type-scale-22);color:var(--tf-color-teal-700)}.document-file span{display:flex;min-width:0;flex-direction:column}.document-file strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.document-file small{margin-top:3px;color:var(--tf-color-slate-500)}
.shared-meta-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.shared-meta-fields--single{grid-template-columns:minmax(0,1fr)}.shared-meta-fields :deep(.el-form-item){min-width:0}.shared-meta-fields :deep(.el-select),.visibility-control{width:100%}.visibility-control{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.visibility-control :deep(.el-radio-button){min-width:0;width:100%}.visibility-control :deep(.el-radio-button__inner){width:100%}.visibility-option{display:inline-flex;min-width:0;align-items:center;justify-content:center;gap:6px}.visibility-option i{flex:none;font-size:var(--tf-type-scale-14)}.category-badge,.private-badge,.public-badge{display:inline-flex;flex:none;align-items:center;gap:5px;padding:3px 7px;border:1px solid;border-radius:4px;font-size:var(--tf-type-scale-12);font-weight:700;line-height:1.3}.category-badge{border-color:var(--tf-color-cyan-200);background:var(--tf-color-cyan-50);color:var(--tf-color-cyan-700)}.private-badge{border-color:var(--tf-color-rose-200);background:var(--tf-color-rose-50);color:var(--tf-color-rose-700)}.public-badge{border-color:var(--tf-color-green-200);background:var(--tf-color-green-50);color:var(--tf-color-green-700)}.detail-labels{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:7px}.category-create-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;margin-bottom:12px}.category-name{color:var(--tf-color-slate-700);font-weight:600}.category-manager-dialog :deep(.el-dialog__body){overflow-x:hidden}
.shared-feed{grid-template-columns:repeat(3,minmax(0,1fr));align-items:stretch}.shared-loading,.shared-feed>.shared-feed-status{grid-column:1/-1}.shared-post{grid-template-columns:3px minmax(0,1fr);gap:12px;min-width:0;min-height:188px;height:100%;padding:14px}.shared-post>.post-open-icon{display:none}.post-main{display:flex;min-width:0;height:100%;flex-direction:column}.post-heading{min-width:0;align-items:flex-start;flex-wrap:wrap}.post-labels{min-width:0;flex:1}.post-title{display:-webkit-box;min-width:0;overflow:hidden;text-overflow:ellipsis;-webkit-box-orient:vertical;-webkit-line-clamp:1;line-clamp:1}.post-actions{max-width:100%;flex-wrap:wrap;justify-content:flex-end;gap:5px}.post-actions :deep(.el-button i){margin-right:4px}.post-excerpt{display:-webkit-box;min-height:42px;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2}.post-attachment-summary{min-height:18px;margin-bottom:8px;overflow:hidden;white-space:nowrap}.post-attachment-summary span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.post-meta{margin-top:auto;min-width:0;flex-wrap:nowrap;overflow:hidden;white-space:nowrap}.post-meta strong,.post-meta>span:not(.author-avatar){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(max-width:1200px) and (min-width: 768px){.shared-feed{grid-template-columns:repeat(2,minmax(0,1fr))}}
.rich-editor-sizebar,.rich-editor-filebar{display:flex;align-items:center;justify-content:flex-start;padding:5px 8px;background:var(--tf-color-slate-50)}.rich-editor-sizebar{gap:6px;border-bottom:1px solid var(--tf-color-neutral-200);color:var(--tf-color-slate-500);font-size:var(--tf-type-scale-13)}.rich-editor-sizebar .font-size-input{width:68px}.rich-editor-sizebar :deep(.el-input__wrapper){padding-inline:6px}.rich-editor-sizebar :deep(.el-input__inner){text-align:center}.rich-editor-filebar{border-top:1px solid var(--tf-color-neutral-200)}.rich-editor-filebar i{margin-right:6px}
.detail-content :deep(img){display:block;max-width:100%;height:auto;margin:12px auto;border-radius:6px;cursor:zoom-in}.detail-content :deep(video){display:block;width:100%;max-height:560px;margin:12px 0;border-radius:6px;background:var(--tf-color-neutral-900)}.detail-content :deep(audio),.media-audio{display:block;width:min(100%,560px);margin:10px 0}.detail-content :deep(.inline-audio-player){display:flex;flex-direction:column;gap:8px;margin:12px 0;padding:12px;border:1px solid var(--tf-color-slate-200);border-radius:6px;background:var(--tf-color-slate-50)}.detail-content :deep(.inline-audio-player strong){color:var(--tf-color-slate-700);font-size:var(--tf-type-scale-13)}.detail-content :deep(.inline-audio-player audio){width:100%;margin:0}
.shared-detail{display:flex;width:100%;max-width:100%;min-width:0;flex-direction:column;gap:12px;overflow:hidden}.detail-heading{box-sizing:border-box;width:100%;max-width:100%;padding:16px 18px;border:1px solid var(--tf-color-blue-tailwind-200);border-radius:6px;background:var(--tf-color-blue-tailwind-50)}.detail-heading h2{text-align:center}.detail-author{flex-wrap:wrap}.detail-author div{display:flex;min-width:0;flex-direction:row;align-items:center;flex-wrap:wrap;gap:8px}.detail-author small{margin-top:0}.detail-content{box-sizing:border-box;width:100%;max-width:100%;min-width:0;padding:18px;border:1px solid var(--tf-color-border-blue-alt);border-radius:6px;background:var(--tf-color-slate-50);overflow-x:auto;-webkit-overflow-scrolling:touch}.detail-content :deep(table){width:100%!important;max-width:100%;margin:14px 0;border:1px solid var(--tf-color-slate-300);border-collapse:collapse;border-spacing:0;table-layout:auto;background:var(--color-bg-white);color:var(--tf-color-slate-700)}.detail-content :deep(th),.detail-content :deep(td){min-width:0;padding:9px 12px;border:1px solid var(--tf-color-slate-300);text-align:left;vertical-align:top;white-space:normal;word-break:break-word;overflow-wrap:anywhere}.detail-content :deep(th){background:var(--color-border-light);color:var(--tf-color-neutral-800);font-weight:700}.detail-content :deep(tbody tr:nth-child(even) td){background:var(--tf-color-slate-50)}.detail-content :deep(td p),.detail-content :deep(th p){margin:0}.detail-content :deep(caption){padding:8px;color:var(--tf-color-slate-600);font-weight:600;text-align:left}.detail-content :deep(img),.detail-content :deep(video),.detail-content :deep(audio),.detail-content :deep(pre),.detail-content :deep(iframe){box-sizing:border-box;max-width:100%}
@media(max-width: 767px){.shared-search{grid-template-columns:minmax(0,1fr) auto}.shared-post{grid-template-columns:3px minmax(0,1fr);gap:10px;padding:12px}.post-open-icon{display:none}.post-heading{align-items:center;gap:4px;flex-wrap:nowrap}.post-labels{align-items:center;flex:0 1 auto;flex-direction:row;flex-wrap:nowrap;gap:4px}.post-labels .pin-badge{display:none}.post-actions{flex:0 0 auto;flex-wrap:nowrap;justify-content:flex-end}.post-title{font-size:var(--tf-type-scale-15)}.post-excerpt{font-size:var(--tf-type-scale-13)}.category-create-row{grid-template-columns:minmax(0,1fr) auto}.detail-heading h2{font-size:var(--tf-type-scale-19)}.detail-attachments{grid-template-columns:1fr}.media-video{grid-column:auto}}
@media(max-width: 767px){.shared-feed{grid-template-columns:1fr}.shared-post{min-height:168px}.shared-detail{gap:8px}.detail-heading,.detail-content{padding:12px}.detail-content :deep(th),.detail-content :deep(td){min-width:88px;padding:8px 10px}}
@media(max-width: 767px){.post-title{display:block;width:100%;overflow:visible;text-overflow:clip;white-space:normal;word-break:break-word;overflow-wrap:anywhere;-webkit-box-orient:initial;-webkit-line-clamp:unset;line-clamp:unset}}
</style>
