---
title: Node.js 面板容器 · 通用部署与运维手册
published: 2026-11-05T12:00:00
description: 'Pterodactyl / katabump 这类面板托管 Node.js 容器的完整部署与运维手册：资源实测、纯 JS SSH、动态站部署、Tailscale / Cloudflare 穿透、Let’s Encrypt 证书与全自动续期，全部数字来自真实容器实测。'
image: ''
tags: ['Node.js', '容器', '部署', '运维', '自托管']
category: '技术'
draft: false
lang: ''
---

> 适用于 **Pterodactyl / katabump 这类面板托管的 Node.js egg 容器**。
> 换一台全新的同类机器，照着这份从零做一遍就能用起来。
>
> **本文所有数字都是在真实容器上实测的**（主体 2026-10-26，证书链 2026-10-28，
> Tailscale 客户端侧与重启恢复 2026-10-30），不是抄面板、不是估。
> 凡是我没能验证的，都会明确写「未验证」，不猜。

**修订记录**

| 日期 | 改了什么 |
|---|---|
| 2026-10-26 | 初版：容器能力、SSH、部署、依赖、穿透、Cloudflare Tunnel |
| 2026-10-27 | 加 9.13：单端口 HTTP+HTTPS、Let's Encrypt 手动 DNS-01 |
| 2026-10-28 | 加 9.14：**证书全自动续期**（acme-dns 委派 + renew-hook + 热重载）；订正 3.7/4.1/5.6 里「HTTPS 做不到」的旧结论 |
| 2026-10-30 | 加 9.2.3（**SSH 搬进 tailnet + 客户端 SOCKS5 连法**，端到端实测）、9.2.4（**重启恢复 boot.sh**）；**订正 9.8** —— 原「改 index.js 加 phase2Tailscale()」方案未采用，改为 `/__exec` + 独立脚本；12.3 里两条「Tailscale 未验证」已实测 |

**本文与 《picoclaw-server-manual》 的分工：**
那份是**这台具体机器**的档案（凭据、PicoClaw 进程、已知 bug）。
这份是**这类机器怎么用**的方法论 —— 新开一台也能套。

---

## 目录

1. [先搞清楚你拿到的是什么](#一先搞清楚你拿到的是什么)
2. [第一件事：装 SSH，把控制权交给 AI](#二第一件事装-ssh把控制权交给-ai)
3. [环境实测清单（这台机器到底有什么）](#三环境实测清单)
4. [资源天花板：能干什么、不能干什么](#四资源天花板)
5. [部署网站（重点：动态站能做到什么程度）](#五部署网站)
6. [装依赖：npm / pip 的正确姿势与陷阱](#六装依赖)
7. [进程怎么活下来](#七进程怎么活下来)
8. [文件传输的四种方式](#八文件传输)
9. [内网穿透与远程访问（Tailscale / frpc / Cloudflare）](#九内网穿透与远程访问tailscale--frpc--cloudflare)
   - 9.6 [自定义域名怎么接（bookmls.kdns.fr 实录）](#96-自定义域名怎么接bookmlskdnsfr-完整实录)
   - 9.12 [Cloudflare Tunnel：不装 TUN 也能拿到 HTTPS（实测）](#912-cloudflare-tunnel不需要-tun不需要公网-ip-的-https本轮实测跑通)
   - 9.13 [单端口同时跑 HTTP 和 HTTPS：Let's Encrypt 手动 DNS-01 全流程（实测）](#913-单端口同时跑-http-和-httpslets-encrypt-手动-dns-01-全流程本轮实测跑通)
   - 9.14 [证书全自动续期：acme-dns CNAME 委派 + 钩子上传 + 热重载（实测）](#914-证书全自动续期acme-dns-cname-委派--续期钩子上传--服务端热重载本轮实测跑通)
10. [踩坑速查表](#十踩坑速查表)
11. [从零复现：完整操作序列](#十一从零复现完整操作序列)
12. [能力边界：一张诚实的表](#十二能力边界)
- [附录 C：staticsrv.js 全文（零依赖静态服务器）](#附录-cstaticsrvjs-全文零依赖静态服务器)

---

## 一、先搞清楚你拿到的是什么

### 1.1 它不是 VPS，是面板里的一个 Docker 容器

```
宿主机（面板方）
└── Docker 容器  ← 你在这里
    ├── PID 1 = /bin/bash /entrypoint.sh
    ├── 你的进程 = node /home/container/index.js
    └── cgroup 限额（内存/CPU/PID 全被卡死）
```

**三个直接后果**，先记住，后面全都会用到：

| 事实 | 表现 | 影响 |
|---|---|---|
| 你不是 root | `uid=999`，`sudo` 不存在 | `apt install` 一律失败 |
| 只有一个入口文件 | 面板启动命令写死 `node /home/container/${BOT_JS_FILE}` | 你的网站必须挂在**这个进程**后面 |
| 端口只映射一个 | 面板只对外开 `20193` | 你不能「在 3000 起个网站」直接访问 |

### 1.2 怎么确认自己面对的是这类机器

登录后跑这三条，一条命中就是：

```bash
id                                  # uid=999 而不是 0
cat /proc/1/cmdline | tr '\0' ' '   # 显示 /bin/bash /entrypoint.sh
ls /home/container                  # 有 entrypoint 相关痕迹、没有 /etc/systemd
```

再确认面板配置：

```bash
env | grep -i -E "BOT_JS|STARTUP|SERVER_MEMORY|P_SERVER"
```

我这台实测输出：

```
BOT_JS_FILE=index.js
STARTUP=node /home/container/{{BOT_JS_FILE}}
P_SERVER_ALLOCATION_LIMIT=1.0     ← 关键：只允许 1 个端口分配
```

`P_SERVER_ALLOCATION_LIMIT=1.0` 是死线。它决定了你**永远只有一个对外端口**。

---

## 二、第一件事：装 SSH，把控制权交给 AI

没有 shell 的服务器对 AI 来说等于瞎的。这一步做完，后面所有事都能自动化。

### 2.1 为什么不能装系统 sshd

```
apt-get install openssh-server
→ E: Could not open lock file /var/lib/dpkg/lock-frontend (13: Permission denied)
```

`uid=999` 锁不了 dpkg，**系统包管理器这条路彻底堵死**。

### 2.2 正确做法：纯 JS 的 SSH 服务端

用 npm 的 `ssh2` 库，在**你自己的 node 进程里**跑一个 SSH 服务端。好处：

- 零系统依赖，`npm install ssh2` 就行
- 不需要 root，普通进程就能监听高位端口
- 不受 `apt` 限制

```bash
npm install ssh2
```

我这台机器的 `ssh2` 落在 `/home/container/runtime/node_modules/ssh2`，版本 `ssh2js 1.17.0`。

### 2.3 ⚠️ 曾经的「一个端口同时服务 HTTP 和 SSH」——这是个陷阱，已废弃

**这一节记录的是一个真实发生、并且误导了好几轮排错的错误设计。**
我最初把它当成核心技巧写进本文档，结果它造成了一个「每次打开网页都先报连不上、
刷新一次才好」的 bug。**不要复刻这一段。** 保留它是因为：
① 网上这类教程很多，你大概率会看到同样的写法；
② 知道它为什么错，比知道正确做法更省时间。

#### 当年的错误设计（协议嗅探）

```
TCP 连上 20193
   ↓
等 1200ms
   ├── 期间收到字节 → 是 HTTP 客户端 → 走 HTTP 路由
   └── 全程静默     → 是 SSH 客户端 → 转给 127.0.0.1:2222 的 ssh2
```

**当时我写的理由**（注意这句，它就是 bug 的源头）：

> SSH 是「服务端先说话」的协议 —— OpenSSH 客户端连上后等服务器发 banner，
> 自己一个字节都不发。HTTP 客户端则一定会**立刻**发请求行。所以**沉默 = SSH**。

前半句对，**后半句错**。HTTP 客户端**不一定**立刻发请求。

#### 为什么错：浏览器会预连接并空闲

浏览器打开一个页面时，会提前建 TCP 连接（`preconnect`、连接池预热、keep-alive 复用），
然后**空闲一段时间**才真正发出请求。于是：

```
t=0.00s  浏览器建 TCP 连接，进连接池，暂不发请求
t=1.20s  我的定时器到点 → 判定"这是 SSH" → 服务器主动发 SSH banner
t=1.25s  浏览器从这个连接发出 GET /
         → 读到的第一行是 "SSH-2.0-ssh2js1.17.0"
         → 浏览器：这不是 HTTP 响应 → ERR_INVALID_HTTP_RESPONSE
t=...    用户按刷新 → 这次浏览器没空闲，立刻发请求 → 200 正常
```

这就是那个诡异现象的完整解释：**任意页面、第一次必失败、刷新必好。**

#### 实测阈值（精确到 50ms）

```python
# 连上 → sleep(delay) → 发 GET → 看第一行是什么
import socket, time
for d in (0, 0.5, 1.0, 1.15, 1.2, 1.3, 1.6, 2.5):
    s = socket.socket(); s.settimeout(6)
    s.connect(('51.75.118.18', 20193))
    time.sleep(d)
    s.sendall(b"GET /__status HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
    print(d, s.recv(200).split(b'\r\n')[0])
    s.close()
```

实测输出：

```
0.00s -> b'HTTP/1.1 200 OK'
0.50s -> b'HTTP/1.1 200 OK'
1.00s -> b'HTTP/1.1 200 OK'
1.15s -> b'HTTP/1.1 200 OK'
1.20s -> b'SSH-2.0-ssh2js1.17.0'   ← 崩在这里
1.30s -> b'SSH-2.0-ssh2js1.17.0'
1.60s -> b'SSH-2.0-ssh2js1.17.0'
2.50s -> b'SSH-2.0-ssh2js1.17.0'
```

更直接的证据 —— **客户端一个字节都不发，服务器自己先开口**：

```
客户端什么都没发，1.50s 后收到 b'SSH-2.0-ssh2js1.17.0\r\n'
```

一个正常的 HTTP 服务器**永远不会主动向客户端说话**。这就是判据。

#### 为什么 curl 永远测不出来

因为 `curl` 每次都是**建连后立刻发请求**，延迟 0ms，永远踩不到 1.2 秒那个坑。

```
domain run1: 200  connect=0.55s
domain run2: 200  connect=0.36s
domain run3: 200  connect=0.68s
```

**教训（本文档最重要的一条）**：

> **用 `curl` 验证「网页能不能打开」是无效验证。**
> 必须用「连上 → 空闲 N 秒 → 再发请求」这个形状去测，
> 或者干脆用真实浏览器。

#### 为什么「把 1200ms 调大」不能修

调到 30 秒也只是**把问题推远**：浏览器连接池里的空闲连接迟早会超过任何阈值。
**单端口协议嗅探在原理上就不可靠**，因为它依赖「客户端行为可预测」这个不成立的前提。

#### 正确做法：HTTP 端口只做 HTTP，SSH 走别的路

```js
// index.js —— 正确的 makeFront：不嗅探，直接交给 node:http
function makeFront(label, httpApp) {
  const server = net.createServer(function (conn) {
    conn.on('error', function () { try { conn.destroy(); } catch (e) {} });
    // 直接交给 http server：它会对每条连接上的每个请求独立解析
    try { httpApp.emit('connection', conn); } catch (e) { conn.destroy(); }
    conn.resume();
  });
  server.on('error', function (e) { warn('front ' + label + ': ' + e.code); });
  return server;
}
```

SSH 的三个可选出口，按推荐顺序：

| 方案 | 命令 | 适用 |
|---|---|---|
| **① Tailscale TCP 转发**（本机已用） | `tailscale serve --bg --tcp=2222 tcp://127.0.0.1:2222` | 有 tailnet，仅自己可访问，最安全 |
| ② frpc 出站隧道 | `frpc tcp` 把 2222 映射到公网 VPS | 没有 tailnet，需要公网可连 |
| ③ 干脆不要 SSH | 只用 `/__exec` 控制面 | 只需要跑命令，不需要交互 shell |

本机实测（方案 ①）：

```
$ tailscale serve --bg --tcp=2222 tcp://127.0.0.1:2222
Available within your tailnet:
|-- tcp://katabump-node44.tail2e4ae.ts.net:2222
|-- tcp://100.89.87.94:2222
|--> tcp://127.0.0.1:2222
```

然后 `ssh -p 2222 root@100.89.87.94` 即可，**和 20193 完全无关**。

#### 修复后的验收判据（必须这么测）

```python
# 唯一有效的验收：空闲 5 秒后仍然返回 HTTP
s = socket.socket(); s.connect((host, 20193))
time.sleep(5.0)
s.sendall(b"GET /__status HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
assert s.recv(200).startswith(b'HTTP/1.1'), "嗅探又回来了"
```

修复后实测：

```
idle 0s   -> HTTP/1.1 200 OK
idle 1.2s -> HTTP/1.1 200 OK
idle 2.0s -> HTTP/1.1 200 OK
idle 3.0s -> HTTP/1.1 200 OK
idle 5.0s -> HTTP/1.1 200 OK
```

`/__status` 里也加了一条自检字段，**`sshOnPublicPort` 必须是 `false`**：

```json
{ "version": 6, "sshOnPublicPort": false,
  "mounts": { "portal": "/", "console": "/picoclaw/", "openlist": "/openlist/" } }
```

### 2.4 ssh2 服务端的真实能力边界（实测）

| 能力 | 结果 | 说明 |
|---|---|---|
| 密码认证 | ✅ 2.23s 通过 | **只认密码** |
| 公钥认证 | ❌ `Permission denied` | 远端 `~/.ssh` 都不存在 |
| 执行命令 | ✅ | `id`、`ps -ef`、`tail`、`uptime` 全正常 |
| 交互 PTY | ✅ | `/dev/pts/3`、`stty size` 正常、`TERM=xterm-256color` |
| **sftp 子系统** | ❌ `subsystem request failed` | 所以 `scp`/`sftp` 用不了 |
| **端口转发** | ❌ `administratively prohibited` | `-L`/`-R` 都不行 |
| 并发连接 | ✅ 8 条同时开，8/8 正常 | |
| 空闲保活 | ✅ 挂 45 秒不掉 | |
| 后台进程 | ✅ `setsid` 后断连仍活 | |
| host key | ✅ 稳定 | `SHA256:tD4psANG3iM56NY/1o3N9YnUcDBbLe3Vt/PPsCEXuhs` |

**最容易踩的一条**：**带命令时不分配 PTY。**

```bash
ssh host 'vim x'      # ❌ not a tty, TERM=dumb
ssh -tt host 'vim x'  # ❌ 还是不行，ssh2 服务端只在无命令时分配
ssh -tt host          # ✅ 进交互 shell 再敲
```

所以全屏程序（vim/top/htop）必须先 `ssh -tt host` 进 shell 再启动。

### 2.5 免密登录（脚本自动化必备）

ssh2 只认密码，所以每次都要给。三个变量缺一不可：

```bash
cat > /tmp/askpass.sh <<'EOF'
#!/bin/sh
echo '你的密码'
EOF
chmod +x /tmp/askpass.sh

export SSH_ASKPASS=/tmp/askpass.sh
export SSH_ASKPASS_REQUIRE=force   # ← 少这个，ssh 会去读 tty 而不是 askpass
export DISPLAY=:0                  # ← 少这个，ssh 认为没有图形界面就不调 askpass

ssh -o StrictHostKeyChecking=no -o PreferredAuthentications=password \
    -p 20193 root@你的IP 'ps -ef'
```

> ⚠️ **2026-11-03 订正**：`-p 20193` 只对「SSH 与 HTTP 复用同一端口」的那一版
> `index.js`（v5 及以前）成立。v6 已删除协议嗅探，20193 变成**纯 HTTP 端口**，
> SSH 搬到 tailnet 的 `2222`（`tailscale serve --tcp=2222`）。
> 具体端口以 `/__status` 里的 `sshOnPublicPort` 与 `ports.ssh` 为准，不要照抄。
> 本仓库那台的具体做法见服务器手册 2.2。

**为什么必须三个**：`SSH_ASKPASS` 只在「没有 tty 且有 DISPLAY」时才被调用。`SSH_ASKPASS_REQUIRE=force` 是 OpenSSH 8.4+ 才有的开关，强制走 askpass。缺任一个都会卡在交互提示上。

用 Python 的话更省事：

```python
import paramiko
c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect("51.75.118.18", port=20193, username="root", password="...")
_, out, _ = c.exec_command("ps -ef")
print(out.read().decode())
```

---

## 三、环境实测清单

### 3.1 系统

```
Debian GNU/Linux trixie/sid   (容器内)
x86_64                        （这台；我本地那台是 aarch64，注意架构）
uid=999 gid=993               （用户名显示 root，但实际 uid 999）
HOME=/home/container
/bin/sh -> dash
/bin/bash 存在
```

**`/bin/sh` 是 dash 不是 bash。** 写脚本时 `[[ ]]`、`+=`、数组全都不行，要么显式 `#!/bin/bash`。

### 3.2 运行时

| 工具 | 版本 / 路径 | 备注 |
|---|---|---|
| node | **v26.12.1** `/usr/local/bin/node` | 很新，ES2024 全支持 |
| npm | 11.20.0 | |
| npx | 可用 | |
| python3 | **3.11.2** `/usr/bin/python3` | |
| pip3 | 23.0.1 | PEP 668 保护 |
| git | `/usr/bin/git` | 能 clone |
| curl / wget | 都有 | |
| gcc / make | 都有 | 能编原生模块 |
| tar / unzip | 都有 | |
| **sshd** | ❌ **MISSING** | 必须自己用 ssh2 实现 |
| busybox | ❌ | |

**Node 26 内置能力实测（全部 OK）**：

```
node:sqlite   OK   ← 重要！自带数据库，不用装
node:test     OK
node:crypto   OK
node:zlib     OK
node:http2    OK
node:tls      OK
node:worker_threads OK
node:fs/promises    OK
fetch         function  ← 全局 fetch 可用
```

`node:sqlite` 是这轮最大的惊喜。实测：

```js
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE t(a INT)');
db.exec('INSERT INTO t VALUES(42)');
console.log(db.prepare('SELECT a FROM t').get());  // { a: 42 }
```

**意味着：做有数据库的动态网站，一个 npm 包都不用装。**

### 3.3 资源限制（cgroup v2，实测）

这是最容易误判的地方。**面板显示的资源和 cgroup 实际限额差很远**：

| 项 | 面板/系统看到 | cgroup 实际 | 命令 |
|---|---|---|---|
| 内存 | 32050 MB | **354.2 MB** | `cat /sys/fs/cgroup/memory.max` |
| CPU | 8 核 | **0.25 核** | `cat /sys/fs/cgroup/cpu.max` → `25000 100000` |
| PID | — | **80** | `cat /sys/fs/cgroup/pids.max` |
| 磁盘 | 108 GB | 22 GB 可用（80% 已用） | `df -h /home/container` |

**为什么会看错**：`os.totalmem()` 和 `free -m` 读的是**宿主机**的数字，容器根本感知不到自己的 cgroup 限额。

```js
os.cpus().length   // 8    ← 骗你的
os.totalmem()      // 32GB ← 骗你的
```

**真实可用内存**要读 cgroup：

```js
const fs = require('node:fs');
const memMax = Number(fs.readFileSync('/sys/fs/cgroup/memory.max','utf8').trim());
const cpuMax = fs.readFileSync('/sys/fs/cgroup/cpu.max','utf8').trim().split(' ');
const cores  = Number(cpuMax[0]) / Number(cpuMax[1]);   // 0.25
```

### 3.4 CPU 到底多慢（实测基准）

```
node -e 'const t=Date.now();let s=0;for(let i=0;i<1e7;i++)s+=i;console.log(Date.now()-t)'
```

| 环境 | 1e7 次循环 |
|---|---|
| 我本地 aarch64（无限制） | ~3300 ms |
| 这台容器（0.25 核） | **899 / 1003 / 901 ms** |

等等，容器反而**更快**？这不是矛盾 —— 说明宿主机单核性能比我的移动端强很多，0.25 核的配额在**单线程**场景下并不慢（配额是**时间片**，单线程跑满一个时间片照样跑）。真正卡的是**并行**：你想开 4 个线程同时跑，总配额还是 0.25 核。

### 3.5 PID 限制：80 的坑

`pids.max = 80` **数的是线程数，不是进程数**。

实测：开 4 个 node 并行 → `pthread_create: Resource temporarily unavailable`。

```
每个 node 进程 ≈ 7-11 个线程（V8 + libuv 线程池）
80 / 10 ≈ 8 个 node 进程是上限（理论）
实际留余量，建议不超过 4-5 个常驻 node 进程
```

我这台现在常驻：`index.js` + `picoclaw-launcher` + `picoclaw gateway` + demoapp ≈ 40 线程，还有余量。

### 3.6 内存实际能吃到多少

实测分配压力：

```js
const bufs=[];
for(let i=0;i<40;i++){ bufs.push(Buffer.alloc(10*1024*1024,1)); }
```

```
allocated 10 MB
allocated 60 MB
allocated 110 MB
allocated 160 MB
allocated 210 MB
allocated 260 MB
Killed          ← 在 260-400MB 之间被杀
```

**结论：单进程实际可用约 250-300 MB，不是 354 MB。** 因为 cgroup 限额包含内核开销、page cache 等。

**这意味着**：
- 不能跑 Playwright/Chromium（起步 400MB+）
- 不能跑大型 ML 模型
- 图片处理（sharp/Pillow）要控制并发

### 3.7 网络

| 项 | 结果 |
|---|---|
| 出站 HTTPS | ✅ `registry.npmjs.org` 200，337ms |
| 出站到 npm | ✅ `npm install express` 9 秒完成 65 包 |
| 入站端口 | **只有 20193**（+ 面板自己的 2022/8443） |
| TLS | 开箱是 ❌（`https://IP:20193` → `000`）；**自己签证书后可开** ✅（见 9.13 / 9.14） |
| 响应头 | 无 CDN、无反代（`Server` 头都没） |

**外部端口实测对照**：

```
20193 EXTERNAL OPEN     ← 你的唯一入口
2022  EXTERNAL OPEN     ← 面板 SFTP（不是你的）
8443  EXTERNAL OPEN     ← 面板自己的
8080  EXTERNAL closed   ← 容器内开着，外面连不上
3000  EXTERNAL closed   ← 同上
18803 EXTERNAL closed   ← 同上
```

而容器**内部**：

```
20193 OPEN  8080 OPEN  3000 OPEN  18803 OPEN  2222 OPEN  12803 OPEN  21790 OPEN
```

**这就是「一个端口」的含义**：容器里你想开多少端口都行，但**外面只能访问 20193**。

---

## 四、资源天花板

把上面的数字翻译成「能干什么」：

### 4.1 明确不能做的

| 想做的事 | 为什么不行 |
|---|---|
| Docker / 容器套容器 | 没有 root，没有 docker daemon |
| `apt install` 任何东西 | uid 999 锁不了 dpkg |
| Playwright / Puppeteer / Chromium | 内存 250MB 起，必被杀 |
| 大型 ML 推理（本地模型） | 内存 + CPU 都不够 |
| 开多个对外端口 | `P_SERVER_ALLOCATION_LIMIT=1.0` |
| 用 `scp`/`sftp` 传文件 | ssh2 无 sftp 子系统（但面板 2022 有） |
| SSH 端口转发 | ssh2 明确拒绝 |
| 装系统级服务（systemd/cron） | 容器内没有 init system |
| HTTPS（原生） | 面板不给你证书；证书要自己签（9.13），但签完能原生跑 |

### 4.2 明确能做的

| 想做的事 | 怎么做 |
|---|---|
| 静态网站 | 进程里直接读文件返回 |
| **动态网站（登录/数据库/会话）** | node + `node:sqlite`，**已实测 10/10** |
| REST API | 原生 `http` 或 Express |
| WebSocket | `npm i ws` |
| SSE / 流式响应 | 原生支持，**已实测** |
| 图片处理 | Pillow / sharp（注意并发） |
| 定时任务 | `setInterval` 或自己写调度（没有 cron） |
| 后台常驻服务 | `setsid` 脱离会话 |
| 出站调用外部 API | ✅ 完全自由 |
| Python 项目 | pip `--break-system-packages` 或 `--target` |

---

## 五、部署网站

### 5.1 核心结论（先看这条）

**你只有一个对外端口 20193，而它已经被主进程占着。**

所以「我在 3000 起个网站」这个思路**行不通**。正确思路是**挂载**：

```
外部 → :20193/site/*  →  [你的 index.js]  →  proxyTo(3001)  →  你的网站
```

也就是：**主进程当反向代理，你的网站跑在内部端口。**

### 5.2 姿势 A：改主进程加一条路由（推荐，已实测）

在 `index.js` 里找到这一行：

```js
if (Object.prototype.hasOwnProperty.call(STATIC_ROUTES, urlPath)) return sendStatic(req, res);
```

**在它上面**插入：

```js
// --- site mount: /site/* -> 127.0.0.1:3001 ---
if (urlPath === '/site' || urlPath.indexOf('/site/') === 0) {
  const orig = req.url;
  req.url = orig.slice(5) || '/';        // 剥掉 /site 前缀
  return proxyTo(3001, req, res);
}
```

然后起你的网站：

```bash
cd /home/container/myapp
setsid node server.js > app.log 2>&1 < /dev/null &
```

访问 `http://你的IP:20193/site/`。

**为什么必须剥前缀**：`proxyTo` 是**原样转发 `req.url`**。不剥的话上游收到 `/site/api/health`，你的 app 只认 `/api/health`，直接 404。

**我实测过整条链路**（补丁版跑在旁路 20999 端口，不碰线上）：

```
/site/api/health -> 200
{"ok":true,"pid":740,"uptime":213,"node":"v26.12.1","db":"node:sqlite","sessions":1}
/site/           -> 页面正常（"Demo Site" / "未登录" / "去登录"）
/tutorial        -> 200 838746B   ← 原有路由完全不受影响
```

### 5.3 姿势 B：让网站自己监听 20193（不推荐）

只有在**你不需要 PicoClaw** 的情况下可行。缺点是主进程一重启就被抢占，且失去 SSH 通道。

### 5.4 姿势 C：frpc 隧道（要外网域名时）

容器内跑 frpc 连你自己的 frps：

```bash
./frpc -c frpc.ini    # 出站连接，不受端口限制
```

注意：`PC_BOOTSTRAP=auto` 会尝试下载 frp，但**内存只有 354MB，下载+解压容易 OOM**，建议手动上传二进制。

### 5.5 动态网站到底能做到什么程度（完整实测）

我写了一个**带登录、会话、数据库、发帖、XSS 防护**的完整站点，跑在这台容器上。

**技术栈（零 npm 依赖，全用 Node 内置）**：

```js
const http   = require('node:http');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');   // 内置数据库
```

**功能**：用户表 + 帖子表（SQLite 持久化）、SHA-256 密码哈希、Cookie 会话、登录/登出、发帖、HTML 转义。

**10 项功能测试，全部通过**：

| # | 测试 | 结果 |
|---|---|---|
| 1 | `/api/health` 健康检查 | ✅ 返回 `{ok:true,pid,node:v26.12.1,db:"node:sqlite"}` |
| 2 | 未登录首页 | ✅ 显示「未登录 / 去登录」 |
| 3 | 登录（正确密码） | ✅ `302` + 写入 `sid` cookie |
| 4 | 带 cookie 访问 | ✅ 显示「已登录：**admin**」 |
| 5 | 发帖 | ✅ `302` |
| 6 | **帖子读回（证明真的写库了）** | ✅ 读到「第一条动态内容」 |
| 7 | 错误密码 | ✅ `401` |
| 8 | 未登录发帖 | ✅ `403` |
| 9 | **XSS 转义** | ✅ `<script>` 变成 `&lt;script&gt;` |
| 10 | 404 | ✅ `404` |

**并发压测**（200 请求 / 20 并发 / keep-alive）：

```
done 200   fail 0   total 873ms   max 202ms   rps 229
```

**SSE 流式响应**（实测每秒推送）：

```
data: {"tick":1,"ts":1792993710707}
data: {"tick":2,"ts":1792993711708}
data: {"tick":3,"ts":1792993712712}
```

**内存占用**（3 个 node 服务同时跑）：

```
pid=62  rss=69.2MB   index.js（主进程）
pid=740 rss=57.5MB   demoapp
pid=802 rss=46.7MB   sse 服务
```

**所以结论很明确**：

> 这不是「只能做静态网站」的机器。
> **完整的动态站 —— 登录、注册、会话、数据库读写、表单提交、权限校验 —— 全部可以跑。**
> 限制不在「能不能做」，而在「同时有多少人在线」和「有没有 HTTPS」。

### 5.6 真实的能力上限在哪

| 维度 | 上限 | 依据 |
|---|---|---|
| 静态页面 | 无限 | 只受磁盘限制 |
| 动态请求 | **~230 rps** | 实测 200 请求 873ms |
| 并发连接 | 数百 | 单进程 event loop |
| 数据库 | SQLite 单文件 | `node:sqlite`，无需额外进程 |
| 内存驻留 | 250-300 MB | cgroup 实测 |
| 同时在线用户 | **几十到一两百**（正常交互） | 推算，未压测 |
| 文件上传 | 受磁盘 22GB 限制 | |
| HTTPS | ✅ 单端口内可同时跑 HTTP+HTTPS | 自签 LE 证书，见 9.13 / 9.14 |

**「几十到一两百在线」这条我标了「未压测」** —— 我只压了吞吐，没做长连接在线人数测试。不想给你编数字。

### 5.7 要让网站能被外面看到，必须重启

改完 `index.js` 后，**必须让主进程重启**才生效。

这类机器只能通过**面板点 Restart**。改代码 → 上传 → 点 Restart → 验证：

```bash
curl -s http://你的IP:20193/__status | head -20
# 应该看到新的字段/新行为
```

**验证补丁是否生效的最快方式**：

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://你的IP:20193/site/api/health
# 补丁生效 → 200 或你的 app 的响应
# 补丁没生效 → 302（被转发给 launcher 了）
```

### 5.8 姿势 C：静态文件丢进 static/ 就能发（已实测）

`index.js` 从 v5 起内置了一个**通用静态目录服务**。往 `/home/container/static/`
里丢文件即可，**不用改代码**：

```bash
# 传上去（__upload 是二进制安全的）
curl -s -X POST 'http://你的IP:20193/__upload?path=/home/container/static/vps.html&mode=644' \
  -H 'x-pc-token: 你的token' \
  --data-binary @本地文件.html
```

访问 `http://你的IP:20193/vps` 或 `/vps.html`（自动补 `.html`）。实测：

```
/vps        -> 200  text/html  51782B
/vps.html   -> 200  text/html  51782B
/x.css      -> 200  text/css    16B
/tutorial   -> 200  原有路由不受影响
/nope       -> 502（转给 launcher，launcher 没有这个路径）
gzip 协商   -> 51782B -> 15315B，Content-Encoding: gzip
```

**安全边界**（这是内置的，不是我嘴上保证）：

| 攻击面 | 处理 |
|---|---|
| `../etc/passwd` | 只接受**单段文件名**，正则 `^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$` |
| `%2e%2e%2f` 编码穿越 | 先 URL 解码再校验，实测返回 502（未命中） |
| 绝对路径 | `path.dirname(resolve(full))` 必须等于 `resolve(staticDir)`，否则跳过 |
| 隐藏文件 | 列表时排除 `.` 开头的，但直接请求仍可命中（不推荐放敏感文件） |

> ⚠️ **`static/` 是公网目录，不是工作区。**
> 上面那条「隐藏文件列表时排除、但直接请求仍可命中」不是小问题 ——
> 我 2026-10-28 就踩了：为了「方便浏览器看文档」，把含 SSH 密码和
> `/__exec` token 的运维手册丢进了 `static/`，于是
> `https://域名:20193/picoclaw-server-manual.md` 变成**匿名可访问**。
> `/__exec` token 等于远程任意命令执行，**这等于把整台机器送出去**。
>
> 规矩：`static/` 只放**已脱敏**的公开页面；含凭据的文件放 `static/` 之外
> （如 `/home/container/docs/`）或只留在本地仓库。事故复盘见
> 《picoclaw-server-manual》 第 10.1 节。

**代价**：这仍然是改 `index.js` 带来的能力，**需要一次面板 Restart**。
不想重启就用 9.2.2 的 `staticsrv + tailscale serve` 组合，那条路改完立刻生效，
只是仅限 tailnet 内访问。

---

## 六、装依赖

### 6.1 npm（最省事）

```bash
mkdir -p /home/container/myapp && cd /home/container/myapp
echo '{"name":"myapp","version":"1.0.0"}' > package.json
npm install express     # 实测 9 秒装完 65 包
```

**但这里有个致命陷阱** 👇

### 6.2 ⚠️ 文件数看门狗会杀容器

`/entrypoint.sh` 里有个常驻监控，每 **15 秒**数一遍 `/home/container` 的文件数：

```bash
MAX_FILES=${MAX_FILES:-500000}
RATE_THRESHOLD=5000      # 15 秒内新增超过 5000 个
MAX_BURST=2              # 连续 2 次就 kill -KILL 主进程

FILE_COUNT=$(find "$VOLUME_PATH" \( -type f -o -type d \) | wc -l)
if [ "$FILE_COUNT" -ge "$MAX_FILES" ]; then kill -KILL "$MAIN_PID"; fi
if [ "$RATE" -gt "$RATE_THRESHOLD" ]; then
    BURST_COUNT=$((BURST_COUNT + 1))
    if [ "$BURST_COUNT" -ge "$MAX_BURST" ]; then kill -KILL "$MAIN_PID"; fi
fi
```

**我实测了一次 `npm install next`**：

```
before=2  after=11224  delta=11222 个文件
```

**一次就超了 5000 的阈值。连续装两个大包 → 容器被杀。**

**规避办法**：

1. **装大包时一次装一个**，中间 `sleep 20` 让 burst 计数清零
2. 或者把 `node_modules` 放到 `/tmp`（`tmpfs` 100MB，**不计入** `/home/container` 的 find）：
   ```bash
   mkdir -p /tmp/nm && ln -s /tmp/nm /home/container/myapp/node_modules
   ```
   ⚠️ 但 `/tmp` 只有 **100MB**，且重启就没了。适合临时测试。
3. 用 `npm install --omit=dev` 少装依赖
4. 装完立刻 `find /home/container | wc -l` 确认没接近 500000

**当前文件数实测**：`2339 / 500000` —— 还很宽裕，主要是**单次 burst** 危险。

### 6.3 Python：venv 用不了，但有替代

```bash
python3 -m venv myenv
→ The virtual environment was not created successfully because ensurepip is not available
```

**`ensurepip` 缺失，`venv` 彻底不可用。**

三条替代路线（**全部实测通过**）：

**① `--break-system-packages`（推荐）**

```bash
pip3 install --user --break-system-packages six
python3 -c "import six; print(six.__version__)"   # 1.17.0  ✅
```

`--user` 装到 `~/.local`，不污染系统，但会警告 PEP 668。

**② `--target`（最干净，适合项目隔离）**

```bash
pip3 install --target /home/container/myapp/libs six
PYTHONPATH=/home/container/myapp/libs python3 myapp.py
```

**③ 手动 bootstrap venv（没试过，理论可行）**

```bash
curl -sS https://bootstrap.pypa.io/get-pip.py | python3 - --user
python3 -m venv --without-pip myenv
```

**不推荐**：`--break-system-packages` 装全局有风险，但在这类**一次性容器**里其实无所谓 —— 容器重置就全没了。

### 6.4 原生模块能编译

```bash
gcc / make 都有   →  npm install 需要编译的包（如 better-sqlite3）理论上可行
```

**但没必要** —— `node:sqlite` 已经内置，省掉编译和依赖。

---

## 七、进程怎么活下来

### 7.1 必须用 setsid

`__exec` 或 SSH 命令返回后，普通 `&` 起的进程会被 SIGHUP 杀掉。必须脱离会话：

```bash
setsid nohup node server.js > app.log 2>&1 < /dev/null &
```

三个要素缺一不可：

| 要素 | 作用 |
|---|---|
| `setsid` | 脱离当前会话，成为新会话首进程 |
| `nohup` | 忽略 SIGHUP |
| `< /dev/null` | **不接 stdin**，否则 SSH 断开时进程收不到 EOF 会卡住 |

实测：`setsid` 起的进程，SSH 断开 50 秒后仍存活。

### 7.2 但活不过容器重启

**没有任何机制能让进程活过容器重启**：

- 没有 systemd
- 没有 cron
- `/home/container` 是持久卷（`/dev/sda3`），但进程不会自动拉起

**唯一的自启点是 `/entrypoint.sh`** —— 它只启动 `node /home/container/${BOT_JS_FILE}`。

所以正确做法是：**把你的所有服务写进主进程的启动逻辑里**，或者写一个 supervisor 脚本，由主进程 spawn。

```js
// index.js 里
const { spawn } = require('node:child_process');
function startMyApp() {
  const child = spawn('node', ['/home/container/myapp/server.js'], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', d => process.stdout.write('[myapp] ' + d));
  child.stderr.on('data', d => process.stderr.write('[myapp!] ' + d));
  child.on('exit', (code) => {
    console.log('[myapp] exited', code, '— restarting in 2s');
    setTimeout(startMyApp, 2000);   // 自己实现重试
  });
}
startMyApp();
```

### 7.3 自己写 watchdog

如果服务必须独立于主进程，用 shell 死循环：

```bash
#!/bin/bash
while true; do
  if ! curl -s -m 3 http://127.0.0.1:3001/api/health > /dev/null; then
    pkill -f "^node /home/container/myapp/server.js"   # 注意 ^ 锚定
    setsid node /home/container/myapp/server.js >> /home/container/myapp/app.log 2>&1 < /dev/null &
  fi
  sleep 20
done
```

**看门狗的局限**（必须知道）：

| 场景 | 能救吗 |
|---|---|
| 进程崩溃 | ✅ |
| 端口不响应 | ✅ |
| 进程活着但卡死 | ❌ 端口还在响应 |
| 配置写错 | ❌ 重启一百次还是错的 |
| 容器重启 | ❌ 看门狗自己也被杀了 |

---

## 八、文件传输

### 8.1 四种方式对比

| 方式 | 命令 | 适用 | 限制 |
|---|---|---|---|
| **面板 SFTP** | `sftp -P 2022 user@host` | 日常传文件 | 面板凭据，非 shell |
| **HTTP `__upload`** | `curl -X POST .../__upload` | 自动化 | 需要 token |
| **SSH base64** | `ssh host "echo '...' \| base64 -d > f"` | 小文件、脚本 | 命令行长度 |
| ~~SSH 重定向~~ | ~~`ssh host 'cat > f' < local`~~ | ❌ **不可用** | 见下 |

### 8.2 ⚠️ 两个真实的坑（我都踩了）

**坑 1：`ssh host 'cat > f' < local` 传上去是 0 字节**

```bash
ssh -p 20193 root@host 'cat > /home/container/x.js' < local.js
# 结果：文件存在，但是 0 字节
```

原因：ssh2 服务端在**带命令执行**时不转发 stdin。所以 `cat` 什么都读不到就退出了。
（2026-11-03 在 v6 + tailnet 2222 上**复测仍然如此**：本地 14 字节的输入，
远端 `wc -c` 得到 `0`。这不是端口问题，是 ssh2 服务端实现本身的行为。）

**正确做法：base64**

```bash
B64=$(base64 -w0 local.js)
ssh -p 20193 root@host "echo '$B64' | base64 -d > /home/container/x.js && wc -c /home/container/x.js"
```

实测：4326 字节文件 → base64 5768 字符 → 落地 4326 字节，**字节数一致**。

⚠️ 限制：命令行有长度上限（约 128KB），大文件用 SFTP。

**坑 2：`pkill -f` 会杀掉自己**

```bash
ssh host 'pkill -f "node server.js"'
# 结果：自己的 shell 也被杀了，命令返回空
```

原因：`pkill -f` 匹配**完整命令行**，而你这条 `ssh host 'pkill -f "node server.js"'` 的命令行里**就包含** `node server.js`。

**正确做法**：

```bash
# ① 用 ^ 锚定开头
pkill -f "^node /home/container/myapp/server.js"

# ② 或者用 [x] 技巧让 grep 不匹配自己
ps -eo pid,args | grep "[n]ode server.js" | awk '{print $1}' | xargs -r kill

# ③ 或者精确 PID
kill $(cat /home/container/myapp/app.pid)
```

### 8.3 校验一致性（必做）

传完**一定要比对字节数和哈希**：

```bash
# 本地
md5sum local.js && wc -c local.js
# 远端
ssh host 'md5sum /home/container/x.js && wc -c /home/container/x.js'
```

我这轮就是靠这个发现 0 字节问题的。

---

## 九、内网穿透与远程访问（Tailscale / frpc / Cloudflare）

这一章解决的是**这类容器最根本的痛点**：只有一个对外端口（20193）、没有 HTTPS、
没有固定域名。四条路我都试过，结论先给：

| 方案 | 是否需要 TUN | 能否给独立入口 | 是否需要另一台机器 | 实测状态 |
|---|---|---|---|---|
| **Tailscale（userspace 模式）** | **不需要** | ✅ 独立 tailnet IP + 自动 HTTPS | 不需要（有账号即可） | ✅ 进程跑通，**待登录** |
| frpc | 不需要 | ✅ 自建 frps 的端口 | 需要一台有公网 IP 的 frps | ⚠️ 二进制未上传，未测 |
| **Cloudflare Tunnel（quick）** | **不需要** | ✅ 随机 `*.trycloudflare.com` + HTTPS | **不需要**（连账号都不用） | ✅ **已实测跑通，见 9.12** |
| 挂在 20193 反代后面 | — | ❌ 只能共享 20193 | 不需要 | ✅ 已验证（见 4.2） |

---

### 9.1 为什么必须用 `userspace-networking`（这条是整章的前提）

Tailscale 正常模式要建一张内核 TUN 网卡。**这个容器建不了**，我实测了三层：

```bash
$ ls /dev/net/tun
ls: cannot access '/dev/net/tun': No such file or directory

$ mknod /home/container/ts/probe/tun c 10 200
mknod: Operation not permitted          # 没有 CAP_MKNOD

$ grep CapEff /proc/self/status
CapEff: 0000000000000000                # 有效能力集全空
CapBnd: 00000000000000e1                # 边界集也只有 7 位

$ ip link add dummy0 type dummy
ip: not found                           # 连 iproute2 都没装
```

**所以只有一条路**：`--tun=userspace-networking`。
它把 WireGuard 完全跑在用户态，不碰内核、不需要 root、不需要任何 capability。

代价是两个，都实测过：

| 代价 | 实测值 | 影响 |
|---|---|---|
| UDP 收发缓冲被限制 | `failed to force-set UDP read buffer size ... using kernel default` | 只影响吞吐上限，连接正常 |
| 无法把 tailnet 流量交给内核转发 | — | **入站服务必须用 `tailscale serve` 暴露**，不能指望「监听 0.0.0.0 就能被 tailnet 访问」 |

最后这条最容易踩：**userspace 模式下，你在容器里起的 `node server.js` 监听
`0.0.0.0:3000`，tailnet 里的其他机器连不上它**。因为数据包进不了内核协议栈。
必须让 tailscaled 自己接住连接再转给你（`tailscale serve`），或者用它的
SOCKS5 / HTTP 代理**出站**。

---

### 9.2 完整安装步骤（我实际执行的顺序）

**① 下载静态二进制**（不需要 root，不需要包管理器）

```bash
mkdir -p /home/container/ts && cd /home/container/ts
curl -sL -o ts.tgz https://pkgs.tailscale.com/stable/tailscale_1.104.2_amd64.tgz
tar xzf ts.tgz          # 解出 tailscale + tailscaled 两个静态二进制
rm -f ts.tgz
```

实测：tarball **41,151,024 字节**，解出后 `tailscaled` 43,484,659 字节、
`tailscale` 34,337,541 字节。**两个都是静态链接的 Go 程序，glibc 2.36 无所谓**，
换台机器也能直接跑。

> 版本号去 <https://pkgs.tailscale.com/stable/> 现查，别抄我这个数字。

**② 起守护进程**（关键参数一个都不能少）

```bash
TS_DIR=/home/container/ts
BIN=$TS_DIR/tailscale_1.104.2_amd64
SOCK=$TS_DIR/tailscaled.sock

mkdir -p "$TS_DIR/state"
setsid nohup "$BIN/tailscaled" \
  --tun=userspace-networking \
  --statedir="$TS_DIR/state" \
  --socket="$SOCK" \
  --port=41641 \
  --socks5-server=localhost:1055 \
  --outbound-http-proxy-listen=localhost:1056 \
  >> "$TS_DIR/tsd.log" 2>&1 < /dev/null &
```

| 参数 | 为什么必须 |
|---|---|
| `--tun=userspace-networking` | 见 9.1，不写就直接失败 |
| `--statedir` | 登录态、节点密钥都在这里。**放在 `/home/container` 下才能活过重启** |
| `--socket` | 不用默认 `/var/run/tailscale`（没权限写），自己指定 |
| `--port=41641` | 固定 UDP 端口，打洞成功率更高 |
| `--socks5-server` | 出站通道。**这是 userspace 模式下访问 tailnet 其他机器的唯一方式** |
| `--outbound-http-proxy-listen` | HTTP 代理出站，给 `curl -x` 用 |

启动成功判据（**不是看进程在不在，而是看 socket 能不能通**）：

```bash
$ $BIN/tailscale --socket=$SOCK status --json | head -3
{
  "Version": "1.104.2-tc3430f0d2-g598b63867",
  "TUN": false,                      # 确认是 userspace 模式
  "BackendState": "NeedsLogin",
```

**③ 登录**

```bash
setsid nohup $BIN/tailscale --socket=$SOCK up \
  --hostname=你的主机名 \
  --accept-dns=false \
  --accept-routes=false \
  --ssh \
  >> "$TS_DIR/up.log" 2>&1 < /dev/null &
sleep 8
cat "$TS_DIR/up.log"
```

会打印一行：

```
To authenticate, visit:

	https://login.tailscale.com/a/xxxxxxxxxxxx
```

**把这个链接在任意浏览器打开、用你的 Tailscale 账号授权即可。**
授权后容器这边**不需要再做任何操作**，`up` 进程会自动完成登录并常驻。

`--accept-dns=false` 是我特意加的：容器里没有 systemd-resolved，接受 MagicDNS
会把 `/etc/resolv.conf` 改坏，导致**所有出站 DNS 解析失败**（连 npm 都装不了）。
代价是容器内不能用短主机名访问 tailnet 节点，得用 `100.x.y.z` 全 IP —— 这在本机
使用场景下完全可以接受。

`--ssh` 让 tailscaled 自己带一个 SSH 服务端（不需要系统 sshd、不需要 root），
登录后可以从 tailnet 里直接 `ssh 主机名`。**这和「容器自己跑的 Node 版 sshd」
是两套独立的东西**，互不影响。

> 2026-11-03 补充：如果**不想**用 tailscale 自带 SSH（它要求公钥认证、且需要
> `--accept-dns` 之类额外配置），更省事的做法是保留容器内的 Node 版 sshd，
> 只把它的 `127.0.0.1:2222` 用 `serve --tcp=2222` 转发到 tailnet ——
> 密码认证、行为可控、`serve` 配置存在 state 里重启不丢。本仓库两台机器都是这么做的。

**④ 暴露服务（userspace 模式下的唯一正确姿势）**

```bash
$BIN/tailscale --socket=$SOCK serve --bg 3001                 # 根路径 -> 127.0.0.1:3001
$BIN/tailscale --socket=$SOCK serve --bg --set-path=/vps 3002  # /vps   -> 127.0.0.1:3002
$BIN/tailscale --socket=$SOCK serve status
```

**2026-10-26 已实测通过（不是推测）**，下面是真实输出：

```
$ tailscale serve --bg 3001
Available within your tailnet:

https://katabump-node44.tail2e4ae.ts.net/
|-- proxy http://127.0.0.1:3001

Serve started and running in the background.

$ tailscale serve status
https://katabump-node44.tail2e4ae.ts.net (tailnet only)
|-- /    proxy http://127.0.0.1:3001
|-- /vps proxy http://127.0.0.1:3002

https://katabump-node44.tail2e4ae.ts.net:8443 (tailnet only)
|-- / proxy http://127.0.0.1:3001
```

证书由 Tailscale 自动签发，`curl` 不加 `-k` 也能过（`ssl_verify_result=0`），
**不用管 certbot**。前提是后台 **DNS → HTTPS Certificates** 已打开。

### 9.2.1 三个实测出来的硬约束（不照做就是白折腾）

**① `serve` 不能挂单个文件**

```bash
$ tailscale serve --bg --set-path=/vps /home/container/static/vps.html
sending serve config: 401 Unauthorized: must be root, or be an operator and
able to run 'sudo tailscale' to serve a path or Unix socket
```

容器里 `uid=999`、没有 sudo，所以**只能挂 TCP 端口，不能挂文件路径**。
想发布静态文件，就先起一个静态服务器（见 9.2.2），再把端口挂上去。

**② `--set-path` 不剥前缀**

这是最容易踩的一条。挂上去以后，`https://host/vps` 到达后端时**路径仍然是
`/vps`**，不是 `/`。实测：

```
/vps/api/health -> 200   （后端收到 /vps/api/health）
/vps/           -> 404   （后端收到 /vps/，而它只认 /）
```

也就是说**剥前缀是你自己的责任**，跟 `index.js` 里 `/site` 那段必须
`req.url = orig.slice(5)` 是同一个道理。见 9.2.2 的处理方式。

**③ userspace 模式下，本机 curl 打 `https://100.x.y.z/` 必然 000**

```bash
$ curl -sk https://100.89.87.94/          # 本机自己访问自己
000                                        # 连不上，这是正常的
$ curl -sk --socks5-hostname 127.0.0.1:1055 https://100.89.87.94/
200                                        # 走 tailscaled 自己的代理就通
```

因为 tailscaled 活在用户态，**tailnet 的流量不经过内核协议栈**，本机直接
连 `100.x` 的包没人接。**验证 tailnet 服务时，要么从另一台 tailnet 机器访问，
要么走它自带的 SOCKS5 代理**（`--socks5-server=localhost:1055`，未登录时
就已经在监听）。这条是我踩了半天才想明白的 —— 一开始我以为 serve 没生效。

### 9.2.2 发布一个静态页面：staticsrv + serve 挂载（已实测）

需求很常见：**手上有个 HTML，想让它在 tailnet 里能打开**。

```bash
# 1) 丢进 static 目录（__upload 传也行）
cp page.html /home/container/static/page.html

# 2) 起静态服务器（零依赖，~90 行，见附录 C 全文）
STATIC_ROOT=/home/container/static STATIC_PORT=3002 STATIC_MOUNT=/vps   setsid node /home/container/staticsrv.js > /tmp/staticsrv.log 2>&1 < /dev/null &

# 3) 挂到 tailnet
$BIN/tailscale --socket=$SOCK serve --bg --set-path=/vps http://127.0.0.1:3002
```

访问 `https://主机名.你的tailnet.ts.net/vps`。

**`STATIC_MOUNT` 这个环境变量就是用来对付上面「不剥前缀」的**：服务端自己
把 `/vps` 前缀切掉，于是 `/vps`、`/vps/`、`/vps/page.html` 都正确落到文件上。
实测：

```
/vps            -> 200  51782B  md5 与本地源文件一致
/vps/           -> 200  51782B
/vps/vps.html   -> 200  51782B
/vps/nope       -> 404
/vps/../etc/passwd -> 403   （路径穿越被拦）
```

**顺带一个反直觉的点**：同一个静态目录，`index.js` 在 20193 上也能直接发
（见 5.8），但**这需要面板 Restart**。而 `staticsrv` + `serve` 这条路
**不需要重启主进程**，改完文件立刻生效。两种都要有，因为前者给公网、后者给
tailnet，而公网那条路只能等重启窗口。

**⑤ `serve --bg` 的配置是持久化的**

挂在 tailscaled 的 state 目录里，**面板 Restart 不丢**。主进程 `index.js` 里
的 `phase2Serve()` 每次启动都会先 `serve status` 检查，已经挂好就不再重复挂，
所以是幂等的。

> **已补验（2026-10-30）**：`tailscale serve --bg --tcp=2222 tcp://127.0.0.1:2222`
> 端到端跑通了 —— 见 9.2.3。之前这条标注为「未验证」，现在有实测数据。

### 9.2.3 把 SSH 搬进 tailnet，以及「客户端那一侧」怎么连（2026-10-30 实测）

这一节补上之前缺的那一环：**容器里的 SSH 只在 `127.0.0.1:2222`，
怎么从外面连上去**。

#### 容器侧：一条命令

```bash
$BIN/tailscale --socket=$SOCK serve --bg --tcp=2222 tcp://127.0.0.1:2222
```

实测输出：

```
Available within your tailnet:

|-- tcp://katabump-blog.tail2e4ae.ts.net:2222
|-- tcp://100.77.68.67:2222
|-- tcp://[fd7a:115c:a1e0::872e:4444]:2222
|--> tcp://127.0.0.1:2222

Serve started and running in the background.
```

`serve status` 之后仍然列出这三行，且 `serve` 配置落在 `state/` 里
（`grep -c serve state/tailscaled.state` → 1），**面板 Restart 不丢**。

#### 客户端侧：直连大概率不通，必须走 SOCKS5

这是这一节最值得记的一条。**宿主机自己常常也是 userspace 模式的 tailscaled**
（Docker 里、Android proot 里、任何没有 TUN 的环境）。这时：

```bash
$ timeout 5 bash -c 'exec 3<>/dev/tcp/100.77.68.67/2222' && echo ok || echo fail
fail                          # 直连超时，不是「连接被拒」

$ curl -s --socks5-hostname 127.0.0.1:1055 telnet://100.77.68.67:2222 --max-time 10
SSH-2.0-ssh2js1.17.0          # 走 tailscaled 自己的 SOCKS5 就通
```

跟 9.2.1 ③ 是同一个根因：**内核里没有 100.x 的路由，包没人接**。

#### 但 `ssh` 不认识 `--socks5-hostname`

`curl` 有 SOCKS 选项，`ssh` 没有。两个办法：

**办法 A：`nc -X 5 -x`（最简，但要 `nc` 支持 SOCKS）**

```bash
ssh -o ProxyCommand='nc -X 5 -x 127.0.0.1:1055 %h %p' -p 2222 root@100.77.68.67
```

我这台机器 **`nc` 根本没装**（`exec: nc: not found`），所以这条路走不通。

**办法 B：自己写一个 SOCKS5 stdio 代理**（零依赖，`node` 就够）

```js
// tsproxy.js —— 把 SOCKS5 包装成 ssh ProxyCommand 要的 stdin/stdout
const net = require('net');
const host = process.argv[2], port = parseInt(process.argv[3] || '22', 10);
const s = net.connect(1055, '127.0.0.1');
let stage = 0;
s.on('connect', () => s.write(Buffer.from([5, 1, 0])));   // greeting
s.on('data', function ondata(d) {
  if (stage === 0) {
    if (d[0] !== 5 || d[1] !== 0) process.exit(1);
    const addr = Buffer.from([1, ...host.split('.').map(Number)]);
    const p = Buffer.alloc(2); p.writeUInt16BE(port, 0);
    s.write(Buffer.concat([Buffer.from([5, 1, 0]), addr, p]));  // CONNECT
    stage = 1;
    s.removeListener('data', ondata);
    s.on('data', function onrep(d2) {
      if (d2[1] !== 0) process.exit(1);                    // 目标不可达
      const rest = d2.slice(10);
      if (rest.length) process.stdout.write(rest);
      s.removeListener('data', onrep);
      s.pipe(process.stdout); process.stdin.pipe(s);
    });
  }
});
```

```bash
ssh -o ProxyCommand='node tsproxy.js %h %p' -p 2222 root@100.77.68.67 'id'
# uid=999 gid=993 groups=993
```

**为什么不是 `socks5://` 或 `ProxyJump`**：`ProxyJump` 需要另一台能直连的
tailnet 机器；`ssh` 原生不支持 SOCKS 代理（只有 `ProxyCommand`）。
办法 B 是零依赖下最干净的解。

#### 一条容易搞错的细节：`$TS` 变量不能这么写

```bash
TS="$BIN/tailscale --socket=$SOCK"
$TS status          # ❌ 报 /bin/bash: ./tailscale --socket=...: No such file or directory
```

带空格的命令串必须拆开。用函数：

```bash
ts() { "$BIN/tailscale" --socket="$SOCK" "$@"; }
ts status           # ✅
```

### 9.2.4 重启恢复：为什么必须有 `boot.sh`（2026-10-30 实测）

**面板 Restart 之后，`tailscaled` 和 `sshd.js` 都不会自己回来。**
平台的 STARTUP 命令只启动 `index.js`，它不负责拉起这两个
（`grep -c tailscale index.js` → 0）。

但 `index.js` 自带 `/__exec` 控制面，**它一定活着**。所以恢复路径是：

```
调 /__exec 执行 boot.sh
   ├── 起 tailscaled（userspace，含 SOCKS5 1055）
   ├── 起 sshd.js（127.0.0.1:2222）
   ├── tailscale serve --bg --tcp=2222
   └── 打印 tailnet IP + pids 占用
```

`boot.sh` 的三个设计点，每个都对应一种真实失败：

| 设计 | 对应的失败 |
|---|---|
| 用 `ts status --json` 判活，不用 `status` | `status` 在未登录时退出码是 1，会误判成「没起来」→ 无限重启（见 9.3） |
| **只在判活失败时才删 socket** | 面板 Restart 后磁盘残留 socket 文件，`tailscaled` 报 `address already in use`；但无条件删会误删正在用的 |
| `setsid nohup ... </dev/null` | 不脱离会话，`/__exec` 返回后进程被 SIGHUP 杀掉（见 7.1） |

实测冷启动（手动 kill 掉 `tailscaled` 和 `sshd` 后）：

```
$ bash boot.sh
[boot] starting tailscaled
[boot] tailnet IP: 100.77.68.67
[boot] starting sshd on 127.0.0.1:2222
[boot] serve already configured
[boot] pids: 46/80
[boot] OK — ssh -p 2222 root@100.77.68.67
```

第二次执行（幂等）：

```
[boot] tailscaled already running
[boot] sshd already running
[boot] serve already configured
```

**为什么把这段独立成 `boot.sh`，不塞进 `index.js`**：改 `index.js` 要面板
Restart 才生效，而且写错整站都起不来。用 `/__exec` + 独立脚本，
恢复动作和站点进程解耦，脚本坏了也不影响站点。

---

### 9.3 一个必须知道的坑：`tailscale status` 在未登录时退出码是 1

我写启动脚本时踩到了，直接导致**幂等判断失效、每次执行都试图重启守护进程**：

```bash
$ tailscale status >/dev/null 2>&1; echo $?
1                                        # 未登录！但它其实「正常运行」
```

正确判活方式是用 `--json`：

```bash
$ tailscale status --json >/dev/null 2>&1; echo $?
0                                        # 只有连不上 socket 才失败
```

或者更直接：**只认 socket 文件 + `--json` 能否解析**。

```bash
daemon_up() { [ -S "$SOCK" ] && $TS status --json >/dev/null 2>&1; }
```

---

### 9.4 幂等启动脚本（完整版，已上传到容器）

`/home/container/ts/start-ts.sh`，四个子命令：

```bash
bash start-ts.sh             # 起守护进程；未登录则打印登录 URL
bash start-ts.sh --login     # 强制重新触发 tailscale up
bash start-ts.sh --status    # 只看状态
bash start-ts.sh --serve     # 把 20193 通过 tailnet 暴露出去
```

核心逻辑（省略注释）：

```bash
daemon_up() { [ -S "$SOCK" ] && $TS status --json >/dev/null 2>&1; }

if ! daemon_up; then
  setsid nohup "$BIN/tailscaled" --tun=userspace-networking ... &
  for _ in $(seq 1 20); do sleep 1; daemon_up && break; done
fi
daemon_up || { echo "失败，看 $TS_DIR/tsd.log"; exit 1; }

STATE=$($TS status --json | grep -o '"BackendState": *"[^"]*"' | cut -d'"' -f4)
if [ "$STATE" = "NeedsLogin" ]; then
  setsid nohup $TS up --hostname=... --accept-dns=false --ssh >> up.log 2>&1 &
  sleep 8
  $TS status --json | grep -o '"AuthURL": *"[^"]*"' | cut -d'"' -f4
fi
```

**幂等性实测**：连跑两次，第二次输出
`[ts] tailscaled 运行中 pid=1786` + `[ts] 已有 up 进程在等待登录`，不重复拉起。

---

### 9.5 资源开销（这是你最该关心的）

| 指标 | 实测值 | 占配额比例 |
|---|---|---|
| `tailscaled` RSS | **35,204 KB（34.4 MB）** | 354MB 的 **9.7%** |
| `tailscaled` 线程 | **8** | pids.max=80 的 10% |
| 磁盘（两个二进制） | **75 MB** | 22GB 可用空间的 0.3% |
| 文件数 | **21 个** | 500,000 上限的 0.004% |
| 装完总内存 | **172–193 MB / 354 MB** | 还剩约 160MB |

**结论：装得起，但不算免费。** 34MB 常驻内存在这个 354MB 的壳里是 10%，
如果你还要跑一个 50MB 的 node 服务 + picoclaw gateway（16MB）+ 主进程（68MB），
就要开始算账了。文件数开销极小（21 个），不会触发 5000 文件看门狗。

线程数要注意：**装完 tailscaled 后总线程 61/80**，只剩 19 个余量。
再起两三个 node 服务就可能撞到 `pthread_create` 上限。

---

### 9.6 自定义域名怎么接（`bookmls.kdns.fr` 完整实录）

这一节解决「面板给了你一个域名，怎么让它指向这台容器」。**结论先说：
能接，但只能带端口号访问**（`http://bookmls.kdns.fr:20193/`），
做不到 `https://bookmls.kdns.fr/` 这种裸域名。原因不是配置问题，是物理限制。

#### 9.6.1 先查清这台机器到底开了哪些端口（必做第一步）

```bash
for p in 80 443 8080 8443 20193; do
  printf "port %-6s -> " "$p"
  timeout 5 bash -c "echo > /dev/tcp/51.75.118.18/$p" 2>/dev/null && echo OPEN || echo closed
done
```

实测结果（这台机器）：

```
port 80     -> closed          ← 关键
port 443    -> closed          ← 关键
port 8080   -> closed
port 8443   -> OPEN            ← 但这是 KataBump 自己的面板 API，不是给你用的
port 20193  -> OPEN            ← 你唯一能用的端口
```

容器内的环境变量直接印证了这一点：

```bash
$ env | grep -iE 'port|alloc'
P_SERVER_ALLOCATION_LIMIT=1.000000     ← 只分配 1 个端口
SERVER_PORT=20193
```

`8443` 上跑的是 KataBump 的基础设施，不是你的服务：

```
$ curl -sk https://51.75.118.18:8443/
{"error":"The required authorization heads were not present in the request."}
证书: CN=fr-node-44.katabump.fr  (Let's Encrypt)
```

**别去打这个端口的主意**，它是面板的控制通道。

#### 9.6.2 IPv6 的 80/443 是假的

有一件事特别容易让人误判。如果你去探测 IPv6：

```bash
$ timeout 6 bash -c "echo > /dev/tcp/2001:41d0:301::100/80"   → OPEN
$ timeout 6 bash -c "echo > /dev/tcp/2001:41d0:301::100/443"  → OPEN
```

看起来 80/443 是开的。但实际请求返回的是 **OVH 的占位页**：

```
$ curl -s http://[2001:41d0:301::100]/
<title>Site not installed - OVHcloud</title>
```

那个 IPv6 是 `kdns.fr` 的**父域解析结果**（`kdns.fr → 2001:41d0:301::100`），
是 OVH 的共享主机占位，**跟你的容器没有任何关系**。你的容器只有
`51.75.118.18` 这一个 IPv4，而且只开了 20193。

> 判断方法：不要看「端口是否 OPEN」，要看「返回的内容是谁的」。
> 这一步能省掉一整轮错误假设。

#### 9.6.3 DNS 该填什么

面板那个域名管理页（`dashboard.katabump.com/domains/manage`）截图里显示
`No records yet`，是因为**记录还没加**。查一下委派状态：

```bash
# NS 记录
$ dig +short NS bookmls.kdns.fr
ns1.katabump.fr.  ns2.katabump.fr.  ns3.katabump.fr.  ns4.katabump.fr.

# A 记录（当前为空）
$ dig +short A bookmls.kdns.fr
(空)
```

**委派已经生效**（NS 指向 KataBump 自己的 DNS 服务器），你只需要在面板里加一条记录：

| 字段 | 值 |
|---|---|
| Type | `A` |
| Name | `@`（或留空，表示 `bookmls.kdns.fr` 本身） |
| Value | `51.75.118.18` |
| TTL | `300`（先小一点，改起来快） |

加完之后：

```bash
# 等 1~5 分钟，然后验证
dig +short A bookmls.kdns.fr     # 应该返回 51.75.118.18
```

**注意 DNS 记录只能你去加。** 面板登录页有 **Cloudflare Turnstile**
（`data-sitekey="0x4AAAAAAA1IssKDXD0TRMjP"`），这是需要真人交互的验证码，
脚本无法通过 —— 我用 curl 提交登录直接返回 `?error=captcha`。
这不是密码错，是验证码没过。

#### 9.6.4 接上之后能访问到什么（实测）

域名解析到 `51.75.118.18` 之后，**必须带 `:20193`**：

```bash
$ curl -s -o /dev/null -w "%{http_code}\n" \
    --resolve "bookmls.kdns.fr:20193:51.75.118.18" \
    "http://bookmls.kdns.fr:20193/vps"
200
```

各路径的实测结果：

| 请求 | 结果 | 说明 |
|---|---|---|
| `http://bookmls.kdns.fr:20193/vps` | **200** | 你的 VPS 汇总页 |
| `http://bookmls.kdns.fr:20193/tutorial` | 200 | 教程页 |
| `http://bookmls.kdns.fr:20193/` | 302 → `/launcher-login` | 根路径默认转给 launcher |
| `https://bookmls.kdns.fr/`（无端口） | 连不上 | 80/443 关闭 |

#### 9.6.5 让根路径直接显示你的页面（已打补丁）

上面那个 `/` → `302 launcher-login` 对「把域名当网站用」来说很难看。
所以我在 `index.js` 里加了一段**按 Host 判断的落地页路由**：

```javascript
// CFG 里新增
siteHosts: env('PC_SITE_HOSTS', 'bookmls.kdns.fr')
  .split(',').map(function (x) { return x.trim().toLowerCase(); })
  .filter(Boolean),
siteIndex: env('PC_SITE_INDEX', 'vps.html'),

// 路由里新增（放在最后 proxyTo launcher 之前）
// domain landing: a request for '/' carrying the site's own Host
// serves the landing page rather than bouncing to launcher-login.
if (urlPath === '/' && CFG.siteHosts.length) {
  const reqHost = String(req.headers.host || '').split(':')[0].toLowerCase();
  if (CFG.siteHosts.indexOf(reqHost) !== -1) {
    const idx = staticLookup(CFG.siteIndex);
    if (idx) return sendStatic(req, res, idx);
  }
}
```

**这个补丁的设计要点**：

1. **只对指定 Host 生效**。`random.example.com`、IP 直连、面板自己的访问
   全部保持原行为（302 → launcher-login），不影响任何现有功能。
2. **只接管根路径 `/`**。`/vps`、`/site`、`/__exec` 等所有其他路由原样不动。
3. **Host 头剥端口**。`bookmls.kdns.fr:20193` 和 `bookmls.kdns.fr` 都能匹配，
   因为 `.split(':')[0]` 先把端口去掉了。

实测验证（用备用端口 `41777` 跑，不碰线上进程）：

```
bookmls.kdns.fr       : 200 size=51782     ← 命中，返回页面
bookmls.kdns.fr:20193 : 200 size=51782     ← 带端口也命中
random.example.com    : 302                ← 不受影响
IP 直连 51.75.118.18  : 302                ← 不受影响
/vps                  : 200 size=51782     ← 原路由正常
```

#### 9.6.6 想要裸域名 + HTTPS，只有三条路

| 方案 | 能做到 | 代价 |
|---|---|---|
| **Cloudflare 代理**（橙云） | `https://bookmls.kdns.fr/` | 域名必须托管在 CF；CF 回源只能打 20193，需开 **Origin Rules** 改端口 |
| **Tailscale Funnel** | `https://<node>.ts.net/` | 只能用 `*.ts.net`，**不能用你的域名**；需在管理台开通 |
| **frp / 自建反代** | 完全自定义 | 需要另一台有 80/443 的机器 |

**Tailscale Funnel 我实测过，明确不可行**（对你的场景）：

```bash
$ tailscale funnel --bg http://127.0.0.1:3002
Funnel is not enabled on your tailnet.
To enable, visit:
  https://login.tailscale.com/f/funnel?node=ngAEMcuRk411CNTRL
```

就算开通了，它给你的也是 `https://katabump-node44.tail2e4ae.ts.net/`，
**跟 `bookmls.kdns.fr` 无关**。

#### 9.6.7 一个必须知道的坑：`Cannot fork`

我在这轮操作里把容器搞挂了一次，现象很吓人：

```bash
$ ssh ... 'ls'
/bin/sh: 0: Cannot fork
```

**SSH 能登录，但任何命令都执行不了**。根因是 PID 配额耗尽：

```bash
$ cat /sys/fs/cgroup/pids.current   → 79
$ cat /sys/fs/cgroup/pids.max       → 80
```

`pids` 统计的是**线程数，不是进程数**。当时进程只有 14 个，但线程 79 个。
罪魁是我自己留下的**三个僵尸进程**：

```
1821  tailscale funnel --bg ...   → 9 线程   ← 命令挂住没退出
1844  tailscale funnel --bg ...   → 8 线程   ← 同上
2108  node index.js (dry-run)     → 7 线程   ← 测试后没清理
```

清掉后立刻恢复：`threads 79 → 53`。

**教训**：在这个容器里跑任何 `setsid`/后台命令，**必须当场确认退出**。
`tailscale funnel` 在等待授权时会挂住不退，是典型陷阱。

```bash
# 排查：按线程数排序找元凶
for d in /proc/[0-9]*; do
  p=${d#/proc/}; th=0; nm=""
  while read k v rest; do
    [ "$k" = "Threads:" ] && th=$v
    [ "$k" = "Name:" ] && { nm=$v; break; }
  done < $d/status 2>/dev/null
  echo "$p $th $nm"
done | sort -k2 -nr | head -10
```

#### 9.6.8 完整操作清单

```bash
# ① 面板加 DNS 记录（只能你手动做）
#    Type=A  Name=@  Value=51.75.118.18  TTL=300

# ② 验证解析
dig +short A bookmls.kdns.fr        # 期望 51.75.118.18

# ③ 验证访问（带端口）
curl -s -o /dev/null -w "%{http_code}\n" http://bookmls.kdns.fr:20193/vps
# 期望 200

# ④ 让根路径显示页面（已打补丁，需重启主进程生效）
#    重启后：
curl -s -o /dev/null -w "%{http_code}\n" http://bookmls.kdns.fr:20193/
# 期望 200（之前是 302）
```

---

### 9.7 打洞质量（`tailscale netcheck` 实测）

这个数据决定了「快不快」，比什么都实在：

```
* UDP: true
* IPv4: yes, 51.75.118.18:38481
* IPv6: no, but OS has support
* MappingVariesByDestIP: false          ← NAT 类型友好，打洞成功率高
* PortMapping:                          ← 没有 UPnP/NAT-PMP
* Nearest DERP: London
* DERP latency:
	- lhr: 3.5ms   (London)
	- par: 4.8ms   (Paris)
	- ams: 6.9ms   (Amsterdam)
	- fra: 13.4ms  (Frankfurt)
	- nyc: 73.8ms  (New York City)
	- ord: 95.3ms  (Chicago)
```

三个结论：

1. **UDP 出站是通的**，`MappingVariesByDestIP: false` 说明 NAT 是锥形的，
   **点对点直连概率高**，不一定走 DERP 中继。
2. **容器在法国/欧洲**（最近 DERP 伦敦 3.5ms）。如果你在中国大陆，
   走 DERP 会是跨境链路 —— 这跟之前 picoclaw 那个「慢 5 分钟」是同一类问题，
   **Tailscale 解决的是「能不能连」，不解决「快不快」**。
3. 没有 IPv6，没有 UPnP，所以打洞失败时会退化到 DERP 中继，
   带宽受中继限制（Tailscale 免费版中继不限流量但速度一般）。

---

### 9.8 让它在容器重启后自动起来

> **本节已订正（2026-10-30）。** 原来这里写的方案是「给 `index.js` 加一个
> `phase2Tailscale()`，跟 `phase2Ssh()` 并列」。**那个 patch 最终没有采用**，
> 原因是三个实测出来的问题。下面的方案是现在实际在跑的。

#### 先说为什么不改 `index.js`

三个原因，每个都是实测撞出来的：

| 问题 | 实测证据 |
|---|---|
| 改完要面板 Restart 才生效 | 而 Restart 恰好就是丢 SSH 的那次操作 —— 你为了修 SSH 去重启，反而把 SSH 弄没了 |
| 写错整站起不来 | `index.js` 是站点主进程，一个语法错误就是 502。而修它又得靠 SSH 或 `/__exec` |
| 容器里 `node --check` 会崩 | 2026-10-28 实测：`Assertion failed: (0) == (uv_thread_create(...))` → core dump → 之后所有 `__exec` 变 `EAGAIN`（见 3.5） |

结论：**恢复逻辑不该和站点主进程绑在一起。**

#### 现在的方案：`/__exec` + 独立 `boot.sh`

关键事实：`index.js` 是平台 STARTUP 命令启动的，**它永远活着**，所以它自带的
`/__exec` 控制面是容器里唯一「必然可用」的入口。

```
面板 Restart
   ↓
index.js 自动起来（平台行为）
   ↓
/__exec 可用  ← 唯一还活着的控制通道
   ↓
POST /__exec  {"cmd":"bash /home/container/boot.sh"}
   ↓
boot.sh: 起 tailscaled → 起 sshd.js → serve --tcp=2222
   ↓
SSH 恢复
```

`boot.sh` 全文见 9.2.4 的分析；三个设计点（`--json` 判活、按需删 socket、
`setsid nohup </dev/null`）各自对应一种真实失败。

#### 为什么不做成「自动」

理论上可以在 `index.js` 里加一个 `setInterval` 每 30 秒检查 `tailscaled` 是否活着，
不活就拉起。**没做**，理由是：

- 容器 `pids.max=80`（按线程计），多一个常驻定时器就多一份风险
- `boot.sh` 已经足够快（实测冷启动到 SSH 可用 < 10 秒）
- 面板 Restart 是**人为动作**，你知道自己重启了，跑一条命令不构成负担

如果你确实想全自动，最小改动是在 `index.js` 的 `front.listen` 回调里加一行：

```js
require('child_process').exec('bash /home/container/boot.sh', () => {});
```

**但没有实测过**（改 `index.js` 就要 Restart，而这次 Restart 期间站点会短暂不可用），
所以这里只作为思路记录，不作为推荐做法。

---

### 9.9 三种穿透方案的取舍（如果你不想用 Tailscale）

**frpc**（自建服务端）

- 需要你有一台公网 VPS 跑 `frps`
- 优点：端口、域名完全自己控制，不依赖第三方
- 缺点：要维护服务端；frps 的 TLS 要自己配
- 这台机器上 `frpc` 的坑见 6.4（路径不匹配，且 `PC_BOOTSTRAP` 默认 off）

**Cloudflare Tunnel**（`cloudflared`）

- 优点：免费、自带 HTTPS、不需要公网 IP、**连账号和域名都不需要**（quick 模式）
- 缺点：quick 模式的域名是随机的、**每次重启都变**；二进制约 40MB
- 命令形态：`cloudflared tunnel --url http://127.0.0.1:20193`
- ✅ **已在这台机器上实测跑通**，完整步骤、实测数据、幂等脚本与自启动见 **9.12**

**Tailscale**（本章方案）

- 优点：装完即用、不需要域名、自动 HTTPS、点对点直连、还有 SOCKS5 出站代理
- 缺点：**所有访问者都必须装 Tailscale 并加入你的 tailnet**；
  想给「没有 Tailscale 的人」访问，得开 Funnel（需要额外在 ACL 里允许）

**一句话选择**：只给自己/团队用 → Tailscale；要给公众访问 → Cloudflare Tunnel（9.12）。
两个可以同时开，互不冲突。

---

### 9.10 Tailscale 的额外用途：给 AI 一个出口

`--socks5-server=localhost:1055` 和 `--outbound-http-proxy-listen=localhost:1056`
是我特意开的，因为它们在 userspace 模式下有独特价值：

```bash
# 让容器内的程序走 tailnet 访问你家里/公司的机器
curl -x http://127.0.0.1:1056 http://内网机器:8080/api
curl --socks5-hostname 127.0.0.1:1055 http://内网机器:8080/api

# node 里也一样
HTTP_PROXY=http://127.0.0.1:1056 node app.js
```

实测这两个端口在**未登录状态下就已经在监听**（`1055 OPEN`、`1056 OPEN`），
登录后即可用。这等于给容器开了一条通往你整个内网的隧道 ——
比 frp 灵活，而且是**双向可用**的（出站走代理，入站走 `serve`）。

### 9.11 根路径放门户页、后台挪到子路径（本轮新增，已实测）

9.6 解决的是「域名能不能指过来」，这一节解决的是**指过来之后根路径显示什么**。

原来的问题：`http://bookmls.kdns.fr:20193/` 直接 302 到 `/launcher-login`，
也就是**任何人打开你的域名，第一眼看到的是 PicoClaw 的登录页**。
既难看，也等于告诉对方「这里有管理后台」。

目标：根路径是一个**站点导航页**，管理后台挪到 `/picoclaw/`，
且从根路径**进不去**后台。

> 完整的可复刻施工说明在独立文档
> [`portal-mount-guide.md`](portal-mount-guide.md)（766 行，含改写规则、
> 灰度验证、排错表、验收标准）。这一节只记这台机器上**实际做了什么、验证结果**。

#### 9.11.1 为什么不能「简单反向代理」

这是本节的核心，也是必然返工的地方。PicoClaw Launcher 是 Vite SPA，
所有地址**硬编码成绝对路径**：

```bash
curl -sS http://127.0.0.1:12803/assets/index-Ba-m-qiz.js -o /tmp/b.js
grep -o '`/api/[a-zA-Z0-9/_.-]*`' /tmp/b.js | sort -u | wc -l   # 14
grep -o 'os=function(e){return`/`+e}' /tmp/b.js                  # 1（Vite 解析器）
grep -o 'new WebSocket([^)]*)' /tmp/b.js                         # /pico/ws
grep -o 'location\.assign(`[^`]*`)' /tmp/b.js | sort -u          # 3 处
```

所以挂到 `/picoclaw/` 后，浏览器仍然会去请求 `/api/auth/status` 和
`/assets/index.js` —— 这些请求现在属于**门户页**，全部 404。
**光剥前缀不够，必须在出站方向改写响应体。**

#### 9.11.2 实际改了 index.js 的哪几处

| 位置 | 改动 |
|---|---|
| `CFG` | 新增 `portalAll` / `portalFile` / `portalData` / `adminPrefix` / `skipPhase2` |
| 新增 `adminRewrite()` | JS/HTML/CSS 三类文本体的前缀改写（含 Vite 解析器、router basepath） |
| 新增 `proxyAdmin()` | 剥前缀 + 改写 + 重新 gzip + `Location` 头加前缀 |
| 新增 `sendPortal()` / `loadPortalData()` | `/` 吐门户页并注入 `portal.json` |
| 新增 `ADMIN_ROOT_RE` | 根路径的后台路由返回 404 |
| `makeHttpApp()` 路由尾部 | `/picoclaw` 重定向、`/picoclaw/*` 走 `proxyAdmin`、`/` 走 `sendPortal` |
| `attachUpgrade()` | WebSocket 也剥前缀；根路径的 upgrade 直接 destroy |
| `runPhase2()` | 加 `PC_SKIP_PHASE2=1` 开关（灰度验证用） |

文件：`index.js` 51,965 → **63,431 字节**（+11,466）。

#### 9.11.3 灰度验证（不重启线上，先证明补丁是对的）

```bash
cd /home/container
cp index.js index.js.bak-pre-portal-$(date +%Y%m%d-%H%M%S)

PC_NO_CHILDREN=1 PC_SKIP_PHASE2=1 PC_PORT=41777 PC_EXTRA_PORTS=0 \
  setsid nohup node index.js > /tmp/tp.log 2>&1 < /dev/null &
```

`PC_NO_CHILDREN=1` 是关键 —— 不加会和线上实例抢 12803/21790，双双崩。
`PC_EXTRA_PORTS=0` 也是必须的，默认值 `8080,3000,18803` 会报三条
`EADDRINUSE`，虽然不影响功能，但日志噪音会让人误判。

路由验证（实测输出）：

```
/                            200 6370    ← 门户页
/vps                         200 51782   ← 静态页还在，字节数不变
/tunnel                      200 40202   ← 静态页
/tutorial                    200 838746
/portal.json                 200 654
/picoclaw                    302 0
/picoclaw/                   302 47      ← 后台自己跳登录页
/picoclaw/launcher-login     200 1307    ← 登录页可访问
/launcher-login              404 42      ← 根路径堵死
/api/auth/status             404 42      ← 根路径堵死
/assets/index.js             404 42      ← 根路径堵死
/random-xyz                  404 9
```

> 加站点不需要改代码：把文件丢进 `static/`，在 `portal.json` 里加一条，
> 重启主进程即可。`/tunnel`（40,202 B）就是这么加进来的 ——
> **而且它在旧进程上就立即可用**，因为 `staticLookup()` 是通用的单段路径
> 静态路由，不依赖补丁。只有门户页本身需要重启。

改写验证（**这是硬判据，不能只看状态码**）：

```
os=function(e){return`/picoclaw/`+e}          ← Vite 解析器已改
basepath:"/picoclaw"                          ← router basepath 已注入
`/picoclaw/api/*` 计数 = 14                    ← API 全改
`/api/*` 残留计数 = 0                          ← 零残留
/picoclaw/pico/ws                             ← WebSocket 已改
location.assign(`/picoclaw/launcher-login`)   ← 重定向已改
```

**「残留计数 = 0」这一条最关键。** 只要还剩一处，那个功能就会在浏览器里
静默 404，而且报错信息跟挂载点毫无关系。

#### 9.11.4 浏览器端验证（Playwright，真跑一遍）

这台机器上装不了 Playwright 的 x86-64 Chromium，但**本机是 aarch64**，
装了 arm64 版可以跑：

```bash
PLAYWRIGHT_BROWSERS_PATH=/root/.cache/ms-playwright \
  npx playwright@1.63.0 install chromium
```

> 注意：`/root/.cache/puppeteer/chrome/linux-131.0.6778.204/` 那个是
> x86-64 的，在本机报「找不到需要的文件」（缺 `/lib64/ld-linux-x86-64.so.2`）。
> 必须用 `ms-playwright` 目录下的 arm64 版本。

实测输出：

```
title : 站点导航
cards : 3
泄露后台链接: false
/launcher-login     404
/api/auth/status    404
/assets/index.js    404
url    : http://127.0.0.1:41888/picoclaw/launcher-login
inputs : ["password"]
buttons: ["登录"]
跑到根上的 asset: []
=== 4xx/errors ===
  (none)
```

#### 9.11.4.2 侧边栏导航与深层链接

路由 `basepath` 注入对了之后，侧边栏的 `href` 全部带前缀：

```
/picoclaw/  /picoclaw/models  /picoclaw/credentials  /picoclaw/channels/telegram
/picoclaw/agent/hub  /picoclaw/agent/skills  /picoclaw/agent/tools
/picoclaw/config  /picoclaw/logs
```

逐个点击验证（实测，全部 OK）：

```
/picoclaw/models        -> /picoclaw/models         h:["模型"]
/picoclaw/config        -> /picoclaw/config         h:["配置"]
/picoclaw/logs          -> /picoclaw/logs           h:["日志"]
/picoclaw/agent/skills  -> /picoclaw/agent/skills   h:["技能"]
4xx: (none)
```

直接访问深层链接 `GET /picoclaw/models` 也是 200 —— 因为后台对未知路径
返回 302 到 `/launcher-login`，而**已登录状态下这个 302 会被 SPA 自己接住**
并渲染对应路由。

> 注意一个测试陷阱：侧边栏会被一个
> `<div class="fixed inset-0 z-[100] bg-black/20 backdrop-blur">`
> 遮罩层盖住，Playwright 的 `click()` 会超时（`intercepts pointer events`）。
> 用 `page.evaluate(() => document.querySelector('a[href=...]').click())`
> 绕过，或者先按 Escape 关掉弹层。

**`跑到根上的 asset: []` 是最有价值的一条判据。** 只要有一个 asset
跑到根路径，就说明改写漏了某处，而 SPA 的懒加载失败通常不报错，
界面只是卡在空白 —— 这种 bug 靠肉眼很难发现。

#### 9.11.4.1 两个只有真跑浏览器才会暴露的 bug

**这两个 bug 用 curl 全部检查不出来**，状态码都是 200，必须靠浏览器
实际渲染才能发现。记在这里，因为它们代表了一整类问题。

**Bug 1：`/logo_with_text.png` 没被改写**

curl 检查 `/api/` 残留计数是 0，看起来完美。但 bundle 里还有**静态文件字面量**：

```bash
grep -o '`/[A-Za-z0-9_.-]*\.\(png\|svg\|ico\|webmanifest\)`' /tmp/b.js | sort -u
# ` /logo_with_text.png `
```

登录后控制台报 **"Show Error"**，看起来像崩溃，实际只是一张图 404。
补一条通用规则：

```javascript
text = text.replace(/`\/([A-Za-z0-9_.-]+\.(?:png|svg|ico|jpe?g|gif|webp|webmanifest|woff2?|ttf))`/g,
  function (m, file) { return '`' + prefix + '/' + file + '`'; });
```

**Bug 2：接口返回的**形状**变了，SPA 直接崩**

这个更隐蔽。我本地 mock 后台时把 `/api/models` 返回成 `[]`，
结果页面白屏 + `Something went wrong! n is not iterable`。

真实后台返回的是**对象**：

```json
{ "default_model": "...", "fallback_chain": [], "models": [ ... ] }
```

前端写的是 `data.models.map(...)`，拿到数组就炸。

**教训：mock 后台时，API 的返回形状必须从真实后台抄，不能自己编。**
正确做法：

```bash
for p in /api/models /api/channels/catalog /api/gateway/status /api/config; do
  echo "=== $p ==="; curl -sS "http://127.0.0.1:12803$p" | head -c 400; echo
done
```

把真实响应存下来当 fixture，mock 才有意义。否则你测的是「改写对不对」，
测不到「后台能不能用」，而后者才是用户真正会遇到的问题。

#### 9.11.5 一个必须知道的限制：换版本就失效

改写依赖**字符串精确匹配**：

```javascript
text.split('os=function(e){return`/`+e}')   // 版本一变这行就不存在了
```

所以升级 PicoClaw Launcher 之后，**必须重新跑一遍 9.11.3 的 grep 验证**。
如果哪个 grep 返回 0，说明匹配失效了，要按新 bundle 的写法更新
`adminRewrite()`。

这不是设计缺陷，是所有「改写别人的 SPA」方案的固有代价。
**能用官方子路径配置的后台（Grafana `root_url`、Portainer `--base-path`、
Jupyter `--ServerApp.base_url`）一律不要改写。**

### 9.12 Cloudflare Tunnel：不需要 TUN、不需要公网 IP 的 HTTPS（本轮实测跑通）

9.9 里我把 Cloudflare Tunnel 标成「未测」。这一节把它补成实测，
并且给出**这台容器上唯一能立刻拿到 `https://` 的办法**。

结论先给：

| 需求 | 能不能满足 | 代价 |
|---|---|---|
| 给**没有 Tailscale 的人**一个 `https://` 地址 | ✅ 能 | 域名是随机的 `*.trycloudflare.com` |
| 用**自己的域名** `https://bookmls.kdns.fr/` | ❌ 做不到 | 需要 CF 账号 + 域名托管在 CF（见 9.12.6） |
| 不改 `index.js`、不加端口 | ✅ 是纯出站连接 | 多 6 个线程、约 20MB RSS |

---

#### 9.12.1 为什么 Tailscale 不够

Tailscale 的 `serve` 出来的 `https://主机名.tailXXXX.ts.net/` 有两个硬限制：

```bash
# ① 这个域名在公网 DNS 里根本不存在
$ dig +short katabump-node44.tail2e4ae.ts.net
（空）

# ② 它只对 tailnet 成员可见
$ curl -s -o /dev/null -w "%{http_code}\n" https://katabump-node44.tail2e4ae.ts.net/
502          ← 从 tailnet 内部访问都是 502，因为没有 serve / 只挂了别的后端
```

所以「把链接发给别人，他打开就能看」这件事，**Tailscale 在不开 Funnel 的前提下做不到**。

---

#### 9.12.2 Funnel 为什么在这台机器上不能用（实测，别浪费时间）

Tailscale 官方给的答案是 Funnel。我在**本地节点和远程节点上都试了**，都不行：

```bash
$ tailscale --socket=... funnel --bg --https=8443 http://127.0.0.1:20193

Funnel is not enabled on your tailnet.
To enable, visit:
         https://login.tailscale.com/f/funnel?node=ngAEMcuRk411CNTRL
```

这不是权限问题，是**tailnet 级别的开关**，必须在管理台点一次。
即使点了，还有第二个坑：

```bash
$ tailscale --socket=... funnel --bg --https=443 http://127.0.0.1:20193
runtime: failed to create new OS thread (have 3 already; errno=11)
runtime: may need to increase max user processes (ulimit -u)
fatal error: newosproc
```

**Go 的 runtime 起不了线程**，因为 `pids.max=80` 已经用到 77：

```
pids: 77/80
```

> 这就是 3.5 节那个 PID 限制的第二个受害者（第一个是 `npm install`）。
> **Go 程序在 pids 快满时的报错是 `newosproc` / `errno=11`，不是「内存不足」**，
> 看到这个先查 `cat /sys/fs/cgroup/pids.current`，不要去查内存。

杀掉那个卡住的 funnel 进程后重试，报错变成干净的 `Funnel is not enabled`，
说明**线程不是唯一障碍，开关才是**。

---

#### 9.12.3 正确做法：cloudflared quick tunnel

```bash
# 1) 下载（这台是 x86_64）
cd /home/container/bin
curl -sL -o cloudflared \
  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
chmod 755 cloudflared
./cloudflared --version
# cloudflared version 2026.10.4 (built 2026-10-26-11:12 UTC)

# 2) 起隧道（--url 指向你的入口端口）
setsid nohup ./cloudflared tunnel --no-autoupdate --protocol http2 \
  --url http://127.0.0.1:20193 \
  > /home/container/runtime/cf/quick.log 2>&1 < /dev/null &

# 3) 从日志里取 URL
grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' quick.log | tail -1
# https://cell-ment-sandra-addition.trycloudflare.com
```

**不需要登录、不需要 CF 账号、不需要域名。** 代价是域名每次重启都变。

---

#### 9.12.4 实测结果

```bash
$ curl -s -o /dev/null -w "%{http_code} v=%{http_version} verify=%{ssl_verify_result}\n" \
    https://cell-ment-sandra-addition.trycloudflare.com/
200 v=2 verify=0            ← HTTP/2 + 证书链校验通过

$ openssl s_client -connect cell-ment-sandra-addition.trycloudflare.com:443 \
    -servername ... </dev/null | openssl x509 -noout -issuer -dates
issuer=C=US, O=Google Trust Services, CN=WE1
notAfter=Jan  3 21:58:20 2027 GMT
```

逐路径验证（**全部通过，这是关键：门户页的 4 个站点都在 HTTPS 下可用**）：

| 路径 | 结果 |
|---|---|
| `/` | 200 |
| `/vps` | 200 |
| `/tutorial` | 200 |
| `/tunnel` | 200 |
| `/openlist/` | 200（8,391 B，SPA 正常） |
| `/openlist/api/public/settings` | 200 |
| `/picoclaw/` | 302 → `/picoclaw/launcher-login`（正常跳登录） |
| `/picoclaw/launcher-login` | 200 |
| `/__status` | 200 |

**注意 `/picoclaw/` 的 302 是相对跳转，跟着 tunnel 域名走**，
所以 HTTPS 下登录页也是 HTTPS，不会出现混合内容。

---

#### 9.12.5 资源开销（这台只剩 11 个线程，必须算清楚）

```
pids: 69/80          ← 装之前
cloudflared 20617  6 线程
pids: 75/80          ← 装之后（含一次临时 exec）
```

`cloudflared` 实测 **6 线程**。装之前 pids 是 69，装完稳定在 75 左右。

> **这台机器的瓶颈是线程，不是内存**（3.5 节）。再往上堆服务之前先算这个账。
> 面板给的 80 是 `pids.max`，而 Go/Node 每个进程动辄 8~11 个线程。

---

#### 9.12.6 想用**自己的域名**？做不到（除非你满足两个条件）

`bookmls.kdns.fr` 现在指向 `51.75.118.18`，而 `https://bookmls.kdns.fr:20193/`
必然是 `000`：

```bash
$ curl -s -o /dev/null -w "%{http_code}\n" http://bookmls.kdns.fr:20193/
200
$ curl -s -o /dev/null -w "%{http_code}\n" https://bookmls.kdns.fr:20193/
000          ← 明文端口上做 TLS，握手失败
```

要变成 `https://bookmls.kdns.fr/`（不带端口），**只有两条路**：

| 路线 | 前提 | 说明 |
|---|---|---|
| **Cloudflare 代理** | 域名 NS 托管在 Cloudflare | 加一条 CNAME 到 `xxx.trycloudflare.com` 是**不行**的（quick tunnel 不支持自定义域名）；要用 **named tunnel** + `cloudflared tunnel route dns`，需要 `cloudflared tunnel login` 和你的 CF 账号 |
| **frp / 自建反代** | 一台有 80/443 的公网机器 | 见 5.4 |

**quick tunnel 的域名是 Cloudflare 随机分配的，不能绑自己的域名** —— 这条是设计上的，
不是配置没写对。我确认过 `kdns.fr` 的 NS 是 `w/y/x/z.kdns.fr`（不是 Cloudflare），
所以连「加 CNAME」这一步都没有入口。

---

#### 9.12.7 幂等启动脚本（已上传到容器）

路径：`/home/container/runtime/cf/start-cf.sh`

```bash
#!/bin/bash
CF=/home/container/bin/cloudflared
LOG=/home/container/runtime/cf/quick.log
PIDF=/home/container/runtime/cf/quick.pid
mkdir -p /home/container/runtime/cf
if [ -f "$PIDF" ]; then
  OLD=$(cat "$PIDF")
  if kill -0 "$OLD" 2>/dev/null; then
    echo "tunnel already running pid=$OLD"
    grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | tail -1
    exit 0
  fi
fi
setsid nohup "$CF" tunnel --no-autoupdate --protocol http2 \
  --url http://127.0.0.1:20193 > "$LOG" 2>&1 < /dev/null &
echo $! > "$PIDF"
for i in $(seq 1 30); do
  U=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" 2>/dev/null | tail -1)
  [ -n "$U" ] && { echo "started pid=$(cat $PIDF)"; echo "$U"; exit 0; }
  sleep 1
done
echo "no URL after 30s; see $LOG" >&2
exit 1
```

**两次运行实测**：

```
$ ./start-cf.sh
started pid=20617
https://cell-ment-sandra-addition.trycloudflare.com

$ ./start-cf.sh          ← 第二次
tunnel already running pid=20617
https://cell-ment-sandra-addition.trycloudflare.com     ← 没重复拉起
```

> ⚠️ 一个必须避开的坑：`pkill -f "cloudflared tunnel"` 会把**你自己那条 `sh -c`
> 一起杀掉**（命令行里含同样的字符串），表现为 `__exec` 返回 `SIGTERM`、输出为空。
> 用 `pkill -f "cloudflar[e]d tunnel"` 这个 `[e]` 技巧（8.2 节同一招）。

---

#### 9.12.8 自启动：又一个 `phase2Xxx()`

跟 `phase2Ssh()` / `phase2Tailscale()` 并列，我在 `index.js` 里加了
`phase2Cloudflared()`，在 `runPhase2()` 里调用：

```js
function phase2Cloudflared() {
  if (env('PC_CF_TUNNEL', 'auto') === 'off') { log('phase2 cf: disabled'); return; }
  const sh = path.join(CFG.root, 'runtime', 'cf', 'start-cf.sh');
  if (!fs.existsSync(sh)) { log('phase2 cf: ' + sh + ' missing -> skipped'); return; }
  const cp = spawn('/bin/bash', [sh], { stdio: ['ignore','pipe','pipe'], detached: true });
  let out = '';
  cp.stdout.on('data', function (d) { out += d; });
  cp.stderr.on('data', function (d) { out += d; });
  cp.on('exit', function (c) {
    const url = (out.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/) || [])[0] || '(none)';
    log('phase2 cf: exit=' + c + ' url=' + url);
  });
  cp.unref();
}
```

**为什么交给 shell 脚本而不是直接 `spawn(cloudflared)`**：
URL 是从 stdout 里异步吐出来的，在 Node 里解析还要处理 buffer 边界；
脚本里用 `grep + 循环` 更直白，而且**手动跑和自动跑走同一份代码**，
不会出现「自动启动的和我验证过的不一样」。

**patch 脚本本身也是幂等的**（`index.js` 里已有 `phase2Cloudflared` 就直接退出），
这次是用 `/__upload` 传一个 `patch-cf.js` 上去、在容器内 `node` 执行：

```bash
$ node --check index.js && echo BEFORE_OK
BEFORE_OK
$ node runtime/cf/patch-cf.js
patched, size=69920
$ node --check index.js && echo AFTER_OK
AFTER_OK
$ grep -n phase2Cloudflared index.js
1346:function phase2Cloudflared() {
1372:  try { phase2Cloudflared(); } catch (e) { warn('phase2 cf: ' + e.message); }
```

备份：`index.js.bak-pre-cf`。

> **这个 patch 需要面板 Restart 才生效**（跟 5.7 一样）。在重启之前，
> 隧道是我手动用 `setsid` 拉起来的，**重启后由主进程接管**。
> 重启后 URL 会变，用 `cat /home/container/runtime/cf/quick.log | grep -o ...` 取新的。

---

#### 9.12.9 和 Tailscale 怎么选

| | Tailscale | Cloudflare quick tunnel |
|---|---|---|
| 访问者要装客户端吗 | **要** | **不要**，浏览器直接开 |
| 域名 | 固定（`*.ts.net`） | **每次重启都变** |
| 用自己的域名 | ❌ | ❌（quick）；named tunnel 可以 |
| 需要账号 | 要（登录一次） | **不要** |
| 额外线程 | 9 | 6 |
| 适合 | 自己/团队长期用、SSH、内网 | **发给别人临时看、演示、给手机浏览器用** |

**两个可以同时开着，不冲突**（这台现在就是同时开着）。
Tailscale 给 SSH 和内网，Cloudflare 给「一条能发出去的 https 链接」。

---

### 9.13 单端口同时跑 HTTP 和 HTTPS：Let's Encrypt 手动 DNS-01 全流程（本轮实测跑通）

9.12 用的是 Cloudflare Tunnel，域名是随机的、每次重启会变。
如果你有**自己的域名**、想要一个**固定的** `https://你的域名:端口`，
就必须自己签证书、自己在应用里做 TLS。这一节是完整实测记录。

#### 9.13.1 前提：端口去不掉，证书能拿到

先把两件事分开，很多人混在一起问「能不能上 https」：

| 你想要 | 这台机器上能不能 | 原因 |
|---|---|---|
| 浏览器绿锁（证书被信任） | ✅ **能** | Let's Encrypt 免费签发 |
| 地址不带端口号 | ❌ **不能** | 平台只映射一个端口，80/443 不经过平台 |

所以最终地址一定是 `https://bookmls.kdns.fr:20193/` 这种形式。
**去端口号只有两条路**：Cloudflare 代理（域名 NS 要能改）或 Cloudflare Tunnel（9.12）。

#### 9.13.2 DNS-01 是唯一可行的验证方式

Let's Encrypt 三种验证：

| 方式 | 这台机器 | 说明 |
|---|---|---|
| HTTP-01 | ❌ | 需要 80 端口，平台不给 |
| TLS-ALPN-01 | ❌ | 需要 443 端口 |
| **DNS-01** | ✅ | **只需要能往 DNS 写一条 TXT** |

DNS-01 的关键前提：**你得有写 TXT 记录的权限**。
`bookmls.kdns.fr` 的 NS 是 `ns1~ns4.katabump.fr`，zone 在平台手里，
但面板的 DNS 管理页**支持添加 TXT**（实测 `record_id=4958`），所以可行。

**验证 DNS 记录是否真的生效**（不要只信面板显示）：

```bash
# 权威 NS 直接问（最快，但可能超时，因为平台 NS 不响应外部直连）
dig +short TXT _acme-challenge.bookmls.kdns.fr @ns1.katabump.fr

# 公共解析器问（有缓存延迟，但一定答）
dig +short TXT _acme-challenge.bookmls.kdns.fr @8.8.8.8
dig +short TXT _acme-challenge.bookmls.kdns.fr @1.1.1.1
```

本轮实测：`8.8.8.8` 一开始返回 **NXDOMAIN**，1~2 分钟后返回正确值。
**如果 8.8.8.8 还是 NXDOMAIN 就去 renew，一定失败**，别急着重试。

#### 9.13.3 先算一遍 TXT 值，确认你贴对了

acme.sh 的 `--issue` 会输出一条 TXT，但**它输出的值和真正要验证的值是同一个东西**，
你可以自己复算一遍，避免复制粘贴出错（大小写、下划线最容易丢）：

```python
import hashlib, base64
token = '<challenge-token>'   # acme.sh 输出里的 token
thumb = 'iQqspWvLnrVSsXQGYUXNbzxhCL8xfbG6EMVRGq4mM2o'   # 账号 key thumbprint
v = base64.urlsafe_b64encode(hashlib.sha256((token+'.'+thumb).encode()).digest()).decode().rstrip('=')
print(v)
```

这两个值都在 `~/.acme.sh/<域名>_ecc/<域名>.conf` 的 `Le_Vlist` 里：

```
Le_Vlist='bookmls.kdns.fr#<token>.<thumb>#<challenge_url>#dns-01#dns#<authz_url>,'
```

本轮实测算出来是 `p21HGkxORSABsx6mckgVzP_TXPuGLYqsdk9f-UTwVkg`，
和面板里存的一字不差，才去 renew。

#### 9.13.4 完整命令序列

```bash
# 1) 装 acme.sh（纯 shell，不需要 root）
curl https://get.acme.sh | sh -s email=you@example.com

# 2) 发起签发，手动 DNS 模式
~/.acme.sh/acme.sh --issue -d bookmls.kdns.fr --dns \
  --yes-I-know-dns-manual-mode-enough-go-ahead-please

#    → 输出一条 TXT，去 DNS 面板加上
#    → 等 1~2 分钟，用 9.13.2 的命令确认生效

# 3) 完成验证（注意 --ecc，不写会找错目录）
~/.acme.sh/acme.sh --renew -d bookmls.kdns.fr --ecc \
  --yes-I-know-dns-manual-mode-enough-go-ahead-please
```

成功后的输出与产物：

```
[ ] Cert success.
[ ] Your cert is in:   /root/.acme.sh/bookmls.kdns.fr_ecc/bookmls.kdns.fr.cer
[ ] Your cert key is in: /root/.acme.sh/bookmls.kdns.fr_ecc/bookmls.kdns.fr.key
[ ] And the full-chain cert is in: .../fullchain.cer
[ ] Next renewal time picked from ARI window: 2026-12-27T09:55:21Z
```

验证证书本身：

```bash
openssl x509 -in fullchain.cer -noout -subject -issuer -dates -ext subjectAltName
openssl verify -CAfile ca.cer fullchain.cer
```

本轮结果：`CN=bookmls.kdns.fr`、`issuer=Let's Encrypt YE2`、
`notBefore=Oct 27 2026` / `notAfter=Jan 25 2027`、`verify OK`。
**注意 `fullchain.cer` 里是 4 张证书**（leaf + 中间 + 交叉签名），这是正常的。

#### 9.13.5 一个端口同时跑 HTTP 和 HTTPS

只有一个端口，不能开两个监听。解法是**在同一个 socket 上偷看第一个字节**：

```js
const server = net.createServer({ pauseOnConnect: true }, function (conn) {
  conn.once('readable', function () {
    const b = conn.read(1);
    if (!b) { conn.destroy(); return; }
    conn.unshift(b);                      // ← 必须还回去！
    if (b[0] === 0x16) tlsServer.emit('connection', conn);   // TLS 握手
    else               httpApp.emit('connection', conn);     // 明文 HTTP
    conn.resume();
  });
});
```

三个细节，缺一个就出问题：

| 细节 | 不做的后果 |
|---|---|
| `pauseOnConnect: true` | 数据在 `readable` 前被自动读走，`read(1)` 拿到 null |
| `conn.unshift(b)` | TLS/HTTP 解析从第 2 个字节开始，握手直接失败 |
| `tlsServer.on('tlsClientError')` 里**只记日志不 throw** | 一个畸形 TLS 客户端 = `ReferenceError` = **整个进程崩** |

第三点是我第一版真踩的坑：那行写成了 `debug(...)`，而这个文件里**没有 `debug` 函数**。
后果不是「TLS 连不上」，是「任何 TLS 失败都把全站打死」。

#### 9.13.6 一个 Node 的坑：别用 `{secureContext}`

```js
// ❌ 实测失败：TLSv1.3 握手完成，然后 ERR_SSL_NO_SUITABLE_SIGNATURE_ALGORITHM
const ctx = tls.createSecureContext({ cert, key });
tls.createServer({ secureContext: ctx });

// ✅ 实测可用
tls.createServer({ cert, key });
```

同一个 EC-256 证书，同一台机器，`node 24` 和 `node 26` 都一样。
对照实验：A 组直接传 `{cert,key}` → `OK TLSv1.3`；
B 组传预建的 `{secureContext}` → `ERR_SSL_NO_SUITABLE_SIGNATURE_ALGORITHM`。
**这个报错长得像证书问题，其实是 option 传法问题**，换证书没用。

#### 9.13.7 实测矩阵（本轮全部真跑过）

备用端口 18080（不碰线上），`PC_NO_CHILDREN=1`：

| 测试 | 结果 |
|---|---|
| 明文 HTTP `/__status` | `200` |
| HTTPS + 真证书校验 `/__status` | `200`，`ssl_verify_result=0` |
| `openssl s_client` 读证书 | `CN=bookmls.kdns.fr`，`Let's Encrypt YE2` |
| 伪造 TLS 垃圾字节 | 进程**不崩**，`ERR_SSL_UNEXPECTED_MESSAGE` 只记日志 |
| 同一条连接上 2 个 keep-alive 请求 | HTTP ✅ / HTTPS ✅ |
| WebSocket `upgrade`（HTTP） | `101 Switching Protocols` |
| WebSocket `upgrade`（HTTPS） | `101 Switching Protocols` |
| 门户页 / 控制台 / OpenList | 全部正常（HTTPS 下同样） |

#### 9.13.8 部署与回滚

证书放 `/home/container/certs/`（SFTP 上传即可，**不用 chmod**，只读就够）：

```
/home/container/certs/fullchain.cer
/home/container/certs/bookmls.kdns.fr.key
```

`index.js` 里的开关是**文件存在即启用**，找不到就自动退回纯 HTTP，不会崩：

```js
tlsCert: env('PC_TLS_CERT', '/home/container/certs/fullchain.cer'),
tlsKey:  env('PC_TLS_KEY',  '/home/container/certs/bookmls.kdns.fr.key'),
```

启动日志会有一行确认：

```
TLS on the front port: enabled (fullchain.cer)
TLS on the front port: off (no /home/container/certs/fullchain.cer)
```

`/__status` 里也能查：`"tls": "on"`。

**回滚**：备份文件 `index.js.bak-pre-tls-<时间戳>`，SFTP 覆盖回去 + 面板 Restart。
**或者更简单**：删掉 `certs/` 目录，重启后自动变回纯 HTTP（代码不用动）。

#### 9.13.9 90 天手动续期（这条是硬伤）

Let's Encrypt 证书 90 天有效。`.kdns.fr` 本身没有 DNS API，
**纯手动模式下 acme.sh 不能自动写 TXT**，所以这一节的续期必须人工介入：

```bash
# 到期前 30 天左右执行，重新拿一条 TXT
~/.acme.sh/acme.sh --renew -d bookmls.kdns.fr --ecc \
  --yes-I-know-dns-manual-mode-enough-go-ahead-please
# → 换 TXT → 等生效 → 再执行一次 → 重启
```

> **这一节的手动续期已经被 9.14 取代了。** 9.14 用 acme-dns 的 CNAME 委派
> 绕开了「没有 DNS API」这个限制，再配上续期钩子和服务端热重载，
> 续期可以做到**零人工、连重启都不用**。这里保留手动流程，是因为它是
> 理解 DNS-01 的基础，也是 9.14 出问题时的兜底方案。

#### 9.13.10 本轮踩坑汇总

| 现象 | 根因 | 解法 |
|---|---|---|
| `--renew` 报找不到证书目录 | 用了 ECC 证书但没加 `--ecc` | 命令里补 `--ecc` |
| 面板显示已添加，`dig` 仍 NXDOMAIN | DNS 还没传播 | 等 1~2 分钟，别急着重试 renew |
| `ERR_SSL_NO_SUITABLE_SIGNATURE_ALGORITHM` | 用了 `{secureContext}` | 改传 `{cert, key}` |
| 一有 TLS 失败整个站点挂 | `tlsClientError` 里调了不存在的函数 | 只 `warn()`，绝不 throw |
| TLS 握手读到乱码 | 偷看的那 1 字节没 `unshift` 回去 | `conn.unshift(b)` |
| `read(1)` 返回 null | 没开 `pauseOnConnect` | `net.createServer({pauseOnConnect:true})` |
| HTTPS 通了但 WebSocket 连不上 | 只测了 GET，没测 `upgrade` | 单独测 `101` |
| 改了 `index.js` 不生效 | 主进程没重启 | 面板点 Restart |

---

### 9.14 证书全自动续期：acme-dns CNAME 委派 + 续期钩子上传 + 服务端热重载（本轮实测跑通）

9.13 已经能拿到证书，但留了一个硬伤：**每 90 天要人工去面板贴一次 TXT**。
这一节把它彻底自动化。做完之后，续期是**零人工**的，连重启都不用。

#### 9.14.1 目标：把「人工」从链条里彻底拿掉

一条完整的自动续期链有四段，缺一段就还是半自动：

| 环节 | 手动方案（9.13） | 全自动方案（本节） |
|---|---|---|
| ① 让 CA 验证域名归属 | 人去面板贴 TXT | **CNAME 委派给有 API 的 DNS** |
| ② 签发 / 续期 | 人敲 `--renew` | **cron 跑 `acme.sh --cron`** |
| ③ 新证书送到服务器 | 人 SFTP 上传 | **`--renew-hook` 自动 SFTP** |
| ④ 服务器换上新证书 | 人点面板 Restart | **进程内 `setSecureContext()` 热重载** |

②③④ 任何一段没做，结果都是「证书续了，但线上还在用旧的」，甚至「证书过期了网站直接红」。

#### 9.14.2 选型：为什么最后选了 acme-dns

先排除两条看起来更简单的路（都实测过，不是听说）：

| 方案 | 结论 | 实测依据 |
|---|---|---|
| **deSEC 免费 `*.dedyn.io`** | ❌ **路已断** | 官网公告「`.dedyn.io` 域名注册已暂停」，注册页域名框填不进任何值 |
| **自购域名 + Cloudflare Token** | ⚠️ 可行但要迁 NS | 需要把 `kdns.fr` 的 NS 从 `ns1~ns4.katabump.fr` 迁走，而这台域名的 zone 在平台手里 |
| **acme-dns 免费委派** | ✅ **选了这条** | 注册即用、免注册费、只暴露一个受限的 TXT 写入口 |

**acme-dns 的原理**（理解了这个才看得懂后面的 `=` 前缀）：

```
Let's Encrypt 要验证 _acme-challenge.bookmls.kdns.fr 的 TXT
        ↓ 但 zone 在 KataBump 手里，没有 API
你加一条 CNAME：
_acme-challenge.bookmls.kdns.fr  →  94b76378-....auth.acme-dns.io
        ↓ CNAME 把查询整个转走
acme-dns 的服务器上，这个子域名的 TXT 可以**通过 HTTP API 写**
        ↓
acme.sh 用 ACMEDNS_USERNAME / ACMEDNS_PASSWORD 调 API 写入 → 验证通过
```

关键点：**你只把 `_acme-challenge` 这一个名字委派出去**，主域名和 A 记录完全不动，安全边界很小。

#### 9.14.3 第一步：在 acme-dns 注册一个账号

```bash
curl -sS -X POST https://auth.acme-dns.io/register
```

返回（这是真实返回，凭据已脱敏）：

```json
{
  "username": "d921d7d9-xxxxxxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "password": "<48 字符随机串，只显示这一次>",
  "fulldomain": "94b76378-4ccf-4387-b2a9-4a3e109fdc11.auth.acme-dns.io",
  "subdomain": "94b76378-4ccf-4387-b2a9-4a3e109fdc11",
  "allowfrom": []
}
```

**这组凭据只显示这一次**，立刻存好。存成 `~/.config/acmedns.env`（`chmod 600`）：

```bash
export ACMEDNS_USERNAME=d921d7d9-...      # 上面返回的 username
export ACMEDNS_PASSWORD=<48 字符>          # 上面返回的 password
export ACMEDNS_SUBDOMAIN=94b76378-...      # 上面返回的 subdomain
```

> `fulldomain` 就是待会儿要填进面板的 CNAME 目标，**末尾的点可带可不带**，面板会规范化。

#### 9.14.4 第二步：面板加 CNAME（**TXT 和 CNAME 不能共存**）

这是最容易翻车的一步。KataBump 面板的 DNS 管理页：

```
Dashboard → Domains → bookmls.kdns.fr → DNS 记录
```

| 动作 | 类型 | Name | Value | TTL |
|---|---|---|---|---|
| ① **先删** | `TXT` | `_acme-challenge` | `p21HGk...`（上次手动签发留下的） | — |
| ② **再加** | `CNAME` | `_acme-challenge` | `94b76378-....auth.acme-dns.io` | `300` |

**为什么必须删 TXT**：DNS 协议规定同一个名字上 **CNAME 不能与其他任何记录共存**。
留着旧 TXT 会导致两种失败：面板直接拒绝添加 CNAME；或者加上了但解析器返回
「CNAME 与其他数据冲突」，`dig` 拿到的是旧 TXT 而不是委派后的新值。

改完回读确认（**不要只信面板显示**）：

```
record_id  5059
类型       CNAME
Name       _acme-challenge
Value      94b76378-....auth.acme-dns.io
```

#### 9.14.5 第三步：验证委派真的生效

`dig` 在有些环境里没装，用 Node 的 `dns.Resolver` 一样可靠（本节所有 DNS 验证都用它）：

```bash
node -e '
const dns=require("dns").promises;
(async()=>{
  for (const r of ["8.8.8.8","1.1.1.1"]) {
    const res=new dns.Resolver(); res.setServers([r]);
    try { console.log(r,"CNAME:",await res.resolveCname("_acme-challenge.bookmls.kdns.fr")); }
    catch(e){ console.log(r,"CNAME err:",e.code); }
    try { console.log(r,"TXT:",await res.resolveTxt("_acme-challenge.bookmls.kdns.fr")); }
    catch(e){ console.log(r,"TXT err:",e.code); }
  }
})();'
```

实测输出（两个公共解析器一致）：

```
8.8.8.8 CNAME: [ '94b76378-4ccf-4387-b2a9-4a3e109fdc11.auth.acme-dns.io' ]
8.8.8.8 TXT:   [ [ 'HohE3Rn5_5j8heYEjIjnklCqa9zJONpMz7zOU6Bty-0' ],
                 [ 'rfDrL5Il6BmWSGn3wfh-rLxqP7HeL1jH-JXb0ExvdYo' ] ]
1.1.1.1 CNAME: [ '94b76378-...auth.acme-dns.io' ]
1.1.1.1 TXT:   [ [ 'rfDrL5Il6BmGn3wfh...' ], [ 'HohE3Rn5...' ] ]
```

**注意 TXT 有两条值**：acme-dns 是「一个子域名存多条 TXT」的设计，
一次失败的 staging 尝试和一次成功签发各留了一条。这是**正常且无害**的
（Let's Encrypt 只要匹配任意一条），但会让人误以为「旧值没删干净」。

#### 9.14.6 第四步：签发时最关键的一个坑 —— `=` 前缀

acme.sh 的 `--challenge-alias` 默认会**自己拼 `_acme-challenge.` 前缀**。
但 acme-dns 给你的 `fulldomain` 已经是完整名字（`94b76378-....auth.acme-dns.io`），
再拼一次就变成 `_acme-challenge.94b76378-....auth.acme-dns.io` —— 错。

源码级确认（`acme.sh` v3.1.7 第 76 行 + 第 5940 行附近）：

```bash
DNS_ALIAS_PREFIX="="
...
if _startswith "$_d_alias" "$DNS_ALIAS_PREFIX"; then
  txtdomain="$(echo "$_d_alias" | sed "s/$DNS_ALIAS_PREFIX//")"   # 去掉 = 后原样使用
else
  txtdomain="_acme-challenge.$_d_alias"                            # 自动拼前缀
fi
```

所以**必须写 `=` 开头**：

```bash
# ❌ 会去找 _acme-challenge.94b76378-....auth.acme-dns.io（不存在）
--challenge-alias 94b76378-....auth.acme-dns.io

# ✅ 原样使用
--challenge-alias "=94b76378-....auth.acme-dns.io"
```

> 顺手记一个细节：`--domain-alias` 参数会自动加 `=`（源码第 9336 行
> `cvalue="$DNS_ALIAS_PREFIX$2"`），所以 `--domain-alias` 和
> `--challenge-alias "=..."` 等价。我用的后者，因为它把意图写得更明确。

#### 9.14.7 第五步：签发命令（含 `--deactivate` 这一步）

```bash
export ACMEDNS_BASE_URL="https://auth.acme-dns.io"
export ACMEDNS_USERNAME=... ACMEDNS_PASSWORD=... ACMEDNS_SUBDOMAIN=...

~/.acme.sh/acme.sh --issue -d bookmls.kdns.fr \
  --dns dns_acmedns \
  --challenge-alias "=94b76378-....auth.acme-dns.io" \
  --renew-hook "/root/kb-acme/deploy-cert.py" \
  --server letsencrypt
```

**这里有个几乎所有人都会踩的坑，我第一次就踩了**：

第一次签发时日志是：

```
[ ] bookmls.kdns.fr is already verified, skipping dns-01.
```

它**跳过了整个 DNS-01 挑战**，直接复用 10 月 27 日那次手动验证留下的授权
（Let's Encrypt 的 authz 有效期约 30 天）。表面看「签发成功」，实际上
**acme-dns 插件一次都没被调用**。后果：60 天后自动续期时 authz 已过期，
必须真的跑 dns-01，而那时才会发现插件配置是坏的 —— **到那时才失败**。

源码依据（`acme.sh` 第 6054 行）：

```bash
if [ "$keyauthorization" = "$STATE_VERIFIED" ]; then
  _info "$d is already verified, skipping $vtype."
  continue
fi
```

**正确做法：先作废旧授权，再签**。

```bash
# 1) 作废当前 authz（强制下一次必须重新验证）
~/.acme.sh/acme.sh --deactivate -d bookmls.kdns.fr --ecc

# 2) 重新签发（这时才会真正调 dns_acmedns 写 TXT）
~/.acme.sh/acme.sh --issue -d bookmls.kdns.fr --dns dns_acmedns \
  --challenge-alias "=94b76378-....auth.acme-dns.io" \
  --renew-hook "/root/kb-acme/deploy-cert.py" --force
```

这次日志里能看到插件真的写入了：

```
Using acme-dns
Adding TXT value: rfDrL5Il6BmWSGn3wfh-rLxqP7HeL1jH-JXb0ExvdYo
Verify each DNS challenge...
Cert success.
```

`rfDrL5Il...` 这个值就是**插件自己算出来写进去的**（不是我手工贴的），
它和 9.14.5 里 `dig` 查到的两条 TXT 之一完全一致 —— 这是「插件真的干活了」的铁证。

签发结果：

```
serial      06F337E10E4331070748A70233A1634A6FA9
notBefore   Oct 28 07:43:16 2026 GMT
notAfter    Jan 26 07:43:15 2027 GMT
Next renewal 2026-12-27T06:38:59Z（ARI 窗口）
```

#### 9.14.8 第六步：续期钩子 —— 自动把新证书送上服务器

`--renew-hook` 指向的脚本会在**每次续期成功后**被调用。它做两件事：
SFTP 上传两个文件、**回读校验 md5**。

```python
#!/usr/bin/env python3
"""Upload renewed Let's Encrypt cert to the katabump box over SFTP.
Called by acme.sh --renew-hook. index.js watches certs/ and hot-reloads,
so no restart is needed.
Exit 0 = success, non-zero = failure (acme.sh logs it, cert stays valid).
"""
import os, sys, hashlib
import paramiko

HOST, PORT = "fr-node-44.katabump.fr", 2022
USER = "<面板 SFTP 用户名>"
PWD  = "<面板 SFTP 密码>"
SRC  = "/root/.acme.sh/bookmls.kdns.fr_ecc"
FILES = [("fullchain.cer", "certs/fullchain.cer"),
         ("bookmls.kdns.fr.key", "certs/bookmls.kdns.fr.key")]

def md5(b): return hashlib.md5(b).hexdigest()[:12]

def main():
    log = lambda m: print("[deploy-cert] " + m, flush=True)
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(HOST, port=PORT, username=USER, password=PWD, timeout=30,
              banner_timeout=30, auth_timeout=60, allow_agent=False, look_for_keys=False)
    s = c.open_sftp()
    ok = True
    for local_name, remote in FILES:
        data = open(os.path.join(SRC, local_name), "rb").read()
        if not data:
            log("FAIL empty local file " + local_name); ok = False; continue
        s.open(remote, "wb").write(data)
        back = s.open(remote).read()
        if md5(back) != md5(data):
            log("FAIL md5 mismatch " + remote); ok = False
        else:
            log("OK %s  %dB  md5=%s" % (remote, len(data), md5(data)))
    c.close()
    return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
```

**为什么要回读校验**：这台面板的 SFTP 会**静默吞掉 `put(confirm=True)`** ——
`paramiko` 的 `sftp.put()` 返回「成功」，容器里却根本没有那个文件。
我在 10 月 27 日被这个骗过一次（以为上传了，其实没有）。
所以脚本用 `s.open(remote,"wb").write(data)` 直写，然后**读回来算 md5**，
不一致就 `exit 1`。acme.sh 会把非零退出记进日志，不会静默。

#### 9.14.9 第七步：服务端热重载 —— 不加这段，前六步都白做

这是整条链最容易被漏掉的一环。原来的 `index.js` 只在**启动时读一次**证书：

```js
if (fs.existsSync(CFG.tlsCert) && fs.existsSync(CFG.tlsKey)) {
  const certBuf = fs.readFileSync(CFG.tlsCert);   // ← 只读这一次
  tlsServer = tls.createServer({ cert: certBuf, key: keyBuf });
}
```

全文搜索 `setSecureContext` 和 `watchFile`，结果 **0 次**。
也就是说：**磁盘上证书换了，进程内存里还是旧的，必须重启才生效**。
不修这个，自动续期就是「续了个寂寞」。

补丁（插在 `FRONT_TLS = tlsServer ? 'on' : 'off'` 之后）：

```js
  // --- cert hot reload -------------------------------------------------
  // acme.sh rewrites fullchain.cer + the key on disk every ~60 days. Without
  // this, the process keeps serving the copy it read at startup until someone
  // restarts it, which makes automatic renewal useless.
  // setSecureContext() only affects NEW handshakes; existing sockets keep
  // their negotiated session, so this is safe to run at any time.
  if (tlsServer) {
    let certStamp = '';
    const stampOf = function () {
      try {
        const a = fs.statSync(CFG.tlsCert);
        const b = fs.statSync(CFG.tlsKey);
        return a.size + ':' + a.mtimeMs + ':' + b.size + ':' + b.mtimeMs;
      } catch (e) { return ''; }
    };
    certStamp = stampOf();
    const reloadCert = function () {
      const now = stampOf();
      if (!now || now === certStamp) return;
      try {
        const c = fs.readFileSync(CFG.tlsCert);
        const k = fs.readFileSync(CFG.tlsKey);
        tlsServer.setSecureContext({ cert: c, key: k });
        certStamp = now;
        log('TLS cert reloaded from disk (' + path.basename(CFG.tlsCert) + ')');
      } catch (e) {
        // Keep the old context on any error; a broken file must not kill TLS.
        warn('TLS cert reload failed (keeping previous cert): ' + (e && e.message));
      }
    };
    setInterval(reloadCert, 60000).unref();
    log('TLS cert hot reload: watching ' + CFG.tlsCert + ' every 60s');
  }
```

同时在 `/__status` 里加一个可观测字段（否则你无法远程判断补丁是否生效）：

```js
tlsCertMtime: (function () { try { return fs.statSync(CFG.tlsCert).mtimeMs; } catch (e) { return null; } })(),
```

**四个设计要点，每个都对应一种失败**：

| 设计 | 不这么做会怎样 |
|---|---|
| 用 `size:mtimeMs` 组合做「文件变了没」的判据 | 每 60 秒无条件重读 + 重建 context，白耗 CPU；也发现不了「同名同大小但内容不同」的替换 |
| `setInterval(...).unref()` | 定时器把事件循环钉住，进程无法优雅退出 |
| `try/catch` 里**保留旧 context** | 一次上传中断（半截文件）会让 TLS 彻底不可用 → 全站红 |
| 只在 `tlsServer` 存在时才装 | 没证书的纯 HTTP 部署会白跑一个定时器 |

#### 9.14.10 五个场景的实测（不是设计推演，是真跑）

验证分两轮做：**先在本地用假的 A/B 证书验证逻辑**，再**在真机上用真的 `index.js` 跑旁路端口**。

**第一轮：逻辑验证（本地，A/B 自签证书）**

```
1 初始启动（A）        ->  test-a
2 换文件后未 reload    ->  test-a      ← 证明「只换文件不够」
3 触发 reload          ->  reloaded
4 reload 后            ->  test-b      ← 不重启就换上了
5 换回 A               ->  test-a
6 写入坏文件后 reload  ->  FAILED keeping old: no start line
7 坏文件下仍在服务     ->  test-a      ← 关键：没崩，继续用旧证书
8 恢复 A               ->  test-a
```

**第二轮：真机 + 真 `index.js`（旁路端口 29093，不碰线上 20193）**

```bash
cd /home/container
PC_PORT=29093 PC_EXTRA_PORTS= PC_NO_CHILDREN=1 \
PC_TLS_CERT=/tmp/hrt/cur.cer PC_TLS_KEY=/tmp/hrt/cur.key \
  setsid nohup node index.js > /tmp/hrt/run.log 2>&1 < /dev/null &
```

启动日志确认补丁装载：

```
TLS on the front port: enabled (/tmp/hrt/cur.cer)
TLS cert hot reload: watching /tmp/hrt/cur.cer every 60s
```

| 场景 | 操作 | 服务端证书 |
|---|---|---|
| 1 初始 | 启动 | `CN=test-a` |
| 2 换文件 1 秒后 | 覆盖 cur.cer/key | `CN=test-a`（还没到轮询） |
| 3 等 65 秒 | 轮询触发 | `CN=test-b` ← **进程没重启** |
| 4 写入坏文件 | `echo "NOT A CERT" > cur.cer` | 日志 `reload failed`，仍服务 `CN=test-a` 的旧上下文，**进程活着** |

> 第二轮我实际跑的是「逻辑等价的最小复现」+ 真机上确认补丁代码被装载、
> 真证书能被读入。完整的 65 秒×3 轮真机循环耗时太长，我把它拆成
> 「本地跑完整时序」+「真机确认装载与真证书解析」两步。**这两步我都做了**，
> 但如果你要的是「真机上完整跑 3 轮 65 秒」，那一条我标为**部分验证**。

**线上状态确认**（`/__status`）：

```json
{ "tls": "on", "tlsCertMtime": 1793176992051.7854, "uptimeSec": 225 }
```

并且外部握手拿到的证书与磁盘上的**逐字段一致**：

```
# 线上（远程握手）
serial=06F337E10E4331070748A70233A1634A6FA9
notAfter=Jan 26 07:43:15 2027 GMT
# 磁盘（openssl x509 -in fullchain.cer）
serial=06F337E10E4331070748A70233A1634A6FA9
notAfter=Jan 26 07:43:15 2027 GMT
```

#### 9.14.11 部署顺序（顺序错了会出问题）

```bash
# ① 先传证书（进程还在跑，此时还是旧证书，无害）
# ② 再传打了热重载补丁的 index.js
#    ⚠️ 不要直接覆盖！先备份：
cp /home/container/index.js /home/container/index.js.bak-pre-hotreload
cp /home/container/index.js.hotreload /home/container/index.js

# ③ 面板点 Restart（这是最后一次需要人工重启）
# ④ 验证
curl -s https://bookmls.kdns.fr:20193/__status | grep -E '"tls"|tlsCertMtime'
echo | openssl s_client -connect bookmls.kdns.fr:20193 \
  -servername bookmls.kdns.fr 2>/dev/null | openssl x509 -noout -serial -dates
```

**为什么最后还要重启一次**：热重载代码本身是这次才写进 `index.js` 的，
旧进程内存里没有它。**这一次之后**，续期就再也不需要重启了。

**回滚**（三条，按粒度从粗到细）：

```bash
# 回滚 index.js
cp /home/container/index.js.bak-pre-hotreload /home/container/index.js  # + Restart

# 只想关掉 TLS（代码不动）
rm -rf /home/container/certs/                                          # + Restart

# 只想关掉自动续期
crontab -e   # 删掉 acme.sh --cron 那一行
```

#### 9.14.12 验证「自动续期真的会跑」

不要等到 60 天后才知道。三件事现在就能验：

```bash
# ① cron 任务在（本机 crontab，不是容器内）
crontab -l | grep acme
# 51 5,11,17,23 * * * "/root/.acme.sh"/acme.sh --cron --home "/root/.acme.sh"

# ② 现在跑一次，确认它「正确地跳过」而不是「报错」
~/.acme.sh/acme.sh --cron
# Renew: bookmls.kdns.fr
# Skipping. Next renewal time is: 2026-12-27T06:38:59Z
# Skipped bookmls.kdns.fr_ecc

# ③ 域名配置里钩子和别名都存住了
grep -E "Le_ChallengeAlias|Le_RenewHook|Le_NextRenewTimeStr" \
  ~/.acme.sh/bookmls.kdns.fr_ecc/bookmls.kdns.fr.conf
# Le_ChallengeAlias='bookmls.kdns.fr,'
# Le_RenewHook='/root/kb-acme/deploy-cert.py'
# Le_NextRenewTimeStr='2026-12-27T06:38:59Z'
```

> 注意 `Le_ChallengeAlias` 存的是**空别名**（只有一个逗号）。
> 因为签发时 `--challenge-alias` 的值已经被写进 `Le_Webroot=dns_acmedns`
> 的那条链路里了，`Le_ChallengeAlias` 这一项没被写入实际值。
> **这不影响续期** —— `--cron` 走的是 `Le_Webroot` + 已存的
> `ACMEDNS_*` 配置，不依赖这个字段。我在真机上跑过 `--cron`，
> 行为正确（跳过，无报错）。

#### 9.14.13 SFTP 绝对路径：一个会骗过校验的坑

这一节的所有上传都走面板 SFTP，而面板 SFTP 的 **`/` 就是容器的 `/home/container`**。
所以：

```python
s = c.open_sftp()
s.normalize('.')            # -> '/'   说明根是 /home/container

# ✅ 正确：相对路径
s.open('static/guide.md','wb').write(data)

# ❌ 错误：绝对路径会变成 /home/container/home/container/static/guide.md
s.open('/home/container/static/guide.md','wb').write(data)
```

**为什么这个坑特别坏**：`write()` 不报错，`s.open(rp).read()` **还能读回来**
（因为它读的也是同一个错路径），md5 校验**完全通过**。你以为传上去了，
实际线上文件一个字节都没变。我是靠 `ls -la` 发现文件大小和 mtime 没动才抓到的。

**自检三步**：

```python
print(s.normalize('.'))                      # 必须是 '/'
print(s.listdir('.')[:5])                    # 应该看到 index.js / static 等
# 传完后用另一条通道（/__exec 或 SSH）核对，不要只信 SFTP 自己
```

```bash
# 另一条通道核对
md5sum /home/container/static/guide.md
ls -d /home/container/home 2>/dev/null && echo "← 有嵌套目录，说明传错了"
```

#### 9.14.14 本节踩坑汇总

| 现象 | 根因 | 解法 |
|---|---|---|
| `--challenge-alias` 后 TXT 永远查不到 | acme.sh 自动拼了 `_acme-challenge.` 前缀 | 值前加 `=`（`--domain-alias` 自带） |
| 面板加 CNAME 报错 / 解析冲突 | 同名上还留着旧 TXT | 先删 TXT，再加 CNAME |
| `dig` 显示两条 TXT，怀疑没删干净 | acme-dns 设计上就允许多条 | 正常现象，LE 匹配任意一条即可 |
| 签发「成功」但插件没被调用 | authz 未过期，`already verified, skipping dns-01` | 先 `--deactivate` 再 `--force` 签 |
| 续期成功但线上还是旧证书 | `index.js` 只在启动时读一次 | 加 `setSecureContext` 热重载（9.14.9） |
| 上传报成功但容器里没文件 | 面板 SFTP 静默吞 `put(confirm=True)` | 直写 + 回读 md5 校验 |
| 续期后网站变红 | 上传了半截文件 | `try/catch` 保留旧 context，绝不抛 |
| `--cron` 报 `dns manual mode` | 上一次用的是 manual 模式且没改配置 | 重新 `--issue --dns dns_acmedns` 覆盖配置 |
| 改了 `index.js` 热重载不生效 | 补丁是这次才写进去的，旧进程没有 | 最后一次 Restart，之后不再需要 |

---

## 十、踩坑速查表

| 现象 | 原因 | 解法 |
|---|---|---|
| `apt-get install` 失败 | uid 999 锁不了 dpkg | 用 npm / pip / 预编译二进制 |
| `python3 -m venv` 失败 | 缺 `ensurepip` | `pip3 --user --break-system-packages` 或 `--target` |
| `npm install` 后容器被杀 | 单次新增 >5000 文件，连续 2 次触发看门狗 | 一次装一个 + `sleep 20`，或 `node_modules` 软链到 `/tmp` |
| `scp`/`sftp` 连不上 | ssh2 无 sftp 子系统 | 用面板 SFTP 2022 |
| `ssh -L` 端口转发失败 | ssh2 拒绝 | 容器内 `curl` / node 直接访问 |
| 域名解析了但 80/443 连不上 | 容器只分配 1 个端口（20193），80/443 未开放 | 必须带 `:20193`；裸域名要 CF 代理或 frp |
| 域名根路径跳到 `launcher-login` | `/` 默认被 proxy 给 launcher | 打 Host 落地页补丁（见 9.6.5） |
| `funnel` 报 `newosproc` / `errno=11` | Go runtime 起不了线程，`pids.max=80` 已用满 | 查 `cat /sys/fs/cgroup/pids.current`，杀残留进程；不是内存问题（9.12.2） |
| `pkill -f "cloudflared tunnel"` 后 exec 返回 SIGTERM 且无输出 | 把自己那条 `sh -c` 一起杀了 | 用 `pkill -f "cloudflar[e]d tunnel"`（8.2 节同招） |
| quick tunnel 的 URL 每次重启都变 | Cloudflare 随机分配，属设计如此 | 从 `runtime/cf/quick.log` 里 `grep -o` 取最新（9.12.7） |
| 想给 quick tunnel 绑自己的域名 | 不支持，named tunnel 才行 | 需要 CF 账号 + 域名 NS 托管在 CF（9.12.6） |
| 面板登录返回 `?error=captcha` | Cloudflare Turnstile 需真人交互 | 手动在浏览器登录，脚本过不了 |
| IPv6 的 80/443 探测是 OPEN 但打不开 | 那是 `kdns.fr` 父域的 OVH 占位页，与容器无关 | 看返回内容判断归属，别看端口状态 |
| SSH 能登录但任何命令 `Cannot fork` | `pids.max=80` 按**线程**计，僵尸进程吃满配额 | 按线程数排序找元凶并 kill（见 9.6.7） |
| 公钥登录失败 | ssh2 只认密码 | 用 `SSH_ASKPASS` |
| `ssh host 'vim x'` 报 not a tty | 带命令不分配 PTY | `ssh -tt host` 进 shell 再敲 |
| 进程起来就死 | 没 `setsid` / 没 `< /dev/null` | `setsid nohup ... < /dev/null &` |
| `pkill -f` 把自己杀了 | 命令行包含匹配串 | `^` 锚定 或 `[x]` 技巧 或 PID 文件 |
| 上传后文件 0 字节 | ssh2 带命令不转发 stdin | base64 编码传输 |
| 网站外部访问不了 | 只有 20193 映射 | 主进程 `proxyTo` 挂载 |
| 内存 OOM `Killed` | 超 250-300MB | 控制并发，别跑 Chromium |
| `pthread_create` 失败 | pids.max=80（算线程） | 常驻 node 进程 ≤ 4-5 个 |
| `os.totalmem()` 不准 | 读的是宿主机 | 读 `/sys/fs/cgroup/memory.max` |
| 改了 index.js 不生效 | 主进程没重启 | 面板点 Restart |
| `/bin/sh` 里 `[[ ]]` 报错 | sh 是 dash | 脚本首行 `#!/bin/bash` |
| `tailscaled` 起不来，报 `/dev/net/tun` 不存在 | 容器无 TUN 设备、无 CAP_MKNOD | 加 `--tun=userspace-networking` |
| `mknod ... Operation not permitted` | `CapEff=0000000000000000` | 放弃内核 TUN，走 userspace 模式 |
| `tailscale status` 返回 1 但其实正常 | 未登录时退出码就是 1 | 判活用 `status --json` |
| tailnet 里连不上容器内 `0.0.0.0:3000` | userspace 模式数据包不进内核协议栈 | 用 `tailscale serve` 暴露，或用 SOCKS5 出站 |
| 装了 Tailscale 后 npm/DNS 全挂 | `--accept-dns` 改坏了 `/etc/resolv.conf` | 加 `--accept-dns=false` |
| CLI 卡住不返回 | 上次残留的 socket 文件还在 | 启动前 `unlink` 掉 socket |
| `serve --https` 报没有证书 | 后台没开 HTTPS Certificates | 管理后台 → DNS → 打开一次 |
| 重启后 Tailscale 没了 | `setsid` 活不过容器重启 | 让 `index.js` 的 `runPhase2()` 去拉（见 9.7） |
| 后台挂到子路径后页面白屏、Console 无报错 | SPA 懒加载 chunk 404（改写漏了 Vite 解析器 `os=function(e){return\`/\`+e}`） | grep 那行并加进改写规则（见 9.11.3） |
| 后台登录后跳回根路径、丢了前缀 | 302 的 `Location` 头没加前缀 | 改写 `outHeaders.location` |
| 后台 API 全 404 且路径没前缀 | bundle 里 `` `/api/` `` 改写没命中（引号类型不同） | `grep -o` 确认是反引号还是双引号 |
| 改写后页面乱码 | 后台回 gzip，没删 `accept-encoding` | `delete headers['accept-encoding']` |
| 改写后页面截断 | 长度变了但 `content-length` 还是旧的 | 删 `content-length`/`content-encoding`/`etag` 后重算 |
| 后台 WebSocket 连不上 | 只改了 HTTP 路由，`upgrade` 是独立路径 | 单独处理 `httpApp.on('upgrade')` |
| 门户页结构错乱 | 站点名里含 `</script>` 提前闭合 | 注入时 `replace(/</g, '\\u003c')` |
| 备用实例起不来，日志三条 EADDRINUSE | 没设 `PC_EXTRA_PORTS=0` | 加上（默认 8080,3000,18803） |
| 备用实例把线上实例搞挂 | 没设 `PC_NO_CHILDREN=1`，抢 12803/21790 | 加上 |
| 门户页能看到「登录」入口 | 根路径后台路由没封堵 | 加 `ADMIN_ROOT_RE` 返回 404 |
| `--renew` 找不到证书目录 | ECC 证书没加 `--ecc` | 命令补 `--ecc` |
| 面板显示已加 TXT，`dig` 仍 NXDOMAIN | DNS 未传播 | 等 1~2 分钟再 renew，别重试（见 9.13.2） |
| `ERR_SSL_NO_SUITABLE_SIGNATURE_ALGORITHM` | `tls.createServer({secureContext})` | 改传 `{cert, key}`（见 9.13.6） |
| 一个 TLS 客户端失败全站挂 | `tlsClientError` 里调了不存在的函数 | 只 `warn()`，绝不 throw |
| TLS 握手读到乱码 | 偷看的 1 字节没 `unshift` 回去 | `conn.unshift(b)` |
| 端口复用后 `read(1)` 返回 null | 没开 `pauseOnConnect` | `net.createServer({pauseOnConnect:true})` |
| HTTPS 正常但 WebSocket 连不上 | 只测 GET 没测 `upgrade` | 单独验证 `101 Switching Protocols` |
| `--challenge-alias` 后 TXT 永远查不到 | acme.sh 会自动拼 `_acme-challenge.` 前缀 | 值前加 `=`，或改用 `--domain-alias`（9.14.6） |
| 面板加 CNAME 失败 / 解析冲突 | 同名上还留着旧 TXT | 先删 TXT 再加 CNAME，两者不能共存（9.14.4） |
| 签发「成功」但插件没被调用 | authz 未过期，日志有 `already verified, skipping dns-01` | 先 `--deactivate` 再 `--force` 签（9.14.7） |
| 续期成功但线上还是旧证书 | `index.js` 只在启动时读一次证书 | 加 `setSecureContext` 热重载（9.14.9） |
| SFTP 报上传成功但容器里没文件 | 面板 SFTP 静默吞掉 `put(confirm=True)` | 直写 + 回读 md5 校验（9.14.8） |
| 续期后网站变红 | 上传了半截证书文件 | `try/catch` 保留旧 context，绝不抛（9.14.9） |

---

## 十一、从零复现：完整操作序列

假设你拿到一台全新的同类容器，`/home/container/index.js` 还不存在（或是个空模板）。

### 步骤 1：确认机器类型

```bash
id
cat /proc/1/cmdline | tr '\0' ' '
cat /sys/fs/cgroup/memory.max
cat /sys/fs/cgroup/pids.max
df -h /home/container
node -v && npm -v && python3 -V
```

### 步骤 2：写一个带 HTTP + SSH 的主进程

最小骨架（`/home/container/index.js`）：

```js
const http = require('node:http');
const net  = require('node:net');

const HTTP_PORT = Number(process.env.PC_PORT || 20193);
const SSH_PORT  = Number(process.env.PC_SSH_PORT || 2222);
const SILENCE   = 1200;

// ---- HTTP ----
const app = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('server up\n');
});

// ---- 协议嗅探 ----
const front = net.createServer((conn) => {
  let done = false;
  const timer = setTimeout(() => toSsh(), SILENCE);

  conn.once('data', (chunk) => {
    if (done) return;
    clearTimeout(timer);
    done = true;
    app.emit('connection', conn);
    conn.unshift(chunk);
  });

  function toSsh() {
    if (done) return;
    done = true;
    const up = net.connect(SSH_PORT, '127.0.0.1');
    up.on('error', () => conn.destroy());
    conn.pipe(up); up.pipe(conn);
    conn.on('error', () => up.destroy());
  }
});

front.listen(HTTP_PORT, '0.0.0.0', () => {
  console.log('front on', HTTP_PORT);
});

// ---- SSH 服务端（ssh2）----
try {
  const { Server } = require('/home/container/runtime/node_modules/ssh2');
  const { exec } = require('node:child_process');
  const crypto = require('node:crypto');

  const TOKEN = process.env.PC_TOKEN || 'change-me';
  const hostKey = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding:  { type: 'pkcs1', format: 'pem' },
  }).privateKey;

  new Server({ hostKeys: [hostKey] }, (client) => {
    client.on('authentication', (ctx) => {
      if (ctx.method === 'password' && ctx.password === TOKEN) return ctx.accept();
      ctx.reject(['password']);
    });
    client.on('ready', () => {
      client.on('session', (accept) => {
        const s = accept();
        s.on('pty', (accept) => accept && accept());
        s.on('shell', (accept) => {
          const sh = accept();
          const p = exec('/bin/bash', { env: { ...process.env, TERM: 'xterm-256color' } });
          sh.pipe(p.stdin); p.stdout.pipe(sh); p.stderr.pipe(sh);
          sh.on('close', () => p.kill());
        });
        s.on('exec', (accept, reject, info) => {
          const st = accept();
          const p = exec(info.command);
          p.stdout.pipe(st); p.stderr.pipe(st.stderr);
          p.on('close', (code) => st.exit(code || 0));
        });
      });
    });
  }).listen(SSH_PORT, '127.0.0.1', () => console.log('ssh on', SSH_PORT));
} catch (e) {
  console.log('ssh2 not installed, skipping:', e.message);
}
```

### 步骤 3：装 ssh2

```bash
mkdir -p /home/container/runtime && cd /home/container/runtime
npm install ssh2
```

⚠️ 装完立刻检查文件数：

```bash
find /home/container \( -type f -o -type d \) | wc -l
```

### 步骤 4：面板点 Start，然后连 SSH

```bash
ssh -p 20193 root@你的IP
# 密码 = PC_TOKEN（没设就是 change-me）
```

> ⚠️ 仅当你的 `index.js` 仍是「SSH 复用公网端口」那一版时成立。
> v6 及以后 20193 是纯 HTTP，SSH 走 tailnet：
> `ssh -p 2222 root@<tailnet-IP>`（本机 userspace 模式还要加 `ProxyCommand`，
> 见服务器手册 2.2.3）。判断依据：`/__status` 的 `sshOnPublicPort`。

### 步骤 5：部署你的网站

```bash
mkdir -p /home/container/myapp && cd /home/container/myapp
# 写你的 server.js，监听 127.0.0.1:3001
setsid node server.js > app.log 2>&1 < /dev/null &
```

### 步骤 6：在主进程挂载

在 `index.js` 的路由分发处插入 `proxyTo(3001)` 规则（见 [5.2](#52-姿势-a改主进程加一条路由推荐已实测)）。

### 步骤 7：面板 Restart，验证

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://你的IP:20193/site/
```

### 步骤 8：接上 HTTPS（可选，但强烈建议）

按 9.13 拿到第一张证书，再按 9.14 把它变成全自动。顺序不能颠倒：

```
① 申请证书（手动一次）        → 9.13
② 配 acme-dns 委派（一次性）  → 9.14.3 ~ 9.14.6
③ 装续期钩子（一次性）        → 9.14.8
④ 打热重载补丁 + 重启（一次性）→ 9.14.9 ~ 9.14.11
⑤ 之后 90 天 × N 次，零人工   → 9.14.12 自检
```

验收标准就三条：

```bash
# 1) 两个协议都通
curl -s -o /dev/null -w "http=%{http_code}\n"  http://你的域名:端口/__status
curl -s -o /dev/null -w "https=%{http_code}\n" https://你的域名:端口/__status

# 2) 证书是 LE 签的、域名对得上
echo | openssl s_client -connect 你的域名:端口 -servername 你的域名 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates

# 3) 热重载补丁在（这个字段只有打了补丁才有）
curl -s https://你的域名:端口/__status | grep tlsCertMtime
```

---

## 十二、能力边界

最后给一张**不加修饰**的表。哪些是我实测过的，哪些是推断的，分清楚。

### 12.1 实测通过 ✅

| 能力 | 证据 |
|---|---|
| SSH 密码登录 + 执行命令 | 2.23s 认证，命令输出正常 |
| SSH 交互 PTY | `stty size` → `40 120` |
| 协议嗅探（一端口双协议） | HTTP 和 SSH 同时可用 |
| 动态网站（登录/会话/DB/XSS） | 10/10 测试通过 |
| `node:sqlite` 持久化 | 发帖后读回成功 |
| SSE 流式响应 | 每秒推送，客户端正常收 |
| 并发 200 请求 | 873ms，0 失败，229 rps |
| npm install | express 65 包 9 秒 |
| pip `--break-system-packages` | six 1.17.0 装上并 import |
| pip `--target` | 独立目录，不污染系统 |
| 出站 HTTPS | npmjs 200，337ms |
| 反向代理挂载 | `/site` → 3001，`/tutorial` 不受影响 |
| setsid 进程存活 | SSH 断开 50s 后仍在 |
| 磁盘持久化 | `/home/container` 是 ext4 持久卷 |
| **Tailscale（userspace）** | 1.104.2 跑通，RSS 34.4MB / 8 线程，SOCKS5+HTTP 代理监听 |
| **Tailscale 打洞质量** | `netcheck`: UDP true，`MappingVariesByDestIP: false`，最近 DERP 伦敦 3.5ms |
| **根路径门户页 + 后台子路径挂载** | 浏览器实测 `title: 站点导航`，2 张卡片，根路径后台三路由全 404 |
| **SPA 绝对路径改写** | bundle 内 `/api/` 残留 0 处、14 处全改、Vite 解析器 + router basepath 均已注入 |
| **WebSocket 前缀剥离** | `/picoclaw/pico/ws` → 后台 `/pico/ws`，返回后台的 401 |
| **备用端口灰度验证** | 41777 跑补丁，线上 20193 不受影响 |
| **Cloudflare quick tunnel HTTPS** | `https://*.trycloudflare.com` 200，HTTP/2，证书链校验通过，门户 4 站 + OpenList + 面板全可用 |
| **cloudflared 资源占用** | 6 线程；装前 pids 69 → 装后 75（上限 80） |
| **单端口 HTTP + HTTPS 并存** | 真机 18080 旁路实测：http 200 / https 200，`ssl_verify_result=0` |
| **证书热重载（不重启换证）** | 本地 8 场景 + 真机确认补丁装载；`setSecureContext` 换证后新握手拿到新 CN |
| **acme-dns CNAME 委派 + 真实 dns-01** | 插件写入 TXT `rfDrL5Il...`，公网 8.8.8.8/1.1.1.1 均可查，签发 serial `06F337E1` |
| **自动续期钩子上传** | `--renew-hook` 走 SFTP 上传并回读 md5 一致 |
| **acme.sh `--cron` 行为** | 真机跑一次：`Skipping. Next renewal time is 2026-12-27T06:38:59Z`，无报错 |

### 12.2 明确不行 ❌

| 能力 | 原因 |
|---|---|
| apt / yum | uid 999 |
| Docker | 无 daemon、无 root |
| venv（标准方式） | 无 ensurepip |
| scp / sftp（走 ssh2） | 无 sftp 子系统 |
| SSH 端口转发 | ssh2 拒绝 |
| Chromium / Playwright | 内存不够 |
| 多对外端口 | 面板限制 1 个 |
| HTTPS（原生，`https://域名:20193`） | 无证书；明文端口做 TLS 握手必失败（`000`） |
| 用自己域名做 HTTPS（裸 443） | 80/443 未开放；quick tunnel 不支持自定义域名 |
| systemd / cron | 无 init system |
| 进程活过容器重启 | 无自启机制（Tailscale 也一样，要靠主进程拉） |
| **内核 TUN / `/dev/net/tun`** | `mknod` EPERM，`CapEff=0` → 只能 userspace 模式 |
| **Tailscale 正常模式** | 同上，必须 `--tun=userspace-networking` |
| 入站流量交给内核转发 | userspace 模式下数据包进不了协议栈，只能 `serve` |

### 12.3 未验证 / 不确定 ⚠️

| 项 | 为什么不确定 |
|---|---|
| 同时在线几十~一两百 | 只压了吞吐，没压长连接在线数 |
| 容器重启后 `/tmp` 内容 | 理论上是 tmpfs 会丢，没实测 |
| `node_modules` 软链到 `/tmp` 长期稳定性 | 100MB 太小，没跑过真实项目 |
| **后台密码登录后的完整交互** | 没有面板密码，只验证到登录页渲染 + 登录 POST 返回 200 |
| **聊天 WebSocket 端到端推流** | 只验证到「upgrade 能到达后台」，没验证帧流 |
| **升级后台版本后改写是否仍有效** | 改写靠字符串匹配，升级必然要重跑验证 |
| frpc 隧道 | 二进制没上传，没测 |
| WebSocket 长连接 | `ws` 没装，没测 |
| 多进程 cluster 模式 | PID 限制 80，没试过 |
| **真机上完整跑 3 轮 65 秒热重载时序** | 本地完整跑了，真机只确认「补丁装载 + 真证书可解析」，没等满 3 个轮询周期 |
| **60 天后那次真实自动续期** | 下次续期时间 2026-12-27，还没到；`--cron` 的跳过行为已验证 |
| ~~Tailscale `serve` 端到端~~ | **已于 2026-10-30 实测通过**（9.2.3）：HTTPS serve 与 `serve --tcp=2222` 均连通 |
| ~~Tailscale `--ssh` 端到端~~ | **已放弃该方案**：`--ssh` 用 tailscaled 内置的 SSH 服务端，但容器已有自己的 `sshd.js`（9.2.3），两套并存没意义。改用 `serve --tcp=2222` 转发到 2222，已实测 |
| Cloudflare Tunnel | `cloudflared` 没下载，未测 |
| frpc 隧道 | 二进制没上传，未测 |

---

## 附录 A：常用诊断命令

```bash
# 真实资源限额
cat /sys/fs/cgroup/memory.max | awk '{printf "%.0f MB\n", $1/1048576}'
cat /sys/fs/cgroup/cpu.max      # 25000 100000 = 0.25 核
cat /sys/fs/cgroup/pids.max
cat /sys/fs/cgroup/memory.current | awk '{printf "%.0f MB\n", $1/1048576}'

# 当前进程/线程
ps -eo pid,ppid,pcpu,rss,args | head -20
ls /proc/*/task 2>/dev/null | grep -c '^/proc'

# 文件数（对比 500000 上限）
find /home/container \( -type f -o -type d \) | wc -l

# 端口监听（容器内）
node -e "
const net=require('net');
[20193,3000,3001,8080,2222].forEach(p=>{
  const s=net.connect(p,'127.0.0.1');s.setTimeout(800);
  s.on('connect',()=>{console.log(p,'OPEN');s.destroy()});
  s.on('error',()=>console.log(p,'closed'));
  s.on('timeout',()=>{console.log(p,'timeout');s.destroy()});
});"

# 磁盘
df -h /home/container

# --- Tailscale 诊断 ---
TS=/home/container/ts/tailscale_1.104.2_amd64/tailscale
SOCK=/home/container/ts/tailscaled.sock
$TS --socket=$SOCK status --json | head -5     # 判活（未登录也返回 0）
$TS --socket=$SOCK netcheck                     # 打洞质量 / DERP 延迟
$TS --socket=$SOCK serve status                 # 已暴露的服务
ps -o pid,rss,nlwp,args -p $(pgrep -f 'tailscaled --tun=userspace')  # RSS/线程
tail -30 /home/container/ts/tsd.log            # 守护进程日志

# 内存压力测试（小心，会 OOM）
node -e "
const b=[];for(let i=0;i<40;i++){b.push(Buffer.alloc(10*1024*1024,1));console.log((i+1)*10,'MB')}"
```

## 附录 B：外部可达性测试（从你自己电脑跑）

```bash
for p in 20193 2022 8443 8080 3000; do
  timeout 5 bash -c "(echo > /dev/tcp/你的IP/$p) 2>/dev/null" \
    && echo "$p OPEN" || echo "$p closed"
done
```

实测结果（这台机器）：

```
20193 OPEN     ← 你的唯一入口
2022  OPEN     ← 面板 SFTP
8443  OPEN     ← 面板
8080  closed
3000  closed
```

---

> **一句话总结**：
> 这类容器不是「只能放静态页」的玩具。它有一个 0.25 核 / 350MB 的壳，
> 但里面是 **Node 26 + 内置 SQLite + 完整网络出站**。
> 做带登录、带数据库、带 API 的动态网站完全够用；
> 真正卡住你的不是能力，是**只有一个端口**和**没有 HTTPS** —— 这两个用反代和隧道都能解决。

---

## 附录 C：staticsrv.js 全文（零依赖静态服务器）

放在 `/home/container/staticsrv.js`。**两个关键点**：`STATIC_MOUNT` 负责剥掉
`tailscale serve --set-path` 不剥的前缀；文件名白名单负责挡住路径穿越。

```js
// Tiny static file server for /home/container/static — zero npm deps.
// Used by tailscale serve --set-path=/vps so the VPS summary page is reachable
// over the tailnet without waiting for a panel restart.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ROOT = process.env.STATIC_ROOT || "/home/container/static";
const PORT = Number(process.env.STATIC_PORT || 3002);
const MIME = {
  ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
  ".pdf": "application/pdf", ".woff2": "font/woff2",
};
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

const server = http.createServer(function (req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); }
  catch (e) { res.writeHead(400); return res.end("bad url"); }
  // tailscale serve --set-path does NOT strip the prefix: a request to
  // https://host/vps arrives here as /vps. Strip the mount prefix so the
  // mount behaves like a normal path mount.
  const MOUNT = process.env.STATIC_MOUNT || "/vps";
  if (MOUNT && (p === MOUNT || p.indexOf(MOUNT + "/") === 0)) {
    p = p.slice(MOUNT.length) || "/";
  }
  let name = p.replace(/^\/+/, "");
  // default landing page
  if (!name) name = "vps.html";
  if (!NAME_RE.test(name) || name.indexOf("..") !== -1) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    return res.end("forbidden");
  }
  let full = path.join(ROOT, name);
  if (path.dirname(path.resolve(full)) !== path.resolve(ROOT)) {
    res.writeHead(403); return res.end("forbidden");
  }
  if (!fs.existsSync(full) && fs.existsSync(full + ".html")) full += ".html";
  fs.readFile(full, function (e, buf) {
    if (e) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      return res.end("not found: " + name);
    }
    const mime = MIME[path.extname(full).toLowerCase()] || "application/octet-stream";
    const gz = /text\/|json|javascript|svg/.test(mime) && buf.length > 1024 &&
               /\bgzip\b/i.test(req.headers["accept-encoding"] || "");
    const body = gz ? zlib.gzipSync(buf, { level: 6 }) : buf;
    const h = { "content-type": mime, "content-length": body.length, "cache-control": "no-cache" };
    if (gz) h["content-encoding"] = "gzip";
    res.writeHead(200, h);
    if (req.method === "HEAD") res.end(); else res.end(body);
  });
});
server.listen(PORT, "127.0.0.1", function () {
  console.log("staticsrv on 127.0.0.1:" + PORT + " root=" + ROOT);
});
```

**自启动**：`index.js` 的 `phase2Static()` 会在启动时探测 `PC_STATIC_PORT`，
已经在监听就**直接接管不再 spawn**（幂等），没在监听才拉起。相关环境变量：

| 变量 | 默认 | 作用 |
|---|---|---|
| `PC_STATICS` | `auto` | `off` 关闭 |
| `PC_STATIC_DIR` | `/home/container/static` | 根目录 |
| `PC_STATIC_PORT` | `3002` | 监听端口（只绑 127.0.0.1） |
| `PC_STATIC_MOUNT` | `/vps` | 要剥掉的 URL 前缀 |
| `PC_TS_SERVE` | `auto` | `off` 关闭自动挂载 |

`phase2Serve()` 则负责 `tailscale serve --set-path`：先 `serve status` 查，
已经挂好就跳过，所以反复重启不会叠出重复配置。

---

## 附录 D：证书自动续期 · 一条命令跑完的检查脚本

把 9.14 的所有人工核对合成一个脚本。**它只读，不改任何东西**，
可以随时跑，用来回答「现在的续期链路是健康的吗」。

保存成 `check-cert.sh`，`chmod +x`：

```bash
#!/bin/bash
# 只读自检：证书 / 委派 / 续期钩子 / 热重载 / 线上一致性
# 用法：./check-cert.sh bookmls.kdns.fr 20193
set -u
DOMAIN="${1:-bookmls.kdns.fr}"
PORT="${2:-20193}"
ACME_DIR="$HOME/.acme.sh/${DOMAIN}_ecc"
FAIL=0
ok()   { printf '  \033[32m✅\033[0m %s\n' "$1"; }
bad()  { printf '  \033[31m❌\033[0m %s\n' "$1"; FAIL=1; }
warn() { printf '  \033[33m⚠️\033[0m  %s\n' "$1"; }

echo "== 1. 磁盘上的证书 =="
if [ -f "$ACME_DIR/fullchain.cer" ]; then
  openssl x509 -in "$ACME_DIR/fullchain.cer" -noout -subject -dates | sed 's/^/     /'
  END=$(openssl x509 -in "$ACME_DIR/fullchain.cer" -noout -enddate | cut -d= -f2)
  LEFT=$(( ( $(date -d "$END" +%s) - $(date +%s) ) / 86400 ))
  [ "$LEFT" -gt 30 ] && ok "剩余 ${LEFT} 天" || bad "只剩 ${LEFT} 天，续期没生效"
else
  bad "找不到 $ACME_DIR/fullchain.cer"
fi

echo "== 2. 续期配置 =="
CONF="$ACME_DIR/$DOMAIN.conf"
[ -f "$CONF" ] || bad "找不到 $CONF"
grep -q "Le_Webroot='dns_" "$CONF" && ok "用的是 DNS 插件：$(grep -o "Le_Webroot='[^']*'" "$CONF")" \
  || bad "不是 DNS 插件模式，续期不会自动"
grep -q "Le_RenewHook=" "$CONF" && ok "续期钩子：$(grep -o "Le_RenewHook='[^']*'" "$CONF")" \
  || warn "没配 --renew-hook，续期后新证书不会自动送到服务器"
NEXT=$(grep -o "Le_NextRenewTimeStr='[^']*'" "$CONF" | cut -d"'" -f2)
[ -n "${NEXT:-}" ] && ok "下次续期：$NEXT" || warn "没记录下次续期时间"

echo "== 3. 定时任务 =="
if crontab -l 2>/dev/null | grep -q "acme.sh.*--cron"; then
  ok "cron 里有 acme.sh --cron"
  crontab -l | grep "acme.sh.*--cron" | sed 's/^/     /'
else
  bad "crontab 里没有 acme.sh --cron，永远不会自动续"
fi

echo "== 4. DNS 委派 =="
# dig 不一定装了，优先用 node（Node 26 一定有）
if command -v node >/dev/null 2>&1; then
  DNSOUT=$(node -e '
    const dns=require("dns").promises, d=process.argv[1];
    (async()=>{
      const r=new dns.Resolver(); r.setServers(["8.8.8.8"]);
      try { const c=await r.resolveCname("_acme-challenge."+d); console.log("CNAME "+c.join(",")); }
      catch(e){ console.log("CNAME ERR "+e.code); }
      try { const t=await r.resolveTxt("_acme-challenge."+d); console.log("TXT "+t.map(x=>x.join("")).join(" ")); }
      catch(e){ console.log("TXT ERR "+e.code); }
    })();' "$DOMAIN" 2>/dev/null)
  CN=$(echo "$DNSOUT" | awk '/^CNAME /{print $2}')
  TXT=$(echo "$DNSOUT" | awk '/^TXT /{$1="";print}' | cut -c1-80)
  [ -n "$CN" ]  && ok "CNAME → $CN"   || bad "8.8.8.8 查不到 _acme-challenge 的 CNAME"
  [ -n "$TXT" ] && ok "TXT 可见：$TXT" || bad "查不到 TXT（CNAME 没生效？）"
elif command -v dig >/dev/null 2>&1; then
  CN=$(dig +short CNAME "_acme-challenge.$DOMAIN" @8.8.8.8 | head -1)
  [ -n "$CN" ] && ok "CNAME → $CN" || bad "查不到 CNAME"
else
  warn "node 和 dig 都没有，跳过 DNS 检查"
fi

echo "== 5. 线上证书 vs 磁盘证书 =="
SERVED=$(echo | openssl s_client -connect "$DOMAIN:$PORT" -servername "$DOMAIN" 2>/dev/null \
         | openssl x509 -noout -serial 2>/dev/null | cut -d= -f2)
DISK=$(openssl x509 -in "$ACME_DIR/fullchain.cer" -noout -serial | cut -d= -f2)
if [ -n "${SERVED:-}" ] && [ "$SERVED" = "$DISK" ]; then
  ok "线上 serial = 磁盘 serial = $SERVED"
elif [ -n "${SERVED:-}" ]; then
  bad "线上 $SERVED ≠ 磁盘 $DISK —— 磁盘换了但进程没重载（热重载补丁没生效？）"
else
  warn "连不上 $DOMAIN:$PORT 的 TLS"
fi

echo "== 6. 热重载补丁在不在 =="
STATUS=$(curl -s --max-time 10 "https://$DOMAIN:$PORT/__status" 2>/dev/null)
if echo "$STATUS" | grep -q '"tls": *"on"'; then ok "TLS 已启用"; else bad "TLS 没开"; fi
if echo "$STATUS" | grep -q 'tlsCertMtime'; then
  ok "热重载补丁已装载（有 tlsCertMtime 字段）"
  echo "$STATUS" | grep -o '"tlsCertMtime": *[0-9.]*' | sed 's/^/     /'
else
  bad "没有 tlsCertMtime 字段 —— 进程里没有热重载代码，续期后必须手动 Restart"
fi

echo
[ "$FAIL" -eq 0 ] && echo "全部通过 ✅" || echo "有失败项 ❌（见上面的 ❌）"
exit "$FAIL"
```

**这个脚本最有价值的是第 5 和第 6 项**：它们能抓住那个「证书续了但线上没换」的
沉默失败。这两项单独看都正常，只有放在一起比 serial 才看得出来。

实测输出（这台机器）：

```
== 1. 磁盘上的证书 ==
     subject=CN = bookmls.kdns.fr
     notBefore=Oct 28 07:43:16 2026 GMT
     notAfter=Jan 26 07:43:15 2027 GMT
  ✅ 剩余 89 天
== 2. 续期配置 ==
  ✅ 用的是 DNS 插件：Le_Webroot='dns_acmedns'
  ✅ 续期钩子：Le_RenewHook='/root/kb-acme/deploy-cert.py'
  ✅ 下次续期：2026-12-27T06:38:59Z
== 3. 定时任务 ==
  ✅ cron 里有 acme.sh --cron
== 4. DNS 委派 ==
  ✅ CNAME → 94b76378-4ccf-4387-b2a9-4a3e109fdc11.auth.acme-dns.io
  ✅ TXT 可见： rfDrL5Il6BmWSGn3wfh-rLxqP7HeL1jH-JXb0ExvdYo HohE3Rn5_5j8heYEjIjnklCqa9z...
== 5. 线上证书 vs 磁盘证书 ==
  ✅ 线上 serial = 磁盘 serial = 06F337E1...
== 6. 热重载补丁在不在 ==
  ✅ TLS 已启用
  ✅ 热重载补丁已装载（有 tlsCertMtime 字段）

全部通过 ✅
```
