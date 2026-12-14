# 全局加载动画统一规范

## 公共入口

- `GlobalLoading.vue` 只在 `App.vue` 全局挂载一次，读取 `useLoadingStore` 的可见状态。
- `useLoadingStore` 管理全局请求；路由守卫仅在路由显式设置 `enableRouteLoading: true` 时提供切页反馈，默认关闭；显示延迟使用 `constants/loading.ts` 的 `GLOBAL_LOADING_SHOW_DELAY_MS`，当前为 5 秒，短请求不闪现遮罩。
- `useLoadingState` 管理局部异步状态，`useRefreshData` 管理刷新、缓存失效和提示。
- `v-tf-loading` 用于表格/列表区域刷新；`SectionLoading` 用于弹窗和非表格区块，`size="page"` 用于整页局部路由占位；`LoadingOverlay` 用于需要保留底层内容的区块遮罩；`InlineLoading` 用于短文本、图片占位和不支持内置 Loading 的按钮。
- `TableLoadingRow` 是原生表格行或空容器的公共兜底，不是已有数据刷新时的主视觉。`SectionLoading` 统一在挂载/卸载时登记和释放局部 Loading，`TableLoadingRow`、`LoadingOverlay` 通过内部的 `SectionLoading` 共用这一生命周期，不重复登记。

具体实现和审计入口由 [规范清单](standards-manifest.json) 登记，页面结构见 [页面结构规范](page-structure-standards.md)。

区块加载和区域刷新提示默认铺满当前容器的可用宽度，使用边框盒计算，转圈和文字在区域内居中。`SectionLoading` 统一维护区块宽度，包含表单的 flex 内容区，`LoadingOverlay`、`TableLoadingRow` 及业务页面不重复覆盖；`v-tf-loading` 和 `LoadingOverlay` 的背景遮罩与反馈层铺满目标区域的宽度和高度，背景只由遮罩承载，不另绘制居中的白色横条或卡片。按钮与 `InlineLoading` 随行内内容布局。

手机端（不超过 767px）的加载提示文字统一单行展示；超出实际可用空间时省略号收尾，保留完整文本及 `title`，不挤压圆环、不撑出容器。全屏提示、区域刷新及公共行内提示均使用此策略。桌面和平板的超长提示允许在可用宽度内换行。区域刷新文字受可见高度限制，完整文案可悬停查看。

公共加载提示文字统一使用 `--tf-loading-font-size`，当前为 12px，包括全屏主副标题、区域刷新、区块占位及行内提示。`InlineLoading` 的 small、medium、large 圆环分别为 14px、16px、18px，线宽统一为 2px，图文间距为 6px，均引用 `_variables.scss` 的公共 Loading 令牌。`SectionLoading` 的 compact、normal/page、large 分别映射上述圆环规格，字号保持一致。区域刷新使用 medium 规格；全屏装饰底圈随圆环缩放，三档直径分别为 36px、40px、44px，外侧光圈扩展 4px。业务页面不得覆盖这些规格。Element Plus 原生按钮的等待文案和图标继续遵循公共按钮尺寸规范。

## 统一与调整顺序

全站加载效果先按场景接入公共入口，再调整某个场景的视觉或行为。全屏、表格/列表、区块占位、区块覆盖和按钮反馈允许有不同表现，但同一场景必须共用同一个公共组件、指令或按钮原生状态；业务页面不得复制动画、遮罩、spinner、加载占位文案或另建私有样式。

统一顺序：

1. 盘点全站首次加载、刷新、弹窗/区块、保留内容的遮罩、按钮操作和静默请求。
2. 删除或迁移页面私有 Loader、纯文字加载提示、Element Plus `v-loading`、脚本注入的加载节点及重复动画；布局容器样式可以保留，但不能自行定义加载视觉。
3. 运行 `npm --prefix frontend run check:loading`，确认私有实现归零或均为规范中明确的公共场景实现。
4. 之后的业务效果调整只改对应公共场景入口和规范，不在单个业务页面私自覆盖。

审计门禁必须扫描 Vue SFC 模板、内联样式、独立 CSS/SCSS/Sass 与脚本生成的 DOM，拒绝未被公共 Loading 组件承载的纯文字“加载中”反馈、Element Plus `v-loading`、私有 spinner 样式和 Loading 动画关键帧。公共组件外围的布局可以按全屏、表格、区块和按钮场景适配，不要求这些场景看起来相同。

## 首次进入与已有数据刷新

| 场景 | 反馈与状态 |
| --- | --- |
| 首次进入或 F5 自动读取页面数据 | 主结果区从首次渲染进入等待。表格和手机卡片列表用 `TableLoadingRow`，其他区块用 `SectionLoading`。局部提示登记后抑制统一 API 的全局层 |
| 搜索、筛选、分页、切换 Tab、再次加载 | `v-tf-loading` 锁定表格或列表区域，已有数据保留，全屏层被公共仲裁抑制 |
| 顶部手动刷新 | 独立 `refreshing` 配合 `useRefreshData`；结果区显示等待时按钮保留原图标和禁用状态；由按钮承载等待时使用 `tf-button--refresh` 和内置 Loading |
| 弹窗详情或独立区块 | `SectionLoading`，请求显式关闭全局层，避免同时出现两套提示 |
| 整页局部异步路由占位 | `SectionLoading size="page"`，统一整页高度与表面，不另写私有 spinner 或占位动画 |
| 提交、删除、导入、导出、备份 | 按钮防重复状态，按实际操作范围选择局部反馈；全局长操作只允许已登记入口 |
| 后台轮询、健康检查、静默预取 | 显式 `showLoading: false`；失败记录必要日志，不打断用户操作 |

统一 Axios 默认纳入全局 Loading。关闭全局反馈时必须有合理的静默用途或局部承载，不得让用户主动操作无反馈。

自动读取的结果区在 setup 中以等待状态初始化，例如 `useLoadingState(true)`。等待覆盖列表所依赖的权限和筛选初始化，直到当前列表请求结束。缓存命中直接显示结果。权限拒绝、失败和取消均需收束等待。辅助选项和统计可以独立更新。必须先输入条件的页面沿用 `initial` 空状态，用户执行查询后才进入等待。路由守卫的全局反馈仍遵循统一延迟。

`v-tf-loading` 首次绑定为 true 只登记首屏状态；首次完成后再次从 false 进入 true 才显示刷新遮罩。首次绑定为 false 表示当前列表已就绪（包括缓存命中和条件挂载），下一次变为 true 立即显示区域反馈。表格和手机卡片首载由 `TableLoadingRow` 承载，显示期间登记局部 Loading。

遮罩仅覆盖表头、数据和列表范围，不挂在整个页面、搜索区或统计区。禁止通过 `loading ? [] : rows` 清空旧数据制造闪烁。已有数据刷新时，不能再叠加 `TableLoadingRow` 或其他 spinner。

区域刷新遮罩覆盖目标列表，反馈水平对齐列表中心。长表格滚动时，反馈优先靠近视口的垂直中心，并限制在列表与滚动容器的可见交集内。弹窗内的列表共用这一定位规则，转圈图标不参与压缩。反馈高度跟随被覆盖区域，不使用固定高度条带。页面不另设加载宽高或私有换行规则。

当空表刷新同时挂载 `TableLoadingRow` 和区域遮罩时，由 `styles.scss` 的公共规则隐藏占位内容并保留高度，只显示区域反馈。该规则使用 `visibility`，避免路由懒加载后组件的 `display: flex` 覆盖隐藏状态；不得在页面逐个补私有样式或新增 `!important`。

局部 Loading 激活时立即取消全局层的等待和离场过渡，局部结束后已被抑制的全局层保持隐藏。同一操作只显示一处等待。空列表用区块占位，保留旧数据时用区域遮罩，输入框和按钮同步保留操作状态。独立请求仍可在各自区域反馈。

## 顶部刷新

- 页面 `loading` 与按钮 `refreshing` 分开维护。
- `useRefreshData` 在刷新期间登记局部 Loading，调用真实加载函数；列表函数仍应维护表格区域状态；兼容静默加载函数时，区域指令或子列表的 `loading` 合并页面 `refreshing`，不得为“无全屏刷新”取消所有区域反馈。
- 使用成功文案“数据刷新成功”和失败文案“刷新失败，请重试”，调用时显式配置。
- 被调用函数失败必须抛出。提示由公共刷新或请求拦截器其中一层负责，避免重复；不能吞掉失败后弹成功。
- 刷新保留表格、卡片和图表，失效本模块必要缓存，父子页面暴露清晰刷新入口。

## 业务操作文案

等待提示必须说明正在做什么、处理什么对象。备份用“正在创建数据库备份…”或“正在创建完整备份…”，列表用“正在刷新备份列表…”，清理用“正在清理旧备份…”，工资计算用“正在计算工资…”。不得把提交、备份、上传、导入等操作写成“加载数据中”。同一页面的角色列表、库存明细、字段分组等区块分别指定对应对象，不得复用整页的泛化名称。

- 统一请求配置沿用唯一 `RequestConfig.loadingText`；不传时由 `utils/loading-text.ts` 按已登记业务资源和动作选择文案。特殊业务可显式覆盖，不在页面新建请求或 Loading 封装。
- 全局仲裁按任务独立保存文案：业务显式提示优先于自动写请求，自动写请求优先于自动读请求；同优先级显示最近登记任务。结束或取消只释放本任务，并切回仍在等待的任务文案。进度更新必须针对自己的任务标识，不能覆盖其他任务。
- 表格/列表指令使用 `{ active, text }`，例如 `v-tf-loading="{ active: loading || refreshing, text: '正在刷新员工列表...' }"`；布尔绑定仅保留公共兼容能力。文字用纯文本渲染，支持运行中更新。
- `TableLoadingRow`、`SectionLoading`、`LoadingOverlay` 在业务页显式传 `text`；公共表格透传 `loadingText`。仅展示动画、已有相邻说明的 `InlineLoading` 可以不带文字。
- 自动文案仅使用固定业务名称，不回显 URL、文件名、查询参数、请求体或凭据。无法识别的动作使用中性兜底，公共全局组件副标题不得暗示所有操作都是加载页面。

## 按钮和空容器

由 Element Plus 按钮承载等待时使用自身 `:loading`。刷新按钮使用 `tf-button--refresh`，通过公共样式让原图标原位旋转。由结果区或弹窗正文承载等待时，按钮保留禁用条件及原图标。保存、提交、上传也按同一操作一处等待的规则接入。

```vue
<el-button :loading="saving" :disabled="saving" @click="handleSave">
  {{ saving ? '保存中...' : '保存' }}
</el-button>
```

原生按钮或没有内置动画的自定义按钮使用公共 `InlineLoading`，并绑定禁用或防重复逻辑。

```vue
<InlineLoading text="保存中..." size="small" variant="inherit" />
```

原生表格行可用 `TableLoadingRow` 默认行模式，Element Plus 空容器可用 `mode="block"`。它们用于尚无旧数据的首载或确实没有区域遮罩的局部加载；已有数据刷新必须保留数据并使用 `v-tf-loading`，不能额外叠加 `TableLoadingRow`。

```vue
<el-table v-tf-loading="{ active: loading, text: '正在刷新员工列表...' }" :data="rows">
  <template #empty>
    <TableLoadingRow v-if="loading" mode="block" text="正在读取员工列表..." />
    <DataEmptyState v-else description="暂无数据" />
  </template>
</el-table>
```

`SectionLoading` 用于非表格/非列表块，不用作桌面表格的私有占位。需要保留区块现有内容且覆盖交互时使用 `LoadingOverlay`。禁止手写加载行、自定义 spinner、Element Plus `v-loading` 或业务页面调用 `ElLoading.service`。

## 规范页预览与例外

登录 `/standards` 的 Loading 演示必须通过同一 Store 和 App 中唯一的全局组件：等待公共延迟后，展示约 2 秒再结束。切换规范、关闭详情或卸载时清理定时器和操作；不得另建全屏组件，也不得降低生产显示延迟来迁就预览。

全局长操作例外包括规范页真实演示、数据优化页已登记的清理/批量合并/删除；它们与普通表格查询是不同操作。普通搜索、刷新和分页不得自行调用全屏 Loading。

仅确有业务语义的全局长操作和异步父级承载例外登记在 `frontend/scripts/check-loading-patterns.mjs`；不得以页面私有 Loader 或视觉样式作为例外。例外是只能减少的存量债务，不是可新增额度；最后一处移除时同步删除登记，不重建基线扩大上限。

2026-11-13 按钮存量已清零：17个文件的25处 Element Plus 按钮全部改用内置 `:loading`，保留原禁用条件、操作文案和失败重试，审计不再提供内联 spinner 迁移额度。数据检查的全量清理使用已有表格局部状态，删除重复全局触发；其余4处无局部状态的单组清理、合并及选中删除，以及规范页1处真实演示，仍保留精确登记，不能机械删除后让操作无反馈。按钮交互回归见 `permission-dialog-loading.spec.ts`，完整浏览器及验收边界见台账T14/T21。

## 审计与验收边界

执行 `npm --prefix frontend run check:loading` 及相关类型、UI 和行为测试。逐文件接入证据使用 `npm --silent --prefix frontend run check:loading -- --json`；统计包括 `LoadingOverlay`，按钮反馈与区域反馈分别列出。逐路由复核见[页面台账](page-audit-inventory.md#全量-loading-接入复核2026-11-11)。公共行为回归位于 `frontend/tests/global-loading.spec.ts`、`table-loading-directive.spec.ts`、`loading-store.spec.ts`、`loading-overlay.spec.ts`、`section-loading.spec.ts`、`table-loading-row.spec.ts`、`loading-text.spec.ts` 和 `api-loading.spec.ts`。后两者验证业务文案，以及真实 Axios 拦截器在模拟适配器下的并发、失败、取消、静默和重试生命周期；不访问业务 API。审计解析完整 Vue SFC 模板，检查全局唯一挂载、公共入口、重复动画、空容器、业务页泛化文案、按钮与已登记例外，解析失败必须失败。

`npm --prefix frontend run test:input-flows -- --loading-only` 使用真实表格、占位和区域指令，在全局样式之后懒加载占位组件，验证首载、空结果、空表刷新、保留数据刷新和失败结束；断言每次仅一个可见等待，隐藏占位仍保留高度。覆盖 Chromium 320/360/375/390/430/768/1024/1440px 明暗主题，在表格、普通区域及窄容器检查背景及反馈层铺满宽高且居中、手机单行省略、长中文/连续英文的桌面换行、完整文案保留、图标不变形和横向边界；真实表单还检查 `SectionLoading` 紧凑、普通、大号三种规格铺满内容区宽度。追加 `--ios` 覆盖 Xcode iPhone 模拟器 Safari，不能替代物理设备。完整 `--overlays` 回归也包含布局用例，沿用五视口矩阵。

同一浏览器入口还验证公共弹窗内长列表滚动时，反馈水平居中并留在正文的可见范围。

商品收银用 `node frontend/scripts/test-checkout-order.mjs --cashier-loading-only --viewports=375,768,1440` 验证空列表再次检索时只显示一条等待提示，检索按钮在请求期间禁用，响应后恢复检索。图标选择器以延迟请求验证防抖和请求阶段的提示互斥，见 `frontend/tests/icon-picker.spec.ts`。

权限管理的角色列表和角色分配列表统一维护请求状态，不以“静默加载”参数关闭首载、检索、重置或分页反馈。角色首载从字段配置等待阶段使用原表格的 `TableLoadingRow`，角色查询与统计并行；已有数据刷新使用原 `v-tf-loading`。列表请求显式关闭全局层，并各自复用 `useLatestRequest`，旧请求结束不能释放新请求的加载状态。字段初始化或当前请求失败结束等待，卸载取消请求；行为回归见 `frontend/tests/permission-lists-loading.spec.ts`。

型号管理首屏通过公共 `Pagination` 请求 20 条记录，仍可切换每页条数。列表与统计并行，表格等待由最新列表请求管理。首载复用 `TableLoadingRow`，已有数据刷新复用 `v-tf-loading`，顶部按钮使用 `useRefreshData` 报告列表刷新结果。

静态检查不能证明每个页面的加载粒度或视觉正确。浏览器分别验证首屏短/长请求、保留数据刷新、失败、取消、连续点击、卸载清理及全局/局部互斥，不以历史使用数量或审计通过代替实际验收。

`mobile-card-workflows.spec.ts` 暂缓字段权限和推荐列表响应，验证首次等待贯穿两个阶段，失败显示错误，重试成功且为空时才显示空状态。公共浏览器回归同时检查 `MobileTable` 在手机卡片和桌面表格中的首载、空结果和刷新互斥。
