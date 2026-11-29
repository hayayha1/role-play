# 网页版发布与运行

当前交付是**单服务器、单应用进程、持久化 SQLite**的首版部署方案。游客即玩，180 天设备会话，私密恢复码找回全部世界进度；公开模式只使用玩家自己的 AI / 语音 Key。

本机测试地址为 http://127.0.0.1:8787。测试用 Key 仅在本机 `.env` 中；Docker 构建上下文和 Git 都排除了它。**不要把本机 `.env` 复制到公开服务器。**

## 已实现的边界

- 身份从服务器验证的随机会话 Cookie 中取得，忽略 `X-Player-Id` 等客户端编号；生产 Cookie 为 `__Host-` 前缀、HttpOnly、Secure、SameSite=Lax。
- 会话与恢复码使用 256 位随机值，数据库只存 SHA-256 摘要。恢复码更新后旧码失效；它可登录已有玩家，请勿发给他人。
- 每位玩家每个世界独立存档；回合及日志一起提交，设备刷新、进程重启可恢复。恢复码不会同步浏览器中的服务商密钥。
- 存档版本拒绝旧标签页覆盖；同一请求编号重试只执行一次。在线回合及重开互斥。当前方案只支持一个应用副本，请勿使用 PM2 cluster、多进程或多个 game 容器。
- 生产模式忽略服务器环境中的个人模型与语音 Key。个人语音配置不再修改服务器共用文件。
- 只允许配置中的 HTTPS 模型来源，限制请求体、请求频率、并行回合数及模型超时，拒绝跨站写操作。
- 每个世界最多保留 2000 条对话、100 次重试回执；持续剧情记忆最多 24 条。账号和存档默认不会因不活跃而删除，需监控容量。
- 玩家可导出 JSON 副本、退出设备或删除在线数据。恢复码是跨设备恢复入口；当前不支持网页上传 JSON 存档。
- 每个世界可保存独立的角色昵称与头像。上传头像仅接受压缩后的 PNG/JPEG/WebP 数据，不接受外部图片地址或 SVG。
- 世界的任务、已发现线索、时间与一次性事件由规则和存档确定；未来事件与未发现线索不会提前放入玩家的世界响应。旧存档从更新后的第一步行动开始计时，不补扣过去的游戏时间。
- 容器有健康检查与自动重启；每天 SQLite 在线备份，保留最近 7 份，并执行完整性检查。备份必须另复制到异地存储，独立 Docker 卷不能防服务器或硬盘丢失。

## 部署步骤（Linux 服务器）

准备已安装 Docker Engine / Compose 的服务器和域名，将域名 A/AAAA 记录指向该服务器。网络只需开放 80/443；应用端口不直接暴露。

```sh
cp .env.production.example .env.production
# 编辑 .env.production，将 DOMAIN 改成实际域名；不要添加个人 Key。
docker compose --env-file .env.production build
docker compose --env-file .env.production up -d
docker compose --env-file .env.production ps
```

Caddy 自动申请 HTTPS 证书。若使用 CDN 或已有反向代理，需要另核实真实客户端 IP 的信任边界；本配置由 Caddy 覆盖 `X-Real-IP`，后端仅能通过容器网络访问。不要将 game 的 8787 端口发布到公网。

`PUBLIC_ORIGIN` 必须精确匹配玩家使用的 HTTPS 来源；Compose 根据 `DOMAIN` 自动生成。自定义部署时还需设 `HOST=0.0.0.0`、`DATA_DIR` 与持久化磁盘。不要把数据库放在重启会清空的临时目录，也不要把这套 SQLite 方案直接放进多实例无状态函数平台。

允许的模型来源在 `.env.production` 的 `ALLOWED_AI_ORIGINS` 中维护，例如 `https://api.api2cn.com`，不含 `/v1` 路径。玩家填写的完整 Base URL 可以包含 `/v1`。添加来源前确认其运营者；服务商转发玩家密钥与剧情数据的说明见 `/privacy.html`。

## 首次上线验收

1. 打开正式 HTTPS 域名；访客能进入游戏并看到 Cookie 正常保存。
2. 两个独立浏览器同时玩同一世界，进度与聊天互不影响。
3. 用自己的 Key 测试连接并生成角色回复；其他访客未填 Key 时只显示离线剧情。
4. 生成恢复码，在另一浏览器恢复，确认进度一致。恢复码不要放进截图、访问日志或工单。
5. 两个标签页同时推进，旧页面会被要求刷新，不能悄悄覆盖新进度。
6. 检查 `game` 的 `/healthz`、`docker compose ps`、`backup` 日志和实际备份文件。
7. 做一次独立数据库还原演练，再对外分享网址。
8. 发布前确认图片、音乐和世界内容的使用授权，核实隐私说明及托管地区所需的运营信息。不要宣称未经实测的同时在线人数。

## 备份、升级与还原

```sh
# 手动生成完整备份（输出在备份卷 /backups）
docker compose --env-file .env.production exec backup node server-dist/scripts/backup.js
# 查看备份执行结果（只含路径与结果，不含对话和凭据）
docker compose --env-file .env.production logs --tail=30 backup
# 将最新备份下载到主机；再复制到异地安全存储
docker compose --env-file .env.production cp backup:/backups ./downloaded-backups
```

数据库包含存档、设备会话摘要与恢复码摘要，应限制读取权限。不要直接只复制运行中的 `game.db`，WAL 模式下应使用提供的在线备份脚本。

更新前先备份，再构建并启动新版本。数据库更新采用增量建表和加列，保留旧存档。升级完成要重新检查玩家登录和进度；若版本包含不兼容的后续结构变化，必须另制定迁移方案。

还原时先停止 `game` 和 `backup`，保留现有数据库及 `game.db-wal` / `game.db-shm` 为独立回退副本，再把已验证的备份放到 game_data 卷中的 `/data/game.db`，确保归属 UID/GID 1000。备份不需要旁边的旧 WAL/SHM 文件。还原完成后重启并检查完整性、恢复码及玩家进度。**不要使用 `docker compose down -v`，该操作会删除数据卷。**

在线删除会立即撤销玩家全部设备会话并删除在线存档。旧备份仍可能包含删除前的数据，随最近 7 份轮换淘汰；还原旧备份时，应按运营记录重新处理备份之后的删除请求。

## 旧版本地存档

旧存档以浏览器传入的短编号保存，不能在公开接口中据此认领，升级后不会自动归属给新游客。原数据仍保留在数据库中。运营者确认归属后，可在本机离线执行：

```sh
node server-dist/scripts/claim-legacy.js VERIFIED_OLD_PLAYER_ID /private/player.recovery
```

命令只生成私密恢复文件，玩家用其中恢复码进入旧存档。不要添加“输入旧编号即可恢复”的公开接口。`.recovery` 文件应在交付玩家后安全处理，不能进入 Git 或公共网站。

## 运维与扩容

默认保护：一般 API 每来源 IP 240 次/分钟，新游客与恢复各 15 次/15 分钟，每玩家行动 30 次/分钟，语音 15 次/分钟，连接测试 5 次/分钟，最多 12 个并行回合。共享网络会共用 IP 限额；按实际监控调整 `server/security.ts` 和回合限制，不要信任未经代理覆盖的 IP 头。

监控磁盘与备份增长、内存、模型失败率、429/503、健康检查和请求延迟。请求失败使用 `X-Request-Id` 排查，运维日志不记录请求正文或密钥。若需要多个应用副本，先迁移数据库到 PostgreSQL，并将限流、回合锁与会话存储改为共享实现，再做并发容量测试；当前实现未验证互联网规模吞吐量。

本机已验证编译、独立玩家隔离、恢复、重试、跨站防护、服务重启持久化和五世界流程。当前机器的 Docker 引擎未启动，因此还需在具备 Docker Engine 的环境验证镜像构建、容器启动、HTTPS 与真实磁盘挂载。

参考：[Hono Cookie](https://hono.dev/docs/helpers/cookie)、[SQLite 在线备份](https://www.sqlite.org/backup.html)、[Caddy 反向代理](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)。
