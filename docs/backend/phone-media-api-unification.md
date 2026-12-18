# 手机媒体接口统一说明

本文说明手机图片/视频接口的唯一业务实现、内部调用路径和兼容入口迁移规则，适用于后端维护者及前端接口调用方。

## 规范

手机媒体的内部 canonical 路由统一使用 `/api/phones/:id`：

| 操作 | canonical 路由 |
| --- | --- |
| 获取图片/视频 | `GET /api/phones/:id/images` |
| 设置主图 | `PUT /api/phones/:id/images/:imageId/primary` |
| 删除单个媒体 | `DELETE /api/phones/:id/images/:imageId` |
| 调整排序 | `PUT /api/phones/:id/images/reorder`，请求字段为 `imageIds` |
| 上传图片 | `POST /api/phones/:id/upload-image`，文件字段为 `image` |
| 上传视频 | `POST /api/phones/:id/upload-video`，文件字段为 `video` |

所有图片/视频读写处理复用 `backend/src/controllers/phone-media.controller.js`；上传归档和 `H5_images` 写入也由该控制器统一执行。路由层保留各业务入口所需的认证和权限校验。图片排序控制器暂时同时接受 `imageIds` 和历史字段 `image_ids`，新调用方只能使用 `imageIds`。

## 兼容入口

历史 `/api/shop/phones/:id/images`、`/api/shop/images/:id`、`/api/shop/images/:id/primary`、`/api/shop/products/:id/images`、`/api/shop/products/:id/images/reorder` 和 `/api/shop/upload-phone-image` 暂作迁移期兼容路由。它们复用 canonical 控制器或媒体持久化函数，响应带有弃用标记及替代路径；仓库内前端不得继续调用这些地址。删除兼容路由前，应通过后端弃用日志确认外部客户端已迁移。

`DELETE /api/shop/products/:id/images` 是已售商品管理的批量删除操作，不等同于单个媒体删除，因此仍保留其商城权限和路由；服务层在一个事务中批量解除关联，与单删共用设备锁、有效订单检查和共享文件检查。待付款未超时（含无到期时间）、已付款、已确认、已发货的订单会阻止删除，返回 HTTP 409 和 `SHOP_ORDER_IN_PROGRESS`。事务提交后才清理[专属媒体文件](upload-storage-standard.md#二手机图片和视频)。

商城模板的品牌、型号、颜色、内存调用也已迁移到通用基础数据路由，前端由 `reference-options.ts` 统一封装；旧 `/api/shop/base-data/*` 地址改为弃用兼容别名，查询仍复用 `reference-options.service`。其他 `/api/phones/*`、`/api/query/models` 与资源列表接口因数据同步行为、门店上下文或响应契约不同，不作为可直接删除的重复路由。

## 权限与调用

库存页的商城入口和新旧机配置范围见[库存商城商品配置](../business/inventory/shop-configuration.md)。`GET /api/phones/:id/h5-product` 在 `inventory:view` 下返回当前设备配置及新机模板只读预览，无需额外申请模板管理权限；新机上下架沿用 `PUT` 同地址，二手机验机和上下架由 `POST /api/phones/:id/inspection` 一次保存。开关切换时不立即写入，保存后才生效；旧验机请求省略 `is_published` 时保留既有状态。

- 所有 canonical 媒体路由使用统一认证中间件，并按业务权限列表授权；不要在控制器内绕过权限中间件。
- 前端统一使用 `unifiedApi`，媒体类型由图片/视频上传路由分别校验。
- 批量清理、单个媒体删除、排序和主图更新不得直接从前端调用数据库或上传文件存储工具。

## 验证

在 `backend/` 目录运行：

```sh
npm test
```

手机媒体接口的路由复用、弃用标记和前端 canonical 调用由 `backend/test/phone-media-api-contract.check.js` 覆盖。数据库文件删除和远端数据库写入需在具备相应测试环境时单独验证。

## 相关资料

- [后端文档索引](INDEX.md)
- [上传文件存储与迁移规范](upload-storage-standard.md)
- [API 调用规范](../guides/api-standards.md)
