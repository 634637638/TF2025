<template>
  <div class="git-management-view admin-page safe-area-top safe-area-bottom">
    <PermissionGate
      :can-view="canView"
      mode="denied"
      module-key="git-management"
      module-name="Git管理"
      permission-code="git-management:view"
    >
      <div class="git-page-content admin-page-content">
        <PageHeader title="Git 仓库管理">
          <template #actions>
            <div>
              <el-button
                v-if="canCreate"
                type="success"
                :loading="backingUpArchive"
                :disabled="loading || backingUpArchive"
                @click="handleCreateArchiveBackup"
              >
                <i class="fas fa-file-archive" />
                {{ backingUpArchive ? '备份中...' : '压缩备份' }}
              </el-button>
              <el-button
                v-if="shouldShowRestoreMain && canEdit"
                type="primary"
                :loading="restoringMain"
                :disabled="loading || restoringMain"
                @click="handleRestoreMain"
              >
                <i class="fas fa-house" />
                {{ restoringMain ? '恢复中...' : '恢复到 main' }}
              </el-button>
              <el-button
                class="tf-button--refresh"
                type="default"
                :disabled="loading"
                @click="fetchGitStatus"
              >
                <i class="fas fa-sync-alt" />
                刷新状态
              </el-button>
            </div>
          </template>
        </PageHeader>

        <SectionLoading
          v-if="initialLoading"
          text="正在读取仓库状态和提交记录..."
        />
        <div
          v-else
          class="content admin-page-content"
        >
          <div
            v-if="showStatsCards"
            class="stats-cards"
            role="region"
            aria-label="Git 仓库统计"
            tabindex="0"
          >
            <div
              v-if="canViewGitField('stats_current_branch')"
              class="stat-card stat-card--primary"
            >
              <div class="stat-icon">
                <i class="fas fa-code-branch" />
              </div>
              <div class="stat-content">
                <div class="stat-value">
                  {{ gitStatus?.branchDisplay || gitStatus?.branch || '-' }}
                </div>
                <div class="stat-label">
                  当前分支
                </div>
              </div>
            </div>
            <div
              v-if="canViewGitField('stats_changed_files')"
              class="stat-card stat-card--success"
            >
              <div
                class="stat-icon"
                :class="{ active: gitStatus?.hasChanges }"
              >
                <i class="fas fa-file-code" />
              </div>
              <div class="stat-content">
                <div class="stat-value">
                  {{ gitStatus?.changes?.length || 0 }}
                </div>
                <div class="stat-label">
                  更改文件
                </div>
              </div>
            </div>
            <div
              v-if="canViewGitField('stats_workspace_status')"
              class="stat-card stat-card--info"
            >
              <div class="stat-icon">
                <i class="fas fa-check-circle" />
              </div>
              <div class="stat-content">
                <div class="stat-value">
                  {{ gitStatus?.hasChanges ? '有更改' : '干净' }}
                </div>
                <div class="stat-label">
                  工作区状态
                </div>
              </div>
            </div>
            <div
              v-if="canViewGitField('stats_commit_count')"
              class="stat-card stat-card--warning"
            >
              <div class="stat-icon">
                <i class="fas fa-history" />
              </div>
              <div class="stat-content">
                <div class="stat-value">
                  {{ commitHistory.length }}
                </div>
                <div class="stat-label">
                  提交记录
                </div>
              </div>
            </div>
          </div>

          <div class="main-grid">
            <div class="left-section">
              <el-alert
                v-if="shouldShowRestoreMain"
                class="detached-alert"
                type="warning"
                :closable="false"
                :title="gitStatus?.detached ? '当前仓库处于分离 HEAD 状态' : `当前不在 main，而是在 ${gitStatus?.branchDisplay || gitStatus?.branch}`"
                :description="gitStatus?.detached
                  ? `当前不能直接提交到主线。点击“恢复到 main”后，系统会先保留当前代码，再尝试带回 main。旧的 main 不会直接覆盖你现在的代码。当前提交点：${gitStatus?.headCommit || '-'}`
                  : `你当前已经在备份分支上。点击“恢复到 main”后，系统会以当前分支代码为准带回 main，不会直接用旧 main 覆盖当前代码。`"
              />

              <div
                v-tf-loading="{ active: loading, text: '正在刷新仓库更改...' }"
                class="card changes-card"
              >
                <div class="card-header">
                  <h3>
                    <i class="fas fa-file-alt" />
                    更改的文件
                  </h3>
                  <el-tag
                    v-if="gitStatus?.hasChanges"
                    type="warning"
                    size="small"
                  >
                    {{ gitStatus.changes.length }} 个文件
                  </el-tag>
                  <el-tag
                    v-else
                    type="success"
                    size="small"
                  >
                    工作区干净
                  </el-tag>
                </div>
                <div class="card-body">
                  <div
                    v-if="gitStatus?.hasChanges"
                    class="changes-list"
                  >
                    <div
                      v-for="(change, index) in gitStatus.changes"
                      :key="index"
                      class="change-item"
                    >
                      <div class="change-status">
                        <el-tag
                          :type="getStatusType(change.status)"
                          size="small"
                        >
                          {{ getStatusText(change.status) }}
                        </el-tag>
                      </div>
                      <div class="change-file">
                        {{ change.file }}
                      </div>
                    </div>
                  </div>
                  <DataEmptyState
                    v-else
                    size="compact"
                    description="工作区干净，没有未提交的更改"
                  />
                </div>
              </div>

              <div
                v-tf-loading="{ active: loadingHistory, text: '正在刷新提交历史...' }"
                class="card history-card"
              >
                <div class="card-header">
                  <h3>
                    <i class="fas fa-history" />
                    提交历史
                  </h3>
                  <el-button
                    aria-label="刷新提交历史"
                    :disabled="loadingHistory"
                    @click="fetchCommitHistory"
                  >
                    <i class="fas fa-sync-alt" />
                  </el-button>
                </div>
                <div class="card-body">
                  <div
                    v-if="commitHistory.length > 0"
                    v-table-double-tap="commitDetailTapOptions"
                    class="commit-list"
                  >
                    <div
                      v-for="commit in commitHistory"
                      :key="commit.hash"
                      class="commit-item"
                      data-mobile-record
                      @dblclick="commitDetailDoubleClick(commit, null, $event)"
                    >
                      <div class="commit-icon">
                        <i class="fas fa-code-commit" />
                      </div>
                      <div class="commit-content">
                        <div class="commit-message">
                          {{ getCommitTitle(commit.message) }}
                        </div>
                        <div
                          v-if="hasCommitDetails(commit.message)"
                          class="commit-details"
                        >
                          <div
                            v-if="getCommitDetails(commit.message)"
                            class="detail-section"
                          >
                            <span class="detail-label">修改内容:</span>
                            <span class="detail-content">{{ getCommitDetails(commit.message) }}</span>
                          </div>
                          <div
                            v-if="getCommitOptimizations(commit.message)"
                            class="detail-section optimizations"
                          >
                            <span class="detail-label">优化内容:</span>
                            <span class="detail-content">{{ getCommitOptimizations(commit.message) }}</span>
                          </div>
                        </div>
                        <div class="commit-meta">
                          <span class="commit-hash">
                            <i class="fas fa-fingerprint" />
                            {{ commit.hash.substring(0, 8) }}
                          </span>
                          <span class="commit-author">
                            <i class="fas fa-user" />
                            {{ commit.author }}
                          </span>
                          <span class="commit-date">
                            <i class="fas fa-clock" />
                            {{ commit.date }}
                          </span>
                        </div>
                        <div
                          v-if="!isMobile"
                          class="commit-actions"
                        >
                          <el-button
                            v-if="canEdit"
                            type="primary"
                            @click="handleCheckoutCommit(commit.hash, 'view')"
                          >
                            <i class="fas fa-eye" />
                            查看
                          </el-button>
                          <el-button
                            v-if="canEdit"
                            type="warning"
                            @click="handleCheckoutCommit(commit.hash, 'reset')"
                          >
                            <i class="fas fa-undo" />
                            重置
                          </el-button>
                          <el-button
                            v-if="canDeleteCommit(commit)"
                            type="danger"
                            @click="handleDeleteCommit(commit.hash, commit.message)"
                          >
                            <i class="fas fa-trash" />
                            隐藏
                          </el-button>
                        </div>
                      </div>
                    </div>
                  </div>
                  <DataEmptyState
                    v-else
                    size="compact"
                    description="暂无提交记录"
                  />
                </div>
              </div>
            </div>

            <div class="right-section">
              <div class="card commit-card">
                <div class="card-header">
                  <h3>
                    <i class="fas fa-upload" />
                    一键提交
                  </h3>
                </div>
                <div class="card-body">
                  <form
                    class="commit-form tf-form-layout"
                    @submit.prevent="handleCommit"
                  >
                    <div class="form-group">
                      <label>
                        <i class="fas fa-comment-alt" />
                        提交信息
                      </label>
                      <el-input
                        v-model="commitForm.message"
                        class="tf-textarea"
                        type="textarea"
                        :rows="2"
                        placeholder="简要描述本次更改..."
                      />
                    </div>
                    <div class="form-group">
                      <label>
                        <i class="fas fa-edit" />
                        详细说明（修改了什么）
                      </label>
                      <el-input
                        v-model="commitForm.details"
                        class="tf-textarea"
                        type="textarea"
                        :rows="2"
                        placeholder="详细描述本次修改的内容..."
                      />
                    </div>
                    <div class="form-group">
                      <label>
                        <i class="fas fa-rocket" />
                        优化内容（优化了什么）
                      </label>
                      <div class="optimization-tags">
                        <el-tag
                          v-for="opt in commonOptimizations"
                          :key="opt.key"
                          :type="isOptimizationSelected(opt.label) ? 'primary' : 'info'"
                          class="optimization-tag"
                          clickable
                          @click="toggleOptimization(opt.label)"
                        >
                          {{ opt.label }}
                        </el-tag>
                      </div>
                      <el-input
                        v-model="commitForm.optimizations"
                        class="tf-textarea"
                        type="textarea"
                        :rows="2"
                        placeholder="描述本次优化的内容，或点击上方标签快速添加..."
                      />
                    </div>
                    <div class="form-group checkbox-group">
                      <label class="checkbox-label">
                        <input
                          v-model="commitForm.autoPush"
                          type="checkbox"
                        >
                        <span>自动推送到远程仓库</span>
                      </label>
                    </div>
                    <el-button
                      native-type="submit"
                      type="primary"
                      :loading="committing"
                      :disabled="!canEdit || committing || shouldShowRestoreMain || (!gitStatus?.hasChanges && !canPushExistingCommits)"
                    >
                      <i class="fas fa-upload" />
                      {{ commitButtonText }}
                    </el-button>
                  </form>
                </div>
              </div>

              <div class="card actions-card">
                <div class="card-header">
                  <h3>
                    <i class="fas fa-bolt" />
                    快速操作
                  </h3>
                </div>
                <div class="card-body">
                  <div class="git-quick-actions">
                    <el-button
                      type="success"
                      :loading="pulling"
                      :disabled="!canEdit || pulling || shouldShowRestoreMain"
                      @click="handlePull"
                    >
                      <i class="fas fa-download" />
                      {{ pulling ? '拉取中...' : '拉取远程更新' }}
                    </el-button>
                    <el-button
                      type="warning"
                      :loading="pushing"
                      :disabled="!canEdit || pushing || shouldShowRestoreMain"
                      @click="handlePush"
                    >
                      <i class="fas fa-cloud-upload-alt" />
                      {{ pushing ? '推送中...' : '推送到远程' }}
                    </el-button>
                    <el-button
                      type="danger"
                      :loading="discarding"
                      :disabled="!canEdit || discarding || !gitStatus?.hasChanges"
                      @click="handleDiscard"
                    >
                      <i class="fas fa-trash-alt" />
                      {{ discarding ? '丢弃中...' : '丢弃更改' }}
                    </el-button>
                  </div>
                </div>
              </div>

              <div class="card recent-commits-card">
                <div class="card-header">
                  <h3>
                    <i class="fas fa-clock" />
                    最近提交
                  </h3>
                </div>
                <div class="card-body">
                  <div
                    v-if="gitStatus?.recentCommits"
                    class="recent-list"
                  >
                    <div
                      v-for="(commit, index) in gitStatus.recentCommits.slice(0, 5)"
                      :key="index"
                      class="recent-item"
                    >
                      <div class="recent-message">
                        {{ commit.split(' ')[0] }}
                      </div>
                      <div class="recent-time">
                        {{ commit.split(' ').slice(1).join(' ') }}
                      </div>
                    </div>
                  </div>
                  <DataEmptyState
                    v-else
                    size="compact"
                    description="暂无最近提交"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <RecordDetailDialog
        v-model="commitDetailVisible"
        title="提交记录详情"
        :fields="commitDetailFields"
        :record="commitDetailRow"
        :has-actions="canEdit || (commitDetailRow && canDeleteCommit(commitDetailRow))"
      >
        <template #actions="{ row }">
          <el-button
            v-if="canEdit"
            v-permission="'git-management:edit'"
            type="primary"
            :disabled="checkingOut"
            @click.stop="commitRunAction(record => handleCheckoutCommit(record.hash, 'view'))"
          >
            查看版本
          </el-button>
          <el-button
            v-if="canEdit"
            v-permission="'git-management:edit'"
            type="warning"
            :disabled="checkingOut"
            @click.stop="commitRunAction(record => handleCheckoutCommit(record.hash, 'reset'))"
          >
            重置
          </el-button>
          <el-button
            v-if="canDeleteCommit(row)"
            v-permission="'git-management:delete'"
            type="danger"
            @click.stop="commitRunAction(record => handleDeleteCommit(record.hash, record.message))"
          >
            隐藏
          </el-button>
        </template>
      </RecordDetailDialog>
    </PermissionGate>
  </div>
</template>

<script setup>
import { confirmAction, alertAction } from '@/utils/message-box'
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useMobile } from '@/composables/mobile'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'

import { unifiedApi } from '@/utils/unified-api'
import { PageHeader, PermissionGate } from '@/components/base'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { fieldPermissions } from '@/composables/useFieldPermissions'
import { useLoadingState } from '@/composables'
import SectionLoading from '@/components/SectionLoading.vue'
import logger from '@/utils/logger'
import { useNotification } from '@/composables/useNotification'
const globalNotifications = useNotification()


const {
  canView,
  canCreate,
  canEdit,
  canDelete,
  handleNoPermission
} = usePagePermissions('git-management')

const gitFieldMap = {
  stats_current_branch: 'stats.current_branch',
  stats_changed_files: 'stats.changed_files',
  stats_workspace_status: 'stats.workspace_status',
  stats_commit_count: 'stats.commit_count',
  actions: 'system_info.operations'
}

const getGitFieldKey = (fieldName) => gitFieldMap[fieldName] || fieldName
const canViewGitField = (fieldName) => {
  return fieldPermissions.isFieldVisible('system_gitmanagement', getGitFieldKey(fieldName))
}

const showStatsCards = computed(() => (
  canViewGitField('stats_current_branch') ||
  canViewGitField('stats_changed_files') ||
  canViewGitField('stats_workspace_status') ||
  canViewGitField('stats_commit_count')
))

const ensureGitViewPermission = () => {
  if (canView.value) {
    return true
  }
  handleNoPermission('view')
  return false
}

const ensureGitPermission = (action) => {
  const permissionMap = {
    create: canCreate,
    edit: canEdit,
    delete: canDelete
  }

  const permissionRef = permissionMap[action]
  if (permissionRef?.value) {
    return true
  }

  handleNoPermission(action)
  return false
}

const { loading } = useLoadingState()
const loadingHistory = ref(false)
const hasInitializedPageData = ref(false)
const initialLoading = ref(canView.value)
const backingUpArchive = ref(false)
const restoringMain = ref(false)
const committing = ref(false)
const pushing = ref(false)
const pulling = ref(false)
const discarding = ref(false)
const checkingOut = ref(false)

const gitStatus = ref(null)
const commitHistory = ref([])

const commitForm = reactive({
  message: '更新代码',
  details: '',
  optimizations: '',
  autoPush: true
})

const commonOptimizations = [
  { key: 'performance', label: '优化性能' },
  { key: 'ui', label: '改进用户界面' },
  { key: 'ux', label: '提升用户体验' },
  { key: 'code', label: '代码重构' },
  { key: 'security', label: '增强安全性' },
  { key: 'speed', label: '提升加载速度' },
  { key: 'responsive', label: '优化移动端适配' },
  { key: 'database', label: '优化数据库查询' },
  { key: 'api', label: '优化 API 接口' },
  { key: 'error', label: '修复错误和 Bug' }
]

const shouldShowRestoreMain = computed(() => {
  const status = gitStatus.value
  if (!status) {
    return false
  }
  if (status.detached) {
    return true
  }
  const currentBranch = status.branch || ''
  return !!currentBranch && currentBranch !== 'main'
})

const canPushExistingCommits = computed(() => {
  return !gitStatus.value?.hasChanges && Number(gitStatus.value?.aheadCount || 0) > 0
})

const commitButtonText = computed(() => {
  if (committing.value) {
    return canPushExistingCommits.value ? '推送中...' : '提交中...'
  }

  if (canPushExistingCommits.value) {
    return '仅推送未同步提交'
  }

  return '提交' + (commitForm.autoPush ? '并推送' : '')
})

const getStatusType = (status) => {
  const statusMap = {
    M: 'warning',
    A: 'success',
    D: 'danger',
    R: 'info',
    '??': 'info'
  }
  return statusMap[status] || 'info'
}

const getStatusText = (status) => {
  const statusMap = {
    M: '修改',
    A: '新增',
    D: '删除',
    R: '重命名',
    '??': '未跟踪'
  }
  return statusMap[status] || status
}

const toggleOptimization = (label) => {
  const currentOpts = commitForm.optimizations
  const optsArray = currentOpts ? currentOpts.split('、') : []

  if (optsArray.includes(label)) {
    commitForm.optimizations = optsArray.filter((opt) => opt !== label).join('、')
    return
  }

  commitForm.optimizations = [...optsArray, label].filter(Boolean).join('、')
}

const isOptimizationSelected = (label) => {
  if (!commitForm.optimizations) return false
  return commitForm.optimizations.includes(label)
}

const canDeleteCommit = (commit) => {
  if (!canDelete.value) {
    return false
  }

  if (commitHistory.value.length > 0 && commit.hash === commitHistory.value[0].hash) {
    return false
  }
  return true
}

const getCommitTitle = (message) => {
  if (!message) return ''
  return message.split('\n')[0].trim()
}

const hasCommitDetails = (message) => {
  if (!message) return false
  return message.includes('修改内容:') || message.includes('优化内容:')
}

const getCommitDetails = (message) => {
  if (!message) return ''
  const detailsMatch = message.match(/修改内容:\n([\s\S]*?)(?=\n\n优化内容:|$)/)
  return detailsMatch?.[1]?.trim() || ''
}

const getCommitOptimizations = (message) => {
  if (!message) return ''
  const optsMatch = message.match(/优化内容:\n([\s\S]*?)(?=\n\n🤖|$)/)
  return optsMatch?.[1]?.trim() || ''
}

const formatSyncStatusText = (syncStatus) => {
  if (!syncStatus) {
    return ''
  }

  if (syncStatus.hasUpstream === false) {
    return '当前分支还没有关联远端分支'
  }

  const ahead = Number(syncStatus.ahead ?? syncStatus.aheadCount ?? 0)
  const behind = Number(syncStatus.behind ?? syncStatus.behindCount ?? 0)

  if (ahead === 0 && behind === 0) {
    return '当前本地与远端已同步'
  }

  const parts = []
  if (ahead > 0) {
    parts.push(`本地领先远端 ${ahead} 个提交`)
  }
  if (behind > 0) {
    parts.push(`远端领先本地 ${behind} 个提交`)
  }

  return parts.join('，')
}

const getApiErrorMessage = (error, fallback) => {
  const responseData = error?.response?.data
  const syncStatusText = formatSyncStatusText(
    responseData?.details?.syncStatus || responseData?.syncStatus || responseData?.data?.syncStatus
  )

  if (responseData?.hint) {
    return [responseData.error || fallback, syncStatusText, responseData.hint].filter(Boolean).join('\n')
  }
  if (responseData?.error) {
    return [responseData.error, syncStatusText].filter(Boolean).join('\n')
  }
  return [fallback, syncStatusText].filter(Boolean).join('\n')
}

const fetchGitStatus = async () => {
  if (!canView.value) {
    gitStatus.value = null
    return
  }

  loading.value = true
  try {
    const response = await unifiedApi.get('/git/status')
    if (response.success) {
      gitStatus.value = response.data
    } else {
      globalNotifications.error(response.error || '获取 Git 状态失败')
    }
  } catch (error) {
    logger.error('获取 Git 状态失败:', error)
    globalNotifications.error(getApiErrorMessage(error, '获取 Git 状态失败'))
  } finally {
    loading.value = false
  }
}

const fetchCommitHistory = async () => {
  if (!canView.value) {
    commitHistory.value = []
    return
  }

  loadingHistory.value = true
  try {
    const response = await unifiedApi.get('/git/log?limit=20')
    if (response.success) {
      commitHistory.value = response.data.commits
    } else {
      globalNotifications.error(response.error || '获取提交历史失败')
    }
  } catch (error) {
    logger.error('获取提交历史失败:', error)
    globalNotifications.error(getApiErrorMessage(error, '获取提交历史失败'))
  } finally {
    loadingHistory.value = false
  }
}

const handleCommit = async () => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('edit')) {
    return
  }

  if (!gitStatus.value?.hasChanges && canPushExistingCommits.value) {
    await handlePush()
    return
  }

  if (!commitForm.message.trim()) {
    globalNotifications.warning('请输入提交信息')
    return
  }

  committing.value = true
  try {
    let fullMessage = commitForm.message.trim()
    if (commitForm.details.trim()) {
      fullMessage += '\n\n修改内容:\n' + commitForm.details.trim()
    }
    if (commitForm.optimizations.trim()) {
      fullMessage += '\n\n优化内容:\n' + commitForm.optimizations.trim()
    }

    const response = await unifiedApi.post('/git/commit', {
      message: fullMessage,
      autoPush: commitForm.autoPush
    })

    if (response.success) {
      const syncStatusText = formatSyncStatusText(response.data?.syncStatus)
      const pushHint = response.data?.hint || ''
      if (commitForm.autoPush && response.data?.pushed === false) {
        globalNotifications.warning(
          [response.data.message || response.data.error || '提交成功，但推送失败', syncStatusText, pushHint]
            .filter(Boolean)
            .join('；')
        )
      } else {
        globalNotifications.success(
          [response.data.message || '提交成功', commitForm.autoPush ? syncStatusText : '']
            .filter(Boolean)
            .join('；')
        )
      }
      commitForm.message = '更新代码'
      commitForm.details = ''
      commitForm.optimizations = ''
      await fetchGitStatus()
      await fetchCommitHistory()
    } else {
      globalNotifications.error(response.error || '提交失败')
    }
  } catch (error) {
    logger.error('提交失败:', error)
    globalNotifications.error(getApiErrorMessage(error, '提交失败'))
  } finally {
    committing.value = false
  }
}

const handlePush = async () => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('edit')) {
    return
  }

  pushing.value = true
  try {
    const response = await unifiedApi.post('/git/push')
    if (response.success) {
      const syncStatusText = formatSyncStatusText(response.data?.syncStatus)
      globalNotifications.success(
        [response.data?.message || '推送成功', syncStatusText]
          .filter(Boolean)
          .join('；')
      )
      await fetchGitStatus()
      await fetchCommitHistory()
    } else {
      globalNotifications.error(response.error || '推送失败')
    }
  } catch (error) {
    logger.error('推送失败:', error)
    globalNotifications.error(getApiErrorMessage(error, '推送失败'))
  } finally {
    pushing.value = false
  }
}

const handlePull = async () => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('edit')) {
    return
  }

  pulling.value = true
  try {
    const response = await unifiedApi.post('/git/pull')
    if (response.success) {
      globalNotifications.success('拉取成功')
      await fetchGitStatus()
    } else {
      globalNotifications.error(response.error || '拉取失败')
    }
  } catch (error) {
    logger.error('拉取失败:', error)
    globalNotifications.error(getApiErrorMessage(error, '拉取失败'))
  } finally {
    pulling.value = false
  }
}

const handleDiscard = async () => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('edit')) {
    return
  }

  try {
    await confirmAction(
      '此操作将丢弃所有未提交的更改，包括添加、修改和删除的文件，是否继续？',
      '警告',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )

    discarding.value = true
    const response = await unifiedApi.post('/git/discard')
    if (response.success) {
      globalNotifications.success('已丢弃所有未提交的更改')
      await fetchGitStatus()
    } else {
      globalNotifications.error(response.error || '丢弃更改失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      logger.error('丢弃更改失败:', error)
      globalNotifications.error(getApiErrorMessage(error, '丢弃更改失败'))
    }
  } finally {
    discarding.value = false
  }
}

const handleCheckoutCommit = async (commitHash, mode) => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('edit')) {
    return
  }

  try {
    const warningText = mode === 'reset'
      ? '重置操作将永久丢弃所有未提交的更改，此操作不可逆！是否继续？'
      : '将创建临时分支查看此版本，您可以随时切换回来。是否继续？'

    await confirmAction(
      `${warningText}\n\n版本: ${commitHash.substring(0, 8)}`,
      mode === 'reset' ? '危险操作警告' : '确认切换',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: mode === 'reset' ? 'error' : 'warning'
      }
    )

    checkingOut.value = true
    const response = await unifiedApi.post('/git/checkout', { commit: commitHash, mode })
    if (response.success) {
      globalNotifications.success(response.data.message || '切换成功')
      await fetchGitStatus()
      await fetchCommitHistory()
    } else {
      globalNotifications.error(response.error || '切换版本失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      logger.error('切换版本失败:', error)
      globalNotifications.error(getApiErrorMessage(error, '切换版本失败'))
    }
  } finally {
    checkingOut.value = false
  }
}

const handleDeleteCommit = async (commitHash, commitMessage) => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('delete')) {
    return
  }

  try {
    await confirmAction(
      `确定要从历史列表隐藏这条记录吗？\n\n版本: ${commitHash.substring(0, 8)}\n${getCommitTitle(commitMessage)}\n\n此操作不会删除当前实际文件，也不会修改工作区代码。`,
      '隐藏历史记录',
      {
        confirmButtonText: '仅隐藏记录',
        cancelButtonText: '取消',
        type: 'warning',
        center: true
      }
    )

    const response = await unifiedApi.post('/git/delete-commit', { hash: commitHash })
    if (response.success) {
      globalNotifications.success(response.data.message || '历史记录已隐藏')
      await fetchCommitHistory()
      await fetchGitStatus()
    } else {
      globalNotifications.error(response.error || '隐藏历史记录失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      logger.error('隐藏历史记录失败:', error)
      globalNotifications.error(getApiErrorMessage(error, '隐藏历史记录失败'))
    }
  }
}

const handleCreateArchiveBackup = async () => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('create')) {
    return
  }

  try {
    await confirmAction(
      '系统会把当前项目的核心文件打成一个本地压缩包，保存在项目根目录下的“本地备份”文件夹内。默认包含前端、后端和必要的工程配置，不包含上传文件和运行数据。是否继续？',
      '创建本地压缩备份',
      {
        confirmButtonText: '继续',
        cancelButtonText: '取消',
        type: 'info',
        center: true
      }
    )

    backingUpArchive.value = true
    const response = await unifiedApi.post('/git/backup/archive', {})

    if (response.success) {
      const backup = response.data?.backup
      alertAction(
        [
          response.data?.message || '本地压缩备份创建成功',
          backup?.fileName ? `文件名：${backup.fileName}` : '',
          backup?.filePath ? `保存位置：${backup.filePath}` : '',
          backup?.fileSize ? `文件大小：${backup.fileSize}` : '',
          Array.isArray(backup?.includedItems) ? `打包内容：${backup.includedItems.join('、')}` : '',
          typeof backup?.hasChanges === 'boolean' ? `包含当前未提交改动：${backup.hasChanges ? '是' : '否'}` : ''
        ].filter(Boolean).join('\n'),
        '备份完成',
        {
          confirmButtonText: '知道了'
        }
      )
      await fetchGitStatus()
      await fetchCommitHistory()
    } else {
      globalNotifications.error(response.error || '创建本地压缩备份失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      logger.error('创建本地压缩备份失败:', error)
      globalNotifications.error(getApiErrorMessage(error, '创建本地压缩备份失败'))
    }
  } finally {
    backingUpArchive.value = false
  }
}

const handleRestoreMain = async () => {
  if (!ensureGitViewPermission()) {
    return
  }

  if (!ensureGitPermission('edit')) {
    return
  }

  try {
    await confirmAction(
      '系统会先保留你当前这份代码，再尝试恢复到 main。若可以自动合并，就会把当前分支的最新代码带回主线，不会直接被旧的 main 覆盖。是否继续？',
      '恢复到 main',
      {
        confirmButtonText: '继续',
        cancelButtonText: '取消',
        type: 'warning',
        center: true
      }
    )

    restoringMain.value = true
    const response = await unifiedApi.post('/git/restore-main')
    if (response.success) {
      globalNotifications.success(response.data.message || '已恢复到 main')
      await fetchGitStatus()
      await fetchCommitHistory()
    } else {
      globalNotifications.error(response.error || '恢复到 main 失败')
    }
  } catch (error) {
    if (error !== 'cancel') {
      logger.error('恢复到 main 失败:', error)
      globalNotifications.error(getApiErrorMessage(error, '恢复到 main 失败'))
    }
  } finally {
    restoringMain.value = false
  }
}

const initializePageData = async () => {
  if (!canView.value || hasInitializedPageData.value) {
    return
  }

  hasInitializedPageData.value = true
  initialLoading.value = true
  try {
    await fieldPermissions.init()
    await Promise.all([fetchGitStatus(), fetchCommitHistory()])
  } finally {
    initialLoading.value = false
  }
}

onMounted(async () => {
  await initializePageData()
})

watch(canView, async (value) => {
  if (value) {
    await initializePageData()
  } else {
    hasInitializedPageData.value = false
    initialLoading.value = false
    gitStatus.value = null
    commitHistory.value = []
  }
}, { immediate: true })

const { isMobile } = useMobile()
const { detailRow: commitDetailRow, detailVisible: commitDetailVisible, doubleTapOptions: commitDetailTapOptions,
  handleRowDoubleClick: commitDetailDoubleClick, runDetailAction: commitRunAction } = useMobileTableDetail({
  enabled: () => isMobile.value && canView.value, rows: commitHistory, getKey: row => row.hash,
  rowSelector: '[data-mobile-record]'
})
const commitDetailFields = computed(() => {
  const row = commitDetailRow.value
  return row ? [
    { key: 'hash', label: '提交标识', value: row.hash, visible: canView.value, wide: true },
    { key: 'author', label: '作者', value: row.author, visible: canView.value },
    { key: 'date', label: '提交时间', value: row.date, visible: canView.value },
    { key: 'message', label: '提交说明', value: row.message, visible: canView.value, wide: true }
  ] : []
})
</script>

<style lang="scss" scoped>
.git-management-view {
  min-height: 100vh;
  background: linear-gradient(135deg, var(--tf-color-surface) 0%, var(--tf-color-border-gradient) 100%);
}

.stat-value {
  font-size: var(--tf-type-scale-24);
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: 4px;
}

.stat-label {
  font-size: var(--tf-type-scale-14);
  color: var(--color-info);
}

.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 380px;
  gap: var(--admin-panel-gap);
}

.left-section,
.right-section {
  display: flex;
  flex-direction: column;
  gap: var(--admin-panel-gap);
  min-width: 0;
}

.detached-alert {
  white-space: pre-line;
}

.card {
  background: white;
  border-radius: 12px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.card-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--tf-color-gray-200);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.card-header h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: var(--tf-type-scale-16);
  font-weight: 600;
  color: var(--color-text-primary);
}

.card-header h3 i {
  color: var(--color-primary);
}

.card-body {
  padding: 20px;
}

.changes-list .change-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--tf-color-surface-soft);
}

.changes-list .change-item:last-child {
  border-bottom: none;
}

.change-file {
  flex: 1;
  font-size: var(--tf-type-scale-14);
  color: var(--color-text-regular);
  font-family: 'Courier New', monospace;
  word-break: break-all;
}

.commit-item {
  display: flex;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid var(--tf-color-surface-soft);
}

.commit-item:last-child {
  border-bottom: none;
}

.commit-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: linear-gradient(135deg, var(--tf-color-indigo-brand) 0%, var(--tf-color-purple-brand) 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: var(--tf-type-scale-16);
  flex-shrink: 0;
}

.commit-content {
  flex: 1;
}

.commit-message {
  font-size: var(--tf-type-scale-14);
  color: var(--color-text-primary);
  margin-bottom: 6px;
  font-weight: 500;
}

.commit-details {
  margin: 8px 0;
  padding: 8px 12px;
  background: var(--tf-color-surface);
  border-radius: 6px;
  font-size: var(--tf-type-scale-12);
}

.detail-section {
  margin-bottom: 6px;
}

.detail-section:last-child {
  margin-bottom: 0;
}

.detail-label {
  font-weight: 600;
  color: var(--color-primary);
  margin-right: 4px;
}

.detail-section.optimizations .detail-label {
  color: var(--color-success);
}

.detail-content {
  color: var(--color-text-regular);
}

.commit-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-size: var(--tf-type-scale-12);
  color: var(--color-info);
}

.commit-meta span {
  display: flex;
  align-items: center;
  gap: 4px;
}

.commit-actions {
  margin-top: 8px;
  display: flex;
  gap: 8px;
}

.optimization-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.optimization-tag {
  cursor: pointer;
  user-select: none;
}

.recent-item {
  padding: 10px 0;
  border-bottom: 1px solid var(--tf-color-surface-soft);
}

.recent-item:last-child {
  border-bottom: none;
}

.recent-message {
  font-size: var(--tf-type-scale-14);
  color: var(--color-text-primary);
  margin-bottom: 4px;
  font-weight: 500;
}

.recent-time {
  font-size: var(--tf-type-scale-12);
  color: var(--color-info);
}

.commit-form .form-group {
  margin-bottom: 16px;
}

.commit-form label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  font-size: var(--tf-type-scale-14);
  color: var(--color-text-regular);
  font-weight: 500;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
}

.git-quick-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.git-quick-actions .el-button {
  width: 100%;
  margin-left: 0;
}

.commit-form .el-button {
  width: 100%;
}

@media (max-width: 1024px) {
  .main-grid {
    grid-template-columns: 1fr;
  }

  .page-header .header-content {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }

}
</style>
