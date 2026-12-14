<template>
  <div class="reminder-view admin-page">
    <PermissionGate
      :can-view="canView || canManage"
      mode="denied"
      module-key="reminders"
      module-name="待办提醒"
      permission-code="reminders:view"
    >
      <PageHeader
        icon="fas fa-bell"
        title="待办提醒"
      >
        <template #actions>
          <el-button
            v-if="canManage"
            type="warning"
            plain
            @click="openTypeManager"
          >
            <i class="fas fa-tags" /><span>事项类型</span>
          </el-button>
          <el-button
            v-if="canCreate"
            type="primary"
            @click="openCreateDialog"
          >
            <i class="fas fa-plus" /><span>新建待办</span>
          </el-button>
          <el-button
            class="tf-button--refresh"
            type="info"
            plain
            :disabled="loading"
            @click="loadReminders"
          >
            <i class="fas fa-sync-alt" /><span>刷新</span>
          </el-button>
        </template>
      </PageHeader>

      <div class="admin-page-content">
        <div
          v-if="showStats"
          class="stats-cards"
          role="region"
          aria-label="待办提醒统计"
          tabindex="0"
        >
          <div
            v-if="canViewReminderField('stats_total')"
            class="stat-card stat-card--primary"
          >
            <div class="stat-icon">
              <i class="fas fa-list-check" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ reminderSummary.total }}
              </div><div class="stat-label">
                待办总数
              </div>
            </div>
          </div>
          <div
            v-if="canViewReminderField('stats_active_count')"
            class="stat-card stat-card--success"
          >
            <div class="stat-icon">
              <i class="fas fa-bell" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ activeCount }}
              </div><div class="stat-label">
                启用中
              </div>
            </div>
          </div>
          <div
            v-if="canViewReminderField('stats_completed_count')"
            class="stat-card stat-card--info"
          >
            <div class="stat-icon">
              <i class="fas fa-circle-check" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ completedCount }}
              </div><div class="stat-label">
                累计完成
              </div>
            </div>
          </div>
          <div
            v-if="canViewReminderField('stats_ignored_count')"
            class="stat-card stat-card--danger"
          >
            <div class="stat-icon">
              <i class="fas fa-eye-slash" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ ignoredCount }}
              </div><div class="stat-label">
                累计忽略
              </div>
            </div>
          </div>
        </div>

        <UnifiedSearchPanel
          v-if="showSearch"
          v-model:expanded="searchExpanded"
          :loading="loading"
          :show-loading="false"
          @search="handleSearch"
          @reset="resetSearch"
        >
          <template #primary>
            <el-input
              v-if="canViewReminderField('title') || canViewReminderField('content')"
              v-model="filters.keyword"
              clearable
              placeholder="搜索标题或内容"
            >
              <template #prefix>
                <i class="fas fa-search" />
              </template>
            </el-input>
          </template>
          <div
            v-if="canViewReminderField('type_name')"
            class="form-group filter-item"
          >
            <el-select
              v-model="filters.type_id"
              clearable
              placeholder="事项类型"
              @change="handleSearch"
            >
              <el-option
                v-for="item in activeTypes"
                :key="item.id"
                :label="item.name || ''"
                :value="item.id"
              />
            </el-select>
          </div>
          <div
            v-if="canViewReminderField('status')"
            class="form-group filter-item"
          >
            <el-select
              v-model="filters.status"
              clearable
              placeholder="状态"
              @change="handleSearch"
            >
              <el-option
                label="启用中"
                value="active"
              />
              <el-option
                label="已暂停"
                value="paused"
              />
            </el-select>
          </div>
        </UnifiedSearchPanel>

        <div class="table-section admin-panel admin-table-panel">
          <div class="section-title">
            <i class="fas fa-list" />
            待办列表
            <span class="record-count">共 {{ pagination.total }} 条</span>
          </div>
          <div class="table-responsive">
            <el-table
              v-table-double-tap="mobileDetailTapOptions"
              v-tf-loading="{ active: loading, text: '正在刷新待办列表...' }"
              :data="reminders"
              border
              stripe
              class="data-table devices-table reminder-table"
              table-layout="fixed"
              :fit="true"
              row-key="id"
              @row-dblclick="mobileDetailDoubleClick"
            >
              <template #empty>
                <TableLoadingRow
                  v-if="loading"
                  mode="block"
                  text="加载待办中..."
                />
                <DataEmptyState
                  v-else
                  description="暂无待办事项"
                />
              </template>
              <el-table-column
                v-if="canViewReminderField('sequence')"
                label="序号"
                :width="$getNumberColumnWidth((reminders || []).map((_row, $index) => (pagination.page - 1) * pagination.page_size + $index + 1), 64)"
                align="center"
              >
                <template #default="{ $index }">
                  <span class="table-number-badge">{{ (pagination.page - 1) * pagination.page_size + $index + 1 }}</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('title')"
                label="事项"
                :min-width="reminderTitleColumnWidth"
                class-name="complete-text-column"
              >
                <template #default="{ row }">
                  <el-button
                    v-if="!isMobile"
                    class="table-inline-action table-action--view"
                    native-type="button"
                    @click="openDetail(row)"
                  >
                    {{ row.title }}
                  </el-button>
                  <span v-else>{{ row.title }}</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('type_name')"
                label="类型"
                min-width="110"
                align="center"
              >
                <template #default="{ row }">
                  <span
                    class="type-badge"
                    :style="typeBadgeStyle(row)"
                  >{{ row.type_name || '未分类' }}</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('repeat_type')"
                label="重复规则"
                min-width="150"
                align="center"
                class-name="complete-text-column"
              >
                <template #default="{ row }">
                  {{ repeatLabel(row) }}
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('next_occurrence_at') || canViewReminderField('start_at')"
                label="下次执行"
                min-width="170"
                align="center"
              >
                <template #default="{ row }">
                  {{ formatDate(canViewReminderField('next_occurrence_at') ? row.next_occurrence_at : row.start_at) }}
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('remind_before_days')"
                label="提前提醒"
                min-width="100"
                align="center"
              >
                <template #default="{ row }">
                  {{ row.remind_before_days }} 天
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('target_mode') || canViewReminderField('target_count')"
                label="接收人"
                min-width="100"
                align="center"
              >
                <template #default="{ row }">
                  {{ canViewReminderField('target_mode') && row.target_mode === 'all' ? '全体员工' : canViewReminderField('target_count') ? `${row.target_count || 0} 人` : '指定员工' }}
                </template>
              </el-table-column>
              <el-table-column
                v-if="showExecutionSummary"
                label="执行情况"
                min-width="140"
                align="center"
              >
                <template #default="{ row }">
                  <span class="execution-summary"><template v-if="canViewReminderField('completed_count')">完成 {{ row.completed_count || 0 }}</template><template v-if="canViewReminderField('completed_count') && canViewReminderField('ignored_count')"> / </template><template v-if="canViewReminderField('ignored_count')">忽略 {{ row.ignored_count || 0 }}</template></span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('status')"
                label="状态"
                min-width="86"
                align="center"
              >
                <template #default="{ row }">
                  <span :class="['status-badge', row.status === 'active' ? 'status-enabled' : 'status-disabled']">{{ row.status === 'active' ? '启用' : '暂停' }}</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('creator_name')"
                prop="creator_name"
                label="创建人"
                min-width="110"
                align="center"
                class-name="complete-text-column"
              />
              <el-table-column
                v-if="canViewReminderField('created_at')"
                label="创建时间"
                min-width="156"
                align="center"
              >
                <template #default="{ row }">
                  {{ formatDate(row.created_at) }}
                </template>
              </el-table-column>
              <el-table-column
                v-if="canViewReminderField('updated_at')"
                label="更新时间"
                min-width="156"
                align="center"
              >
                <template #default="{ row }">
                  {{ formatDate(row.updated_at) }}
                </template>
              </el-table-column>
              <el-table-column
                v-if="!isMobile && (showActionColumn)"
                label="操作"
                :width="reminderActionColumnWidth"
                align="center"
                class-name="actions-column"
              >
                <template #default="{ row }">
                  <div class="action-buttons reminder-list-actions">
                    <el-button
                      type="primary"
                      title="查看"
                      @click.stop="openDetail(row)"
                    >
                      <i class="fas fa-eye" /><span>查看</span>
                    </el-button>
                    <el-button
                      v-if="canEdit"
                      type="success"
                      title="编辑"
                      @click.stop="openEditDialog(row)"
                    >
                      <i class="fas fa-edit" /><span>编辑</span>
                    </el-button>
                    <el-button
                      v-if="canDelete"
                      type="danger"
                      title="删除"
                      @click.stop="deleteReminder(row)"
                    >
                      <i class="fas fa-trash" /><span>删除</span>
                    </el-button>
                  </div>
                </template>
              </el-table-column>
            </el-table>
          </div>
          <Pagination
            v-model:current="pagination.page"
            v-model:page-size="pagination.page_size"
            :total="pagination.total"
            :page-sizes="[10, 20, 50, 100]"
            :disabled="loading"
            @change="handlePageChange"
          />
        </div>
      </div>
    </PermissionGate>

    <MobileDialog
      v-model="formVisible"
      :show-default-footer="false"
      :title="editingId ? '编辑待办' : '新建待办'"
      width="760px"
      dialog-class="reminder-form-dialog"
      :close-on-click-modal="false"
    >
      <el-form
        ref="formRef"
        class="tf-form-layout tf-form-grid"
        :model="form"
        :rules="formRules"
        label-width="96px"
      >
        <div class="tf-form-row">
          <el-form-item
            v-if="canViewReminderField('type_name')"
            label="事项类型"
            prop="type_id"
          >
            <el-select
              v-model="form.type_id"
              :disabled="!canEditReminderField('type_name')"
              placeholder="请选择类型"
              @change="handleTypeChange"
            >
              <el-option
                v-for="item in activeTypes"
                :key="item.id"
                :label="item.name || ''"
                :value="item.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('priority')"
            label="优先级"
          >
            <el-select
              v-model="form.priority"
              :disabled="!canEditReminderField('priority')"
            >
              <el-option
                label="普通"
                value="normal"
              /><el-option
                label="低"
                value="low"
              /><el-option
                label="高"
                value="high"
              /><el-option
                label="紧急"
                value="urgent"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('title')"
            label="事项标题"
            prop="title"
            class="span-2 tf-form-field--wide"
          >
            <el-input
              v-model="form.title"
              :disabled="!canEditReminderField('title')"
              maxlength="200"
              show-word-limit
              placeholder="例如：清洗玻璃门"
            />
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('content')"
            label="详细内容"
            class="span-2 tf-form-field--wide"
          >
            <el-input
              v-model="form.content"
              :disabled="!canEditReminderField('content')"
              class="tf-textarea"
              type="textarea"
              :rows="3"
              maxlength="2000"
              show-word-limit
              placeholder="可自由输入执行要求和注意事项"
            />
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('target_mode')"
            label="接收范围"
            prop="target_mode"
          >
            <el-radio-group
              v-model="form.target_mode"
              :disabled="!canEditReminderField('target_mode')"
              class="tf-state-selector"
            >
              <el-radio-button
                v-for="option in targetModeOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('target_mode') && canViewReminderField('target_users') && form.target_mode === 'specific'"
            label="指定员工"
            prop="target_user_ids"
          >
            <el-select
              v-model="form.target_user_ids"
              :disabled="!canEditReminderField('target_users')"
              multiple
              filterable
              remote
              reserve-keyword
              :remote-method="searchReminderUsers"
              collapse-tags
              collapse-tags-tooltip
              placeholder="选择员工"
              @focus="searchReminderUsers('')"
            >
              <el-option
                v-for="user in activeUsers"
                :key="user.id"
                :label="user.name || user.username"
                :value="user.id"
              >
                <span>{{ user.name || user.username }}</span><small class="user-option-meta">{{ user.phone || '' }}</small>
              </el-option>
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('repeat_type')"
            label="重复方式"
            prop="repeat_type"
          >
            <el-select
              v-model="form.repeat_type"
              :disabled="!canEditReminderField('repeat_type')"
              @change="normalizeRepeatFields"
            >
              <el-option
                label="不重复"
                value="once"
              /><el-option
                label="每天"
                value="daily"
              /><el-option
                label="每周"
                value="weekly"
              /><el-option
                label="每月"
                value="monthly"
              /><el-option
                label="每年"
                value="yearly"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('start_at') && (!canViewReminderField('repeat_type') || ['once', 'monthly', 'yearly'].includes(form.repeat_type))"
            label="执行时间"
            prop="start_at"
          >
            <el-date-picker
              v-model="form.start_at"
              :disabled="!canEditReminderField('start_at')"
              type="datetime"
              :value-format="TIME_FORMATS.DATETIME"
              :format="TIME_FORMATS.DATETIME_MINUTE"
              placeholder="选择执行时间"
              @change="syncRepeatRuleFromStart"
            />
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('repeat_type') && canViewReminderField('interval_value') && form.repeat_type !== 'once'"
            label="间隔周期"
          >
            <el-input-number
              v-model="form.interval_value"
              :disabled="!canEditReminderField('interval_value')"
              :min="1"
              :max="365"
              :controls="false"
            /><span class="input-suffix">{{ intervalUnit }}</span>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('remind_before_days')"
            label="提前提醒"
          >
            <el-input-number
              v-model="form.remind_before_days"
              :disabled="!canEditReminderField('remind_before_days')"
              :min="0"
              :max="365"
              :controls="false"
            /><span class="input-suffix">天</span>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('repeat_type') && canViewReminderField('weekdays') && form.repeat_type === 'weekly'"
            label="每周执行"
            prop="weekdays"
            class="span-2 tf-form-field--wide"
          >
            <el-checkbox-group
              v-model="form.weekdays"
              :disabled="!canEditReminderField('weekdays')"
              class="weekday-options"
            >
              <el-checkbox-button
                v-for="day in weekdayOptions"
                :key="day.value"
                :value="day.value"
              >
                {{ day.label }}
              </el-checkbox-button>
            </el-checkbox-group>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('repeat_type') && canViewReminderField('end_type') && form.repeat_type !== 'once'"
            label="结束方式"
          >
            <el-select
              v-model="form.end_type"
              :disabled="!canEditReminderField('end_type')"
            >
              <el-option
                label="永不结束"
                value="never"
              /><el-option
                label="指定日期"
                value="date"
              /><el-option
                label="执行次数"
                value="count"
              />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('repeat_type') && canViewReminderField('end_type') && canViewReminderField('end_at') && form.end_type === 'date' && form.repeat_type !== 'once'"
            label="结束日期"
          >
            <el-date-picker
              v-model="form.end_at"
              :disabled="!canEditReminderField('end_at')"
              type="date"
              :value-format="TIME_FORMATS.DATE"
              :format="TIME_FORMATS.DATE"
            />
          </el-form-item>
          <el-form-item
            v-if="canViewReminderField('repeat_type') && canViewReminderField('end_type') && canViewReminderField('occurrence_limit') && form.end_type === 'count' && form.repeat_type !== 'once'"
            label="执行次数"
          >
            <el-input-number
              v-model="form.occurrence_limit"
              :disabled="!canEditReminderField('occurrence_limit')"
              :min="1"
              :max="10000"
              :controls="false"
            /><span class="input-suffix">次</span>
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <div class="tf-dialog-actions">
          <el-button @click="formVisible=false">
            取消
          </el-button>
          <el-button
            type="primary"
            :loading="saving"
            :disabled="!canSaveReminder"
            @click="saveReminder"
          >
            保存
          </el-button>
        </div>
      </template>
    </MobileDialog>

    <MobileDialog
      v-model="detailVisible"
      :show-default-footer="false"
      title="待办执行记录"
      width="900px"
      dialog-class="reminder-detail-dialog"
    >
      <div
        v-if="detail"
        class="reminder-detail"
      >
        <div class="detail-summary tf-detail-grid">
          <div v-if="canViewReminderField('title')">
            <span>事项</span><strong>{{ detail.title }}</strong>
          </div>
          <div v-if="canViewReminderField('type_name')">
            <span>类型</span><strong>{{ detail.type_name || '未分类' }}</strong>
          </div>
          <div
            v-if="canViewReminderField('target_mode') || canViewReminderField('target_users')"
            class="tf-detail-field--wide"
          >
            <span>接收人</span><strong>{{ formatReminderTargets(detail) }}</strong>
          </div>
          <div v-if="canViewReminderField('repeat_type')">
            <span>规则</span><strong>{{ repeatLabel(detail) }}</strong>
          </div>
        </div>
        <p
          v-if="canViewReminderField('content') && detail.content"
          class="detail-content"
        >
          {{ detail.content }}
        </p>
        <div class="table-responsive detail-record-table">
          <el-table
            :data="detailOccurrences"
            border
            stripe
            class="data-table devices-table compact-fit-table"
            table-layout="fixed"
            :fit="true"
          >
            <el-table-column
              v-if="canViewReminderField('scheduled_at')"
              prop="scheduled_at"
              label="执行日期"
              :min-width="detailScheduledAtColumnWidth"
              align="center"
              class-name="complete-text-column"
            >
              <template #default="{ row }">
                {{ formatDateTime(row.scheduled_at) }}
              </template>
            </el-table-column>
            <el-table-column
              v-if="canViewReminderField('remind_at')"
              prop="remind_at"
              label="提醒时间"
              :min-width="detailRemindAtColumnWidth"
              align="center"
              class-name="complete-text-column"
            >
              <template #default="{ row }">
                {{ formatDateTime(row.remind_at) }}
              </template>
            </el-table-column>
            <el-table-column
              v-if="canViewReminderField('recipient_user')"
              prop="user_name"
              label="员工"
              :min-width="detailUserColumnWidth"
              align="center"
              class-name="complete-text-column"
            >
              <template #default="{ row }">
                {{ row.user_name || row.username || '-' }}
              </template>
            </el-table-column>
            <el-table-column
              v-if="canViewReminderField('recipient_status')"
              label="状态"
              :min-width="detailStatusColumnWidth"
              align="center"
              class-name="complete-text-column"
            >
              <template #default="{ row }">
                <span :class="['recipient-status', `is-${row.recipient_status}`]">{{ recipientStatusLabel(row.recipient_status) }}</span>
              </template>
            </el-table-column>
            <el-table-column
              v-if="canViewReminderField('action_at')"
              label="操作日期"
              :min-width="detailActionAtColumnWidth"
              align="center"
              class-name="complete-text-column"
            >
              <template #default="{ row }">
                {{ recipientActionDate(row) }}
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
      <template
        v-if="isMobile && detail && (canEdit || canDelete)"
        #footer
      >
        <div class="tf-dialog-actions">
          <el-button
            v-if="canEdit"
            type="success"
            title="编辑"
            @click.stop="runMobileDetailAction((row) => openEditDialog(row))"
          >
            <i class="fas fa-edit" /><span>编辑</span>
          </el-button>
          <el-button
            v-if="canDelete"
            type="danger"
            title="删除"
            @click.stop="runMobileDetailAction((row) => deleteReminder(row))"
          >
            <i class="fas fa-trash" /><span>删除</span>
          </el-button>
        </div>
      </template>
    </MobileDialog>

    <MobileDialog
      v-model="typeManagerVisible"
      :show-default-footer="false"
      title="事项类型管理"
      width="720px"
      dialog-class="reminder-type-dialog"
    >
      <div class="type-toolbar">
        <span>类型名称可随时修改；已使用类型建议停用而不是删除。</span><el-button
          type="primary"
          @click="openTypeForm()"
        >
          <i class="fas fa-plus" />新增类型
        </el-button>
      </div>
      <div class="table-responsive reminder-type-table-wrap">
        <el-table
          v-table-double-tap="typeDetailTapOptions"
          :data="types"
          border
          stripe
          class="data-table devices-table compact-fit-table reminder-type-table"
          table-layout="fixed"
          :fit="true"
          row-key="id"
          @row-dblclick="typeDetailDoubleClick"
        >
          <el-table-column
            v-if="canViewReminderField('type_name')"
            label="类型"
            :min-width="typeNameColumnWidth"
            align="center"
            class-name="complete-text-column"
          >
            <template #default="{ row }">
              <span
                class="type-badge"
                :style="typeBadgeStyle(row)"
              ><IconRenderer
                v-if="canViewReminderField('type_icon')"
                :icon="row.icon"
              />{{ row.name }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="canViewReminderField('type_default_remind_days')"
            label="默认提前"
            :min-width="typeRemindDaysColumnWidth"
            align="center"
            class-name="complete-text-column"
          >
            <template #default="{ row }">
              {{ row.default_remind_days }} 天
            </template>
          </el-table-column>
          <el-table-column
            v-if="canViewReminderField('type_sort_order')"
            prop="sort_order"
            label="排序"
            :width="$getNumberColumnWidth((types || []).map((row) => row.sort_order), 72)"
            align="center"
            class-name="complete-text-column"
          >
            <template #default="{ row }">
              <span class="table-number-badge">{{ row.sort_order }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="canViewReminderField('type_is_active')"
            label="状态"
            min-width="72"
            align="center"
          >
            <template #default="{ row }">
              <span v-if="isMobile">{{ row.is_active ? '启用' : '停用' }}</span><el-switch
                v-else
                :disabled="!canEditReminderField('type_is_active')"
                :model-value="Boolean(row.is_active)"
                @change="toggleType(row, $event)"
              />
            </template>
          </el-table-column>
          <el-table-column
            v-if="!isMobile && (showTypeActionColumn)"
            label="操作"
            align="center"
            class-name="compact-action-column"
          >
            <template #default="{ row }">
              <div class="action-buttons type-action-buttons">
                <el-button
                  type="primary"
                  title="编辑"
                  @click.stop="openTypeForm(row)"
                >
                  <i class="fas fa-edit" />
                </el-button>
                <el-button
                  type="danger"
                  title="删除"
                  @click.stop="deleteType(row)"
                >
                  <i class="fas fa-trash" />
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
        <RecordDetailDialog
          v-model="typeDetailVisible"
          title="提醒类型详情"
          :record="typeDetailRow"
          :fields="typeDetailFields"
          :has-actions="canManage"
        >
          <template #actions="{ row }">
            <el-button
              v-if="canEditReminderField('type_is_active')"
              v-permission="'reminders:manage'"
              @click.stop="typeDetailRunAction(() => toggleType(row, !row.is_active))"
            >
              {{ row.is_active ? '停用' : '启用' }}
            </el-button>
            <el-button
              type="primary"
              title="编辑"
              @click.stop="typeDetailRunAction(() => openTypeForm(row))"
            >
              <i class="fas fa-edit" />编辑
            </el-button>
            <el-button
              v-permission="'reminders:delete'"
              type="danger"
              title="删除"
              @click.stop="typeDetailRunAction(() => deleteType(row))"
            >
              <i class="fas fa-trash" />删除
            </el-button>
          </template>
        </RecordDetailDialog>
      </div>
    </MobileDialog>

    <MobileDialog
      v-model="typeFormVisible"
      :show-default-footer="false"
      :title="typeForm.id ? '编辑事项类型' : '新增事项类型'"
      width="460px"
      append-to-body
      dialog-class="reminder-type-form-dialog"
      :close-on-click-modal="false"
    >
      <el-form
        class="tf-form-layout tf-form-grid"
        :model="typeForm"
        label-width="100px"
      >
        <el-form-item
          v-if="canViewReminderField('type_name')"
          label="类型名称"
        >
          <el-input
            v-model="typeForm.name"
            :disabled="!canEditReminderField('type_name')"
            maxlength="100"
          />
        </el-form-item>
        <el-form-item
          v-if="canViewReminderField('type_default_remind_days')"
          label="默认提前"
        >
          <el-input-number
            v-model="typeForm.default_remind_days"
            :disabled="!canEditReminderField('type_default_remind_days')"
            :min="0"
            :max="365"
            :controls="false"
          /><span class="input-suffix">天</span>
        </el-form-item>
        <el-form-item
          v-if="canViewReminderField('type_color')"
          label="识别颜色"
        >
          <div class="type-color-control">
            <el-color-picker
              v-model="typeForm.color"
              :disabled="!canEditReminderField('type_color')"
              popper-class="reminder-color-picker-popper"
              teleported
              append-to="body"
              @active-change="handleTypeColorPreview"
            />
            <span
              class="type-badge type-color-preview"
              :style="typeFormBadgeStyle"
            >{{ typeForm.name || '类型预览' }}</span>
          </div>
        </el-form-item>
        <el-form-item
          v-if="canViewReminderField('type_sort_order')"
          label="排序"
        >
          <el-input-number
            v-model="typeForm.sort_order"
            :disabled="!canEditReminderField('type_sort_order')"
            :min="0"
            :controls="false"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="tf-dialog-actions">
          <el-button @click="typeFormVisible=false">
            取消
          </el-button>
          <el-button
            type="primary"
            :loading="typeSaving"
            :disabled="!canSaveType"
            @click="saveType"
          >
            保存
          </el-button>
        </div>
      </template>
    </MobileDialog>
  </div>
</template>

<script setup lang="ts">
import { usePageShortcuts } from '@/composables/useRouteDialog'
import type { RecordDetailField } from '@/types/component'
import { useMobile } from '@/composables/mobile'
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import { computed, onMounted, reactive, ref, type CSSProperties } from 'vue'
import { type FormInstance, type FormRules } from 'element-plus'
import { PageHeader, PermissionGate } from '@/components/base'
import Pagination from '@/components/Pagination.vue'
import TableLoadingRow from '@/components/TableLoadingRow.vue'
import UnifiedSearchPanel from '@/components/search/UnifiedSearchPanel.vue'
import { fieldPermissions, shouldShowActionColumn } from '@/composables/useFieldPermissions'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { logger } from '@/utils/logger'
import { getRequestErrorMessage } from '@/utils/api-response'
import { confirmAction, isMessageBoxCanceled } from '@/utils/message-box'
import { getActionColumnMinWidth, getTextColumnMinWidth } from '@/utils/table-layout'
import { TIME_FORMATS, TimeUtil } from '@/utils/time'
import { unifiedApi as api } from '@/utils/unified-api'
import {
  canViewReminderField,
  canEditReminderField, pickVisibleReminderFields,
  type ReminderFieldName
} from './reminder-field-permissions'
import type {
  ReminderDetail,
  ReminderFormState,
  ReminderOccurrence,
  ReminderRow,
  ReminderSummary,
  ReminderTargetMode,
  ReminderType,
  ReminderTypeFormState,
  ReminderUser
} from '@/types/reminder'
import { useNotification } from '@/composables/useNotification'
const globalNotifications = useNotification()


const { canView, canCreate, canEdit, canDelete, canManage } = usePagePermissions('reminders')
const loading = ref(true)
const saving = ref(false)
const typeSaving = ref(false)
const searchExpanded = ref(false)
const reminders = ref<ReminderRow[]>([])
const types = ref<ReminderType[]>([])
const users = ref<ReminderUser[]>([])
const reminderSummary = reactive<ReminderSummary>({
  total: 0,
  active_count: 0,
  completed_count: 0,
  ignored_count: 0
})
const formVisible = ref(false)
const detailVisible = ref(false)
const typeManagerVisible = ref(false)
const typeFormVisible = ref(false)
const editingId = ref<number | null>(null)
const detail = ref<ReminderDetail | null>(null)
const formRef = ref<FormInstance>()
const filters = reactive({ keyword: '', type_id: '' as string | number, status: '' })
const pagination = reactive({ page: 1, page_size: 20, total: 0 })
const weekdayOptions = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 7, label: '周日' }
]
const targetModeOptions: Array<{ label: string, value: ReminderTargetMode }> = [
  { label: '指定员工', value: 'specific' },
  { label: '全体员工', value: 'all' }
]

const defaultForm = (): ReminderFormState => ({
  type_id: '',
  title: '',
  content: '',
  priority: 'normal',
  target_mode: 'specific',
  target_user_ids: [],
  repeat_type: 'once',
  interval_value: 1,
  weekdays: [1],
  year_month: TimeUtil.now().month() + 1,
  month_day: TimeUtil.now().date(),
  missing_day_policy: 'last-day',
  start_at: '',
  remind_before_days: 7,
  end_type: 'never',
  end_at: '',
  occurrence_limit: 10
})
const form = reactive<ReminderFormState>(defaultForm())
const typeForm = reactive<ReminderTypeFormState>({
  id: 0,
  name: '',
  default_remind_days: 7,
  color: '#409EFF',
  sort_order: 0
})
const reminderPayloadFieldMap: Partial<Record<keyof ReminderFormState, ReminderFieldName>> = {
  type_id: 'type_name',
  title: 'title',
  content: 'content',
  priority: 'priority',
  target_mode: 'target_mode',
  target_user_ids: 'target_users',
  repeat_type: 'repeat_type',
  interval_value: 'interval_value',
  weekdays: 'weekdays',
  year_month: 'repeat_type',
  month_day: 'repeat_type',
  missing_day_policy: 'repeat_type',
  start_at: 'start_at',
  remind_before_days: 'remind_before_days',
  end_type: 'end_type',
  end_at: 'end_at',
  occurrence_limit: 'occurrence_limit'
}
const typePayloadFieldMap: Partial<Record<keyof ReminderTypeFormState, ReminderFieldName>> = {
  name: 'type_name',
  default_remind_days: 'type_default_remind_days',
  color: 'type_color',
  sort_order: 'type_sort_order'
}
const formRules: FormRules<ReminderFormState> = {
  title: [{ required: true, message: '请输入事项标题', trigger: 'blur' }],
  type_id: [{ required: true, message: '请选择事项类型', trigger: 'change' }],
  start_at: [{ required: true, message: '请选择执行日期', trigger: 'change' }],
  target_user_ids: [{
    validator: (_rule, _value, callback) => form.target_mode === 'specific' && form.target_user_ids.length === 0
      ? callback(new Error('请选择接收员工'))
      : callback(),
    trigger: 'change'
  }],
  weekdays: [{
    validator: (_rule, _value, callback) => form.repeat_type === 'weekly' && form.weekdays.length === 0
      ? callback(new Error('请选择每周执行日期'))
      : callback(),
    trigger: 'change'
  }]
}

const activeTypes = computed(() => types.value.filter(item => (
  !canViewReminderField('type_is_active') || Boolean(item.is_active)
)))
const activeUsers = computed(() => users.value.filter(user => (
  user.status === undefined ||
  user.status === null ||
  user.status === 1 ||
  user.status === '1' ||
  user.status === 'active'
)))
let reminderUserSearchSequence = 0
const activeCount = computed(() => canViewReminderField('status') ? reminderSummary.active_count : 0)
const completedCount = computed(() => canViewReminderField('completed_count') ? reminderSummary.completed_count : 0)
const ignoredCount = computed(() => canViewReminderField('ignored_count') ? reminderSummary.ignored_count : 0)
const showStats = computed(() => (
  ['stats_total', 'stats_active_count', 'stats_completed_count', 'stats_ignored_count'] as ReminderFieldName[]
).some(canViewReminderField))
const showSearch = computed(() => (
  ['title', 'content', 'type_name', 'status'] as ReminderFieldName[]
).some(canViewReminderField))
const showExecutionSummary = computed(() => (
  canViewReminderField('completed_count') || canViewReminderField('ignored_count')
))
const showActionColumn = computed(() => shouldShowActionColumn(
  canViewReminderField('operations'),
  [canEdit.value, canDelete.value]
))
const showTypeActionColumn = computed(() => shouldShowActionColumn(
  canViewReminderField('type_operations'),
  [canManage.value]
))
const canSaveReminder = computed(() => {
  if (editingId.value) return Object.values(reminderPayloadFieldMap).some(canEditReminderField)
  const required: ReminderFieldName[] = ['type_name', 'title', 'target_mode', 'repeat_type', 'start_at']
  if (!required.every(canEditReminderField)) return false
  return form.target_mode !== 'specific' || canEditReminderField('target_users')
})
const canSaveType = computed(() => {
  if (!Object.values(typePayloadFieldMap).some(canEditReminderField)) return false
  return typeForm.id > 0 || (canEditReminderField('type_name') && Boolean(typeForm.name.trim()))
})
const intervalUnit = computed(() => ({
  once: '',
  daily: '天',
  weekly: '周',
  monthly: '月',
  yearly: '年'
} as Record<string, string>)[form.repeat_type] || '')
const reminderActionColumnWidth = computed(() => {
  const buttonCount = 1 + (canEdit.value ? 1 : 0) + (canDelete.value ? 1 : 0)
  return getActionColumnMinWidth(buttonCount)
})
const reminderTitleColumnWidth = computed(() => getTextColumnMinWidth(
  ['事项', ...(canViewReminderField('title') ? reminders.value.map(item => item.title) : [])],
  { minWidth: 210, horizontalPadding: 40 }
))
const typeNameColumnWidth = computed(() => getTextColumnMinWidth(
  ['类型', ...(canViewReminderField('type_name') ? types.value.map(item => item.name || '') : [])],
  { minWidth: 150, horizontalPadding: 58 }
))
const typeRemindDaysColumnWidth = computed(() => getTextColumnMinWidth(
  [
    '默认提前',
    ...(canViewReminderField('type_default_remind_days')
      ? types.value.map(item => `${Number(item.default_remind_days || 0)} 天`)
      : [])
  ],
  { minWidth: 100, horizontalPadding: 28 }
))

const localDate = (date: ReturnType<typeof TimeUtil.now>) => TimeUtil.format(date, TIME_FORMATS.DATE)
const localDateTime = (date: ReturnType<typeof TimeUtil.now>) => TimeUtil.format(date, TIME_FORMATS.DATETIME)
const parseDate = (value: unknown) => value ? TimeUtil.parse(String(value)) : null
const formatDate = (value: unknown) => {
  const date = parseDate(value)
  return date ? localDate(date) : '-'
}
const formatDateTime = (value: unknown) => {
  const date = parseDate(value)
  return date ? localDateTime(date) : ''
}
const parseWeekdays = (value?: string | null): number[] => {
  try {
    const parsed: unknown = JSON.parse(value || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(item => Number(item))
      .filter(day => Number.isInteger(day) && day >= 1 && day <= 7)
  } catch {
    return []
  }
}
const repeatLabel = (row: ReminderRow) => {
  const interval = Number(row.interval_value || 1)
  if (row.repeat_type === 'once') return '不重复'
  if (row.repeat_type === 'daily') return `每 ${interval} 天`
  if (row.repeat_type === 'monthly') return `每 ${interval} 月第 ${row.month_day || 1} 日`
  if (row.repeat_type === 'yearly') {
    const yearLabel = interval === 1 ? '每年' : `每 ${interval} 年`
    return `${yearLabel} ${row.year_month || 1} 月 ${row.month_day || 1} 日`
  }
  const weekdayLabels = parseWeekdays(row.weekdays_json)
    .map(day => weekdayOptions.find(item => item.value === day)?.label)
    .filter((label): label is string => Boolean(label))
  return `每 ${interval} 周 ${weekdayLabels.join('、')}`
}
const typeBadgeStyle = (row: { type_color?: string | null, color?: string | null }): CSSProperties => {
  const color = canViewReminderField('type_color')
    ? row.type_color || row.color || '#409EFF'
    : '#409EFF'
  return {
    color,
    borderColor: `${color}66`,
    backgroundColor: `${color}14`
  }
}
const typeFormBadgeStyle = computed(() => typeBadgeStyle({ color: typeForm.color }))
const recipientStatusLabel = (status?: string | null) => ({
  pending: '待处理',
  read: '已读',
  snoozed: '稍后提醒',
  ignored: '已忽略',
  completed: '已完成'
})[status || ''] || status || '-'
const recipientActionDate = (row: ReminderOccurrence) => {
  if (row.action_at) return formatDateTime(row.action_at)
  return row.scheduled_at && TimeUtil.parse(row.scheduled_at)?.isAfter(TimeUtil.now()) ? '未到执行时间' : '尚未操作'
}
const formatReminderTargets = (row: ReminderDetail) => {
  if (canViewReminderField('target_mode') && row.target_mode === 'all') return '全体员工'
  if (!canViewReminderField('target_users')) return '指定员工'
  return row.targets?.map(item => item.name || item.username).filter(Boolean).join('、') || '-'
}
const detailOccurrences = computed<ReminderOccurrence[]>(() => detail.value?.occurrences || [])
const detailScheduledAtColumnWidth = computed(() => getTextColumnMinWidth(
  ['执行日期', ...detailOccurrences.value.map(item => formatDateTime(item.scheduled_at))],
  { minWidth: 92, horizontalPadding: 16 }
))
const detailRemindAtColumnWidth = computed(() => getTextColumnMinWidth(
  ['提醒时间', ...detailOccurrences.value.map(item => formatDateTime(item.remind_at))],
  { minWidth: 92, horizontalPadding: 16 }
))
const detailUserColumnWidth = computed(() => getTextColumnMinWidth(
  ['员工', ...detailOccurrences.value.map(item => item.user_name || item.username || '-')],
  { minWidth: 70, horizontalPadding: 18 }
))
const detailStatusColumnWidth = computed(() => getTextColumnMinWidth(
  ['状态', ...detailOccurrences.value.map(item => recipientStatusLabel(item.recipient_status))],
  { minWidth: 68, horizontalPadding: 22 }
))
const detailActionAtColumnWidth = computed(() => getTextColumnMinWidth(
  ['操作日期', ...detailOccurrences.value.map(item => recipientActionDate(item))],
  { minWidth: 92, horizontalPadding: 16 }
))

const loadTypes = async () => {
  if (!canViewReminderField('type_name') && !canManage.value) return
  const response = await api.get<ReminderType[]>('/reminders/types')
  if (response.success) types.value = Array.isArray(response.data) ? response.data : []
}
const loadUsers = async (keyword = '') => {
  if (!canViewReminderField('target_users') || (!canCreate.value && !canManage.value)) return

  const sequence = ++reminderUserSearchSequence
  const selectedIds = new Set(form.target_user_ids)
  const selected = users.value.filter(user => selectedIds.has(user.id))
  try {
    const response = await api.get<ReminderUser[]>('/reminders/users', {
      params: { keyword: keyword.trim() || undefined, page: 1, page_size: 20 }
    })
    if (sequence !== reminderUserSearchSequence) return
    if (response.success) {
      const results = Array.isArray(response.data) ? response.data : []
      users.value = [
        ...results,
        ...selected.filter(user => !results.some(item => item.id === user.id))
      ]
    }
  } catch (error) {
    logger.error('加载提醒接收人失败', error)
    globalNotifications.error('加载提醒接收人失败')
  }
}
const searchReminderUsers = (keyword: string) => {
  void loadUsers(keyword)
}
const loadReminders = async () => {
  loading.value = true
  try {
    const params: Record<string, unknown> = {
      page: pagination.page,
      page_size: pagination.page_size
    }
    if ((canViewReminderField('title') || canViewReminderField('content')) && filters.keyword) {
      params.keyword = filters.keyword
    }
    if (canViewReminderField('type_name') && filters.type_id) params.type_id = filters.type_id
    if (canViewReminderField('status') && filters.status) params.status = filters.status

    const response = await api.get<ReminderRow[], ReminderSummary>('/reminders', { params, useCache: false })
    if (response.success) {
      reminders.value = Array.isArray(response.data) ? response.data : []
      pagination.total = Number(response.pagination?.total || 0)
      Object.assign(reminderSummary, {
        total: Number(response.summary?.total || 0),
        active_count: Number(response.summary?.active_count || 0),
        completed_count: Number(response.summary?.completed_count || 0),
        ignored_count: Number(response.summary?.ignored_count || 0)
      })
    }
  } catch (error) {
    logger.error('加载待办失败', error)
    globalNotifications.error('加载待办失败')
  } finally {
    loading.value = false
  }
}
const handleSearch = () => {
  pagination.page = 1
  void loadReminders()
}
const resetSearch = () => {
  filters.keyword = ''
  filters.type_id = ''
  filters.status = ''
  handleSearch()
}
const handlePageChange = (page: number, size: number) => {
  pagination.page = page
  pagination.page_size = size
  void loadReminders()
}
const resetForm = () => Object.assign(form, defaultForm())
const openCreateDialog = () => {
  editingId.value = null
  resetForm()
  form.start_at = localDateTime(TimeUtil.now())
  formVisible.value = true
}
const openEditDialog = async (row: ReminderRow) => {
  const response = await api.get<ReminderDetail>(`/reminders/${row.id}`, { useCache: false })
  if (!response.success || !response.data) return

  const data = response.data
  editingId.value = row.id
  const values: ReminderFormState = {
    type_id: data.type_id || '',
    title: data.title || '',
    content: data.content || '',
    priority: data.priority || 'normal',
    target_mode: data.target_mode || 'specific',
    target_user_ids: data.targets?.map(item => item.id) || [],
    repeat_type: data.repeat_type || 'once',
    interval_value: Number(data.interval_value || 1),
    weekdays: parseWeekdays(data.weekdays_json).length ? parseWeekdays(data.weekdays_json) : [1],
    year_month: Number(data.year_month || 1),
    month_day: Number(data.month_day || 1),
    missing_day_policy: data.missing_day_policy || 'last-day',
    start_at: formatDateTime(data.start_at),
    remind_before_days: Number(data.remind_before_days || 0),
    end_type: data.end_type || 'never',
    end_at: data.end_at ? formatDate(data.end_at) : '',
    occurrence_limit: Number(data.occurrence_limit || 10)
  }
  Object.assign(form, pickVisibleReminderFields(values, reminderPayloadFieldMap))
  if (data.targets) {
    users.value = [
      ...data.targets,
      ...users.value.filter(user => !data.targets?.some(target => target.id === user.id))
    ]
  }
  formVisible.value = true
}
const handleTypeChange = (id: string | number) => {
  if (editingId.value) return
  const type = types.value.find(item => item.id === Number(id))
  if (type && canEditReminderField('remind_before_days')) form.remind_before_days = Number(type.default_remind_days || 0)
}
const syncRepeatRuleFromStart = () => {
  if (!['monthly', 'yearly'].includes(form.repeat_type)) return
  const start = parseDate(form.start_at)
  if (!start?.isValid()) return
  form.month_day = start.date()
  form.missing_day_policy = 'last-day'
  if (form.repeat_type === 'yearly') form.year_month = start.month() + 1
}
const normalizeRepeatFields = () => {
  if (form.repeat_type === 'once') form.end_type = 'never'
  if (['daily', 'weekly'].includes(form.repeat_type)) form.start_at = localDateTime(TimeUtil.now())
  if (form.repeat_type === 'weekly' && !form.weekdays.length) form.weekdays = [1]
  syncRepeatRuleFromStart()
}
const saveReminder = async () => {
  if (!formRef.value || !canSaveReminder.value) return
  if (canViewReminderField('repeat_type') && canViewReminderField('start_at')) syncRepeatRuleFromStart()
  await formRef.value.validate()
  saving.value = true
  try {
    const source = {
      ...form,
      target_user_ids: form.target_mode === 'all' ? [] : form.target_user_ids,
      end_at: form.end_type === 'date' ? form.end_at : null,
      occurrence_limit: form.end_type === 'count' ? form.occurrence_limit : null
    }
    const payload = fieldPermissions.pickEditableFields('reminders', source)
    const response = editingId.value
      ? await api.put<ReminderDetail>(`/reminders/${editingId.value}`, payload)
      : await api.post<ReminderDetail>('/reminders', payload)
    if (response.success) {
      globalNotifications.success(editingId.value ? '待办已更新' : '待办已创建')
      formVisible.value = false
      pagination.page = 1
      await loadReminders()
    }
  } catch (error) {
    logger.error('保存待办失败', error)
    globalNotifications.error(getRequestErrorMessage(error, '保存待办失败'))
  } finally {
    saving.value = false
  }
}
const deleteReminder = async (row: ReminderRow) => {
  try {
    const target = canViewReminderField('title') && row.title ? `“${row.title}”` : ''
    await confirmAction(`确定删除待办${target}吗？历史执行记录将保留。`, '删除确认', { type: 'warning' })
    const response = await api.delete<null>(`/reminders/${row.id}`)
    if (response.success) {
      globalNotifications.success('待办已删除')
      await loadReminders()
    }
  } catch (error) {
    if (!isMessageBoxCanceled(error)) logger.error('删除待办失败', error)
  }
}
const openDetail = async (row: ReminderRow) => {
  const response = await api.get<ReminderDetail>(`/reminders/${row.id}`, { useCache: false })
  if (response.success && response.data) {
    detail.value = response.data
    detailVisible.value = true
  }
}
const openTypeManager = async () => {
  await loadTypes()
  typeManagerVisible.value = true
}
const handleTypeColorPreview = (color: string | null) => {
  if (canEditReminderField('type_color') && color && /^#[0-9a-f]{6}$/i.test(color)) typeForm.color = color
}
const openTypeForm = (row?: ReminderType) => {
  const base: ReminderTypeFormState = {
    id: row?.id || 0,
    name: '',
    default_remind_days: 7,
    color: '#409EFF',
    sort_order: 0
  }
  Object.assign(typeForm, base)
  if (row) {
    const values: ReminderTypeFormState = {
      id: row.id,
      name: row.name || '',
      default_remind_days: Number(row.default_remind_days || 0),
      color: row.color || '#409EFF',
      sort_order: Number(row.sort_order || 0)
    }
    Object.assign(typeForm, pickVisibleReminderFields(values, typePayloadFieldMap))
  }
  typeFormVisible.value = true
}
const saveType = async () => {
  if (!canSaveType.value || (canEditReminderField('type_name') && !typeForm.name.trim())) {
    globalNotifications.warning('请输入类型名称')
    return
  }
  typeSaving.value = true
  try {
    const payload = fieldPermissions.pickEditableFields('remindersType', typeForm)
    const response = typeForm.id
      ? await api.put<ReminderType>(`/reminders/types/${typeForm.id}`, payload)
      : await api.post<ReminderType>('/reminders/types', payload)
    if (response.success) {
      globalNotifications.success('事项类型已保存')
      typeFormVisible.value = false
      await loadTypes()
    }
  } catch (error) {
    globalNotifications.error(getRequestErrorMessage(error, '事项类型保存失败'))
  } finally {
    typeSaving.value = false
  }
}
const toggleType = async (row: ReminderType, value: string | number | boolean) => {
  if (!canEditReminderField('type_is_active')) return
  try {
    const response = await api.patch<null>(`/reminders/types/${row.id}/toggle`, {
      is_active: Boolean(value)
    })
    if (response.success) {
      row.is_active = Boolean(value)
      globalNotifications.success('类型状态已更新')
    }
  } catch {
    globalNotifications.error('类型状态更新失败')
  }
}
const deleteType = async (row: ReminderType) => {
  try {
    await confirmAction(`确定删除事项类型“${row.name || ''}”吗？`, '删除确认', { type: 'warning' })
    const response = await api.delete<null>(`/reminders/types/${row.id}`)
    if (response.success) {
      globalNotifications.success('事项类型已删除')
      await loadTypes()
    }
  } catch (error) {
    if (isMessageBoxCanceled(error)) return
    globalNotifications.error(getRequestErrorMessage(error, '事项类型删除失败'))
  }
}

onMounted(async () => {
  await fieldPermissions.init()
  await Promise.allSettled([loadTypes(), loadUsers(), loadReminders()])
})
const { isMobile } = useMobile()

const { doubleTapOptions: mobileDetailTapOptions, handleRowDoubleClick: mobileDetailDoubleClick } = useMobileTableDetail<ReminderRow>({
  enabled: () => isMobile.value && (canView.value || canManage.value), rows: reminders, getKey: row => row.id, onOpen: openDetail
})
const runMobileDetailAction = (action: (row: ReminderRow) => unknown) => {
  const row = detail.value
  if (!row) return
  detailVisible.value = false
  return action(row)
}

const { detailRow: typeDetailRow, detailVisible: typeDetailVisible, doubleTapOptions: typeDetailTapOptions, handleRowDoubleClick: typeDetailDoubleClick, runDetailAction: typeDetailRunAction } = useMobileTableDetail<(typeof types.value)[number]>({
  enabled: () => isMobile.value, rows: () => types.value, getKey: row => row.id
})
const typeDetailFields = computed<RecordDetailField[]>(() => {
  const row = typeDetailRow.value
  if (!row) return []
  return [
    { key: 'field0', label: '类型', value: row.name, visible: canViewReminderField('type_name') },
    { key: 'field1', label: '默认提前', value: row.default_remind_days, visible: canViewReminderField('type_default_remind_days') },
    { key: 'sort_order', label: '排序', value: row.sort_order, visible: canViewReminderField('type_sort_order') }
  ]
})

usePageShortcuts('/reminders', {
  'reminder-create': { open: openCreateDialog },
  'reminder-types': { open: openTypeManager }
})
</script>

<style scoped lang="scss">
.reminder-view { min-height:100%; }
.type-badge { display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border:1px solid;border-radius:999px;font-weight:700;white-space:nowrap; }
.execution-summary{font-variant-numeric:tabular-nums;color:var(--tf-color-slate-600);}.user-option-meta{float:right;margin-left:16px;color:var(--tf-color-slate-400);}.input-suffix{margin-left:8px;color:var(--tf-color-slate-500);}
.reminder-form-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 18px}.reminder-form-grid .span-2{grid-column:1/-1}.reminder-form-grid :deep(.el-select),.reminder-form-grid :deep(.el-date-editor){width:100%}.weekday-options{display:flex;flex-wrap:wrap}
.detail-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.detail-summary>div{display:flex;flex-direction:column;padding:10px 12px;background:var(--tf-color-slate-50);border-left:3px solid var(--tf-color-indigo-brand)}.detail-summary span{font-size:var(--tf-type-scale-12);color:var(--tf-color-slate-500)}.detail-summary strong{margin-top:3px;color:var(--tf-color-slate-800)}.detail-content{margin:14px 0;padding:12px;background:var(--tf-color-slate-50);white-space:pre-wrap;color:var(--tf-color-slate-700)}.detail-record-table{width:100%}.recipient-status{display:inline-flex;padding:3px 8px;border:1px solid transparent;border-radius:999px;font-weight:700}.recipient-status.is-completed{color:var(--tf-status-success-color);background:var(--tf-status-success-bg);border-color:var(--tf-status-success-border)}.recipient-status.is-ignored{color:var(--tf-status-danger-color);background:var(--tf-status-danger-bg);border-color:var(--tf-status-danger-border)}.recipient-status.is-pending{color:var(--tf-status-warning-color);background:var(--tf-status-warning-bg);border-color:var(--tf-status-warning-border)}.recipient-status.is-read,.recipient-status.is-snoozed{color:var(--tf-status-info-color);background:var(--tf-status-info-bg);border-color:var(--tf-status-info-border)}
.type-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;color:var(--tf-color-slate-500);font-size:var(--tf-type-scale-13)}
.type-color-control{display:flex;align-items:center;gap:14px;min-width:0}.type-color-preview{max-width:240px;overflow:hidden;text-overflow:ellipsis}
/* Element Plus teleports the color picker footer outside the dialog. Keep both
   footer buttons content-sized so they always fit on one horizontal row. */
/* The picker is teleported to body. Raise it above the nested mobile dialog
   and constrain the panel so it cannot be clipped by a narrow viewport. */
:global(.reminder-color-picker-popper.el-popper) {
  z-index: 10050 !important;
  max-width: calc(100vw - 16px) !important;
  box-sizing: border-box !important;
}

:global(.reminder-color-picker-popper .el-color-picker-panel) {
  width: min(300px, calc(100vw - 24px)) !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
}

.reminder-type-table-wrap,.reminder-type-table{width:100%}
@media(max-width: 767px){.reminder-form-grid{grid-template-columns:1fr}.reminder-form-grid .span-2{grid-column:auto}.detail-summary{grid-template-columns:1fr}.type-toolbar{align-items:flex-start;flex-direction:column}.weekday-options :deep(.el-checkbox-button__inner){padding:8px 10px}}
</style>
