# RariRoom

<img src="docs/logo.png" width="140" alt="RariRoom logo" />

[![raricy.com 子站](https://img.shields.io/badge/raricy.com-放映厅子站-2563EB?style=flat-square)](https://raricy.com)
[![站点](https://img.shields.io/badge/站点-rariroom.raricy.com-10b981?style=flat-square)](https://rariroom.raricy.com)

> **RariRoom 是 [聪明山 raricy.com](https://raricy.com) 的放映厅子站。** 使用聪明山账号登录，独立部署在 [rariroom.raricy.com](https://rariroom.raricy.com)。

RariRoom 的线上同步放映厅：一个人放，所有人看。片源来自 B 站，画面由放映员控制；观众挑一个座位坐下，头像就在座位上，消息变成气泡从头顶浮起来。

## 和聪明山的关系

RariRoom 是聪明山的子站，但代码、数据库和部署都是独立的：它不在主站仓库里，不读写主站数据库，也不共用服务器进程。两边只通过聪明山 OAuth 2.0 连接——登录时由主站确认身份并返回昵称、头像，放映数据只存在本站的 SQLite 里。

## 当前状态

v3.1 已完成开发与本地验证：影院模式、所有登录用户可发起放映、往期放映归档、封面上传、深色/浅色主题切换。线上已部署 v3，v3.1 发布包在 `release/`。

- 线上站点：<https://rariroom.raricy.com>
- 主站：<https://raricy.com>
- 部署与运维：[`docs/deploy.md`](docs/deploy.md)

| 部分 | 位置 | 状态 |
|---|---|---|
| 登录 | `src/lib/oauth.ts`、`src/app/auth/` | 聪明山 OAuth 2.0；本地开发登录 |
| 放映厅 | `src/app/rooms/`、`src/components/Auditorium.tsx` | 列表、创建、入场审核、管理 |
| 播放同步 | `src/components/PlayerStage.tsx`、`src/server/hub.ts` | 点播与直播，房主控制，1.2 秒加载补偿 |
| 影院模式 | `src/components/CinemaStage.tsx`、`src/app/api/rooms/[id]/livekit/` | LiveKit 屏幕共享，房主推流、观众订阅，掉线 15 秒遮罩 |
| 座位 | `src/components/SeatMap.tsx` | 房主可设 2–10 排、2–12 列，默认 6×8，断线保留 20 秒 |
| 聊天 | `src/components/ChatPanel.tsx` | 气泡、面板、禁言、删除、限频 |
| 实时服务 | `src/server/` | WebSocket、票据、房主校验、心跳、舞台状态 |
| 数据 | `prisma/schema.prisma` | SQLite，账号 / 房间 / 申请 / 消息 / 禁言 |
| 部署 | `deploy/`、`docs/deploy.md` | systemd + Nginx + 证书 + 备份；LiveKit 单独 systemd |

## 快速开始

需要 Node.js **≥ 22.18**（直接运行 `.ts`）。

```bash
npm ci
cp .env.example .env
# 本地把 RARIROOM_DEV_LOGIN 改成 1，并把 SESSION_SECRET 换成 32 位以上的随机值
npx prisma db push
npm run dev                 # http://127.0.0.1:3020
```

打开登录页，用「本地开发登录」起一个名字即可。OAuth 回调在本地默认指向 `127.0.0.1:3020`；正式站换成正式域名后会自动启用聪明山账号登录。

生产：

```bash
npm run build
npm start
```

## 功能

- 用聪明山账号登录，昵称与头像会自动带过来；开发环境可以用任意名字建号。
- 首页展示正在放映与即将开始的场次；第一场自动成为首页推荐。已结束的场次收进「往期放映」。
- 往期放映（`/archive`）：按开始时间倒序，每页 10 场；支持按片名搜索、日期范围筛选、翻页与跳页。
- 创建放映：贴 B 站 BV 号 / 视频链接 / 直播房间号，自动读取标题、封面、作者与时长；填写开始与结束时间、人数上限、是否需要审核。
- 入场：自由入场或房主审核；审核结果自动推给申请人；有申请时放映界面会弹出带申请人头像的审批卡片，房主可以直接同意或拒绝。
- 管理：放映界面右侧的“管理”边栏可以实时改片名、时间、排数、列数、人数与审核开关，也可以开始或结束放映。
- 放映：点播用 `player.bilibili.com`，直播用 B 站官方活动播放器；房主播放 / 暂停 / 前进后退 / 重播 / 重载 / 结束，观众自动跟随。
- 影院模式（v2）：创建时选「影院模式」，放映者共享一个浏览器标签页（可带标签页声音），画面与声音经 LiveKit 转发；观众不能暂停或跳转，放映者掉线 15 秒后观众看到遮罩，重新共享即恢复。
- 封面：创建时可选一张图片，管理页可替换或删除；服务端用 sharp 压成 1280×720 内的 WebP，存到 `data/covers/`，单张不超过 10MB。B 站片源没有上传时继续用 B 站封面。
- 明暗主题：顶栏的日月按钮切换深色/浅色，选择写入 `localStorage`，首帧由内联脚本恢复，不会闪白或闪黑。
- 座位：排数与列数由房主在创建或管理页设置，默认 6×8；没有过道，座位大小随窗口自动缩放；断线 20 秒内回来还能坐回原位。
- 聊天：消息以气泡浮在座位上方，完整内容收在右侧面板；房主可以删除消息、禁言观众。
- 手机：座位自动收缩，聊天面板变成底部抽屉。
- 界面沿用暗色配色与胶片放映机 Logo；Logo 的光锥里是聪明山的四块图形。

## 命令

```bash
npm run dev        # Next dev + WebSocket
npm run build      # prisma generate + next build
npm start          # 生产启动（先 build）
npm test           # 单元测试（协议、B 站地址解析、令牌、时间格式）
npm run typecheck  # tsc
npm run e2e        # Playwright 端到端测试（会真实加载 B 站播放器，需要网络）
npm run db:push    # 建表 / 同步 schema
npm run db:backup  # SQLite 在线备份到 data/backups/
```

## 环境变量

全部以 `RARIROOM_` 为前缀，完整示例见 [`.env.example`](.env.example)。

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | SQLite 文件。相对路径按 `prisma/schema.prisma` 解析 |
| `SESSION_SECRET` | 会话 Cookie 的 HMAC 密钥，至少 32 个字符 |
| `RARIROOM_BASE_URL` | 站点外部地址，OAuth 回调与链接拼接都用它 |
| `RARIROOM_OAUTH_CLIENT_ID` / `_SECRET` | 聪明山登记的 OAuth 凭据 |
| `RARIROOM_OAUTH_REDIRECT_URI` | 必须与聪明山登记值逐字符一致 |
| `RARIROOM_OAUTH_ISSUER` | 默认 `https://raricy.com` |
| `RARIROOM_DEV_LOGIN` | `1` 时开放本地开发登录；公网必须为 `0` |
| `PORT` / `HOST` | 默认 `3020` / `127.0.0.1` |
| `RARIROOM_BILIBILI_TIMEOUT_MS` | B 站元数据请求超时，默认 8000 |
| `RARIROOM_LIVEKIT_URL` | 浏览器连接的 LiveKit 主机根，如 `wss://rariroom.raricy.com`（不要带 `/rtc`） |
| `RARIROOM_LIVEKIT_API_KEY` / `_SECRET` | 与 `/etc/livekit.yaml` 的 `keys` 一致；三项齐全才启用影院模式 |

## 目录

```
src/app/            Next App Router：页面、API、auth、healthz
src/components/     放映厅、播放器、座位、聊天、创建与管理表单
src/lib/            OAuth、会话、B 站解析、房间查询、限频、格式化
src/server/         自定义服务器入口、WebSocket Hub、Hub 单例
src/shared/         前后端共用的协议类型与纯函数
prisma/             数据模型
data/               SQLite 数据库与上传的封面（data/covers/）
tests/              单元测试
e2e/                Playwright 端到端测试
deploy/             systemd、Nginx、备份 cron
docs/               部署与协议文档
tools/              备份脚本
```

## 文档

- 部署与运维：[`docs/deploy.md`](docs/deploy.md)
- 站内使用说明：`/docs`
- 实时协议与同步算法：[`docs/protocol.md`](docs/protocol.md)
- 架构说明：[`docs/architecture.md`](docs/architecture.md)
- 最初构想：[`构想.md`](构想.md)
- 路线图与调研结论：[`路线图与实现方案.md`](路线图与实现方案.md)

## 已知限制

- B 站匿名嵌入最高 480P，没有倍速与精确跳转接口；点播的暂停、跳转、重播靠重新加载 iframe，约有 1 秒加载等待。
- 直播的暂停与画质切换使用 B 站播放器未公开的 `setPlayer-` postMessage 通道；通道失效时直播仍能观看与重载。
- 座位与在线状态在进程内存中，服务重启后清空；聊天与房间信息在 SQLite 中，不会丢。重启时正在播放的房间会停在断开那一刻，房主按播放后从那里接上。
- 上传的封面在 `data/covers/`，备份数据库时也要一起备份这个目录；Nginx 的 `client_max_body_size` 已调到 12MB。
- 明暗主题只影响界面配色，影院画面本身仍是深色背景。
- 影院模式依赖 LiveKit：需要同机部署 `livekit-server` 并放行 UDP 50000 / TCP 7881；放映者上行不足时会自动降码率，文字可能变糊。
- 影院模式只在小范围、需登录的场合使用；不录制、不公开索引、不传播。
- 同一时间只允许一场影院模式处于放映中；B 站片源可以同时开很多场。
