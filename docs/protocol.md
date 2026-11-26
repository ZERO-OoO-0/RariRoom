# 实时协议与同步算法

放映厅的实时状态由同一个 Node 进程里的 WebSocket 服务维护，路径 `/ws`。客户端先用 HTTP 换一张 60 秒有效的一次性入场票据，再在连接的第一帧提交票据。

## 1. 入场

```text
POST /api/realtime/ticket        （需要登录 Cookie）
→ { ticket, serverTime }

WebSocket /ws
→ { "type": "auth", "ticket": "..." }
← { "type": "auth.ok", "userId": "...", "username": "...", "serverTime": 1763... }
→ { "type": "room.join", "roomId": "abc23456" }
← { "type": "room.snapshot", "snapshot": { ... } }
```

票据是 HMAC 签名的 `{ uid, kind: "room", exp }`，与服务端会话 Cookie 分开，不能互相冒用。

## 2. 快照

`room.snapshot` 包含：

```jsonc
{
  "room": { "id", "title", "hostId", "sourceKind", "sourceId", "sourcePage",
            "status", "startAt", "endAt", "needsApproval", "capacity", ... },
  "seats": [{ "seatId", "userId", "username", "avatarUrl", "isHost", "since" }],
  "playback": { "version", "baseSec", "atMs", "playing" },
  "stage": { "sharing", "startedAt", "hostLost", "audio", "lastHeartbeatAt" },
  "messages": [{ "id", "userId", "username", "text", "createdAt" }],
  "members": [{ "userId", "username", "avatarUrl", "isHost", "muted", "online" }],
  "online": 2,
  "muted": false,
  "canChat": true,
  "pendingRequests": [{ "userId", "username", "avatarUrl", "createdAt" }]
}
```

`pendingRequests` 只发给房主。消息最多带最近 60 条。

## 3. 客户端消息

| 类型 | 字段 | 说明 |
|---|---|---|
| `auth` | `ticket` | 连接后的第一帧 |
| `room.join` | `roomId` | 校验入场资格、容量后进入 |
| `room.leave` | — | 离开房间 |
| `seat.take` | `seatId` | 0..47，坐自己的座位幂等 |
| `seat.release` | — | 起身 |
| `chat.send` | `text` | ≤200 字符，每人 3 条 / 5 秒 |
| `pb.control` | `action`, `value?` | `play` / `pause` / `seek` / `reload` / `restart` / `end` / `quality`，仅房主 |
| `pb.align` | — | 只把请求者的画面拉回时间轴 |
| `stage.share` | `audio?` | 仅房主，影院模式共享开始；若房间未开播会顺带开播 |
| `stage.stop` | — | 仅房主，停止共享 |
| `stage.heartbeat` | — | 仅房主，共享期间每 5 秒一次 |
| `mod.delete` | `messageId` | 仅房主 |
| `mod.mute` | `userId`, `muted` | 仅房主，不能禁言房主 |
| `ping` | `t` | 客户端每 15 秒一次 |

## 4. 服务端消息

| 类型 | 说明 |
|---|---|
| `auth.ok` | 票据通过，带服务器时间 |
| `room.snapshot` | 完整快照 |
| `seat.update` | 当前全部座位 |
| `pb.state` | 新的播放时间轴；`action` 标明原因，`value` 用于画质 |
| `stage.state` | 影院模式的舞台状态；`action` 为 `share` / `stop` / `host_lost` / `sync` / `reset` |
| `chat.message` | 新消息 |
| `chat.deleted` | 消息被房主删除 |
| `room.members` | 成员与在线人数 |
| `room.status` | 开始 / 结束 / 取消 |
| `room.updated` | 房主修改了标题、时间、审核设置 |
| `room.requests` | 待审核申请列表（仅房主） |
| `room.access` | 申请结果推给申请人 |
| `room.notice` | 一句提示（禁言、结束等） |
| `you.muted` | 当前连接的用户被禁言 / 解除 |
| `pong` | 心跳回应，带服务器时间 |
| `error` | `code` + 中文 `message` |

常见错误码：`forbidden`、`room_full`、`seat_taken`、`chat_rate`、`muted`、`room_closed`、`bad_ticket`、`too_fast`、`server_full`、`cinema_busy`（已经有一场影院模式在放映）。

## 5. 播放时间轴

```ts
interface PlaybackState {
  version: number;  // 每次房主控制 +1
  baseSec: number;  // 时间轴起点
  atMs: number;     // 起点对应的服务器时间（Unix 毫秒）
  playing: boolean;
}
```

当前位置：

```ts
position(now) = playing ? baseSec + (now - atMs) / 1000 : baseSec
```

房主每次控制都把 `atMs` 设为当前服务器时间，并写入 `Room.playbackJson`：

- `play`：从当前位置继续，`playing = true`；
- `pause`：`baseSec = position(now)`，`playing = false`；
- `seek`：`baseSec = value`，保持播放状态；
- `restart`：`baseSec = 0`，`playing = true`；
- `reload`：`baseSec = position(now)`，保持播放状态；
- `end`：`playing = false`，房间进入 `ended`，清空座位。

客户端收到新版本时重新计算目标位置：

```ts
target = position(nowServer) + (playing ? 1.2 : 0)
iframe.src = playerUrl(room, target, playing, muted)
```

1.2 秒是播放器外壳加载与缓冲的补偿。点播没有控制接口，暂停、跳转、重播都靠重新加载 iframe；直播的播放 / 暂停优先用 `setPlayer-` postMessage，避免重新缓冲。

影院模式（`sourceKind = "screen"`）不使用这套时间轴。放映者在本机共享标签页，画面与声音由 LiveKit 转发；`stage` 只记录有没有在共享、有没有声音、放映者是否掉线。`pb.control` 在影院模式下只接受 `end`。

## 6. 影院模式与 LiveKit

1. 放映者点击共享，浏览器 `getDisplayMedia` 拿到标签页画面与音频；
2. 前端用 `POST /api/rooms/:id/livekit` 换取令牌，令牌的 `canPublish` 只对房主为真；
3. 放映者 `publishTrack` 后发 `stage.share`；服务端若房间还是 `scheduled` 会先开播，再广播 `stage.state`；
4. 观众收到 `stage.state` 后连接同一个 LiveKit 房间并 `subscribe`，不经过 B 站播放器；
5. 放映者每 5 秒发 `stage.heartbeat`；服务端 15 秒没收到，或房主的最后一个 ws 连接断开 15 秒，就广播 `host_lost`，观众看到遮罩；
6. 放映者重新连上并恢复心跳后广播 `sync`，观众重新订阅。

同一时间全局只允许一场影院模式处于 `live`。第二场调用 `startRoom` 时会收到 `cinema_busy`，HTTP 生命周期接口返回 409；B 站片源不受这个限制。

LiveKit 房间名就是 `Room.id`。地址与密钥在 `RARIROOM_LIVEKIT_URL` / `_API_KEY` / `_API_SECRET`，三项齐全才会签发令牌。

## 7. 服务器时钟

客户端每 15 秒发一次 `ping`，记录 RTT 与时间差：

```ts
offset = serverTime - (t0 + t1) / 2
```

只保留 RTT 最小的一次采样，`nowServer = Date.now() + offset`。这样不同机器之间的系统时钟差异不会直接影响起播点。

## 8. 连接限制

- 单帧最大 16 KiB；每连接 60 帧 / 秒；连接数上限 256；同一账号最多 6 个窗口。
- 8 秒内没有完成 `auth` 断开；45 秒没有心跳断开。
- 断线后座位保留 20 秒；最后一个连接离开 60 秒后清理房间内存状态。
- 影院模式放映者 15 秒没有心跳或 ws 连接，观众端标记 `host_lost`；重新连上后恢复。
- 所有房主操作在服务端按 `room.hostId` 重新校验，不信任客户端。
