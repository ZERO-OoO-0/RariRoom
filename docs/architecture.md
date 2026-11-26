# 架构

RariRoom 是一个单进程应用：Next.js 负责页面与 HTTP API，同一个 Node 进程里的 WebSocket Hub 负责放映厅状态，SQLite 保存账号、房间与聊天。前面挂 Nginx 处理 TLS 与反向代理。

v2 起多了一个媒体平面：影院模式（`sourceKind = "screen"`）的画面与声音由独立的 LiveKit SFU 转发，状态平面仍然是原来的 WebSocket Hub。

```mermaid
flowchart LR
  Browser[浏览器] -->|HTTPS| Nginx[Nginx :443]
  Nginx -->|HTTP 127.0.0.1:3020| Node[Node 进程]
  Nginx -->|/rtc| LiveKit[LiveKit SFU :7880]
  Node --> Next[Next.js 页面与 API]
  Node --> Hub[WebSocket Hub /ws]
  Next --> Prisma[Prisma Client]
  Hub --> Prisma
  Prisma --> SQLite[(SQLite data/rariroom.db)]
  Next -->|OAuth 2.0| Raricy[raricy.com]
  Browser -->|iframe| Bilibili[B 站播放器]
  Browser <-->|WebRTC 屏幕共享| LiveKit
  LiveKit -->|UDP 50000 / TCP 7881| Browser
```

## 数据

| 表 | 用途 |
|---|---|
| `User` | 聪明山 `sub`、昵称、头像、封禁与会话版本 |
| `Room` | 片源、时间、状态、人数上限、审核、播放时间轴快照；`sourceKind` 为 `video` / `live` / `screen` |
| `JoinRequest` | 审核入场的申请与结果 |
| `Message` | 聊天，软删除 |
| `RoomMute` | 房间级禁言 |

座位与在线状态不写数据库，进程重启后清空；播放时间轴每次房主控制都会写回 `Room.playbackJson`。影院舞台状态（是否在共享、放映者是否掉线）只存在 Hub 内存里，进程重启后归零，放映者重新共享即可恢复。上传的封面不存数据库，`Room.sourceCover` 只保存 `/api/covers/<file>.webp`，文件落在 `data/covers/`。

## 请求路径

- 页面与普通 API 走 Next.js App Router，服务端组件直接查 Prisma。
- 登录跳转 raricy.com OAuth，回调写入签名 Cookie；会话每次取用户都回库检查封禁与会话版本。
- 实时连接先 `POST /api/realtime/ticket` 换一次性票据，再连 `/ws`；Hub 校验票据、入场资格与容量。
- 房主控制的 HTTP 操作（开始 / 结束 / 取消 / 修改信息 / 审核）写库后调用 Hub 广播，保证在场的人立刻看到。
- 影院模式的令牌由 `POST /api/rooms/:id/livekit` 签发；媒体不经过 Next 进程，观众直连 LiveKit。
- 封面由 `POST /api/rooms/:id/cover` 接收，`sharp` 压缩成 WebP 后写入 `data/covers/`，再由 `/api/covers/:name` 直接返回文件。

## 实时状态

```mermaid
sequenceDiagram
  participant Host as 房主浏览器
  participant Hub as WebSocket Hub
  participant DB as SQLite
  participant Viewer as 观众浏览器

  Host->>Hub: pb.control play
  Hub->>DB: 写入 playbackJson
  Hub-->>Host: pb.state version+1
  Hub-->>Viewer: pb.state version+1
  Note over Viewer: 按服务器时间算目标位置<br/>重新加载 iframe 或 postMessage
  Viewer->>Hub: ping（每 15 秒）
  Hub-->>Viewer: pong + serverTime
```

## 同步

`PlaybackState` 是唯一的时间轴来源。客户端用 ping 采样得到服务器时间差，收到新版本时算出目标秒数并加上 1.2 秒加载补偿。点播通过 iframe 的 `t` 参数跳转，直播通过 `setPlayer-` postMessage 暂停/继续，画质切换也走这条通道。

影院模式不使用时间轴，也不做帧级同步：放映者的屏幕共享直接由 LiveKit 以 WebRTC 转发，观众看到的延迟取决于网络，通常在 200–500 ms。Hub 只同步 `StageState`（是否共享、有没有声音、放映者是否掉线），所以暂停、跳转、倍速都由放映者在自己电脑上操作，观众无法干预。

```mermaid
sequenceDiagram
  participant Host as 放映者浏览器
  participant Hub as WebSocket Hub
  participant LK as LiveKit SFU
  participant Viewer as 观众浏览器

  Host->>Hub: stage.share
  Hub-->>Viewer: stage.state sharing
  Host->>LK: publishTrack(screen + audio)
  Viewer->>LK: subscribe
  LK-->>Viewer: WebRTC 画面与声音
  Host->>Hub: stage.heartbeat（每 5 秒）
  Note over Hub: 15 秒无心跳 → host_lost
  Hub-->>Viewer: stage.state host_lost
```

## 目录边界

- `src/shared/` 只放前后端都能用的类型与纯函数，不能引入 Node 或数据库。
- `src/lib/` 是服务端业务逻辑。
- `src/server/` 是进程入口与 WebSocket Hub；HTTP 路由通过 `globalThis` 上的 Hub 单例触发广播。
- `src/components/` 是客户端交互；页面在 `src/app/` 里做鉴权与数据加载。
