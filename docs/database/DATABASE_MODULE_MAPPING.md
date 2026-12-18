# 数据库结构与模块资料入口

仓库没有一份可代表生产数据库的完整 DDL 或统一 SQL 迁移目录。过去的手工模块/数据表映射已移除，避免把已漂移的表名和不存在的迁移脚本误当成事实。

## 可核实的维护入口

- 字段/API 契约：`backend/scripts/config/field-contracts.json`
- 字段迁移与模块状态：[字段统一迁移进度](field-consistency-progress.md)
- 客户表结构专题：[客户表结构文档](customers-table-schema.md)
- 数据库连接配置：`backend/src/config/database.js`
- 后端维护脚本：`backend/scripts/` 和 `backend/src/scripts/`
- 部署数据库环境变量：服务器本地的 `backend/.env.production`；密钥管理见[环境配置与密钥管理](../security/ENVIRONMENT_SECRETS.md)

## 变更要求

- 先确认目标数据库和当前真实表结构；不能仅凭旧文档或本地代码假设生产库状态。
- 执行脚本前检查其 SQL、写入范围、是否幂等及回滚方式，并先做数据库备份。
- 新字段或接口变更时同步更新字段契约、对应测试和迁移记录。
- 不在文档、命令示例或截图中写入数据库凭据。

## 角色菜单显示迁移

2026-12-18，旧后端已停用。当前环境配置连接的云端库已移除 `role_permissions` 中 189 条重复的 `menu_view` 和旧列 `menu_visible`。保留全部 434 条动作授权和 `role_menu_visibility` 中的 189 条配置。新版服务在清理前后读取的 4 个角色和 11 个关联账户的菜单及权限摘要一致。上线时仅启动新版后端，旧版依赖已移除的列。

专项入口为 `backend/scripts/migrate-menu-permissions.js`，应用启动时不执行。以下命令从仓库根目录运行，备份文件名按实际维护批次替换。当前库无需再次执行清理。

```bash
npm --prefix backend run migrate:menu-permissions
npm --prefix backend run migrate:menu-permissions -- --apply --backup-file=backups/.schema-migrations/menu-permissions-NEW.json
npm --prefix backend run migrate:menu-permissions -- --rollback --backup-file=backups/.schema-migrations/menu-permissions-ORIGINAL.json
```

首条只读预览。维护窗口内停止旧后端与权限写入，核对目标库后才执行第二条。脚本锁表，按角色、模块和值逐条检查，动作存在独立可见性或旧菜单没有等值配置时中止。两表结构与数据独占备份到本机私有文件，校验回读后才删除旧行和列，执行后再比对保留数据。备份含授权信息，禁止公开、提交或随代码上传。

第三条只预览恢复。DDL 会隐式提交，如需恢复，先停写并核对原备份，再给第三条追加 `--apply`。脚本校验库身份、校验和以及保留数据，只有动作与菜单未变且没有旧行时才补列和原记录。遇到差异需人工核对，不能直接覆盖新授权。隔离回归见 `backend/test/menu-permissions-migration.check.js`。

## 未引用历史表退役与恢复

2026-12-18，经用户授权，已通过当前环境配置连接的云端数据库删除下列两张历史表。执行前复核源码 SQL 调用链、维护脚本及可见数据库对象，未发现业务引用、外键或视图、触发器、过程、事件依赖。

| 表 | 备份记录数 | 处理结果 |
| --- | --- | --- |
| `data_migration_history` | 1 | 完整结构和数据备份校验后删除 |
| `system_settings` | 4 | 完整结构和数据备份校验后删除 |

执行后回读确认表数量由 106 减至 104，其余表名清单未改变。实际系统设置业务使用 `settings`。权限模块迁移脚本中的 `system_settings` 属于旧模块键。`price_sync_encryption_backup` 与 `price_sync_key_rotation_backup` 各保留 2 条记录，继续用于加密迁移与密钥轮换恢复。

专项维护入口为 `backend/scripts/migrate-unused-tables.js`，固定只允许这两张表，不接受任意表名，不挂到应用启动流程。默认预览不写库，实际退役需要 `--apply` 和新的私有备份路径。

```bash
npm --prefix backend run migrate:unused-tables
npm --prefix backend run migrate:unused-tables -- --apply --backup-file=backups/.schema-migrations/unused-tables-<时间戳>.json
```

备份相对路径以 `backend` 为基准。本次备份保存在执行机器的 `backend/backups/.schema-migrations/`，文件名采用 `unused-tables-<UTC时间戳>.json`。文件权限为 `0600`，目录权限为 `0700`，已被 Git 忽略，隐藏目录也不参与云盘自动上传和普通备份清理。它仅包含本次两表的完整结构及数据，应按私有数据库备份保管。脚本锁定目标表后独占创建备份，回读校验摘要、数据库身份、结构及数据一致，再以单条 DDL 删除白名单表，最后确认其余表名未改变。

恢复使用原备份，先预览，再在确认恢复影响后显式执行。下面命令中的备份文件需替换为实际私有文件路径。

```bash
npm --prefix backend run migrate:unused-tables -- --rollback --backup-file=backups/.schema-migrations/unused-tables-<时间戳>.json
npm --prefix backend run migrate:unused-tables -- --apply --rollback --backup-file=backups/.schema-migrations/unused-tables-<时间戳>.json
```

恢复会核对备份摘要和目标数据库身份，拒绝覆盖已存在的目标表，按原结构建表并在事务内恢复数据，最后回读比较结构和数据。DDL 不能事务回滚，恢复中断时应保留原备份和已建结构，核查后再处理，不可直接重复导入。数据库服务器身份改变时需要人工核实恢复目标，不能直接修改备份校验绕过检查。

正式行为测试位于 `backend/test/unused-tables-migration.check.js`，覆盖预览零写入、备份失败、依赖保护、数据变化、白名单删除、恢复及损坏备份拒绝。本次真实云端验证包括删除后的表清单回读和恢复预览，未对云端重新建表进行恢复演练。源码审计与可见元数据无法排除仓库外部程序的依赖。

## 门店绑定与模块键迁移

2026-12-18 已在目标库执行并回读。专项入口为 `backend/scripts/migrate-access-consistency.js`，应用启动时不执行。部署该版本无需重复迁移。

- `stores` 在事务内锁定门店和绑定，删除缺失门店的绑定，保留停用门店的绑定并清除其主店标记。多个有效主店保留编号最小的一个，不补授权，不修改员工所属门店。运行时规则见[权限缓存刷新说明](../permissions/permission-cache-refresh.md)。
- `columns` 先检查目标排序规则下的唯一键冲突，使用表写锁，将 `role_permissions.module_key` 与 `menus.module_key` 对齐为 `VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`，保留原可空性及注释。DDL 分步提交，失败后先检查列状态，恢复预览只列出需要恢复的列。

从仓库根目录运行只读预览。

```bash
npm --prefix backend run migrate:access -- stores
npm --prefix backend run migrate:access -- columns
```

已授权写入时，在对应预览命令后加 `--apply --backup=新的文件名.json`，文件名仅使用英文字母、数字、下划线或短横线及扩展名。两项须使用不同的文件名。脚本在 `backend/backups/.schema-migrations/` 独占创建私有备份，保存表结构、数据和校验摘要，回读成功才写库。不得提交、公开或随应用部署备份。

恢复预览在对应命令后加 `--rollback --backup=原备份文件名.json`。核对目标库、绑定和门店状态或权限与菜单行的一致性后，另经授权再加 `--apply` 恢复。发生后续业务写入时停止自动恢复，单独核对差异。

## 商城与冗余结构清理

2026-12-18 已执行并回读。部署应用无需重跑。专项脚本 `backend/scripts/migrate-catalog-cleanup.js` 通过 `backend/scripts/migration-backup.js` 创建私有备份并回读校验。两个范围独立执行。

- `catalog` 针对已核准的 6 条无设备商品和 9 条同设备图片关联。事务内先为对应的 1 笔历史订单明细补入 `phone_info.image_url`，再按备份中的主键移除关联。保留订单、交易和原图文件。该笔二手机订单的设备已删除，当前展示“已下架”，保留在历史快照中的路径不再用于展示。新版行为见[商城主图和订单](../backend/shop-provider-config-standard.md#商城手机占用与并发下单)。
- `schema` 核对等价索引后移除 `phones.idx_phones_status_type` 和 `preorders.idx_customer`，分别保留 `idx_status` 和 `idx_customer_id`。确认 `role_permissions.module_id` 全空后移除，保留鉴权用的 `module_key` 和菜单表的 `module_id`。DDL 分步提交，备份含原表定义和角色权限数据。需要回退上一轮权限迁移时先恢复本次结构，按迁移相反顺序核对备份与数据。

在根目录只读预览。

```bash
npm --prefix backend run migrate:cleanup -- catalog
npm --prefix backend run migrate:cleanup -- schema
```

显式授权后在预览命令追加 `--apply --backup=新的文件名.json --plan=预览返回值`。两项分别备份到 `backend/backups/.schema-migrations/`，文件名仅允许英文字母、数字、下划线、短横线及 .json 扩展名。恢复预览追加 `--rollback --backup=原备份文件名.json`，核准后在恢复预览命令追加 `--apply --plan=恢复预览返回值`。备份校验失败、数据变化或后续复用手机编号时，停止自动恢复并核对差异。不要将备份随应用部署。
