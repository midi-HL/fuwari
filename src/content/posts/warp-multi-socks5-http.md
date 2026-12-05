---
title: WARP 多出口 Socks5 / HTTP 代理部署说明
published: 2026-11-10T12:00:00
description: '用 wireproxy 把 Cloudflare WARP 翻译成本地 Socks5，再用 mihomo 包成四个独立 HTTP 出口端口：注册、配置、启动顺序、验证与六个坑，外加「4 个 IP ≠ 4 个地区」的诚实说明。'
image: ''
tags: ['WARP', '代理', 'Cloudflare', '自托管']
category: '技术'
draft: false
lang: ''
---

> 只讲代理这一层：`wireproxy`（Socks5）→ `mihomo`（HTTP 出口）。
> 上游网关、面板、API 的配置不在本文范围，那是另一层，本文不展开。
> 文中路径以作者私有环境为准，照做时换成你自己的目录。

## 1. 是什么、能做什么

用 wireproxy 把 Cloudflare WARP 的 WireGuard 配置翻译成**本地明文 Socks5**，再用 mihomo 把每个 Socks5 包成**独立的 HTTP 代理端口**。每个端口走一个独立的 WARP 账号，所以出口 IP 互不相同。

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

**适合**：按账号/按任务分配不同出口 IP、给不支持 WireGuard 的程序一个普通 HTTP 代理、隔离多个客户端的出口。
**不适合**：需要不同地区或不同 ISP 的地理分散（见 §6）。

## 2. 端口与文件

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

## 3. 部署

### 3.1 准备

- 二进制 `/usr/local/bin/wireproxy`。这里用 userspace 实现，是因为此环境 UDP 直连受限、也没有 TUN，内核 WireGuard 跑不起来。
- `python3` + `cryptography`（批量注册要用）。

### 3.2 注册独立 WARP 账号

**每个实例一个账号**，否则 4 个端口只会挤同一个出口 IP。

```bash
python3 warp-socks/multi/register.py 4     # 生成 multi/accounts.json
```

单账号用 `warp-socks/register_warp.py`。私钥是凭据，别提交到公开仓库。

### 3.3 写 conf（每个实例一份）

`PrivateKey` 与 `BindAddress` 各实例不同，其余相同：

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

- `Peer.PublicKey` 是 WARP 固定公钥，不用改。
- `Address` 所有实例都是 `172.16.0.2/32`：各自独立的 userspace 网络栈，不冲突。
- 只对本机用就绑 `127.0.0.1`；主实例现为 `0.0.0.0:1080`，按需收紧。
- Endpoint 也可写 `162.159.192.1:2408`。

### 3.4 填 subs.json（最容易漏的一步）

mihomo 渲染出几个 listener 由**这里的行数**决定，不是由 `config.yaml` 决定。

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

`subbridge-data/config.yaml` 由它渲染，**不要手改**：面板点「重新渲染」会覆盖回去。

### 3.5 启动顺序

```bash
bash warp-socks/start.sh                              # ① 1080，幂等
setsid warp-socks/watchdog.sh </dev/null >/dev/null 2>&1 &        # ② 保活 1080
setsid warp-socks/multi/watchdog.sh </dev/null >/dev/null 2>&1 &  # ③ 必须早于 ④
setsid wb-proxy/subbridge-mihomo.sh </dev/null >/dev/null 2>&1 &  # ④ mihomo
```

`run_all.sh` 已按此顺序集成，重启机器直接跑它即可。③ 若晚于 ④，17902~17904 起不来。

## 4. 验证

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

## 5. 坑速查

| 现象 | 原因 / 处理 |
|---|---|
| 只有 17901 通，其余 `NO_ANSWER` | `subs.json` 只写了 1 行 → 补成 4 行重新渲染 |
| 面板把账号设成「直连」 | 字段名是 `proxy_slots` 不是 `proxySlots`；槽位测试端点传 `{"id": ...}` |
| 首次拨号 `context deadline exceeded` / `SSL: UNEXPECTED_EOF_WHILE_READING` | WARP 握手重建瞬间的超时，**重试一次即通**，不是持续故障 |
| 改了 `config.yaml` 又变回去 | 被 `subs.json` 重渲染覆盖，改数据源 |
| 看门狗脚本更新后不生效 | 运行中的看门狗持有旧 inode；用「写新文件 + 原子替换」，别直接覆盖 |
| 新增实例却没有出口 | 三处要同步：`multi/watchdog.sh` 的 `PORTS`、`subs.json`、健康检查 |

## 6. 关于「多个 IP」的诚实说明

这 4 个都是 **Cloudflare WARP**、都在 **104.28.x**、地理判定均为**马来西亚 / MY**。是 4 个不同的公网 IP，但**不是 4 个不同地区或不同 ISP**。要地理或运营商层面的分散，得换出口来源（住宅代理、其它 VPN、多运营商线路），WARP 这条路做不到。

## 7. 备选：这套出口还能往哪些方向用

- **按账号分配出口**：管理面板里把不同账号绑到不同槽位，避免流量挤在一个 IP 上（本次 9 个账号按 3/2/2/2 分到 4 槽）。
- **给任意支持 `HTTP_PROXY` 的程序当上游**：curl、爬虫、CI runner、下载器，直接填 `http://127.0.0.1:1790x`。
- **混合来源**：`subs.json` 里可以混填现成的外部 HTTP/Socks5，mihomo 会一并渲染成独立 listener。
- **接统一入口（网关 / 反向代理）**：若要把这些出口挂到账号池、API 网关或反向代理后面，那是另一层配置，本文不展开。

> 仅建议在**本机或信任的局域网**使用。这些端口都是明文、无鉴权，不要直接暴露公网。
