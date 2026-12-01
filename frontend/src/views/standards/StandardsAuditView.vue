<template>
  <div class="standards-audit-view admin-page">
    <PermissionGate
      :can-view="canView"
      mode="denied"
      module-key="standards"
      module-name="规范与审计"
      permission-code="standards:view"
    >
      <PageHeader
        icon="fas fa-clipboard-check"
        title="规范与审计"
        description="统一查看规范、公共实现、审计入口和页面接入范围"
      >
        <template #actions>
          <el-button
            type="info"
            plain
            @click="resetFilters"
          >
            <i class="fas fa-rotate-right" />
            重置筛选
          </el-button>
        </template>
      </PageHeader>

      <div class="standards-audit-content admin-page-content">
        <div
          class="stats-cards"
          role="region"
          aria-label="规范统计"
          tabindex="0"
        >
          <div class="stat-card stat-card--primary">
            <div class="stat-icon">
              <i class="fas fa-layer-group" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ standardsCatalog.length }}
              </div>
              <div class="stat-label">
                规范总数
              </div>
            </div>
          </div>
          <div class="stat-card stat-card--success">
            <div class="stat-icon">
              <i class="fas fa-check-circle" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ configuredCount }}
              </div>
              <div class="stat-label">
                已配置审计
              </div>
            </div>
          </div>
          <div class="stat-card stat-card--info">
            <div class="stat-icon">
              <i class="fas fa-sitemap" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ standardCategories.length }}
              </div>
              <div class="stat-label">
                规范分类
              </div>
            </div>
          </div>
          <div class="stat-card stat-card--warning">
            <div class="stat-icon">
              <i class="fas fa-file-alt" />
            </div>
            <div class="stat-content">
              <div class="stat-value">
                {{ sourceCount }}
              </div>
              <div class="stat-label">
                公共实现入口
              </div>
            </div>
          </div>
        </div>

        <div class="standards-toolbar admin-panel">
          <div class="standards-toolbar__search">
            <el-input
              v-model="keyword"
              clearable
              placeholder="搜索规范名称、文档或审计命令"
            >
              <template #prefix>
                <i class="fas fa-search" />
              </template>
            </el-input>
          </div>
          <div class="standards-toolbar__status">
            <el-tag
              type="success"
              effect="light"
            >
              权威来源：standards-manifest.json
            </el-tag>
            <el-tag
              type="info"
              effect="plain"
            >
              页面台账：page-audit-inventory.md
            </el-tag>
          </div>
        </div>

        <div class="standards-layout">
          <aside class="standards-categories admin-panel">
            <div class="standards-categories__title">
              规范分类
            </div>
            <el-button
              class="standards-category tf-button--pill-filter"
              :class="{ 'is-active': activeCategory === '全部' }"
              @click="activeCategory = '全部'"
            >
              <span><i class="fas fa-border-all" />全部规范</span>
              <strong>{{ standardsCatalog.length }}</strong>
            </el-button>
            <el-button
              v-for="category in standardCategories"
              :key="category"
              class="standards-category tf-button--pill-filter"
              :class="{ 'is-active': activeCategory === category }"
              @click="activeCategory = category"
            >
              <span><i :class="categoryIcon(category)" />{{ category }}</span>
              <strong>{{ categoryCounts[category] }}</strong>
            </el-button>
          </aside>

          <section class="standards-list admin-panel admin-table-panel">
            <div class="section-title">
              <i class="fas fa-list-check" />
              规范清单
              <span class="record-count">共 {{ filteredStandards.length }} 项</span>
            </div>

            <DataEmptyState
              v-if="filteredStandards.length === 0"
              state="filtered"
              title="没有匹配的规范"
              description="请调整分类或搜索关键字"
              size="compact"
            />

            <div
              v-else
              class="standards-grid"
            >
              <article
                v-for="standard in filteredStandards"
                :key="standard.id"
                class="standard-card"
              >
                <div class="standard-card__head">
                  <div
                    class="standard-card__icon"
                    :class="`standard-card__icon--${standard.previewKind}`"
                  >
                    <i :class="previewIcon(standard.previewKind)" />
                  </div>
                  <div class="standard-card__title-wrap">
                    <h2>{{ standard.title }}</h2>
                    <span>{{ standard.document }}</span>
                  </div>
                  <el-tag
                    size="small"
                    type="success"
                  >
                    {{ standard.status }}
                  </el-tag>
                </div>

                <p class="standard-card__summary">
                  {{ standard.summary }}
                </p>

                <div class="standard-card__meta">
                  <span><i class="fas fa-tags" />{{ standard.category }}</span>
                  <span><i class="fas fa-shield-check" />{{ standard.checks.length }} 项审计</span>
                  <span><i class="fas fa-code" />{{ standard.publicSources.length }} 个入口</span>
                </div>

                <div class="standard-card__actions card-actions tf-actions--fit-row">
                  <el-button
                    type="info"
                    class="tf-button--view"
                    @click="openDetail(standard)"
                  >
                    <i class="fas fa-eye" />查看规范
                  </el-button>
                  <el-button
                    type="default"
                    class="tf-button--neutral"
                    plain
                    @click="copyDocumentPath(standard)"
                  >
                    <i class="fas fa-link" />复制路径
                  </el-button>
                </div>
              </article>
            </div>
          </section>
        </div>

        <div class="standards-note admin-panel">
          <i class="fas fa-circle-info" />
          <span>此页面以规范文档和 `standards-manifest.json` 为权威来源；审计命令需在项目环境执行，页面状态不替代静态审计结果。新增或删除规范、页面、Tab、弹窗和组件时，必须同步更新规范清单与页面台账。</span>
        </div>
      </div>
    </PermissionGate>

    <MobileDialog
      v-model="detailVisible"
      :title="selectedStandard?.title || '规范详情'"
      width="920px"
      max-width="calc(100vw - 32px)"
      dialog-class="standards-detail-dialog"
      :show-default-footer="false"
      @close="stopPreviewLoading"
    >
      <template v-if="selectedStandard">
        <div class="standard-detail">
          <div class="standard-detail__head">
            <el-tag type="primary">
              {{ selectedStandard.category }}
            </el-tag>
            <code>{{ selectedStandard.document }}</code>
            <el-tag type="success">
              {{ selectedStandard.status }}
            </el-tag>
          </div>

          <div class="standard-detail__preview">
            <div class="standard-detail__label">
              效果预览
            </div>
            <div class="preview-stage">
              <div class="preview-context">
                <strong>{{ selectedStandard.title }} · 对应规范效果</strong>
                <p>{{ selectedDocumentSummary || selectedStandard.summary }}</p>
              </div>
              <div
                v-if="selectedStandard.previewKind === 'button'"
                class="admin-table-panel"
              >
                <div class="section-title">
                  <span>表格批量操作</span>
                  <div class="section-actions batch-actions-buttons">
                    <el-button @click="previewButtonAction('清空选择')">
                      清空选择
                    </el-button>
                    <el-button
                      type="primary"
                      @click="previewButtonAction('批量设置')"
                    >
                      批量设置
                    </el-button>
                  </div>
                </div>
                <div class="section-title">
                  <span>批量操作：显式小号演示</span>
                  <div
                    class="section-actions batch-actions-buttons"
                    data-size="small"
                    data-button-size-preview
                  >
                    <el-button
                      class="tf-button--neutral"
                      @click="previewButtonAction('小号清空选择')"
                    >
                      清空选择
                    </el-button>
                    <el-button
                      class="table-action--finance"
                      @click="previewButtonAction('小号批量打款')"
                    >
                      批量打款
                    </el-button>
                  </div>
                </div>
              </div>
              <div
                v-if="selectedStandard.previewKind === 'button'"
                class="preview-button-row"
              >
                <el-button
                  type="primary"
                  class="tf-button--save"
                  @click="previewButtonAction('默认紧凑规格')"
                >
                  默认小号
                </el-button>
                <el-button
                  type="primary"
                  class="tf-button--compact"
                  @click="previewButtonAction('紧凑快捷命令')"
                >
                  紧凑快捷命令
                </el-button>
                <el-button
                  class="tf-button--compact tf-button--soft-primary"
                  @click="previewButtonAction('浅色快捷命令')"
                >
                  <i class="fas fa-box-open" />
                  浅色快捷命令
                </el-button>
                <el-button
                  type="success"
                  class="tf-button--complete"
                  @click="previewButtonAction('完成')"
                >
                  完成
                </el-button>
                <el-button
                  type="danger"
                  class="tf-button--delete"
                  @click="previewButtonAction('删除')"
                >
                  删除
                </el-button>
                <el-button
                  size="small"
                  data-button-size-preview
                  class="tf-button--export"
                  @click="previewButtonAction('显式小号规格演示')"
                >
                  显式小号
                </el-button>
                <el-button
                  v-if="isMobile || isTablet"
                  native-type="button"
                  class="tf-button--menu"
                  aria-label="菜单按钮演示"
                  @click="previewButtonAction('菜单按钮')"
                >
                  <IconRenderer
                    :svg="menuBarsIcon"
                    aria-hidden="true"
                  />
                </el-button>
                <el-tag
                  v-if="previewButtonResult"
                  type="success"
                >
                  {{ previewButtonResult }}
                </el-tag>
                <PublicPriceHeader
                  class="preview-price-header"
                  title="报价页头按钮声明预览"
                  :action-width="isMobile ? 80 : 112"
                  action-size="small"
                  data-button-size-preview
                >
                  <template #actions>
                    <el-button
                      v-for="label in ['使用须知', '在库型号', '二手机', '保存图片']"
                      :key="label"
                      native-type="button"
                      class="price-header-action tf-button--export"
                      @click="previewButtonAction(label)"
                    >
                      <i class="fas fa-download btn-icon" />
                      <span class="btn-text">{{ label }}</span>
                    </el-button>
                  </template>
                </PublicPriceHeader>
              </div>
              <div
                v-if="selectedStandard.previewKind === 'button'"
                class="preview-button-row"
              >
                <el-button
                  native-type="button"
                  class="tf-button--h5-action tf-button--h5-action-neutral"
                  @click="previewButtonAction('手机端取消')"
                >
                  手机端取消
                </el-button>
                <el-button
                  native-type="button"
                  class="tf-button--h5-action tf-button--h5-action-primary"
                  @click="previewButtonAction('手机端确认')"
                >
                  手机端确认
                </el-button>
                <el-button
                  native-type="button"
                  :class="['tf-button--pill-filter', { 'is-active': previewPillActive }]"
                  @click="previewPillActive = !previewPillActive"
                >
                  筛选胶囊
                </el-button>
                <el-button
                  native-type="button"
                  class="tf-button--icon-badge"
                  title="图标角标删除演示"
                  aria-label="图标角标删除演示"
                  @click="previewButtonAction('图标角标')"
                >
                  <i class="fas fa-xmark" />
                </el-button>
                <el-button
                  native-type="button"
                  class="tf-button--h5-header"
                  title="商城页头分享"
                  aria-label="商城页头分享"
                  @click="previewButtonAction('商城页头分享')"
                >
                  <i class="fas fa-share-alt" />
                </el-button>
                <el-button
                  native-type="button"
                  class="tf-button--cart"
                  link
                  title="加入购物车"
                  aria-label="加入购物车"
                  @click="previewButtonAction('加入购物车')"
                >
                  <i class="fas fa-shopping-cart" />
                </el-button>
                <el-button
                  native-type="button"
                  class="tf-button--content tf-button--media-tile"
                  title="媒体缩略图预览"
                  aria-label="媒体缩略图预览"
                  @click="previewButtonAction('媒体缩略图')"
                >
                  <i class="fas fa-image" />
                </el-button>
                <el-button
                  native-type="button"
                  class="tf-button--scanner-control"
                  :aria-pressed="previewPillActive"
                  @click="previewPillActive = !previewPillActive"
                >
                  扫码控制
                </el-button>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'dialog'"
                class="preview-dialog-box"
              >
                <strong>统一模态框标题</strong>
                <p>正文区域使用公共间距；手机底部按钮等宽单行，高约 30～32px、字号 12px、间距 6px，每个最宽 150px，空间不足时等分收缩，整组居中。</p>
                <div class="tf-dialog-toolbar">
                  <el-button
                    type="primary"
                    @click="previewDialogAction('上传图片')"
                  >
                    上传图片
                  </el-button>
                  <el-button
                    type="success"
                    @click="previewDialogAction('下载选中')"
                  >
                    下载选中
                  </el-button>
                </div>
                <div class="tf-dialog-actions preview-dialog-actions">
                  <el-button
                    class="tf-button--neutral"
                    @click="previewDialogAction('取消')"
                  >
                    取消
                  </el-button>
                  <el-button
                    type="primary"
                    class="tf-button--save"
                    @click="previewDialogAction('确认')"
                  >
                    确认
                  </el-button>
                </div>
                <el-tag
                  v-if="previewDialogResult"
                  type="success"
                >
                  {{ previewDialogResult }}
                </el-tag>
              </div>
              <template v-else-if="selectedStandard.previewKind === 'table'">
                <div class="preview-button-row">
                  <span>卡片与列表编号</span>
                  <span class="table-number-badge">1</span>
                  <span class="table-number-badge">99999</span>
                </div>
                <el-table
                  v-table-double-tap="previewTapOptions"
                  :data="previewRows"
                  class="data-table admin-data-table standards-preview-table"
                  border
                  stripe
                  table-layout="fixed"
                  :fit="true"
                  @row-dblclick="previewDoubleClick"
                >
                  <el-table-column
                    type="index"
                    label="序号"
                    :width="$getNumberColumnWidth((previewRows || []).map((_row, $index) => $index + 1), 70)"
                    align="center"
                  >
                    <template #default="{ $index }">
                      <span class="table-number-badge">{{ $index + 1 }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column
                    prop="field"
                    label="字段"
                    min-width="150"
                    class-name="complete-text-column"
                  >
                    <template #default="{ row }">
                      <el-button
                        class="table-inline-action table-action--view"
                        native-type="button"
                        @click="togglePreviewDetail"
                      >
                        {{ row.field }}
                      </el-button>
                    </template>
                  </el-table-column>
                  <el-table-column
                    label="状态"
                    width="90"
                    align="center"
                  >
                    <template #default="{ row }">
                      <el-tag
                        size="small"
                        type="success"
                      >
                        {{ row.status }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column
                    v-if="!isMobile"
                    label="操作"
                    :width="previewActionColumnWidth"
                    class-name="actions-column"
                    align="center"
                  >
                    <template #default>
                      <div class="table-actions">
                        <el-button
                          type="info"
                          class="table-action table-action--view"
                          @click.stop="togglePreviewDetail"
                        >
                          <i class="fas fa-eye" />
                          查看
                        </el-button>
                      </div>
                    </template>
                  </el-table-column>
                </el-table>
                <RecordDetailDialog
                  v-model="previewDetailVisible"
                  title="设备详情（预览）"
                  :record="previewDetailRow"
                  :fields="previewDetailFields"
                  :has-actions="false"
                />
              </template>
              <div
                v-else-if="selectedStandard.previewKind === 'search'"
                class="preview-search"
              >
                <el-input
                  v-model="previewSearchKeyword"
                  placeholder="统一搜索入口"
                  clearable
                  @keyup.enter="runSearchPreview"
                />
                <el-button
                  type="primary"
                  class="tf-button--save"
                  @click="runSearchPreview"
                >
                  搜索
                </el-button>
                <el-tag
                  v-if="previewSearchResult"
                  type="info"
                >
                  {{ previewSearchResult }}
                </el-tag>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'form'"
                class="preview-form"
              >
                <label>字段名称<el-input v-model="previewFormName" /></label>
                <label>金额（整数不补零）<AmountInput
                  v-model="previewFormAmount"
                  :min="0"
                /></label>
                <label>选项<el-select v-model="previewFormOption"><el-option
                  label="统一选项"
                  value="统一选项"
                /><el-option
                  label="备用选项"
                  value="备用选项"
                /></el-select></label>
                <label>可见范围
                  <el-radio-group
                    v-model="previewFormSegment"
                    class="tf-state-selector"
                  >
                    <el-radio-button value="public">
                      公开
                    </el-radio-button>
                    <el-radio-button value="private">
                      私有
                    </el-radio-button>
                  </el-radio-group>
                </label>
                <label>同行只读信息
                  <span class="tf-control-display tf-control-display--accent">↓ 最新优先</span>
                  <el-tag
                    size="small"
                    type="success"
                  >免费</el-tag>
                  <el-tag
                    size="small"
                    type="warning"
                  >收费</el-tag>
                  <span class="tf-control-display tf-control-display--accent tf-control-display--compact">
                    <span class="tf-control-display__text">SO38cc…361697</span>
                  </span>
                </label>
                <div class="preview-form__actions">
                  <el-button
                    type="primary"
                    class="tf-button--save"
                    @click="submitFormPreview"
                  >
                    提交演示
                  </el-button>
                  <el-tag
                    v-if="previewFormSubmitted"
                    type="success"
                  >
                    表单校验通过
                  </el-tag>
                </div>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'time'"
                class="preview-time"
              >
                <div class="preview-time__timezone">
                  <i class="fas fa-location-dot" />
                  <span>业务时区</span>
                  <strong>Asia/Shanghai（北京时间）</strong>
                </div>
                <div class="preview-time__values">
                  <div>
                    <span>日期</span>
                    <strong>{{ previewTimeDate }}</strong>
                    <code>TIME_FORMATS.DATE</code>
                  </div>
                  <div>
                    <span>日期时间</span>
                    <strong>{{ previewTimeDateTime }}</strong>
                    <code>TIME_FORMATS.DATETIME</code>
                  </div>
                </div>
                <div class="preview-time__actions">
                  <el-button
                    type="primary"
                    class="tf-button--save"
                    @click="refreshTimePreview"
                  >
                    <i class="fas fa-rotate-right" />刷新北京时间
                  </el-button>
                  <el-tag type="info">
                    统一入口：TimeUtil
                  </el-tag>
                </div>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'rich-content'"
                class="preview-rich-content"
              >
                <div
                  class="preview-rich-content__toolbar"
                  aria-label="富文本编辑工具栏预览"
                >
                  <el-button
                    circle
                    text
                    aria-label="标题"
                  >
                    <i class="fas fa-heading" />
                  </el-button>
                  <el-button
                    circle
                    text
                    aria-label="加粗"
                  >
                    <i class="fas fa-bold" />
                  </el-button>
                  <el-button
                    circle
                    text
                    aria-label="插入图片"
                  >
                    <i class="fas fa-image" />
                  </el-button>
                  <el-button
                    circle
                    text
                    aria-label="插入视频"
                  >
                    <i class="fas fa-video" />
                  </el-button>
                  <el-button
                    circle
                    text
                    aria-label="插入表格"
                  >
                    <i class="fas fa-table" />
                  </el-button>
                </div>
                <article class="preview-rich-content__body">
                  <div>
                    <el-tag
                      type="warning"
                      size="small"
                    >
                      置顶公告
                    </el-tag>
                    <el-tag
                      type="success"
                      size="small"
                    >
                      安全净化
                    </el-tag>
                  </div>
                  <h3>活动安排与图片说明</h3>
                  <p>正文由统一 RichContent 组件展示，图片、视频和排版内容在手机端自适应。</p>
                  <div class="preview-rich-content__media">
                    <i class="fas fa-photo-film" />
                    <span>图片 / 视频媒体区域</span>
                  </div>
                </article>
                <div class="preview-rich-content__footer">
                  <span><i class="fas fa-shield-halved" /> 服务端与前端双重净化</span>
                  <span><i class="fas fa-mobile-screen" /> 响应式展示</span>
                </div>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'rules'"
                class="preview-rules"
              >
                <div class="preview-rules__head">
                  <i class="fas fa-list-check" />
                  <strong>{{ selectedStandard.title }}关键规则</strong>
                </div>
                <ul>
                  <li
                    v-for="requirement in activeDocumentRequirements.slice(0, previewPolicyExpanded ? undefined : 3)"
                    :key="requirement"
                  >
                    <i class="fas fa-check" />{{ requirement }}
                  </li>
                </ul>
                <div class="preview-rules__actions">
                  <el-button
                    class="tf-button--neutral"
                    @click="togglePolicyRequirements"
                  >
                    <i :class="previewPolicyExpanded ? 'fas fa-chevron-up' : 'fas fa-chevron-down'" />
                    {{ previewPolicyExpanded ? '收起规则' : '查看全部规则' }}
                  </el-button>
                  <el-tag type="info">
                    {{ selectedStandard.checks.length }} 项审计 · {{ selectedStandard.publicSources.length }} 个公共入口
                  </el-tag>
                </div>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'feedback'"
                class="preview-feedback"
              >
                <div class="preview-feedback__states">
                  <el-tag type="success">
                    成功提示
                  </el-tag>
                  <el-tag type="warning">
                    加载中
                  </el-tag>
                  <el-tag type="info">
                    空状态
                  </el-tag>
                </div>
                <div
                  v-if="selectedStandard.document === 'global-loading-standard.md'"
                  class="preview-loading-demo"
                >
                  <InlineLoading
                    v-if="previewLoadingActive"
                    text="全局 Loading 演示中"
                    size="small"
                  />
                  <el-button
                    type="primary"
                    class="tf-button--save"
                    :disabled="previewLoadingActive"
                    @click="runPreviewLoading"
                  >
                    <i class="fas fa-play" />
                    {{ previewLoadingActive ? '演示中...' : '演示 Loading' }}
                  </el-button>
                  <span class="preview-loading-demo__hint">等待全局显示延迟后展示遮罩，约 2 秒后结束</span>
                </div>
                <template v-else-if="selectedStandard.document === 'empty-state-standard.md'">
                  <DataEmptyState
                    v-if="!previewEmptyLoaded"
                    state="empty"
                    size="compact"
                    title="暂无演示数据"
                    description="点击按钮后展示加载完成状态"
                    action-text="重新加载"
                    @action="loadEmptyPreview"
                  />
                  <div
                    v-else
                    class="preview-result preview-result--success"
                  >
                    <i class="fas fa-check-circle" />已加载演示数据
                    <el-button
                      class="tf-button--neutral"
                      @click="previewEmptyLoaded = false"
                    >
                      恢复空状态
                    </el-button>
                  </div>
                </template>
                <div
                  v-else
                  class="preview-feedback__actions"
                >
                  <el-button
                    type="success"
                    class="tf-button--complete"
                    @click="showFeedbackPreview('success')"
                  >
                    成功提示
                  </el-button>
                  <el-button
                    type="warning"
                    class="tf-button--warning"
                    @click="showFeedbackPreview('warning')"
                  >
                    警告提示
                  </el-button>
                  <el-tag
                    v-if="previewFeedbackResult"
                    type="success"
                  >
                    {{ previewFeedbackResult }}
                  </el-tag>
                </div>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'security'"
                class="preview-security"
              >
                <i class="fas fa-shield-halved" /><span>用户 → 角色 → 权限 → 页面能力</span>
                <el-switch
                  v-model="previewSecurityAllowed"
                  active-text="已授权"
                  inactive-text="未授权"
                />
                <el-button
                  type="primary"
                  class="tf-button--manage"
                  @click="verifySecurityPreview"
                >
                  验证权限
                </el-button>
                <el-tag
                  v-if="previewSecurityResult"
                  :type="previewSecurityAllowed ? 'success' : 'danger'"
                >
                  {{ previewSecurityResult }}
                </el-tag>
              </div>
              <div
                v-else-if="selectedStandard.previewKind === 'runtime'"
                class="preview-runtime"
              >
                <code>npm run {{ selectedStandard.checks[0] || 'check:standards' }}</code>
                <el-button
                  type="primary"
                  class="tf-button--save"
                  @click="runRuntimePreview"
                >
                  运行演示审计
                </el-button>
                <el-tag :type="previewRuntimeResult ? 'success' : 'info'">
                  {{ previewRuntimeResult || '审计入口已登记' }}
                </el-tag>
              </div>
              <div
                v-else
                class="admin-page-content"
              >
                <PageHeader
                  icon="fas fa-layer-group"
                  title="统一页面结构"
                />
                <div class="tf-page-tabs tab-navigation">
                  <el-button
                    :type="previewPageTab === 'current' ? 'primary' : 'default'"
                    :aria-pressed="previewPageTab === 'current'"
                    @click="previewPageTab = 'current'"
                  >
                    当前页
                  </el-button>
                  <el-button
                    :type="previewPageTab === 'other' ? 'primary' : 'default'"
                    :aria-pressed="previewPageTab === 'other'"
                    @click="previewPageTab = 'other'"
                  >
                    其他页
                  </el-button>
                </div>
                <div class="tf-tab-content">
                  <div class="tf-tab-panel">
                    <el-tag type="info">
                      当前展示：{{ previewPageTab === 'current' ? '当前页' : '其他页' }}
                    </el-tag>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="standard-detail__columns">
            <section>
              <div class="standard-detail__label">
                规范说明
              </div>
              <InlineLoading
                v-if="documentLoading"
                text="正在读取规范正文"
                size="small"
              />
              <p v-else>
                {{ selectedDocumentSummary || selectedStandard.summary }}
              </p>
              <div class="standard-detail__label">
                规范要点
              </div>
              <ul class="standard-requirement-list">
                <li
                  v-for="requirement in (selectedDocumentRequirements.length ? selectedDocumentRequirements : selectedStandard.requirements)"
                  :key="requirement"
                >
                  {{ requirement }}
                </li>
              </ul>
              <div class="standard-detail__label">
                审计命令
              </div>
              <div class="standard-detail__chips">
                <code
                  v-for="check in selectedStandard.checks"
                  :key="check"
                >npm run {{ check }}</code>
              </div>
            </section>
            <section>
              <div class="standard-detail__label">
                公共实现入口
              </div>
              <ul class="standard-source-list">
                <li
                  v-for="source in selectedStandard.publicSources"
                  :key="source"
                >
                  <code>{{ source }}</code>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </template>
    </MobileDialog>
  </div>
</template>

<script setup lang="ts">
import { useMobileTableDetail } from '@/composables/useMobileTableDetail'
import type { RecordDetailField } from '@/types/component'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useNotification } from '@/composables/useNotification'
import { usePagePermissions } from '@/composables/usePagePermissions'
import { getAdaptiveActionColumnWidth } from '@/utils/table-layout'
import { TIME_FORMATS, TimeUtil } from '@/utils/time'
import { useLoadingStore } from '@/stores/loading'
import { GLOBAL_LOADING_SHOW_DELAY_MS } from '@/constants/loading'
import { useMobile } from '@/composables/mobile'
import IconRenderer from '@/components/IconRenderer.vue'
import menuBarsIcon from '@/assets/icons/menu-bars.svg?raw'
import { PermissionGate, PageHeader, PublicPriceHeader } from '@/components/base'
import MobileDialog from '@/components/MobileDialog.vue'
import DataEmptyState from '@/components/DataEmptyState.vue'
import InlineLoading from '@/components/InlineLoading.vue'
import {
  loadStandardDocument,
  standardCategories,
  standardsCatalog,
  type StandardCatalogItem,
  type StandardCategory,
  type StandardPreviewKind
} from '@/services/standards-catalog'

const { canView } = usePagePermissions('standards')
const { success, warning } = useNotification()
const loadingStore = useLoadingStore()
const { isMobile, isTablet } = useMobile()
const keyword = ref('')
const activeCategory = ref<'全部' | StandardCategory>('全部')
const detailVisible = ref(false)
const selectedStandard = ref<StandardCatalogItem | null>(null)
const selectedDocumentSummary = ref('')
const selectedDocumentRequirements = ref<string[]>([])
const documentLoading = ref(false)
const previewLoadingActive = ref(false)
const previewLoadingOperationId = 'standards-preview-loading'
let previewLoadingTimer: ReturnType<typeof setTimeout> | undefined
const previewButtonResult = ref('')
const previewPillActive = ref(true)
const previewDialogResult = ref('')
const previewSearchKeyword = ref('')
const previewSearchResult = ref('')
const previewFormName = ref('示例内容')
const previewFormAmount = ref<number | null | undefined>(225)
const previewFormOption = ref('统一选项')
const previewFormSubmitted = ref(false)
const previewFormSegment = ref('public')
const previewEmptyLoaded = ref(false)
const previewFeedbackResult = ref('')
const previewSecurityAllowed = ref(true)
const previewSecurityResult = ref('')
const previewRuntimeResult = ref('')
const previewPageTab = ref<'current' | 'other'>('current')
const previewTimeValue = ref(TimeUtil.now())
const previewTimeDate = computed(() => TimeUtil.format(previewTimeValue.value, TIME_FORMATS.DATE))
const previewTimeDateTime = computed(() => TimeUtil.format(previewTimeValue.value, TIME_FORMATS.DATETIME))
const previewPolicyExpanded = ref(false)
const previewRows = [{ field: '完整展示文本', status: '正常' }]
const { detailRow: previewDetailRow, detailVisible: previewDetailVisible, doubleTapOptions: previewTapOptions, handleRowDoubleClick: previewDoubleClick } = useMobileTableDetail({ enabled: true, rows: () => previewRows, getKey: row => row.field })
const previewDetailFields: RecordDetailField[] = [{ key: 'model', label: '型号', value: 'iPhone 15 Pro', visible: true }, { key: 'color', label: '颜色', value: '原色钛金属', visible: true }, { key: 'memory', label: '内存', value: '256G', visible: true }, { key: 'serial', label: '序列号', value: 'NEW-DEMO-001', visible: true, wide: true }]
const previewActionColumnWidth = computed(() => getAdaptiveActionColumnWidth(previewRows, [
  { label: '查看', visible: true }
]))
const activeDocumentRequirements = computed(() => selectedDocumentRequirements.value.length
  ? selectedDocumentRequirements.value
  : selectedStandard.value?.requirements || [])

const configuredCount = computed(() => standardsCatalog.filter(item => item.checks.length > 0).length)
const sourceCount = computed(() => new Set(standardsCatalog.flatMap(item => item.publicSources)).size)
const categoryCounts = computed(() => Object.fromEntries(
  standardCategories.map(category => [category, standardsCatalog.filter(item => item.category === category).length])
) as Record<StandardCategory, number>)

const filteredStandards = computed(() => {
  const normalizedKeyword = keyword.value.trim().toLowerCase()
  return standardsCatalog.filter((item) => {
    const matchesCategory = activeCategory.value === '全部' || item.category === activeCategory.value
    if (!matchesCategory) return false
    if (!normalizedKeyword) return true
    return [item.title, item.document, item.category, item.summary, ...item.requirements, ...item.checks, ...item.publicSources]
      .join(' ')
      .toLowerCase()
      .includes(normalizedKeyword)
  })
})

const resetFilters = () => {
  keyword.value = ''
  activeCategory.value = '全部'
}

const openDetail = async (standard: StandardCatalogItem) => {
  resetPreviewState()
  selectedStandard.value = standard
  selectedDocumentSummary.value = ''
  selectedDocumentRequirements.value = []
  documentLoading.value = true
  detailVisible.value = true
  try {
    const detail = await loadStandardDocument(standard.document, standard.summary, standard.requirements)
    if (selectedStandard.value?.document === standard.document) {
      selectedDocumentSummary.value = detail.summary
      selectedDocumentRequirements.value = detail.requirements
    }
  } finally {
    if (selectedStandard.value?.document === standard.document) documentLoading.value = false
  }
}

const togglePreviewDetail = () => {
  previewTapOptions.value.onDoubleTap(0)
}

const stopPreviewLoading = () => {
  if (previewLoadingTimer) {
    clearTimeout(previewLoadingTimer)
    previewLoadingTimer = undefined
  }
  if (loadingStore.isOperationLoading(previewLoadingOperationId)) {
    loadingStore.stopLoading(previewLoadingOperationId)
  }
  previewLoadingActive.value = false
}

const runPreviewLoading = () => {
  stopPreviewLoading()
  previewLoadingActive.value = true
  loadingStore.startLoading('规范预览：正在加载...', previewLoadingOperationId)
  previewLoadingTimer = setTimeout(() => {
    loadingStore.stopLoading(previewLoadingOperationId)
    previewLoadingTimer = undefined
    previewLoadingActive.value = false
  }, GLOBAL_LOADING_SHOW_DELAY_MS + 2200)
}

const resetPreviewState = () => {
  stopPreviewLoading()
  previewDetailVisible.value = false
  previewButtonResult.value = ''
  previewDialogResult.value = ''
  previewSearchKeyword.value = ''
  previewSearchResult.value = ''
  previewFormName.value = '示例内容'
  previewFormAmount.value = 225
  previewFormOption.value = '统一选项'
  previewFormSubmitted.value = false
  previewFormSegment.value = 'public'
  previewEmptyLoaded.value = false
  previewFeedbackResult.value = ''
  previewSecurityAllowed.value = true
  previewSecurityResult.value = ''
  previewRuntimeResult.value = ''
  previewPageTab.value = 'current'
  previewTimeValue.value = TimeUtil.now()
  previewPolicyExpanded.value = false
}

const previewButtonAction = (label: string) => {
  previewButtonResult.value = `已触发“${label}”按钮`
}

const previewDialogAction = (label: string) => {
  previewDialogResult.value = `已演示“${label}”操作`
  if (label === '确认') success('规范页已演示确认操作')
}

const runSearchPreview = () => {
  const keyword = previewSearchKeyword.value.trim()
  previewSearchResult.value = keyword ? `已返回“${keyword}”的演示结果` : '请输入关键词后搜索'
}

const submitFormPreview = () => {
  if (!previewFormName.value.trim()) {
    previewFormSubmitted.value = false
    warning('请先填写字段名称')
    return
  }
  previewFormSubmitted.value = true
}

const loadEmptyPreview = () => {
  previewEmptyLoaded.value = true
}

const showFeedbackPreview = (type: 'success' | 'warning') => {
  previewFeedbackResult.value = type === 'success' ? '成功通知已触发' : '警告通知已触发'
  if (type === 'success') success('规范页成功通知演示')
  else warning('规范页警告通知演示')
}

const verifySecurityPreview = () => {
  previewSecurityResult.value = previewSecurityAllowed.value ? '权限链路验证通过' : '当前账号无访问权限'
}

const runRuntimePreview = () => {
  previewRuntimeResult.value = '演示审计已执行'
}

const refreshTimePreview = () => {
  previewTimeValue.value = TimeUtil.now()
}

const togglePolicyRequirements = () => {
  previewPolicyExpanded.value = !previewPolicyExpanded.value
}

const copyDocumentPath = async (standard: StandardCatalogItem) => {
  const path = `docs/frontend/${standard.document}`
  try {
    await navigator.clipboard.writeText(path)
    success('规范路径已复制')
  } catch {
    warning(`请手动查看：${path}`)
  }
}

onBeforeUnmount(stopPreviewLoading)

const categoryIcon = (category: StandardCategory) => {
  const icons: Record<StandardCategory, string> = {
    '页面与布局': 'fas fa-table-columns',
    '视觉与组件': 'fas fa-palette',
    '数据与表格': 'fas fa-table-list',
    '数据与时间': 'fas fa-clock',
    '搜索与表单': 'fas fa-magnifying-glass',
    '反馈与交互': 'fas fa-bolt',
    '权限与安全': 'fas fa-shield-halved',
    '运行时与性能': 'fas fa-gauge-high'
  }
  return icons[category]
}

const previewIcon = (kind: StandardPreviewKind) => {
  const icons: Record<StandardPreviewKind, string> = {
    page: 'fas fa-layout',
    button: 'fas fa-hand-pointer',
    dialog: 'fas fa-window-maximize',
    table: 'fas fa-table-list',
    search: 'fas fa-magnifying-glass',
    form: 'fas fa-list-check',
    feedback: 'fas fa-bell',
    security: 'fas fa-shield-halved',
    runtime: 'fas fa-terminal',
    time: 'fas fa-clock',
    'rich-content': 'fas fa-file-pen',
    rules: 'fas fa-list-check'
  }
  return icons[kind]
}
</script>

<style scoped>
.standards-audit-content { display: flex; flex-direction: column; gap: var(--admin-panel-gap); }
.standards-toolbar { display: flex; align-items: center; justify-content: space-between; gap: var(--tf-space-4); padding: var(--admin-panel-padding); }
.standards-toolbar__search { flex: 1 1 360px; max-width: 560px; }
.standards-toolbar__status { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--tf-space-2); }
.standards-layout { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: var(--admin-panel-gap); align-items: start; }
.standards-categories { padding: var(--tf-space-3); }
.standards-categories__title { margin-bottom: var(--tf-space-2); color: var(--admin-section-title-color); font-size: var(--tf-font-label); font-weight: 700; }
.standards-category { display: flex; align-items: center; justify-content: space-between; width: 100%; cursor: pointer; text-align: left; }
.standards-category span { display: inline-flex; align-items: center; gap: var(--tf-space-2); }
.standards-category i { width: 16px; text-align: center; }
.standards-category strong { color: inherit; font-size: var(--tf-font-caption); }
.standards-list { min-width: 0; padding: var(--admin-table-panel-padding-y) var(--admin-table-panel-padding-x); }
.standards-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--tf-space-3); }
.standard-card { display: flex; min-width: 0; flex-direction: column; gap: var(--tf-space-3); padding: var(--tf-space-4); border: 1px solid var(--admin-table-panel-border); border-radius: var(--tf-radius-card); background: var(--color-bg-white); }
.standard-card:hover { border-color: var(--tf-button-primary-soft-border); box-shadow: var(--admin-interactive-hover-shadow); }
.standard-card__head { display: flex; align-items: flex-start; gap: var(--tf-space-2); }
.standard-card__icon { display: inline-flex; flex: 0 0 36px; width: 36px; height: 36px; align-items: center; justify-content: center; border-radius: var(--tf-radius-card); background: var(--tf-button-primary-soft-bg); color: var(--tf-button-primary-soft-color); }
.standard-card__icon--dialog { background: var(--tf-button-warning-soft-bg); color: var(--tf-button-warning-soft-color); }
.standard-card__icon--table { background: var(--tf-button-view-soft-bg); color: var(--tf-button-view-soft-color); }
.standard-card__icon--security { background: var(--tf-button-danger-soft-bg); color: var(--tf-button-danger-soft-color); }
.standard-card__title-wrap { min-width: 0; flex: 1; }
.standard-card h2 { margin: 0 0 var(--tf-space-1); color: var(--admin-section-title-color); font-size: var(--tf-font-body-lg); line-height: 1.35; }
.standard-card__title-wrap span { display: block; overflow: hidden; color: var(--tf-color-slate-500); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--tf-font-caption); text-overflow: ellipsis; white-space: nowrap; }
.standard-card__summary { min-height: 40px; margin: 0; color: var(--tf-color-slate-500); font-size: var(--tf-font-body); line-height: 1.55; }
.standard-card__meta { display: flex; flex-wrap: wrap; gap: var(--tf-space-2) var(--tf-space-3); color: var(--tf-color-slate-500); font-size: var(--tf-font-caption); }
.standard-card__meta span { display: inline-flex; align-items: center; gap: var(--tf-space-1); }
.standard-card__actions { margin-top: auto; }
.standards-note { display: flex; align-items: flex-start; gap: var(--tf-space-2); padding: var(--tf-space-3); color: var(--tf-color-slate-500); font-size: var(--tf-font-caption); line-height: 1.6; }
.standards-note i { flex: 0 0 auto; margin-top: var(--tf-space-1); color: var(--tf-button-primary-soft-color); }
.standard-detail { display: flex; flex-direction: column; gap: var(--tf-space-5); }
.standard-detail__head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--tf-space-2); }
.standard-detail__head code, .standard-detail__chips code { padding: var(--tf-space-1) var(--tf-space-2); border-radius: var(--tf-radius-compact); background: var(--tf-color-slate-100); color: var(--tf-color-slate-600); font-size: var(--tf-font-caption); }
.standard-detail__label { margin-bottom: var(--tf-space-2); color: var(--admin-section-title-color); font-size: var(--tf-font-body); font-weight: 700; }
.preview-stage { min-height: 108px; padding: var(--tf-space-4); border: 1px solid var(--admin-table-panel-border); border-radius: var(--tf-radius-card); background: var(--tf-color-slate-50); }
.preview-context { display: grid; gap: var(--tf-space-1); margin-bottom: var(--tf-space-3); padding-bottom: var(--tf-space-3); border-bottom: 1px solid var(--tf-color-slate-200); }
.preview-context strong { color: var(--admin-section-title-color); font-size: var(--tf-font-body); }
.preview-context p { margin: 0; color: var(--tf-color-slate-500); font-size: var(--tf-font-caption); line-height: var(--tf-line-height-body); }
.preview-button-row, .preview-search, .preview-feedback, .preview-security, .preview-runtime { display: flex; align-items: center; flex-wrap: wrap; gap: var(--tf-space-2); }
.preview-price-header { flex-basis: 100%; min-width: 0; }
.preview-feedback { flex-direction: column; align-items: stretch; }
.preview-feedback__states, .preview-loading-demo, .preview-feedback__actions, .preview-form__actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--tf-space-2); }
.preview-loading-demo { padding-top: var(--tf-space-2); border-top: 1px solid var(--tf-color-slate-200); }
.preview-loading-demo__hint { color: var(--tf-color-slate-500); font-size: var(--tf-font-caption); }
.preview-time { display: grid; gap: var(--tf-space-3); }
.preview-time__timezone, .preview-time__actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--tf-space-2); }
.preview-time__timezone { color: var(--tf-color-slate-600); font-size: var(--tf-font-body); }
.preview-time__timezone i { color: var(--tf-color-sky-700); }
.preview-time__timezone strong { color: var(--tf-color-slate-800); }
.preview-time__values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--tf-space-3); }
.preview-time__values > div { display: grid; min-width: 0; gap: var(--tf-space-1); padding: var(--tf-space-3); border: 1px solid var(--tf-color-border-slate); border-radius: var(--tf-radius-control); background: var(--color-bg-white); }
.preview-time__values span { color: var(--tf-color-slate-500); font-size: var(--tf-font-caption); }
.preview-time__values strong { color: var(--tf-color-slate-800); font-size: var(--tf-font-body); font-variant-numeric: tabular-nums; }
.preview-time__values code { color: var(--tf-color-sky-700); font-size: var(--tf-font-caption); }
.preview-rules { display: grid; gap: var(--tf-space-3); }
.preview-rich-content { display: grid; gap: var(--tf-space-3); min-width: 0; }
.preview-rich-content__toolbar { display: flex; flex-wrap: wrap; gap: var(--tf-space-1); padding: var(--tf-space-2); border: 1px solid var(--tf-color-border-muted); border-radius: var(--tf-radius-control); background: var(--tf-color-slate-50); }
.preview-rich-content__body { display: grid; gap: var(--tf-space-2); padding: var(--tf-space-4); border: 1px solid var(--tf-color-border-muted); border-radius: var(--tf-radius-control); background: var(--tf-color-white); }
.preview-rich-content__body > div:first-child { display: flex; flex-wrap: wrap; gap: var(--tf-space-2); }
.preview-rich-content__body h3 { margin: 0; color: var(--tf-color-heading); font-size: var(--tf-font-body-lg); }
.preview-rich-content__body p { margin: 0; color: var(--tf-color-muted); line-height: var(--tf-line-height-body); }
.preview-rich-content__media { display: flex; min-height: 76px; align-items: center; justify-content: center; gap: var(--tf-space-2); border: 1px dashed var(--tf-color-slate-300); border-radius: var(--tf-radius-control); color: var(--tf-color-slate-500); }
.preview-rich-content__footer { display: flex; flex-wrap: wrap; gap: var(--tf-space-4); color: var(--tf-color-muted); font-size: var(--tf-font-caption); }
.preview-rules__head, .preview-rules__actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--tf-space-2); }
.preview-rules__head { color: var(--tf-button-primary-soft-color); font-size: var(--tf-font-body); }
.preview-rules__head i { font-size: var(--tf-type-scale-16); }
.preview-rules ul { display: grid; gap: var(--tf-space-2); margin: 0; padding: 0; list-style: none; }
.preview-rules li { display: flex; align-items: flex-start; gap: var(--tf-space-2); color: var(--tf-color-slate-600); font-size: var(--tf-font-body); line-height: var(--tf-line-height-body); }
.preview-rules li i { flex: 0 0 auto; margin-top: var(--tf-space-1); color: var(--tf-button-success-soft-color); }
.preview-form__actions { grid-column: 1 / -1; }
.preview-result { display: flex; align-items: center; flex-wrap: wrap; gap: var(--tf-space-2); min-height: 128px; justify-content: center; color: var(--tf-button-success-soft-color); font-size: var(--tf-font-body); font-weight: 600; }
.preview-result--success i { font-size: var(--tf-type-scale-20); }
.preview-security { flex-wrap: wrap; }
.preview-dialog-box { max-width: 520px; padding: var(--tf-space-3); border: 1px solid var(--tf-color-slate-200); border-radius: var(--tf-radius-card); background: var(--color-bg-white); box-shadow: var(--admin-interactive-hover-shadow); }
.preview-dialog-box p { margin: var(--tf-space-2) 0 var(--tf-space-3); color: var(--tf-color-slate-500); font-size: var(--tf-font-body); }
.preview-dialog-actions { margin-top: var(--tf-space-1); }
.preview-table-detail { padding: var(--tf-space-3); border-top: 1px solid var(--tf-color-slate-200); background: var(--tf-button-view-soft-bg); color: var(--tf-color-slate-600); }
.preview-table-detail__head { display: flex; align-items: center; justify-content: space-between; gap: var(--tf-space-2); margin-bottom: var(--tf-space-2); color: var(--tf-button-view-soft-color); }
.preview-table-detail__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--tf-space-2); font-size: var(--tf-font-caption); }
.preview-search .el-input { max-width: 320px; }
.preview-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--tf-space-3); }
.preview-form label { display: flex; flex-direction: column; gap: var(--tf-space-1); color: var(--tf-color-slate-600); font-size: var(--tf-font-label); }
.preview-security { padding: var(--tf-space-4); border: 1px dashed var(--tf-button-danger-soft-border); border-radius: var(--tf-radius-control); background: var(--tf-button-danger-soft-bg); color: var(--tf-button-danger-soft-color); }
.preview-security i { font-size: var(--tf-type-scale-22); }
.preview-runtime { justify-content: space-between; }
.preview-runtime code { padding: var(--tf-space-2) var(--tf-space-3); border-radius: var(--tf-radius-control); background: var(--tf-color-slate-900); color: var(--tf-color-slate-100); font-size: var(--tf-font-caption); }
.standard-detail__columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--tf-space-5); }
.standard-detail__columns p { margin: 0; color: var(--tf-color-slate-500); font-size: var(--tf-font-body); line-height: 1.6; }
.standard-requirement-list { display: flex; flex-direction: column; gap: var(--tf-space-2); margin: 0 0 var(--tf-space-4); padding-left: var(--tf-space-5); color: var(--tf-color-slate-600); font-size: var(--tf-font-body); line-height: 1.55; }
.standard-detail__chips { display: flex; flex-wrap: wrap; gap: var(--tf-space-1); }
.standard-source-list { display: flex; max-height: 190px; flex-direction: column; gap: var(--tf-space-1); margin: 0; padding-left: var(--tf-space-4); overflow: auto; }
.standard-source-list code { color: var(--tf-color-slate-600); font-size: var(--tf-font-caption); word-break: break-all; }

@media (max-width: 767px) {
  .standards-toolbar { align-items: stretch; flex-direction: column; }
  .standards-toolbar__search { max-width: none; }
  .standards-toolbar__status { justify-content: flex-start; }
  .standards-layout { grid-template-columns: 1fr; }
  .standards-categories { display: flex; gap: var(--tf-space-2); overflow-x: auto; padding: var(--tf-space-2); }
  .standards-categories__title { display: none; }
  .standards-category { flex: 0 0 auto; width: auto; white-space: nowrap; }
  .standards-category strong { margin-left: var(--tf-space-2); }
  .standards-grid { grid-template-columns: 1fr; }
  .standard-detail__columns, .preview-form { grid-template-columns: 1fr; }
  .preview-table-detail__grid { grid-template-columns: 1fr; }
  .preview-time__values { grid-template-columns: 1fr; }
}
</style>
