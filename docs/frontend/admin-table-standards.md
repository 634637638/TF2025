# 后台卡片与表格统一规范

> 状态：强制执行  
> 视觉基准：综合查询 `/query`  
> 适用范围：后台管理页面的页面留白、统计卡片、搜索卡片、列表卡片和数据表格

## 1. 目标

后台页面的卡片间距、圆角、背景、表格字体、行高、表头颜色和操作按钮必须由公共样式统一控制。业务页面只负责字段、权限、数据格式、徽章颜色和业务操作，不得复制一套通用表格 CSS。

PC 端公共表头使用 `48px` 高度和 `6px` 上下内边距，由 `admin-layout.css` 的 `--admin-data-table-header-height`、`--admin-data-table-header-padding-y` 统一控制。页面不得用私有样式重新放大表头。表头和内容默认居中对齐；公共 `.cell` 同时使用 `text-align: center` 和 Flex 的 `justify-content: center`，带图标、徽章或自定义容器的内容也必须居中。业务语义明确要求左对齐或右对齐时，必须在同一 `el-table-column` 上同时设置 `align` 与 `header-align`，避免表头和内容错位。

公共表头背景统一使用 `#495057` 到 `#343a40` 的 135 度深灰渐变，表头文字为白色；底部使用中性灰细渐变强调线。颜色由 `admin-layout.css` 的 `--admin-data-table-header-bg`、`--admin-data-table-header-color` 和 `--admin-data-table-header-accent` 控制，所有业务表格共用，页面不得覆盖。

PC 端数据行使用 `48px`，手机端数据行使用 `40px`；手机端表头使用 `40px`。所有 `data-table`、`devices-table` 和 `admin-data-table` 都继承这套尺寸，不得只给 `base-data-table` 单独维护一份规则。公共入口同时约束 Element Plus 的表头包装层、表头行、表头单元格、表体包装层、数据行和数据单元格，数据 `.cell` 必须使用 Flex 垂直居中，避免不同页面因 Element 内部默认值产生高度差异。表格内的成色、状态、序号和角色徽章统一使用公共 `20px` 高度、统一水平内边距和单行布局；业务页面只能维护语义颜色、图标和交互，不能重新设置徽章的高度、内边距、圆角或字体尺寸，避免徽章把综合查询基准行高撑大。

所有公共徽章（包括成色、状态、角色、内存、Element 标签及带有 `badge` 语义 class 的徽章）在支持鼠标悬停的设备上统一通过自身圆角边框显示单层 `1px` 细外包围线，颜色跟随徽章文字颜色，过渡由 `frontend/src/styles/components/_badges.scss` 的公共令牌控制。该效果与表格操作按钮一致，不叠加外扩阴影，不使用方形 `outline`，也不改变徽章尺寸。表格为保留整格双击事件而设置 `pointer-events: none` 时，公共入口会从 `.clickable-cell:hover` 代理同一条徽章外包围线；页面不得单独添加 `:hover` 阴影、位移或边框。触摸设备不模拟 hover，避免移动端出现残留悬停状态。

徽章专项审计覆盖台账内全部页面源文件和公共组件。`npm run check:badges` 会检查公共入口、旧的 `global.css` 状态徽章定义，以及页面私有的徽章 `:hover` 和 `transition`；任一页面重新添加私有徽章动效或重复全局入口，构建和发布检查均不通过，日常启动不自动运行全量审计。公共 hover 选择器使用足够的语义优先级，确保 `.new`、`.used`、`.in-stock` 等业务状态颜色以及权限页的禁用阴影规则不会覆盖悬停外包围线。业务颜色、图标和文字可以由页面维护，但不能复制公共 hover、过渡或状态徽章基础入口。

表格行状态统一使用三级识别：鼠标悬停为柔和的薰衣草紫 `--admin-data-table-row-hover-bg`，并使用 `--admin-interactive-hover-border` 与 `--admin-interactive-hover-shadow` 在整行显示和经验分享卡片一致的灰蓝外包围；Element 表格必须同时支持 `:hover` 与 `.hover-row`，确保鼠标位于任意字段、操作按钮或固定列时外包围持续显示，且不得通过移动整行制造悬停闪烁。勾选行为蓝色 `--admin-data-table-row-selected-bg` 并在首列显示 `--admin-data-table-row-selected-accent` 左侧强调线；勾选行再次悬停使用更深的 `--admin-data-table-row-selected-hover-bg`。悬停与勾选使用不同层次，业务页面只添加 `row-selected`，不得自行覆盖这套状态颜色或逐个单元格添加悬停阴影。

手机和平板轻触普通数据行后，公共交互入口复用同一套整行外包围与背景反馈，不改变业务勾选状态，也不触发额外详情操作。仅完整轻触（不超过 `400ms`、横纵移动均不超过 `10px`）结束后绘制一次；触摸移动不运行鼠标 hover 管理、不测量行布局。再次触摸、任意滚动、取消、窗口失焦或尺寸改变时清除反馈；按钮、链接、表单控件、多指和长按不参与。该能力覆盖使用公共 class 的 Element Plus 表格，包括 Teleport 弹窗表格；业务页面不添加私有点击样式或监听器。

新增页面和升级现有页面时，先按本文接入公共结构；需要调整全站视觉时，只修改公共变量，不逐页修改。

页面中并列的卡片必须使用同一公共容器宽度和外边界，不能通过卡片内再嵌套带边框、底色或额外内缩的卡片，造成可见内容边缘与同级卡片不齐。公告、提示等内容应直接放在所属公共卡片内；确需分组时使用非卡片式分隔和间距。新增或调整全局卡片规范时，同步检查桌面端与手机端的左右边缘。

商城规格等并排内容使用 `el-tag.tf-tag--compact` 缩小徽章的水平内边距，保留公共状态色与标签高度。

## 徽章接入审计结果

### 序号、排名、排序值与 ID 统一展示

普通“序号”、分析页“排名”、只读“排序”值、表格外记录编号和真实“ID”列统一使用 `<span class="table-number-badge">`，包括公共 `PaginatedTable`、弹窗表格及 Element Plus 的 `type="index"` 列。统一浅绿色背景、绿色数字、1px 浅绿细边框、常规字重、圆角矩形、等宽数字和居中布局；PC、手机共用 `20px` 高度，宽度随数字自然扩展，禁止固定圆形裁切。所有数字编号列（含排名、只读排序和优先列中的编号）宽度使用全局 `$getNumberColumnWidth(values, minWidth)`，由 `table-layout.ts` 的 `getNumberColumnMinWidth` 复用公共文本测量，保留原列最小宽度，按当前页实际值及标签留白自动扩展；不得再用固定窄列截断长数字。深色主题使用公共深绿底、绿色细边框与浅绿文字。

唯一视觉入口是 `frontend/src/styles/admin-layout.css` 的 `.table-number-badge`：背景、文字、常驻边框颜色、圆角和最小宽度由 `--admin-data-table-number-*` 控制，高度及水平留白复用 `--admin-data-table-badge-height`、`--admin-data-table-badge-padding-x`。后续修改效果只调整这些公共定义，页面不得设置私有颜色、尺寸或响应式覆盖；特殊展示先在公共入口登记语义，再由页面引用。旧 `id-badge`、`index-badge`、`ranking-index`、`priority-rank`、`sort-badge` 等页面样式已移除，不保留第二套兼容样式；同一 class 在表格外直接生效，不依赖 `.el-table` 祖先。页面只可用独立的布局 class 保留图片角标定位、相邻内容间距，不能改徽章视觉。

“序号”表达页面位置，保留已有分页正序、倒序及品牌组内编号规则；真实数据库标识继续以“ID”为标题并展示真实值。原先标题为“ID”、内容实际为位置序号的员工、门店及权限列表已改为“序号”，字段权限契约不变。分析页“排名”和系统设置“排序”保留各自标题及取值，展示统一接入公共徽章。排序编辑继续使用公共输入控件，不把输入框换成只读标签；设备序列号、业务单号、图片替代文字及连续说明文字不属于独立编号。

原生 index 列需要显式提供默认插槽并使用公共徽章；存在自定义 `:index` 时，插槽沿用同一个计算函数，避免破坏跨页序号。`/standards` 的表格预览提供实际效果入口。`npm run check:badges` 包含序号契约正反例测试，并扫描全部页面/组件，拒绝未接入的编号列（含排名和只读排序）、表格外独立编号、旧徽章名称、固定窄列和私有样式覆盖。检测基于 Vue 模板 AST，不能因改列标题或使用卡片布局绕过检查。

2026-10-10 已按《前端页面与功能单元台账》扫描全部页面源文件和公共组件：共发现 71 个实际使用徽章语义的文件、863 个徽章引用。旧 `global.css` 状态徽章入口已删除，综合查询、销售汇总、权限、国补、员工和系统管理等页面的私有徽章 hover/过渡已移除，统一由 `_badges.scss` 提供细外包围线和公共动效令牌。`npm run check:badges` 及完整 `npm run check:standards` 均通过。

表格审计同时校验公共实现本身和所有业务页面：公共颜色、字体、表头高度、行高、间距、圆角、悬停/选中状态、完整文本规则、Element 内部单一横向滚动层、表头同步逻辑以及 PC 鼠标拖动入口均不得缺失；页面不得重定义 `--admin-data-table-*`、`--el-table-*`，不得覆盖通用表头、单元格、选中行或滚动层视觉。审计会扫描 Vue 内联样式及其引用的 `.css`、`.scss` 页面样式文件，避免外置样式绕过检查。业务字段徽章、金额、状态和明确的展开内容可以保留专用 class，但不能借专用 class 改写整张表格。

## 2. 唯一公共入口

| 文件 | 职责 | 是否允许页面复制 |
| --- | --- | --- |
| `frontend/src/styles.scss` | 基础主题、字体和全局基础变量 | 否 |
| `frontend/src/styles/admin-layout.css` | 后台页面、卡片、标题、表格和操作按钮的视觉变量与公共 class | 否 |
| `frontend/src/styles/components/_table.scss` | Element Plus 表格内部结构，所有视觉值读取 `--admin-data-table-*` | 否 |
| `frontend/src/styles/responsive.scss` | 手机端布局与滚动行为，继续读取公共变量 | 否 |
| `frontend/src/utils/table-layout.ts` | 普通文本、标识字段，以及按权限和行状态自动伸缩的操作列宽度计算 | 否 |
| `frontend/src/utils/admin-table-drag-scroll.ts` | 统一表格 PC 鼠标拖动横向浏览，手机端保留原生触摸滑动 | 否 |
| `frontend/src/directives/table-double-tap.ts` | 普通平面表格同一行的手机端双击识别，由全局指令入口注册 | 否 |
| `frontend/src/composables/useMobileTableDetail.ts` | 当前显示行与稳定业务主键的详情映射、关闭与动作分发 | 否 |
| `frontend/src/components/RecordDetailDialog.vue` | 无专用详情时的公共只读字段网格和权限操作 footer | 否 |
| `frontend/src/utils/format.ts` | 统一金额与货币格式 | 否 |
| 业务页面 `<style scoped>` | 业务字段、状态徽章、金额、IMEI、特殊交互 | 是，但不得覆盖通用视觉 |

`admin-layout.css` 由后台路由的 `SimpleAdminView.vue` 统一加载，后台子页面直接使用公共 class。批发报价和销售报价是独立公开路由，各自引用同一份样式。

表格拖动行为由 `main.ts` 在挂载后通过已有业务路由初始化入口按需加载 `admin-table-drag-scroll.ts`，首次进入非登录页面时统一初始化一次；登录页不加载该工具，业务页面不得自行重复初始化。

薪资明细这类在表格外层滚动的宽表，给真实横向滚动容器添加 `data-table-drag-scroll`，复用 `admin-table-drag-scroll.ts` 的全局鼠标拖动与 Shift + 滚轮；禁止页面复制 pointer/滚轮状态机。该入口保留交互控件点击、触摸原生滑动和鼠标拖动阈值，并在结束、取消或窗口失焦时清理拖动状态。普通 Element Plus 表格继续自动定位内部滚动层，仅在横向位置变化时同步表头；纵向滚动不触发表格行 hover 重算或布局测量，触摸设备不运行鼠标 hover 管理，无需添加此属性。行为回归见 `frontend/tests/admin-table-drag-scroll.spec.ts`；实际触摸与视觉效果仍需浏览器/真机检查。

`RentalsView.vue` 中由 `printContract()` 生成的原生 `<table>` 仅属于打印合同 HTML 模板，不是页面主数据表，不适用本规范的 `el-table` 要求。新增页面列表不得复制这种打印模板；页面可见的主数据表仍必须使用统一 `data-table` / `admin-data-table`。

## 2.1 规范与审计标杆页

`/standards` 的“效果预览”表格是统一表格的展示基准，必须与业务表格使用同一套公共入口：

- 根节点同时使用 `.data-table` / `.admin-data-table`，并保持 `table-layout="fixed"`、`:fit="true"`；
- 表头、数据行、字体、单元格内边距和手机端行高全部读取 `--admin-data-table-*`，当前基准为 PC 表头/数据行 `48px`、手机表头/数据行 `40px`；
- 普通字段使用 `complete-text-column`，操作列使用 `actions-column`、`.table-actions` 和 `getAdaptiveActionColumnWidth`，不得写死操作列宽度；
- 查看预览必须打开真实公共详情，手机双击也能进入；不得用按钮型展开示范已退役交互。

规范页自身不得新增第二套表格或按钮尺寸。任何公共高度、宽度、间距或字体调整，都必须先修改公共变量和本文，再同步检查 `/standards` 预览及 `check:tables`。

## 3. 标准页面结构

列表总数使用「共 N 条」，与[公共分页](pagination-standards.md#组件使用规范)一致。

页面根节点、内容区、统计卡片和表格卡片使用以下 class：

```vue
<div class="module-view admin-page">
  <PageHeader icon="fas fa-list" title="页面标题" />

  <div class="content admin-page-content">
    <div class="stats-cards">
      <div class="stat-card">
        <div class="stat-icon"><i class="fas fa-box" /></div>
        <div class="stat-content">
          <div class="stat-value">100</div>
          <div class="stat-label">统计名称</div>
        </div>
      </div>
    </div>

    <UnifiedSearchPanel />

    <div class="table-section admin-panel admin-table-panel">
      <div class="section-title">
        <i class="fas fa-list" />
        列表名称
        <span class="record-count">共 {{ total }} 条</span>
      </div>

      <div class="table-responsive">
        <!-- 标准表格 -->
      </div>
    </div>
  </div>
</div>
```

不得使用页面私有的 `section-header + table-info` 重新实现标题行。记录数统一放在 `.section-title` 内的 `.record-count`。

筛选区下方的列表有模式切换时，可在 `.section-title` 内使用 `.section-title__label` 合并图标和标题，随后放置公共 `tf-page-tabs--inline` 和 `.record-count`。标题、按钮和记录数按可用宽度排列。

权限管理的角色管理、用户角色、门店绑定、模块管理和权限日志均复用上述表格卡片外壳；模块管理不能仅保留 `modules-section` 私有类并另设背景、边框、阴影或圆角。模块管理的网格卡片外壳同样读取公共卡片令牌，悬停使用 `--admin-interactive-hover-border` 和 `--admin-interactive-hover-shadow`，不因自定义名称或启用状态改变整张卡片边框；业务状态由徽章表达。

## 4. 标准表格结构

后台数据列表优先使用 Element Plus `el-table`。综合查询和库存管理是当前参考实现。

```vue
<el-table
  :data="loading ? [] : rows"
  border
  stripe
  class="data-table devices-table"
  table-layout="fixed"
  :fit="true"
  row-key="id"
>
  <el-table-column
    v-for="column in columns"
    :key="column.key"
    :label="column.label"
    :min-width="getColumnMinWidth(column)"
    :class-name="getColumnClass(column)"
    align="center"
  >
    <template #default="{ row }">
      {{ getCellValue(row, column) }}
    </template>
  </el-table-column>

  <template #empty>
    <TableLoadingRow v-if="loading" mode="block" text="加载中..." />
    <div v-else class="empty-state">暂无数据</div>
  </template>
</el-table>
```

当字段总宽度超过容器时，只使用 Element Plus 内部滚动容器。Element 表格根节点必须保持 `width/min-width/max-width: 100%`，不得继承原生表格的 `--admin-data-table-min-width`，否则 `.table-responsive` 会形成无法与表头同步的第二层横向滚动。表头和汇总行容器必须保持 `overflow-x: hidden`，使 Element Plus 可以通过 `scrollLeft` 与表体同步，但它们不得成为用户可独立操作的滚动层。手机端直接触摸横移；PC 端除触控板和 `Shift + 滚轮` 外，还统一支持在表头或表体的非按钮区域按住鼠标左键拖动。拖动能力由全局入口自动安装，并在每次原生滚动和鼠标拖动时同步 Element Plus 分离的表头、表体和汇总行；业务页面不得再次实现 `mousedown`、`pointermove`、表头位移或外层滚动条。

### Element Plus 内部表格宽度隔离

公共响应式样式中对原生 `table` 设置固定最小宽度时，选择器必须排除 Element Plus 的 `.el-table__header` 和 `.el-table__body`。`.table-container table`、`.responsive-table table` 等历史规则只能写成 `table:not(.el-table__header):not(.el-table__body)`，否则手机端的 `600px` 最小宽度会把表头和表体内部表格整体撑宽，内容驱动列会出现大面积空白。

业务样式不得给 `.el-table` 根节点、`.el-table__header` 或 `.el-table__body` 设置 `600px`、`1200px` 等固定最小宽度。Element 根节点保持公共 `width/min-width/max-width: 100%`，列的最小宽度由当前表头和当前页内容计算；字段总宽度超过视口时，仅由 Element Plus 内部同步滚动容器承载横向移动。该边界同时适用于主列表、弹窗表格、综合预警详情和后续新增表格。

`check:tables` 会扫描公共响应式样式、遗留全局样式和综合预警详情样式，校验原生表格最小宽度选择器已排除 Element Plus 内部表格，并阻止业务样式重新给 Element 表格设置固定大宽度。

调货/同行批发记录统一由 `row-class-name` 返回 `admin-row--peer-transfer`，整行使用公共紫蓝识别色；需要强调的文本使用 `admin-wholesale-text`。页面不得为 IMEI 单独制作背景卡片，也不得自行选择另一套批发颜色。

金额统一调用 `formatAmount` / `formatCurrency`：不使用千分位逗号，整数不显示小数，小数固定保留两位。例如 `¥89578`、`¥89578.50`。

必须完整显示的普通文本列使用 `complete-text-column`，序列号、IMEI 和业务单号使用 `identifier-column`。每张统一表格的每个普通字段列都必须计算内容驱动的最小安全宽度，不得只给部分列计算，也不得把固定 `width` 或静态 `min-width` 当作最终列宽。列宽取表头文本与当前页所有可见行实际展示文本中较宽者，再加真实单元格左右内边距及列内图标、徽标等控件占用空间；普通文本使用 `getTextColumnMinWidth`，标识字段使用 `getIdentifierColumnMinWidth`，序号/ID 使用 `getNumberColumnMinWidth`，操作列使用 `getAdaptiveActionColumnWidth`。固定数值只可作为语义下限传给计算函数的 `minWidth`。

计算值应以响应式结果绑定到 `:min-width`，以便 Element Plus 按当前内容保障完整显示，并由 `fit` 将剩余空间分配给普通字段。数据页码或筛选结果变化、字段权限变化、响应式列变化、显示格式变化后，计算值必须同步更新。表格无数据时仍须把表头纳入计算；空值按实际展示占位符（通常为 `-`）计算。字段含按钮、状态徽标、图标或多值内容时，按最终渲染内容计算，并将控件宽度、间距和真实内边距计入安全宽度。

备注、说明等可能很长的连续文本默认使用 `complete-text-column wrapped-text-column` 在列内完整换行；PC 紧凑主列表确需节省宽度时，备注等可独立查看的长文本允许使用 `ellipsis-text-column` 设置内容驱动的最小宽度和有限 `maxWidth`，但必须提供双击查看完整原文的入口，且不得用于 Apple ID、序列号、IMEI、名称、价格、状态等普通业务字段。省略展示例外仍按表头和当前页所有实际内容计算宽度，`maxWidth` 只能限制长文本列的最大占用，不得代替最小宽度计算。

列宽的字段语义下限由页面声明，实际宽度必须通过公共工具按当前页内容计算。固定值只能作为 `minWidth`，不能直接作为最终列宽：

```ts
import {
  getAdaptiveActionColumnWidth,
  getIdentifierColumnMinWidth,
  getTextColumnMinWidth
} from '@/utils/table-layout'

const modelWidth = getTextColumnMinWidth(
  ['型号', ...rows.value.map(row => row.model)],
  { minWidth: 74, horizontalPadding: 16, asciiCharacterWidth: 7 }
)

const serialWidth = getIdentifierColumnMinWidth(
  ['序列号', ...rows.value.map(row => row.serial_number)],
  { minWidth: 120, horizontalPadding: 24 }
)

const actionWidth = computed(() => getAdaptiveActionColumnWidth(
  rows.value,
  [canView.value, canEdit.value, row => canApprove.value && row.status === 'pending']
))
```

每个普通字段都使用对应公共函数，而不是仅对“长度不固定”的字段使用。`getTextColumnMinWidth` 负责普通文本和格式化后的显示值；序列号、IMEI、业务单号统一使用 `getIdentifierColumnMinWidth` 和 `identifier-column`。工具接收的数组必须包含表头及当前页实际显示值，按最长内容计算最小安全宽度；字段少时由 Element Plus 的 `fit` 自动分配剩余宽度铺满表格，空间不足时由表格内部横向滑动。这里的“自动缩放”是列宽随当前页内容调整，不是让单个单元格自行缩小字号；PC 与手机字体只读取全局断点变量。

普通文字的公共测量默认预留 `24px` 水平安全空间；页面只在字段含徽章、图标或额外控件时提高 `horizontalPadding`。不得为普通纯文字列沿用 `36px`、`40px` 等大留白。说明、备注等连续长文本应设置合理 `maxWidth` 并配合 `wrapped-text-column` 完整换行，避免单个长值挤占整张表格。

管理员可能显示全部字段的多列表格，应使用紧凑但安全的字段最小值，并将实际单元格内边距计入 `horizontalPadding`；优先收紧各普通列累计留白，为操作列保留完整按钮空间，不得通过缩小操作按钮、裁切文字或减小全局字体强行塞入一屏。

同类短徽章字段应共用相同的最小宽度和 `horizontalPadding`。例如综合查询的“成色”和“状态”在两字内容下保持同宽；只有实际状态文字更长时才由内容测量结果扩展。

操作列默认使用 `getAdaptiveActionColumnWidth` 根据实际权限和行状态自动计算。按钮数量只由权限决定、且不随行状态变化的简单页面，可以在模板调用全局 `$getActionColumnWidth(count)`；该入口由 `main.ts` 统一注册，内部仍只调用 `getActionColumnMinWidth`，页面不得复制计算公式。页面语义最小宽度只能增加安全空间，不得替代实际可见按钮数量计算。

操作列统一由 `.actions-column` 让单元格占满列宽并使用 Flex 居中，按钮组左右留白必须相等。页面不得使用 `margin-left`、绝对定位或固定偏移修正按钮位置；需要增加安全空间时只调整操作列语义最小宽度。

存在内容切换的字段（例如购买人/办理人）必须把所有可切换值都纳入列宽计算，不能只测量当前显示值。自定义徽标、图标或操作按钮还要通过 `horizontalPadding` 计入其图标、间距、内边距和单元格内边距；操作列按当前权限下实际可见按钮数量计算。这样既保证完整展示，也不会用偏大的固定列宽制造空白。

型号等以英文和数字为主的字段可通过 `asciiCharacterWidth` 使用更接近实际字体的测量值，但 `horizontalPadding` 不得小于单元格真实左右内边距总和。禁止直接压缩固定宽度导致型号文字被遮挡。

```vue
<el-table-column
  label="序列号"
  :min-width="serialWidth"
  class-name="identifier-column"
/>
```

禁止使用 `th:nth-child()` 或 `td:nth-child()` 控制列宽。字段权限或响应式列变化后，序号选择器会对应到错误字段。

除上文明确接入完整查看入口的 `ellipsis-text-column` 长文本例外外，统一表格在任何断点都不得通过公共或页面 CSS 强制 `overflow: hidden`、`text-overflow: ellipsis`。字段多时，表头与内容必须留在 Element Plus 的同一个内部横向滚动层同步移动；PC 支持鼠标拖动，手机支持原生触摸滑动。页面外层不得再制造第二个可见横向滚动条。

公共 `.data-table` / `.admin-data-table` 对尚未迁移的普通单元格提供完整换行兜底，因此统一表格不会再静默截断数据。正式迁移的业务列表仍必须为每列计算内容驱动宽度，并使用 `complete-text-column` 保持常规字段单行；不能把兜底换行当成固定窄列的替代方案。

### 综合查询 PC 全字段最终基准

综合查询手机模式的普通字段在PC、平板及手机共用 `QueryDetailDialog` 设备详情，PC双击不受移动端宽度限制，详情内复用既有贴膜及整单等权限动作。成色、状态和备注的既有专用双击继续优先处理，PC分别进入素材、销售凭证和备注原文；操作按钮、链接及输入控件沿用 `isInteractiveTableTarget` 公共排除规则，不同时打开行详情。手机/平板仍通过 `v-table-double-tap` 识别同一记录，不更换公共触摸规则。

综合查询 `/query` 是管理员全字段场景的紧凑基准。下列数值是字段语义下限或测量参数，最终宽度仍按当前页实际内容扩展：

| 字段 | 最终规则 |
| --- | --- |
| 普通字段 | `getTextColumnMinWidth`，读取当前页表头和内容，`horizontalPadding: 20` |
| 序列号、IMEI | 完整单行展示，`getIdentifierColumnMinWidth`，`horizontalPadding: 24` |
| 备注 | `88px` 至 `144px`，超出显示省略号；PC 双击该单元格查看完整原文 |
| Apple ID | 完整单行展示，最小 `180px`，至少容纳 `15279028053@139.com`；双击沿用设备详情，不单设文字预览 |
| 型号 | 最小 `74px`，`horizontalPadding: 16`，`asciiCharacterWidth: 7` |
| 成色、状态 | 最小 `50px`，`horizontalPadding: 44`；同长度短徽章保持同宽 |
| 操作 | 使用 `getAdaptiveActionColumnWidth` 按当前用户实际可见按钮计算动态 `width`；一个、两个、三个、四个标准按钮当前约为 `104px`、`184px`、`264px`、`344px`，权限减少时自动缩小，按钮增加时自动扩大；按钮组居中且左右留白相等 |

管理员、普通用户和不同角色看到的字段及操作数量可能不同。表格必须以当前登录用户实际可见的列、当前页数据和实际可用操作重新计算宽度；不得缓存管理员列宽给普通用户，也不得为隐藏按钮预留空白。管理员全字段需要完整且紧凑，普通用户字段较少时由 `fit` 自动铺满可用宽度，两种账号均不得遮挡、错位或产生页面级横向溢出。

### 操作列文字规则

- PC 端主列表的查看、编辑、删除、审核等常规操作必须使用“图标 + 中文文字”，不得只显示图标让用户猜测功能。
- 主列表操作按钮统一使用 `.action-buttons` 和不声明尺寸的 `el-button`，事件必须使用 `@click.stop`；按钮文字必须完整显示。
- `.action-buttons` 的排列、间距和不换行由公共样式控制。PC 和手机端的操作列按钮间距统一读取公共变量，`.actions-column .cell` 通过 `--admin-data-table-action-edge-space` 设置左右各 `8px` 安全空间，操作列宽度函数同步预留总计 `16px`，保持按钮组紧凑且左右对称。按钮内部图标与文字只使用公共 `4px` 间距，公共规则会清除历史 `mr-*` 以及页面图标 `margin`，避免重复间距改变按钮实际宽度。业务页面不得设置 `gap`、`flex-wrap: wrap`、按钮或图标外边距、操作单元格内边距或固定偏移，该覆盖会被统一审计直接拦截。
- 审批、到账、待办事项标题等位于普通业务字段列中的单个文字按钮使用 `.table-inline-action`。宽度固定为 `auto`，最小宽度为 `0`，使用全局紧凑变量 `--admin-data-table-inline-action-padding-x`、`--admin-data-table-inline-action-icon-size` 和 `--admin-data-table-inline-action-icon-gap`，不得设置 `width: 100%` 或业务固定宽度。
- 操作列宽度根据当前权限下实际显示的按钮和按钮文字调用 `getActionColumnMinWidth` 计算。紧凑表格按钮按公共 `66px` 基准测量；两字标准按钮仍可传数量；出现“页面权限”“取消打款”“设为默认”等三字以上按钮时必须传文字数组，由公共函数分别测量文字、图标、间距、内边距和边框后求和，并统一预留左右各 `8px` 安全空间。按钮增减后列宽需要同步变化，禁止依赖固定窄列遮挡文字。
- 同一列的按钮会随记录状态变化时，按钮数量取当前页所有行可能出现的最大值。例如考勤待审批记录比普通记录多一个“审批”按钮，当前页出现待审批记录后操作列必须自动扩展，最后一条待审批记录处理完成后自动缩回。需要防止 Element Plus `fit` 把剩余空间持续分给操作列时，应使用计算值绑定动态 `:width`；不得写死一个始终按最大按钮数显示的固定宽度。
- 状态型操作列统一在 Vue `computed` 中调用 `getAdaptiveActionColumnWidth(rows, actions)`。`actions` 使用 `{ label, visible }` 描述按钮，`label` 可以是文字或按行返回文字的函数，`visible` 可以是权限布尔值或 `(row) => boolean` 行状态条件。公共函数会扫描当前页，按单行实际可见按钮组合计算最大宽度；页面不得重复维护“是否存在待审批”等私有计数逻辑。旧的布尔值数组继续兼容，但只适合全部为两字标准按钮的页面。
- 普通业务列使用内容驱动 `:min-width` 并允许 Element Plus `fit` 分配剩余空间；操作列使用公共函数结果绑定动态 `:width`，避免剩余空间让操作列看起来始终是最大尺寸。综合查询是该组合的参考实现。
- 所有统一 Element 表格的根节点都由公共样式限制为容器 `100%`，原生表格专用的 `--admin-data-table-min-width` 不得作用到 Element 根节点。字段较少且桌面端剩余空间明显时仍使用 `compact-fit-table` 表达紧凑铺满意图，并设置 `:fit="true"`。普通业务列绑定内容驱动的 `:min-width`，让 Element Plus 将容器余量按所有普通列的最小宽度比例共同分配；不得把余量集中到单个描述字段，也不得使用 `fit=false` 在操作列后留下整块空白。说明、原因和备注通过有限 `maxWidth` 配合 `wrapped-text-column` 完整换行。操作列继续绑定公共函数计算的精确 `:width`，不参与剩余空间拉伸。只有字段最小宽度总和超过容器时才使用 Element 内部唯一的同步横向移动，表头与内容必须共用该滚动位置。
- 当前用户没有任何可见操作时，页面应直接隐藏“操作”列；不得保留只有表头或最小宽度的空列。
- 只有模态框中的紧凑工具列、单元格空间明确受限且含义熟悉的操作，才允许使用 `class-name="compact-action-column"` 和纯图标按钮；纯图标必须提供 `title` 或 tooltip。该 class 是审计边界，不得用于主列表逃避动态宽度规则。
- 手机端优先按页面规则隐藏常驻操作列，通过双击打开查看模态框；底部命令按钮显示图标和文字。

字段较少的桌面表格标准写法：

```vue
<el-table class="data-table compact-fit-table" table-layout="fixed" :fit="true">
  <el-table-column label="角色名称" :min-width="roleNameWidth" class-name="complete-text-column" />
  <el-table-column label="角色描述" :min-width="roleDescriptionWidth" class-name="complete-text-column wrapped-text-column" />
  <el-table-column label="状态" min-width="92" />
  <el-table-column label="操作" :width="actionColumnWidth" class-name="actions-column" />
</el-table>
```

简单操作列标准写法：

```vue
<el-table-column
  v-if="canEdit || canDelete"
  label="操作"
  :width="$getActionColumnWidth(['编辑', '删除'])"
  class-name="actions-column"
  align="center"
>
  <template #default="{ row }">
    <div class="action-buttons">
      <el-button v-if="canEdit" @click.stop="edit(row)">编辑</el-button>
      <el-button v-if="canDelete" @click.stop="remove(row)">删除</el-button>
    </div>
  </template>
</el-table-column>
```

文字或可见状态随记录变化时：

```ts
const actionColumnWidth = computed(() => getAdaptiveActionColumnWidth(rows.value, [
  { label: '查看', visible: true },
  { label: row => row.status === 'pending' ? '编辑' : '修改', visible: canEdit.value },
  { label: '审批', visible: row => canApprove.value && row.status === 'pending' },
  { label: '取消打款', visible: row => canDelete.value && row.status === 'paid' }
]))
```

### 操作按钮尺寸与语义颜色

表格与桌面列表卡片共用紧凑操作按钮；手机记录动作进入详情底部并遵循弹窗按钮规范。尺寸与颜色变量全部定义在 `frontend/src/styles/admin-layout.css`，结构和状态规则定义在 `frontend/src/styles/components/_table.scss`。PC 端当前高度为 `28px`、水平内边距为 `10px`、按钮间距为 `8px`、字体为 `13px`、圆角为 `4px`；手机端高度为 `32px`、水平内边距为 `12px`、按钮间距为 `6px`，字体读取公共手机表格字号。普通业务字段中的 `.table-inline-action` 使用更紧凑的 PC `7px`、手机 `8px` 水平内边距。操作列和包含 `.table-inline-action` 的普通业务单元格共用 `--admin-data-table-action-cell-padding-y`：按 `(行高 - 按钮高度 - 1px 底边框) / 2` 计算并限制为非负值，当前 PC 为 `9.5px`、手机为 `3.5px`，确保按钮与边框完整落在 PC `48px`、手机 `40px` 行高内；无按钮时也保留同一行高，不得由业务页面单独覆盖。页面不得写死这些值。

| 操作语义 | 推荐 class | 颜色含义 |
| --- | --- | --- |
| 查看、详情、预览 | `.table-action--view` | 青色 |
| 编辑、修改 | `.table-action--edit` | 蓝色 |
| 删除、移除 | `.table-action--delete` | 红色 |
| 置顶 | `.table-action--pin` | 橙色 |
| 完成、启用、通过 | `.table-action--success` | 绿色 |
| 恢复、解绑等中性工具 | `.table-action--neutral` | 灰色 |
| 审批、配置、管理 | `.table-action--manage` | 靛蓝色 |
| 到账、付款、结算 | `.table-action--finance` | 青绿色 |

新代码必须在 `.action-buttons`、`.mobile-row-actions`、`.mobile-inline-actions`、`.table-actions` 或 `.tf-table-actions` 容器内使用基础 class `.table-action` 和显式语义 class。Element Plus 的 `type="primary|danger|warning|success|info"` 只作为历史页面兼容层，不作为新代码的语义来源。

```vue
<div class="action-buttons">
  <el-button class="table-action table-action--view" @click.stop="view(row)">查看</el-button>
  <el-button class="table-action table-action--edit" @click.stop="edit(row)">编辑</el-button>
  <el-button class="table-action table-action--delete" @click.stop="remove(row)">删除</el-button>
</div>
```

业务页面只允许控制操作区的布局和权限显隐，不得在 `<style scoped>` 中重复定义按钮的 `height`、`padding`、`font-size`、`border-radius`、背景、边框、文字色、悬停色或禁用色。若新增一种整站通用语义，必须先在 `admin-layout.css` 增加 `--admin-action-*` 变量，再在 `_table.scss` 增加语义 class，禁止逐页选择颜色。经验分享 `/shared` 的编辑、删除、置顶按钮是标准参考实现。

### 表格选择与点击规则

需要单选、全选或批量操作的列表统一遵循以下状态语义：

- `selectedIds` 是选择状态的唯一数据源；复选框使用受控值和显式 `change` 事件更新。Element Plus 表格优先使用 `el-checkbox`；保留原生复选框时使用 `:checked + @change`，禁止用数组 `v-model` 同时驱动表头和行选择。
- 表头“全选”和“半选”只根据当前展示且允许选择的记录 ID 计算，必须逐个核对 ID。禁止使用 `selectedIds.length === rows.length`，因为翻页、筛选、固定记录或禁用行都会导致数量相同但记录不同。
- 点击表头全选时，将当前展示且允许选择的 ID 合并进 `selectedIds`；取消表头全选时，只移除当前展示范围的 ID。批量操作页面默认保留其他页面已经选择的记录。
- “清空选择/取消选择”按钮表示清除全部已选记录；存在跨页对象缓存时，必须在同一次操作中同时重置 ID 数组和 `Map` 缓存。
- 已完成、无权限等不可选记录必须从 `currentSelectableIds` 排除，并禁用对应行复选框。表头全选状态不得把禁用行计算在内。
- 行复选框、表头复选框、操作按钮、链接和表单控件都必须使用 `@click.stop`，不得触发行点击、双击详情或手机端双击详情。
- PC 端行双击和手机端连续两次点击属于详情/操作交互，不得隐式改变选择状态。只有明确设计为“点击整行选择”的页面才允许行点击切换选择，并必须避免与详情打开冲突。
- 已选数量显示全部 `selectedIds.length`；筛选或翻页后不得因当前页没有选中项而丢失跨页选择。业务明确不支持跨页选择时，必须在翻页或筛选入口主动清空并向用户保持一致行为。

标准实现：

```ts
const selectedIds = ref<number[]>([])

const currentSelectableIds = computed(() => rows.value
  .filter(row => canSelectRow(row))
  .map(row => row.id))

const selectedIdSet = computed(() => new Set(selectedIds.value))

const isAllSelected = computed(() => {
  return currentSelectableIds.value.length > 0
    && currentSelectableIds.value.every(id => selectedIdSet.value.has(id))
})

const isIndeterminate = computed(() => {
  const count = currentSelectableIds.value
    .filter(id => selectedIdSet.value.has(id)).length
  return count > 0 && count < currentSelectableIds.value.length
})

const handleSelectAll = (checked: boolean) => {
  const currentIds = new Set(currentSelectableIds.value)
  selectedIds.value = checked
    ? [...new Set([...selectedIds.value, ...currentSelectableIds.value])]
    : selectedIds.value.filter(id => !currentIds.has(id))
}

const handleSelectRow = (id: number, checked: boolean) => {
  selectedIds.value = checked
    ? [...new Set([...selectedIds.value, id])]
    : selectedIds.value.filter(selectedId => selectedId !== id)
}

const clearSelection = () => {
  selectedIds.value = []
}
```

页面如果另外维护了跨页完整对象缓存，`clearSelection` 中还必须执行 `selectedRowMap.value = new Map()`，不要只调用旧 `Map` 的 `clear()` 后等待其他监听器同步。

```vue
<el-checkbox
  :model-value="isAllSelected"
  :indeterminate="isIndeterminate"
  :disabled="currentSelectableIds.length === 0"
  @click.stop
  @change="value => handleSelectAll(Boolean(value))"
/>

<el-checkbox
  :model-value="selectedIdSet.has(row.id)"
  :disabled="!canSelectRow(row)"
  @click.stop
  @change="value => handleSelectRow(row.id, Boolean(value))"
/>
```

选择功能至少验证：单项勾选与取消、全选后取消一项、半选后再次全选、取消当前页全选、清空全部选择、翻页后返回、筛选后恢复、禁用行不参与全选，以及 PC/手机点击复选框不会打开详情。

商品选购等需要高密度信息的小卡片，可在 `.admin-panel` 显式声明 `data-density="compact"`，由公共 `admin-layout.css` 将当前卡片内边距映射为 `--tf-space-2`。未声明时继续使用 `--admin-panel-padding`，嵌套的普通卡片重新读取默认值，不继承外层紧凑密度。页面只声明规格，不覆盖公共 padding 或追加 `!important`。商品卡片标签在同一容器按内容宽度连续排列，保持完整条码，桌面和手机均核对边界；不能为了压缩卡片修改公共徽章尺寸。

## 5. 全局变量

所有统一调整在 `frontend/src/styles/admin-layout.css` 的 `:root` 中完成。

| 调整内容 | 变量 |
| --- | --- |
| 页面左右和上下留白 | `--admin-page-gap-*`、`--admin-page-padding-*` |
| 页面卡片之间的距离 | `--admin-panel-gap` |
| 普通卡片内边距与圆角 | `--admin-panel-padding`、`--admin-panel-radius` |
| 搜索卡片内边距 | `--admin-search-panel-padding-*`（PC 上下/左右 `8px`；手机上下/左右 `12px`）|
| 表格卡片内边距、背景、边框、阴影 | `--admin-table-panel-*` |
| 统计卡片间距、内边距、背景、边框、阴影 | `--admin-stats-grid-gap`、`--admin-stat-card-*` |
| 统计图标、数值、标签 | `--admin-stat-icon-*`、`--admin-stat-value-*`、`--admin-stat-label-*` |
| 列表标题和记录数 | `--admin-section-title-*`、`--admin-record-count-*` |
| 表格圆角和容器边框 | `--admin-data-table-radius`、`--admin-data-table-container-*` |
| 表头颜色、字体、内边距 | `--admin-data-table-header-*` |
| 单元格字体、颜色、内边距、行高 | `--admin-data-table-cell-*`、`--admin-data-table-line-height` |
| 表头高度、数据行高度 | `--admin-data-table-header-height`、`--admin-data-table-row-height` |
| 斑马纹、悬停、选中颜色 | `--admin-data-table-row-*` |
| 操作按钮尺寸、字体、间距、圆角 | `--admin-data-table-action-*` |
| 操作按钮语义色与禁用色 | `--admin-action-view-*`、`--admin-action-edit-*`、`--admin-action-delete-*`、`--admin-action-pin-*`、`--admin-action-success-*`、`--admin-action-neutral-*`、`--admin-action-manage-*`、`--admin-action-finance-*`、`--admin-action-transfer-*`、`--admin-action-export-*`、`--admin-action-warning-*`、`--admin-action-disabled-*` |
| 表格状态徽章高度、内边距与圆角 | `--admin-data-table-badge-*` |
| 表格颜色色块、存储规格尺寸 | `--admin-data-table-color-swatch-size`、`--admin-data-table-spec-*` |

桌面端变量定义在默认 `:root`，手机端统一覆盖放在 `@media (max-width: 767px)` 内。不要为 `320px`、`360px`、`375px`、`390px` 或 `430px` 分别创建表格字号。

基础资料页从旧版原生表格迁移到 Element Plus 后，历史 `.table`、`.table th/td`、旧拖拽单元格和徽章几何样式必须删除，不能继续留在页面私有 `<style>` 中。公共表格已经接管表头、单元格、行高、内边距、操作按钮和通用徽章尺寸；页面只允许保留颜色预览、状态颜色、存储单位等业务语义样式。这样可以避免“源码看似接入公共样式、实际仍有第二套尺寸规则”的问题。

表格内状态徽章、序号徽章、角色徽章统一使用 `--admin-data-table-badge-height`；颜色预览色块统一使用 `--admin-data-table-color-swatch-size`；内存页的存储数字和单位统一使用 `--admin-data-table-spec-*`。业务页面不得通过 `padding`、`font-size`、`width` 或 `height` 重新定义这些元素的几何尺寸，否则会突破公共数据行高度。

权限管理“当前门店”及绑定弹窗的门店摘要使用公共小尺寸 `el-tag`：主门店为 `primary` 并标注“· 主”，其他门店使用 `_badges.scss` 的 `tf-tag--neutral` 中性色，不使用页面私有渐变胶囊。长名称添加同一公共入口的 `tf-tag--wrap`，在可用宽度内完整换行；页面只维护标签列表的排列与间距。

## 6. 手机端规则

1. 统计卡片必须复用公共 `.stats-cards`。手机每行最多两张、最多两行；平板最多两行，按 3 或 4 列排列；PC 单行最多六张，超出设备容量时只在统计区横向滚动。列数、等高、间距和滚动规则见[后台统计卡片规范](admin-stat-card-color-standard.md#响应式布局与尺寸)。权限隐藏后按实际可见卡片重新布局，接口加载期间保持稳定的卡片数量。
2. 表头和内容必须由同一个 Element Plus 表格滚动容器驱动，横向移动时保持同步。
3. 可滑动时隐藏可见滚动条，不增加独立的“左右拉动条”。
   该规则同时适用于 PC 和手机；桌面端支持鼠标左键拖动、触控板和 `Shift + 滚轮`，手机端支持原生触摸横移。
4. 普通页面按业务优先级减少手机端列数，表格宽度保持在页面卡片内。
5. 手机端正文统一读取 `--mobile-text-table`，表头读取 `--mobile-text-table-header`，两个令牌只在 `frontend/src/styles.scss` 定义。当前普通手机均为 `13px`，`375px` 及以下均为 `11px`。`responsive.scss` 不得再次覆盖这两个令牌。表格内的 `span` 必须继承单元格字号，不能被通用正文样式放大；禁止 `clamp(...vw...)`、小于公共字号的像素值或按机型连续缩放字体。
6. 手机端双击打开详情时，使用全局 `v-table-double-tap` 直接识别两次完整触摸，不依赖浏览器生成两次 `row-click`；必须忽略按钮、链接和表单控件，防止误触。
7. PC 表格操作使用 `.action-buttons` 和不声明尺寸的 `el-button`；手机操作放在查看详情的 `.tf-dialog-actions`，读取公共弹窗按钮规格，按钮点击添加 `.stop`。

### 手机端双击详情

后台手机业务表格启用公共；综合查询和库存管理保留视口宽度不超过 `1024px` 的范围，使用 `v-table-double-tap`。同一记录的两次轻触间隔不超过 `400ms` 时打开详情；单次长按超过 `400ms`、移动超过 `10px`、滚动、多指、触摸取消或触摸期间记录被替换时清空手势。按钮、链接、表单控件和操作区不参与行双击识别；单击不打开详情，也不改变选择状态。

每次有效轻触结束后的 `400ms` 内，公共指令捕获同一宿主非交互区域的兼容原生 `dblclick`，避免浏览器把跨行或切页前的点击合成为当前记录双击。确认第二次同行轻触时才对可取消的 `touchend` 执行 `preventDefault()`，防止新弹窗遮罩收到穿透点击。仅此结束监听使用 `passive: false`；未确认的轻触、移动和原生滚动继续保持默认行为。公共 `MobileDialog` 另行核对完整遮罩按下/抬起过程，不得用单独的 `click.self` 作为关闭依据。

指令由 `src/directives/index.ts` 全局注册，页面提供 `enabled`、`getRowKey(rowIndex)` 和 `onDoubleTap(rowIndex)`。`getRowKey` 必须使用稳定的业务主键，回调读取与表格当前显示顺序完全一致的数据列表；卸载时由指令统一移除监听器。页面不得复制点击计时器或按行维护双击计时 Map。`check:tables` 校验公共注册及两个参考页面的接入，并阻止旧私有计时逻辑回退。

普通平面 Element Plus 表格省略 `rowSelector`；卡片、原生列表及弹窗里的商品子列表显式传入 `rowSelector: '[data-mobile-record]'`，并在每条实际记录标记 `data-mobile-record`。嵌套列表由最近的公共宿主处理，父集合过滤子宿主内记录，原生双击也不得同时打开父子详情。树表、虚拟表或前端另行排序/过滤的表格，必须先建立可靠的可见行与业务记录映射，不能直接以原始数组索引接入。电脑端继续使用原生 `row-dblclick` 和已有单元格双击行为；不得将手机端双击扩展为隐式选择或修改操作。

### 手机记录详情与底部操作

手机后台业务主列表统一使用 `v-table-double-tap`，通常由 `useMobileTableDetail` 提供绑定选项。双击打开查看模态框，编辑、删除、审批、匹配、到账等单条动作只在该详情底部展示；不允许展开行内按钮、独立底部菜单或再次单击记录直接展开操作。桌面原操作列和双击详情保持原业务规则。

- 已有专用详情的页面复用原 `MobileDialog`，通过 `onOpen` 调用既有查看方法，footer 沿用原动作及状态保护；禁止为同一记录新增第二份详情。
- 没有专用详情的页面复用全局自动发现的 `RecordDetailDialog`，字段使用唯一的 `RecordDetailField` 类型，每个字段明确传入 `visible`，长内容使用 `wide`。`0` 和 `false` 不显示为缺失值。
- `rows` 必须与实际 `:data` 的分页、筛选、排序顺序一致；菜单使用实际扁平可见行，工资发放使用原已发快照。不得按总列表索引打开当前页详情。
- 只读用户仍可双击查看获准字段；动作区按实际权限与当前状态计算 `hasActions`。无动作不创建 footer、不加入纯“关闭”按钮。字段权限隐藏不能吞掉已授权的业务操作。
- 底部按钮使用 `.tf-dialog-actions` 和原 `v-permission`/页面能力。动作先捕获当前记录、关闭查看，再调用原业务函数；提交中、防重复、已完成或已发放保护及必要危险确认继续沿用。
- `useMobileRowDoubleTap` 及按钮型 `expand` 已退役，禁止通过 `row-click` 计时器、展开列或点击箭头恢复旧交互。
- 库存预警母子规则等真实数据明细可以保留桌面展开；手机通过母模板详情查看规则，再双击子规则进入详情底部操作。批量草稿、键值设置、选择表及详情内只读流水保持其输入/关联用途，不强制造第二层同内容详情。明确用途登记在 `frontend/scripts/mobile-table-purposes.json`，登记必须给出业务理由，不能用于豁免持久记录列表；系统报价联系人、查询账号、推荐区域商品与错误日志均按记录处理。
- 审计同时遍历 `views` 与 `components`，弹窗祖先及组件目录不能整体豁免。`MobileTable`、`PaginatedTable` 保留原字段插槽及全部已授权动作；本地排序用真实排序后的显示数组，自定义服务端排序不再次重排。公开商城购物、导航链接、媒体控件和待提交表单输入继续按自身用途处理。

正式回归包括 `mobile-table-detail.spec.ts`、`paginated-mobile-detail.spec.ts`、`mobile-card-workflows.spec.ts` 及 `check:mobile-details` 的正反例。`npm --prefix frontend run test:mobile-details:browser` 单独启动不读取环境文件的隔离 Vite，加载真实组件、公共 CSS 和内存响应，拒绝业务写请求；不随日常启动运行。默认使用本机 Chrome，可通过 `CHROME_BIN` 指定浏览器，通过 `MOBILE_DETAIL_SCREENSHOT_DIR` 将无敏感数据截图输出到指定临时目录，人工检查后清理。此回归覆盖脚本登记的页面或子列表样本，不能等同全部业务状态或物理设备验收。

公共行为由 `frontend/tests/mobile-table-detail.spec.ts` 验证，接入门禁为 `npm --prefix frontend run check:mobile-details`；该命令解析真实模板并检查遗漏主表、按钮型展开及失效用途，不能替代逐页浏览器或真机验收。

### 弹窗表格自适应规则

弹窗内的 Element Plus 表格不得沿用主列表的固定最小宽度（例如 `1200px` 或业务自定义的固定大宽度）。各列根据当前表头和数据计算紧凑 `min-width`，字段较少时由 `fit` 铺满弹窗剩余空间，字段总宽度超过弹窗时只允许表格内部横向滑动。表头和内容必须使用同一个滚动容器，完整字段使用 `complete-text-column`，禁止用省略号制造“看似紧凑”的布局。

Element Plus 弹窗默认可能通过 Teleport 挂载到 `body`，不再位于页面 `.admin-page` 根节点内。因此，弹窗表格必须直接使用 `.data-table` 或 `.admin-data-table`，公共表头、字体、行高、斑马纹、悬停、选中态、横向滚动和 `.actions-column` 操作间距必须由统一表格 class 自身命中，禁止依赖 `.admin-page .data-table` 祖先选择器。页面不得用弹窗专属 CSS 补画浅色表头或操作按钮；编辑、删除等操作继续使用公共语义 class。`check:tables` 会校验公共实现具备 Teleport 独立作用域，避免源码看似接入公共 class、实际弹窗仍回退到 Element Plus 默认样式。

### 打款页特殊规则

`/payments` 需要保留多个业务字段，因此手机端允许横向滑动查看更多列。它仍必须满足：

- 表头与内容同步移动；
- 仅有一个实际横向滚动区域；
- 可见滚动条隐藏；
- 操作按钮背景完整，按钮文字不得被裁切；
- 供应商、店铺、品牌、型号、颜色、内存、序列号和 IMEI 均按当前页内容计算最小宽度并完整显示，不使用省略号或 `show-overflow-tooltip` 代替内容；
- 特殊规则只挂在打款页专属 class 上，不修改其他页面的全局行为。

批量打款、单台打款和打款详情三个弹窗统一使用内容自适应列宽：先根据弹窗当前数据计算各列紧凑最小宽度，再由 Element Plus 分配剩余空间填满整行。弹窗表格的每个数据单元格都使用 `complete-text-column`，不得出现省略号；弹窗表格不得继承主列表的 `1200px` 最小宽度；字段过多时保留同步横向滑动并隐藏可见滚动条。主列表仍按多字段查看规则保留横向滑动。

打款摘要使用公共 `SettlementSummary`，移动端每行两个字段，标签靠左、数值靠右，长内容在卡片内自然换行。批量打款和批次详情同时展示手机与商品明细时，两块明细之间使用 `--tf-space-4` 的间距。摘要及导出规则见[供应商打款批次规范](../payments/SUPPLIER_PAYMENT_BATCH_STANDARD.md#打款摘要)。

### 销售对库汇总表特殊规则

`/sales` 的主列表、“对库”汇总和库存详情列表全部使用 `el-table.data-table.devices-table`，不得保留原生数据表格。“对库”保存图片时截取 Element Plus 表格外层容器，并同步处理其独立的表头、内容 `table`；截图兼容逻辑不得改变页面显示时的公共字体、行高或滚动规则。

“对库”库存详情弹窗不继承后台主列表的 `1200px` 最小宽度。各列先根据当前内容计算紧凑的最小宽度，再由 Element Plus 分配剩余空间填满整行，避免尾部空白或过度拉伸。字段总宽度超过弹窗时仍允许表头和内容同步横向滑动，但隐藏可见滚动条。

### 报价查询保存图片规则

`/price-query` 及复用报价表的公开查询组件，保存图片时只允许在 `html2canvas` 的克隆文档中调整布局；正常页面的表格宽度、滚动方式、字体和行高不得因导出逻辑改变。导出态必须遵守以下规则：

- 表格外层、Element Plus 的表头表格、内容表格和内部滚动容器使用同一固定截图宽度，并统一使用 `box-sizing: border-box`，避免按浏览器滚动条宽度产生尾部空白槽。
- 清理 `.gutter` 及滚动条补偿节点，隐藏导出态滚动条；表头和内容仍保持同一列宽比例，不能因 Safari 的滚动容器实现差异错位。
- 表头底线只保留一条，必须清除表头及其子节点的下边框、阴影和伪元素，再由表头包装器绘制唯一底线；禁止同时叠加 Element Plus 伪元素、单元格边框和导出补线。
- 表格最右侧必须由外层容器补出一条从表头到表体连续的完整竖线。最后一列保留右侧边框，但不能额外生成独立空白列或短横线。
- 这些规则只适用于导出克隆节点，不能在页面样式中为报价表增加另一套固定宽度或边框方案。重点回归 Safari 和 iOS Safari，随后再验证 Chromium。

当前实现位置：

- `frontend/src/views/price-list/page/PublicPriceQuery.vue` 的 `applyPriceTableImageStyles`
- `frontend/src/views/price-list/page/SalesPriceDisplay.vue` 的 `applyPriceTableImageStyles`

后续修改导出逻辑后，至少执行 `npm run build`，并手工验证正常查看与“保存图片”预览的列宽、表头底线、左右边框和最后一列边界完全一致。

### 基础资料页规则

品牌 `/brands`、型号 `/models`、颜色 `/colors`、内存 `/memories`、门店 `/stores`、供应商 `/suppliers`、员工 `/employees`、客户 `/customers`、配件 `/accessories` 的根节点必须同时使用 `.admin-page.admin-unified-base-data-page`，主列表统一使用 `el-table.data-table.devices-table.base-data-table`。

- PC 端排序统一使用 `useElementTableSortable` 和 `.drag-handle`，页面只实现排序后的业务保存；不得再实现原生 `dragstart/drop` 排序。
- 品牌、型号、颜色和内存的排序写入共用 `useReferenceOrdering`，单条编辑、筛选后保存和拖拽范围遵循[检索规范的基础资料排序编辑](search-standards.md#基础资料排序编辑)；序号使用分页连续编号，不从排序值推导。
- 手机端不显示排序、创建时间和常驻操作列；双击同一记录打开查看模态框，编辑、删除位于详情底部，不创建操作展开列。
- 品牌名称、型号、颜色预览、内存规格和存储大小均保持单行。可见字段总宽度超过卡片时，使用 Element Plus 内部滚动容器同步移动表头和内容，并隐藏可见滚动条。
- 字段较少时保留 `fit`，由 Element Plus 分配剩余宽度填满表格；不得通过页面私有字号缩放填空。
- 基础资料页手机列宽采用与综合查询相同的紧凑基准；内容长度不固定的字段使用 `getTextColumnMinWidth` 计算，确保完整显示后再决定是否产生横向滑动。
- 统计卡片、页面背景、卡片间距和状态徽章尺寸全部读取 `admin-layout.css` 公共变量。页面只保留启用、禁用、预览色等业务语义颜色。
- 禁止使用页面私有 `nth-child` 列宽。权限导致列增减时，每个字段仍必须使用自身的 `width/min-width`。

门店页负责人字段使用 `/stores/managers` 提供的在职员工选项，不依赖 `employee:view`。选择负责人后，联系电话取员工资料中的联系方式；前端负责即时联动展示，后端保存时必须再次校验员工状态并以员工联系方式为准。未选择负责人时才允许单独填写门店联系电话。

客户页手机主列表优先显示会员号、姓名和手机号，列宽按当前页内容通过 `getIdentifierColumnMinWidth` / `getTextColumnMinWidth` 计算；常规内容尽量一屏铺满，遇到长会员号时允许表格内部同步横向滑动，禁止用省略号或私有小字号替代完整内容。双击同一行打开详情，编辑、删除位于详情底部。客户详情的购买记录也必须使用 Element Plus 表格，IMEI 和序列号按当前记录计算紧凑最小宽度。

配件页手机主列表优先显示配件名称、分类、剩余库存和状态，不再维护独立卡片视图。名称和分类按当前页内容计算最小宽度，双击同一行打开详情，入库、划拨、编辑和删除按权限放在详情底部；PC 端保留价格、毛利和完整库存字段。

系统设置页 `/system` 的站点信息、报价联系人、报价查询密码、库存预警和退库管理表格统一使用 `el-table.data-table.devices-table.base-data-table`，并使用 `table-layout="fixed"` 与 `:fit="true"` 让普通列共同分配剩余宽度。表格加载和空数据统一使用 `TableLoadingRow`、`DataEmptyState`，不得在 TAB 内维护独立的移动端表格字号、滚动容器或空状态；预警配置的母表、子表和组合编辑表也遵循同一规则。

维修页 `/repairs` 的统计卡片、搜索区、主列表和分页全部接入公共结构。手机主列表保留完整维修单号、客户、手机型号和维修状态，双击同一行打开维修详情，现有操作放在底部；新增维修单弹窗使用 Element Plus 表单控件，不得重新引入原生输入框和私有表格样式。

薪资页 `/salary` 的工资模板、员工工资、工资计算和工资发放四个 Tab 使用同一套 Element Plus 公共表格结构。手机端保留完整业务字段并通过表格内部横向滚动查看，双击打开记录详情，操作在详情底部展示，不得维护独立手机表格或固定右侧操作列。四个 Tab 均使用标准列表标题、记录数和统一分页。

薪资销售明细弹窗使用内容驱动的紧凑列宽：型号、IMEI 和客户按当前两张明细表的数据计算宽度，颜色、金额、利润和时间使用固定语义宽度；弹窗宽度随列宽总和自适应。IMEI 仅使用等宽文本，不得添加背景、边框、圆角或悬停缩放。

薪资页员工工资中的考勤记录弹窗也必须使用内容驱动列宽：日期、类型、详情、原因、状态和操作列以当前数据计算最小宽度作为保底，表格剩余宽度由可见列共同分配；编辑、删除按钮按当前权限计算操作列宽度。不得使用固定操作列宽度或让表格只渲染在弹窗左侧而留下右侧空白。

### 权限管理页规则

权限管理 `/permissions` 的角色管理、角色分配、门店绑定、模块管理和权限日志列表统一使用 `el-table.data-table.devices-table`，并放入 `.table-responsive`。用户名、角色、门店、模块标识、日期等字段按当前页内容计算紧凑最小宽度；角色描述、日志描述等长文本使用有限 `maxWidth` 并完整换行，不能恢复原生 `<table>` 或页面私有表头、行高和滚动样式。操作按钮继续使用图标加中文文字，并按实际可见按钮文字与状态计算宽度。

模块管理“已注册模块”的列表字段顺序为：模块名称、模块标识、分类、权限数量、名称状态、状态、创建时间、操作；手机保留前七个业务字段，操作进入详情底部。列表、网格和查看详情的权限数量均读取已注册模块接口的 `permission_count`，代表统一能力清单中的业务动作数，不含 `menu_view`，不使用角色授权行数、历史缓存值或固定数量；字段缺失显示未知标记，不伪装为零。接口口径见[模块查询与权限数量](../permissions/page-module-scan-guide.md#模块查询与权限数量)。

模块管理 Tab 的网格卡片读取 `--admin-panel-gap`、`--admin-panel-padding` 和 `--admin-panel-radius`。卡片头部固定为两行：第一行按“模块名称、分类、启用状态”排序，第二行展示模块 KEY 和说明；两行均保持单行，超出时在当前字段内省略并通过 `title` 查看完整内容。手机端权限数量、名称状态、创建日期和模块类型固定为两列紧凑信息网格，每个信息项的标签和值在同一行展示，不得退化为四张纵向嵌套卡片。卡片操作使用 `.card-actions.tf-actions--fit-row` 保持单行自适应；分页只使用公共 `Pagination` 和全局 `.pagination-wrapper`，页面不得覆盖分页间距、边框或手机布局。

### 考勤管理页规则

考勤管理 `/attendance` 的“所有考勤”和“我的考勤”统一使用 `el-table.data-table.devices-table`。员工、类型、详情、日期、原因、状态和审批备注按当前页内容计算紧凑宽度，长原因与备注在有限宽度内完整换行。页面不得覆盖公共表头、行高、字号、斑马纹、悬停背景、单元格内边距或横向滚动；考勤类型和审批状态可以保留业务语义标签。操作列不得固定在独立右侧层，必须和普通字段处于同一滚动表格内，确保全局整行悬停外包围连续覆盖操作区域。桌面行操作使用表格语义 class，手机的编辑、审批、删除、撤销进入查看详情底部并使用公共弹窗按钮，操作列宽使用带 `{ label, visible }` 描述的 `getAdaptiveActionColumnWidth`。

### 预订管理页规则

预订管理 `/preorders` 的新增预订、已预订、已交付三个 Tab 均使用 `el-table.data-table.devices-table.base-data-table`，并放入各自的 `.table-responsive`。预订业务字段较多，手机端保留横向滑动，不得隐藏业务列或缩小公共字号；表头和内容必须同步移动。

预定单号和 IMEI 使用 `getIdentifierColumnMinWidth` 按三个 Tab 当前数据共同计算，保证完整显示。手机端双击同一行打开详情，当前状态可执行的操作进入底部，不生成按钮型展开列；页面不得保留第二个横向滚动区域或页面私有表格字号。

## 7. 允许与禁止

业务页面允许定义：状态/成色徽章颜色、金额强调、IMEI 与序列号的等宽字体、字段专属基础宽度、业务按钮显隐、移动端展示哪些字段。关键标识的实际宽度必须通过公共 `getIdentifierColumnMinWidth` 计算。

业务页面禁止定义：

- `.table-responsive` 的通用边框、圆角、阴影和滚动方式；
- `.data-table`、`th`、`td` 的通用字体、内边距、行高、背景和边框；
- `.stats-cards`、`.stat-card` 的通用布局、间距、内边距和圆角；
- `.section-title`、`.record-count` 的通用字体和间距；
- `.action-buttons .el-button` 的通用尺寸；
- 按设备宽度复制多套表格 CSS；
- 使用 `nth-child` 绑定业务字段。

## 8. 新增或升级检查清单

页面生命周期要求：新增或删除表格页面、Tab、弹窗、表格组件时，必须同步更新[前端页面与功能单元台账](page-audit-inventory.md)及其中的表格专项清单；改名、迁移或合并也必须更新旧记录、新记录和统计数量。未更新台账不得标记为完成。

- 页面根节点有 `.admin-page`，内容区有 `.admin-page-content`。
- 统计卡片按[后台统计卡片规范](admin-stat-card-color-standard.md#响应式布局与尺寸)核对手机、平板和 PC 的列数、等高及横滑边界。
- 搜索使用 `UnifiedSearchPanel`，列表卡片使用 `.admin-panel.admin-table-panel`。
- 列表标题使用 `.section-title` 和 `.record-count`。
- 数据列表优先使用 `el-table.data-table.devices-table`。
- 所有 Element Plus 表格（包括页面子表格和模态框表格）至少使用 `.data-table` 或 `.admin-data-table`，不得只保留页面私有 class。
- 普通字段、序列号、IMEI、名称、金额、状态和 Apple ID 均完整展示；只有具备完整查看入口的备注等长文本可以省略。
- 普通字段不得使用 `show-overflow-tooltip` 截断；长说明使用 `.complete-text-column.wrapped-text-column`，明确具有完整查看入口的长文本例外才使用 `.ellipsis-text-column`。
- 超宽表格只保留 Element Plus 内部一个滚动区域，PC 鼠标拖动和手机触摸横移均可用。
- 全站页面、报价页根容器和表格滚动容器隐藏可见滚动条，但必须保留原有上下/左右滚动能力；统一实现位于 `frontend/src/styles/components/_scrollbars.scss` 和价格表公共混入，页面不得单独恢复可见滚动条。
- 弹窗内的商品列表、购物车和结算明细等原生滚动容器可接入公共 `tf-scrollbar-hidden`；只隐藏滚动条外观，保留原有 `overflow: auto`、滚轮及触摸滚动，不用 `overflow: hidden` 替代。
- PC 鼠标拖动后表头、表体和汇总行保持同一 `scrollLeft`，不存在表头与内容错位。
- PC 主列表操作按钮显示“图标 + 文字”，列宽随可见按钮数量自适应；模态框纯图标按钮具备 `title` 或 tooltip。
- 操作按钮组在列内居中，左右安全留白一致；备注双击能查看完整内容，Apple ID 示例长度无需双击即可完整显示。
- `npm run check:tables` 同时验证公共变量、公共样式引用、完整内容、内部横向滚动、表头/汇总同步、全局拖动初始化和页面私有覆盖；任一项失败都会阻断生产构建和发布检查。
- 分别使用管理员全字段账号和普通权限账号验收；隐藏列、隐藏操作后宽度会重新计算，剩余字段自动铺满且不保留无效空白。
- 表头全选/半选按当前可选 ID 计算；单项取消、全选后取消一项、跨页保留和清空全部均已验证。
- 动态勾选列（批量、调货、划拨）不得改变表头高度；公共样式固定表头行和 `.cell` 高度，移动端与 PC 端均读取 `--admin-data-table-header-height`。
- 复选框和操作按钮使用 `@click.stop`，不会误触发行详情或手机端连续点击操作。
- 调货/同行批发行使用 `admin-row--peer-transfer`，金额使用公共格式函数且无千分位逗号。
- 加载状态使用 `TableLoadingRow mode="block"`，无数据使用 `empty-state`。
- 本地样式只剩业务字段样式，没有通用表格或卡片覆盖。
- 运行 `npm run check:tables`，确保操作列没有固定宽度、`fixed`、私有 `.actions-column` 覆盖、缺失公共按钮容器、普通 `@click` 或主列表纯图标。
- 手机端表头与内容同步，页面没有额外横向拉动条。
- 检查 `360px`、`390px`、`430px`、`768px` 和桌面宽度。
- 运行前端生产构建，确认 Vue、TypeScript 模板和 SCSS 均可编译。

## 9. 当前参考页面

- 综合查询：`frontend/src/views/query/QueryView.vue`
- 库存管理：`frontend/src/views/inventory/InventoryView.vue`
- 销售管理主列表、对库汇总和库存详情：`frontend/src/views/sales/SalesView.vue`
- 打款特殊表格：`frontend/src/views/payments/SupplierPhonePaymentsView.vue`
- 补贴管理选择与批量操作：`frontend/src/views/subsidy/SubsidyView.vue`、`frontend/src/views/subsidy/components/SubsidyListSection.vue`
- 报价管理：`frontend/src/views/price-list/PriceListView.vue`
- 品牌管理：`frontend/src/views/brands/BrandsView.vue`
- 型号管理：`frontend/src/views/models/ModelsView.vue`
- 颜色管理：`frontend/src/views/colors/ColorsView.vue`
- 内存管理：`frontend/src/views/memories/MemoriesView.vue`
- 门店管理：`frontend/src/views/stores/StoresView.vue`
- 供应商管理：`frontend/src/views/suppliers/SuppliersView.vue`
- 预订管理：`frontend/src/views/preorders/PreordersView.vue`
- 员工管理：`frontend/src/views/employees/EmployeesView.vue`
- 客户管理：`frontend/src/views/customers/CustomersView.vue`
- 配件管理：`frontend/src/views/accessories/AccessoriesView.vue`
- 维修管理：`frontend/src/views/repairs/RepairsView.vue`
- 薪资管理：`frontend/src/views/salary/SalaryView.vue`

发生冲突时，以本文、`admin-layout.css` 公共变量和综合查询页面结构为准。

薪资个人与员工销售明细的公共内容样式位于 `frontend/src/views/salary/styles/salary-sales-details.scss`，两者复用宽表滚动及移动摘要布局；模块权限、汇总含义、型号字段、利润及新旧机列仍由原弹窗分别声明，不通过展示适配改变权限。
