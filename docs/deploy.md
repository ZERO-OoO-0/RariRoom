# 部署与运维

目标：把 RariRoom 部署到 `120.27.205.10`，对外提供 `https://rariroom.raricy.com`。

整套服务是一个 Node 进程（Next.js 页面 + `/ws` 放映厅 WebSocket）加一个 SQLite 文件，前面挂 Nginx 做 TLS 与反向代理。v2 的影院模式额外需要同机的 LiveKit SFU（媒体转发），它只开 `7880`（信令，Nginx 反代到 `/rtc`）与 `UDP 50000 / TCP 7881`（媒体）。数据库与进程状态都在 `/srv/rariroom`。

## 1. 上线前必须完成的三件事

这三件事只能由站长完成：

1. **DNS**：在 raricy.com 的域名服务商处添加 A 记录
   `rariroom.raricy.com → 120.27.205.10`，等待解析生效（`dig +short rariroom.raricy.com`）。
2. **OAuth 应用**：在主站登记一个 OAuth 2.0 应用，回调地址必须是
   `https://rariroom.raricy.com/auth/callback`，scope 为 `profile`。
   - 管理页：登录 raricy.com，访问 `/admin/oauth`，填写名称、主页、回调地址，创建后立即复制 `client_id` 与 `client_secret`（secret 只显示一次）。
   - 或者用主站 CLI：
     ```bash
     npm run cli -- oauth create-app "rariroom" \
       --homepage "https://rariroom.raricy.com" \
       -d "RariRoom 线上放映厅" \
       --redirect-uri "https://rariroom.raricy.com/auth/callback"
     ```
3. **服务器访问**：能通过 SSH 登录 `120.27.205.10`，并有 sudo 权限。

## 2. 服务器准备

以 Ubuntu 22.04 / Debian 12 为例：

```bash
# Node.js 22.18+（项目直接用 Node 运行 .ts，必须 22.18 或更高）
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx sqlite3

# 运行账号：只跑服务，不允许 SSH 登录
sudo useradd --system --create-home --home-dir /srv/rariroom --shell /usr/sbin/nologin rariroom
sudo mkdir -p /srv/rariroom/data /var/log/rariroom /var/www/certbot
sudo chown -R rariroom:rariroom /srv/rariroom /var/log/rariroom
```

防火墙只开 22 / 80 / 443。应用监听 `127.0.0.1:3020`，不直接暴露。影院模式还需要放行 `UDP 50000` 与 `TCP 7881`（见下一节）；`7880` 只给本机 Nginx 用。

## 2.1 LiveKit（影院模式）

v2 的影院模式用 LiveKit 转发放映者的屏幕共享。单二进制、不需要 Redis，2 核 4G 的机器足够几十人小规模试映。

```bash
# 安装（脚本会装到 /usr/local/bin/livekit-server）
curl -sSL https://get.livekit.io | bash

# API Key / Secret：key 名用 RARIROOM_KEY，secret 用 openssl rand -hex 32
openssl rand -hex 32
```

写入 `/etc/livekit.yaml`：

```yaml
port: 7880
rtc:
  tcp_port: 7881
  udp_port: 50000
  use_external_ip: true
keys:
  RARIROOM_KEY: "<上一步生成的 64 位 hex>"
logging:
  level: info
```

systemd：

```ini
# /etc/systemd/system/livekit.service
[Unit]
Description=LiveKit SFU for RariRoom
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/livekit-server --config /etc/livekit.yaml
Restart=always
RestartSec=3
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now livekit
sudo systemctl status livekit
ss -lunp | grep 50000
```

云厂商轻量控制台的防火墙放行 `UDP 50000` 与 `TCP 7881`；如果只放行 TCP，LiveKit 会退化到 TCP 7881，能连但延迟更高。`rtc.use_external_ip: true` 让 LiveKit 在云主机上公布公网 IP。

Nginx 的 `/rtc` 已经在 `deploy/nginx.rariroom.conf` 里，反代到 `127.0.0.1:7880`。浏览器端 `RARIROOM_LIVEKIT_URL` 只填主机根 `wss://rariroom.raricy.com`；`livekit-client` 会自己追加 `/rtc`，写成 `/rtc` 会变成 `/rtc/rtc/validate` 并 404。

## 3. 上传代码

首次部署、从 v1 升级、从 v3 升到 v3.1（新增 sharp），或服务器 `node_modules` 缺失时，先安装依赖：

```bash
cd /srv/rariroom
npm ci --include=dev
```

之后若 `package-lock.json` 没变，重复发布可以跳过安装。本地生成发布包（只含源码与配置，不含 `node_modules`、`.next`、`.env`、数据库）：

```bash
mkdir -p release
tar -czf release/rariroom-v3.1.tar.gz \
  --exclude='./node_modules' --exclude='./.next' --exclude='./.env' \
  --exclude='data/*.db*' --exclude='data/backups' --exclude='data/covers/*.webp' \
  --exclude='./release' --exclude='./screenshots' \
  --exclude='./_rari_research' --exclude='./spike' --exclude='./_reference' \
  --exclude='./test-results' --exclude='./playwright-report' \
  --exclude='./e2e' --exclude='./tests' \
  -C . package.json package-lock.json tsconfig.json next.config.mjs next-env.d.ts \
  .env.example README.md prisma src public deploy docs tools data/.gitkeep data/covers/.gitkeep
```

用 `scp` 上传：

```bash
scp release/rariroom-v3.1.tar.gz root@120.27.205.10:/srv/
```

登录服务器后解压到项目目录：

```bash
ssh root@120.27.205.10
mkdir -p /srv/rariroom
tar -xzf /srv/rariroom-v3.1.tar.gz -C /srv/rariroom
```

压缩包不会覆盖服务器上的 `.env`、`node_modules` 与数据库文件。`node_modules` 必须使用服务器上已经构建好的那一份，不能把本地 Windows 的 `node_modules` 传上去。

## 4. 配置环境变量

服务器上：

```bash
cd /srv/rariroom
cp .env.example .env
nano .env
```

生产环境变量：

```dotenv
DATABASE_URL="file:/srv/rariroom/data/rariroom.db"
SESSION_SECRET="<openssl rand -hex 32 的输出，至少 32 个字符>"

RARIROOM_BASE_URL="https://rariroom.raricy.com"
RARIROOM_OAUTH_CLIENT_ID="<主站登记的 client_id>"
RARIROOM_OAUTH_CLIENT_SECRET="<主站登记的 client_secret>"
RARIROOM_OAUTH_REDIRECT_URI="https://rariroom.raricy.com/auth/callback"
RARIROOM_OAUTH_ISSUER="https://raricy.com"

# 公网必须为 0
RARIROOM_DEV_LOGIN="0"

PORT="3020"
HOST="127.0.0.1"
RARIROOM_BILIBILI_TIMEOUT_MS="8000"

# 影院模式（LiveKit）
RARIROOM_LIVEKIT_URL="wss://rariroom.raricy.com"
RARIROOM_LIVEKIT_API_KEY="RARIROOM_KEY"
RARIROOM_LIVEKIT_API_SECRET="<与 /etc/livekit.yaml 的 keys 一致>"
```

`RARIROOM_LIVEKIT_URL`、`_API_KEY`、`_API_SECRET` 三项留空时，影院模式仍可创建房间，但观众会看到「还没有配置 LiveKit」。三项齐全后，令牌接口才会签发。

生成密钥：

```bash
openssl rand -hex 32
```

`RARIROOM_BASE_URL` 与 `RARIROOM_OAUTH_REDIRECT_URI` 必须与主站登记的回调逐字符一致。`npm start` 会在生产模式检查：`SESSION_SECRET` 仍是默认值或少于 32 个字符、缺少 `DATABASE_URL` 时拒绝启动。

## 5. 建库与构建

先确认项目目录里有本地 Prisma CLI：

```bash
cd /srv/rariroom
ls node_modules/.bin/prisma
```

如果这个文件不存在，说明依赖并没有装在当前目录。执行一次完整安装（包含 devDependencies，构建需要 Prisma CLI 与 TypeScript）：

```bash
npm ci --include=dev
```

依赖已存在时跳过安装，直接更新 Prisma Client、数据库结构与 Next 构建：

```bash
cd /srv/rariroom
./node_modules/.bin/prisma generate
./node_modules/.bin/prisma db push
npm run build
```

不要直接运行 `npx prisma`：本地没有安装时，`npx` 会去下载最新版（目前是 Prisma 8 的预发布版），它已经没有 `generate` 命令。项目固定使用 `package.json` 里的 Prisma 6.19.3，请用 `./node_modules/.bin/prisma`。

`data/` 目录需要存在且可写；`DATABASE_URL` 指向的 SQLite 文件第一次启动时会自动创建。

构建完成后把项目与日志目录交给运行账号：

```bash
sudo chown -R rariroom:rariroom /srv/rariroom /var/log/rariroom
```

## 6. systemd

```bash
sudo cp deploy/rariroom.service /etc/systemd/system/rariroom.service
sudo systemctl daemon-reload
sudo systemctl enable --now rariroom
sudo systemctl status rariroom
curl -s http://127.0.0.1:3020/healthz
```

`healthz` 返回 `{"ok":true,...}` 表示进程与数据库都正常。

日志：

```bash
tail -f /var/log/rariroom/server.log
tail -f /var/log/rariroom/server.error.log
```

## 7. Nginx 与 HTTPS

第一次先只开 80 端口申请证书：

```bash
sudo cp deploy/nginx.rariroom.bootstrap.conf /etc/nginx/sites-available/rariroom.conf
sudo ln -sf /etc/nginx/sites-available/rariroom.conf /etc/nginx/sites-enabled/rariroom.conf
sudo nginx -t && sudo systemctl reload nginx

sudo certbot certonly --webroot -w /var/www/certbot -d rariroom.raricy.com
```

证书签发成功后换成正式配置：

```bash
sudo cp deploy/nginx.rariroom.conf /etc/nginx/sites-available/rariroom.conf
sudo nginx -t && sudo systemctl reload nginx
curl -s https://rariroom.raricy.com/healthz
```

`/ws` 的 Upgrade 头与 3600 秒超时已经写在配置里。不要给 `/ws` 加缓存。`/rtc` 同样带 Upgrade 与 3600 秒超时，反代到 LiveKit `127.0.0.1:7880`。封面接口最大 10MB，Nginx 的 `client_max_body_size` 已调到 12m。

## 8. 验收清单

- [ ] `https://rariroom.raricy.com/healthz` 返回 `{"ok":true}`
- [ ] 打开首页，登录按钮跳到 raricy.com 授权页
- [ ] 授权后回到 `/`，右上角显示聪明山昵称与头像
- [ ] 创建一场点播放映，进入后按下「开始放映」，iframe 指向 `player.bilibili.com`
- [ ] 创建一场直播放映，iframe 指向 `www.bilibili.com/blackboard/live/live-activity-player.html?cid=...`
- [ ] 第二个浏览器登录另一个账号，能入座、聊天、看到气泡
- [ ] 房主暂停 / 继续 / 跳转 / 结束，另一个浏览器跟随
- [ ] 开启审核的放映：申请 → 房主同意 → 申请人进入
- [ ] 房主禁言 / 删除消息生效
- [ ] 手机宽度下聊天面板能打开、座位能点
- [ ] v2：任意登录账号在「发起放映」里选「影院模式」，创建后点「开始共享屏幕」，选一个标签页并勾选「分享标签页音频」
- [ ] v2：第二个浏览器进入同一房间，能看到画面与声音；放映者停止共享后观众回到等待页
- [ ] v2：放映者关闭标签页，15 秒内观众看到「放映者掉线了」
- [ ] v3：任意登录用户都能创建 B 站片源与影院模式房间；非 ZERO 账号也能选影院模式
- [ ] v3：已经有一场影院模式在放映时，第二场点「开始」会提示「同时只能有一场影院模式放映」
- [ ] v3.1：创建页上传封面，房间卡片/入口显示新封面；管理页能替换与删除
- [ ] v3.1：顶栏日月按钮能切换深浅色，刷新后保持选择

## 9. 更新发布

```bash
# 本地：重新打发布包
mkdir -p release
tar -czf release/rariroom-v3.1.tar.gz \
  --exclude='./node_modules' --exclude='./.next' --exclude='./.env' \
  --exclude='data/*.db*' --exclude='data/backups' --exclude='data/covers/*.webp' \
  --exclude='./release' --exclude='./screenshots' \
  --exclude='./_rari_research' --exclude='./spike' --exclude='./_reference' \
  --exclude='./test-results' --exclude='./playwright-report' \
  --exclude='./e2e' --exclude='./tests' \
  -C . package.json package-lock.json tsconfig.json next.config.mjs next-env.d.ts \
  .env.example README.md prisma src public deploy docs tools data/.gitkeep data/covers/.gitkeep

scp release/rariroom-v3.1.tar.gz root@120.27.205.10:/srv/

# 服务器
mkdir -p /srv/rariroom
tar -xzf /srv/rariroom-v3.1.tar.gz -C /srv/rariroom
cd /srv/rariroom
npm ci --include=dev       # v3.1 新增 sharp，必须执行
npm run db:backup          # 改数据库结构前先备份
./node_modules/.bin/prisma generate
./node_modules/.bin/prisma db push
npm run build
sudo chown -R rariroom:rariroom /srv/rariroom
sudo systemctl restart rariroom
curl -s https://rariroom.raricy.com/healthz
```

v3.1 新增 `sharp`（封面压缩），从 v3 升级也必须执行一次 `npm ci --include=dev`。v2→v3 没有新增依赖；只有从 v1 直接升级、或 `node_modules/.bin/prisma` 不存在时，才需要额外安装。

## 10. 备份与恢复

手动备份（在线，不需要停服）：

```bash
cd /srv/rariroom
npm run db:backup
```

默认写到 `data/backups/`，保留 14 天。脚本用 SQLite 的 `VACUUM INTO` 生成一致性快照，并把 `data/covers/` 一起复制成 `covers-时间戳`；恢复时两样都要放回去。

定时备份：

```bash
sudo cp deploy/rariroom-backup.cron /etc/cron.d/rariroom-backup
sudo chmod 644 /etc/cron.d/rariroom-backup
```

恢复：

```bash
sudo systemctl stop rariroom
cp /srv/rariroom/data/backups/rariroom-YYYYMMDDHHMMSS.db /srv/rariroom/data/rariroom.db
sudo chown rariroom:rariroom /srv/rariroom/data/rariroom.db
sudo systemctl start rariroom
```

## 11. 排障

| 现象 | 排查 |
|---|---|
| 502 | `systemctl status rariroom`；`/var/log/rariroom/server.error.log`；3020 端口是否被占用 |
| 登录后立刻掉线 | `SESSION_SECRET` 是否在重启后变化；Cookie 的 Secure 与站点协议是否匹配 |
| 授权回调报 state_mismatch | 回调地址与主站登记值是否逐字符一致；浏览器是否禁用了 Cookie |
| 首页没有 OAuth 按钮 | `RARIROOM_OAUTH_CLIENT_ID/SECRET` 是否为空；`RARIROOM_BASE_URL` 的 host 是否与回调一致 |
| WebSocket 连不上 | Nginx `/ws` 的 Upgrade 头与超时；浏览器控制台看 `ws://` 还是 `wss://`；CSP 的 `connect-src` |
| 点播画面白屏 | B 站匿名只给到 360-480P；视频是否允许嵌入；控制台是否被 `frame-src` 拦截 |
| 直播白屏 | 直播间是否正在直播；必须使用 `blackboard/live/live-activity-player.html`，不要用 `live.bilibili.com/blanc` |
| 暂停后画面没停 | B 站点播没有控制接口，暂停靠重新加载 `autoplay=0`；如果 iframe 被浏览器拦截，检查控制台 |
| 聊天发不出去 | 是否被禁言；是否触发 3 条 / 5 秒限频；房间是否已经结束 |
| 数据库被锁 | 确认只有一个进程在跑；备份用 `npm run db:backup`，不要直接复制正在写入的库 |
| 影院模式一直「正在连接放映画面」 | `systemctl status livekit`；`ss -lunp \| grep 50000`；云防火墙是否放行 UDP 50000 / TCP 7881；CSP 的 `connect-src` 是否允许 `wss:` |
| 浏览器报 `/rtc/rtc/validate` 404 | `RARIROOM_LIVEKIT_URL` 写成了 `wss://域名/rtc`；改成主机根 `wss://域名` 后重启 `rariroom`，`livekit-client` 会自己追加 `/rtc` |
| `curl https://域名/rtc/validate` 返回 Next 的 404（`x-powered-by: Next.js`） | Nginx 没有 `/rtc` 反代；把 `deploy/nginx.rariroom.conf` 里的 `location /rtc` 块加到当前生效的 server 配置，`nginx -t && systemctl reload nginx` |
| 影院模式提示「还没有配置 LiveKit」 | `.env` 的 `RARIROOM_LIVEKIT_URL / _API_KEY / _API_SECRET` 是否三项齐全；改完重启 `rariroom` |
| 观众能看画面但没声音 | 放映者共享时没勾「分享标签页音频」；Chrome 只对标签页提供音频，整屏共享通常没有声音 |
| 画面文字发糊 | 放映者上行不够，LiveKit 自适应降码率；把共享分辨率降到 720p 或换有线网络 |

## 12. 安全与限制

- 只有签约的聪明山 OAuth 用户可以登录；`RARIROOM_DEV_LOGIN=0` 时不存在其他入口。
- 所有房间操作在服务端校验：只有房主能控制播放、审核、禁言、删消息、结束放映。
- WebSocket 使用 60 秒有效的一次性入场票据；帧上限 16 KiB；每连接 60 帧/秒；45 秒无心跳断开。
- 聊天每条最多 200 个字符，每人 3 条 / 5 秒；纯文本渲染。
- 座位与播放时间轴在进程内存中；播放时间轴每次变化写回 `Room.playbackJson`。进程重启后座位清空，正在播放的房间停在断开那一刻，房主进入后按播放即可从那里继续。
- B 站片源不限制房间数量，所有登录用户都可以发起。
- **影院模式**：所有登录用户都可以创建，但同一时间全局只允许一场处于放映中；开播时由 Hub 检查并返回 409。
- **影院模式**：LiveKit 令牌由服务端签发，`canPublish` 只对房主为真；观众令牌只能 `subscribe`。媒体流不经过 Next 进程，也不落盘。
- **版权边界**：影院模式只用于小范围、需登录的同步观看；不公开索引、不录制、不传播。
- B 站匿名嵌入最高 480P，没有倍速与精确跳转接口。点播的暂停、跳转、重播都通过重新加载 iframe 实现，会有约 1 秒的加载等待。
- 直播控制使用 B 站播放器未公开的 `setPlayer-` postMessage 通道，属于增强功能；通道失效时直播仍能观看与重载，只是暂停/画质按钮可能不起作用。
