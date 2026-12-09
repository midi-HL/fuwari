---
title: 我用 WARP 拼了四个独立出口：wireproxy + mihomo 部署记录
published: 2026-11-10T12:00:00
description: '用 wireproxy 把 Cloudflare WARP 翻译成本地 Socks5，再用 mihomo 包成四个独立 HTTP 出口端口：注册、配置、启动顺序、验证与六个坑，外加「4 个 IP ≠ 4 个地区」的诚实说明。'
image: ''
tags: ['WARP', '代理', 'Cloudflare', '自托管']
category: '技术'
draft: false
lang: ''
---

我折腾这套东西，起因其实很朴素：手头有些程序需要走代理，但它们既不懂 WireGuard，也没法直接用 WARP，我又想给不同的账号、不同的任务分开出口 IP，别全挤在同一个地址上。绕了一圈，最后落到一个挺笨但好用的组合上——先把 WARP 转成本地代理，再包成普通的 HTTP 代理，程序那边填个代理地址就能用，什么都不用改。

这篇就把这条链路从头到尾记一遍：怎么注册、怎么配、按什么顺序启动、怎么验证真的通了，还有我踩过的六个坑。先说清楚边界，免得看岔了：

> 只讲代理这一层：`wireproxy`（Socks5）→ `mihomo`（HTTP 出口）。
> 上游网关、面板、API 的配置不在本文范围，那是另一层，本文不展开。
> 文中路径以作者私有环境为准，照做时换成你自己的目录。

## 1. 这套东西到底是什么

思路一句话就能说完：我用 wireproxy 把 Cloudflare WARP 的 WireGuard 配置翻译成**本地明文 Socks5**，再用 mihomo 把每个 Socks5 包成**独立的 HTTP 代理端口**。每个端口背后是一个独立的 WARP 账号，所以从外面看，四个端口的出口 IP 互不相同。

整条链路长这样：

```
应用 / curl
   │  HTTP_PROXY=http://127.0.0.1:17901   （或 17902 / 17903 / 17904）
   ▼
mihomo（订阅桥）  ← subbridge-data/subs.json（数据源）
   │  socks5
   ▼
wireproxy ×4   :1080 / :1082 / :1085 / :1089
   │  WireGuard（userspace，无需 TUN）
   ▼
Cloudflare WARP → 公网
```

它**适合**的场景，就是我开头说的那几件事：按账号/按任务分配不同出口 IP、给不支持 WireGuard 的程序一个普通 HTTP 代理、隔离多个客户端的出口。

但它**不适合**拿来做地理分散——如果你要的是不同地区或不同 ISP 的出口，这套东西满足不了，具体原因我放在 §6 里说，那一节建议别跳过，免得对它期待错位。

## 2. 先对一下端口和文件

动手之前，先把端口对应关系和要碰的文件过一遍。后面配错地方的时候，回来查这两张表最快。

| HTTP 出口 | 上游 Socks5 | 实测出口 IP | 备注 |
|---|---|---|---|
| 17901 | 1080 | 104.28.194.88 | 主实例 |
| 17902 | 1082 | 104.28.226.91 | 独立账号 |
| 17903 | 1085 | 104.28.194.92 | 独立账号 |
| 17904 | 1089 | 104.28.194.91 | 独立账号 |

| 文件 | 作用 |
|---|---|
| `warp-socks/wireproxy.conf` | 主实例 1080 |
| `warp-socks/multi/warp-<port>.conf` | 1082 / 1085 / 1089 各自一份 |
| `warp-socks/register_warp.py` | 注册单个 WARP 账号 |
| `warp-socks/multi/register.py` | 批量注册（需 `cryptography`）→ `accounts.json` |
| `warp-socks/start.sh` | 1080 幂等启动 |
| `warp-socks/watchdog.sh` | 保活 1080（10s 探活） |
| `warp-socks/multi/watchdog.sh` | 保活 1082/1085/1089 |
| `wb-proxy/subbridge-data/subs.json` | **listener 数量的真正数据源** |
| `wb-proxy/subbridge-mihomo.sh` | mihomo 守护 + config 变更自动重启 |
| `run_all.sh` §2.11 / §2.9e | 开机启动顺序与端口自检 |

## 3. 部署，一步一步来

### 3.1 先把要用的东西备齐

要准备的不多：

- 二进制 `/usr/local/bin/wireproxy`。我这里用的是 userspace 实现，原因也很现实——此环境 UDP 直连受限、也没有 TUN，内核 WireGuard 跑不起来，只能退到这条路上。
- `python3` + `cryptography`（批量注册要用）。

### 3.2 给每个实例注册一个独立 WARP 账号

这一步看着像走流程，其实是整套东西成立的前提：**每个实例一个账号**，否则 4 个端口只会挤同一个出口 IP，端口分得再开也没意义。

```bash
python3 warp-socks/multi/register.py 4     # 生成 multi/accounts.json
```

如果只注册单账号，就用 `warp-socks/register_warp.py`。还有一句提醒：私钥是凭据，别提交到公开仓库。

### 3.3 写 conf，每个实例一份

每个实例写一份自己的 conf，其中 `PrivateKey` 与 `BindAddress` 各实例不同，其余相同：

```ini
[Interface]
Address = 172.16.0.2/32
PrivateKey = <该实例自己的 X25519 私钥>
DNS = 1.1.1.1
MTU = 1280

[Peer]
PublicKey = bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=
Endpoint = engage.cloudflareclient.com:2408
AllowedIPs = 0.0.0.0/0
PersistentKeepalive = 25

[Socks5]
BindAddress = 127.0.0.1:1082
```

几处容易犹豫的地方，我当时的判断是这样的：

- `Peer.PublicKey` 是 WARP 固定公钥，不用改。
- `Address` 所有实例都是 `172.16.0.2/32`：各自独立的 userspace 网络栈，不冲突。
- 只对本机用就绑 `127.0.0.1`；主实例现为 `0.0.0.0:1080`，按需收紧。
- Endpoint 也可写 `162.159.192.1:2408`。

### 3.4 填 subs.json，这步最容易漏

conf 写完还不算完，mihomo 那边还有一份数据要填，而且这份才是关键：mihomo 渲染出几个 listener 由**这里的行数**决定，不是由 `config.yaml` 决定。

```json
{
  "subs": [
    "socks5://127.0.0.1:1080",
    "socks5://127.0.0.1:1082",
    "socks5://127.0.0.1:1085",
    "socks5://127.0.0.1:1089"
  ]
}
```

顺带记住：`subbridge-data/config.yaml` 由它渲染，**不要手改**：面板点「重新渲染」会覆盖回去。改完没效果的时候，先想想是不是改错了地方——后面坑速查里第一个就是这个。

### 3.5 按顺序启动

最后是启动。这里没什么花样，唯一要紧的是顺序，尤其是第 ③ 步的位置：

```bash
bash warp-socks/start.sh                              # ① 1080，幂等
setsid warp-socks/watchdog.sh </dev/null >/dev/null 2>&1 &        # ② 保活 1080
setsid warp-socks/multi/watchdog.sh </dev/null >/dev/null 2>&1 &  # ③ 必须早于 ④
setsid wb-proxy/subbridge-mihomo.sh </dev/null >/dev/null 2>&1 &  # ④ mihomo
```

平时我不用手动敲这四行：`run_all.sh` 已按此顺序集成，重启机器直接跑它即可。但顺序本身值得记一下——③ 若晚于 ④，17902~17904 起不来，到时候别对着 mihomo 瞎找原因。

## 4. 最后验证一遍，别靠感觉

启动完别急着宣布完工，我习惯实际测一遍：先看四个 Socks5 端口是否在监听，再看四个 HTTP 出口各自的公网 IP，是不是真的互不相同。

```bash
# 四个 Socks5 是否监听
for p in 1080 1082 1085 1089; do
  (echo > /dev/tcp/127.0.0.1/$p) 2>/dev/null && echo "$p ok" || echo "$p DOWN"
done

# 四个 HTTP 出口各自的公网 IP（应互不相同）
for p in 17901 17902 17903 17904; do
  printf "%s  " "$p"; curl -s -m 15 -x http://127.0.0.1:$p https://api.ipify.org; echo
done
```

四个 IP 都出来、而且互不相同，这套东西才算真的搭好了。

## 5. 坑速查

下面这张表是我实际踩过的坑攒出来的。现象对得上就直接照着处理，能省不少来回排查的时间。

| 现象 | 原因 / 处理 |
|---|---|
| 只有 17901 通，其余 `NO_ANSWER` | `subs.json` 只写了 1 行 → 补成 4 行重新渲染 |
| 面板把账号设成「直连」 | 字段名是 `proxy_slots` 不是 `proxySlots`；槽位测试端点传 `{"id": ...}` |
| 首次拨号 `context deadline exceeded` / `SSL: UNEXPECTED_EOF_WHILE_READING` | WARP 握手重建瞬间的超时，**重试一次即通**，不是持续故障 |
| 改了 `config.yaml` 又变回去 | 被 `subs.json` 重渲染覆盖，改数据源 |
| 看门狗脚本更新后不生效 | 运行中的看门狗持有旧 inode；用「写新文件 + 原子替换」，别直接覆盖 |
| 新增实例却没有出口 | 三处要同步：`multi/watchdog.sh` 的 `PORTS`、`subs.json`、健康检查 |

## 6. 先说清楚：多个 IP 不等于多个地区

这一节是我觉得最有必要单独拎出来说的，免得这套东西被误会成什么「多地区出口方案」。

这 4 个都是 **Cloudflare WARP**、都在 **104.28.x**、地理判定均为**马来西亚 / MY**。是 4 个不同的公网 IP，但**不是 4 个不同地区或不同 ISP**。要地理或运营商层面的分散，得换出口来源（住宅代理、其它 VPN、多运营商线路），WARP 这条路做不到。

我的看法是，这不算这套方案的缺点，只是它的边界：它解决的是「分开出口 IP」的问题，不是「换个地方出现」的问题。需求对上了，它就很好用；对不上，早点换路线比硬凑强。

## 7. 搭好之后，这套出口还能怎么用

出口有了，剩下的就是怎么把它用起来。几个我觉得顺手的方向：

- **按账号分配出口**：管理面板里把不同账号绑到不同槽位，避免流量挤在一个 IP 上（本次 9 个账号按 3/2/2/2 分到 4 槽）。
- **给任意支持 `HTTP_PROXY` 的程序当上游**：curl、爬虫、CI runner、下载器，直接填 `http://127.0.0.1:1790x`。
- **混合来源**：`subs.json` 里可以混填现成的外部 HTTP/Socks5，mihomo 会一并渲染成独立 listener。
- **接统一入口（网关 / 反向代理）**：若要把这些出口挂到账号池、API 网关或反向代理后面，那是另一层配置，本文不展开。

最后留一句安全上的提醒，重要程度不比上面的步骤低：

> 仅建议在**本机或信任的局域网**使用。这些端口都是明文、无鉴权，不要直接暴露公网。
