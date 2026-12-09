---
title: 免费内网穿透怎么选：我筛了 17 家，最后留下这 4 家
published: 2026-11-05T12:00:00
description: '免费内网穿透与隧道服务筛选：各家免费额度、限速、域名与稳定性对比，帮自托管服务挑一条合适的公网通道。'
image: ''
tags: ['内网穿透', '隧道', '自托管']
category: '技术'
draft: false
lang: ''
---

家里或者小服务器上跑了个服务，想在外面也能打开，第一反应多半是找内网穿透。问题是这类服务一搜一大把，免费的也不少，可真要长期用，坑往往藏在细节里：有的按流量计费，用着用着就截断；有的免费档只给一两条隧道，根本不够分；还有的注册就要刷脸，光这一步就劝退了。

所以我干脆把常见的几家拉到一起，挨个核对了一遍。这篇整理于 2026-10-26，一共做了 7 项核查：限制 / 价格 / 认证门槛 / 登录方式 / 备注 / 规格 / 其他限制条件。先说我的筛选标准，再给完整的对比表，最后是留下来的 4 家的实战教程——注册怎么做、令牌怎么拿、隧道怎么开，照着抄就能跑。

## 一、先定规矩：我的四条硬条件

筛之前得先有把尺子，不然比来比去没有结论。我定的四条是这样的，其中两条后来还放宽过，下面会讲到。

### ① 实名：没有强制实名就行

身份证号 / 邮箱 / 零注册均可，不强制支付宝·手机·人脸。也就是说，不用交身份证、用个邮箱能注册、甚至什么都不用注册，这三种我都算过关；但要是非得支付宝扫码加刷脸，那就直接出局。

### ② 流量：不限量，只限速

不按 GB 计费、不截断，仅带宽上限。限速我能接受，毕竟是免费的；但按流量算钱、或者给个几 GB 的硬配额超了就停，这种不适合长期挂着的服务。

### ③ 能让 AI 程序化创建

有 REST API / CLI，密钥可进环境变量。这一条有点个人偏好：我希望隧道能脚本化、能交给 AI 去开，而不是每次都得我自己去网页后台点半天。

### ④ 数量：隧道 ≥4

免费档至少能跑 4 条以上（已放宽）。原来我定的是 5 条，后来发现卡在 4 条的好服务不少，就放宽到了 4 条。

另外，访问形态上我不挑：域名 / 裸 IP:端口 均可，能用就行。

**结论先放这儿：按放宽后的口径，有 4 家同时满足 ①②③④ —— 21tunnel、Cloudflare Tunnel、bore.pub、ChmlFrp（其中 ChmlFrp 实名方式待你最终确认）。**

口径一共放宽了三处，都是反复掂量过的：①「仅身份证实名」放宽为**无强制实名**（身份证号 / 邮箱 / 零注册都算满足）；④「≥5 条」放宽为**≥4 条**；IP:端口 与域名两种形态都接受。

这里多解释一句，免得有人觉得我在给某些家放水：21tunnel / Cloudflare / bore.pub 是「什么都不用」的零/轻认证，比「用身份证号」更宽松，因此同样满足①；ChmlFrp 仅差在实名制方式是否仅身份证号待确认。

## 二、17 家放一起看：结论速览

下面这张表是全部 17 家的对比，点表头可排序，搜索框可过滤。认证门槛分三档：无实名 / 仅邮箱、需实名（方式待确认）、支付宝 / 人脸；判定也分三档：达标 / 候选（非排除项）、排除。一眼扫过去，谁行谁不行基本就清楚了。

全部认证门槛
无实名 / 仅邮箱
需实名（方式待确认）
支付宝 / 人脸

全部判定
达标 / 候选（非排除项）
排除

共 17 / 17 家

| 服务 | ① 实名 | ② 不限量只限速 | ③ AI 可编程 | ④ ≥5 隧道 | 二级/三级域名 | IP:端口 | 判定 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 21tunnel | 仅邮箱+OTP（无卡/无证件） | 无限带宽 fair-use | 最强 master-key  delegation | 无限(2026-09起) | 保留子域名 | TCP 可指定公网端口 | 全中 |
| ChmlFrp | 须实名（方式未公开） | 不限流量，限8Mbps | REST API v2 | 4 条 | 免费三级域名 | 节点IP+固定remote_port | 全中 |
| Cloudflare Tunnel | 无实名、无卡，邮箱即可 | 免费不限流量 | cloudflared/API/Terraform | 1000 条/账户 | 任意二/三级域名(需自有域名) | 支持TCP/SSH/RDP，需装cloudflared | 全中 |
| cpolar | TOS称须实名(方式未写) | 不限流量，限1Mbps | 无官方API(第三方逆向) | 4条/进程，仅1在线进程 | 随机二级域名 | 随机TCP端口 | 候选 |
| ngrok | 邮箱注册 | 不限(付费)，免费1GB | Agent/CLI，非REST | 3 个端点 | 随机dev域名 | 随机 | 候选 |
| zrok | 邮箱（Auth0） | 5 GB/日硬配额 | 纯CLI token | 50 个 | 随机share域名 | 有限 | 排除 |
| OpenFrp | Natayark 实人验证(可能身份证) | 不限，限12Mbps | 有REST API | 约 2 条(存疑) | 二级域名 | ✅ | 候选 |
| 神卓互联 | 系统自动核验(疑似身份证二要素) | 不限流量，限1Mbps | 无API/CLI | 2 条 | 二级域名 | ✅ | 候选 |
| 花生壳 | 身份证拍照 + 本人刷脸 | 体验版限1G/月 | 无 | 体验版 2 条 | 二级域名 | ✅ | 排除 |
| LocalXpose | 邮箱注册(无实名) | 免费无时限(Pro无限带宽) | CLI，无明确agent API | 免费 2 条 | 自定义子域(Pro) | TCP/UDP(Pro) | 候选 |
| bore.pub | 零注册 | 未公布(公益实例) | bore local 8000 --to bore.pub | 无上限(先到先得) | 无域名 | 裸 bore.pub:随机端口 | 全中 |
| tunnelto.dev | 邮箱注册 | 未公布 | /AGENTS.md + skill | 免费未明；付费$4/月 5条 | .tunnelto.dev | 随机 | 候选 |
| MS dev tunnels | 微软/GitHub 账号 | 未公布(dev用途) | devtunnel CLI 设备码 | 约 10 条(额度未公开) | 持久URL | 多端口 | 候选 |
| SakuraFrp 樱花 | 支付宝扫码 + 刷脸(强制) | 不限，限10MiBps | 有API但实名不过 | 免费 2 条 | 二级域名 | ✅ | 排除 |
| NATAPP | TCP/UDP需手机；Web需人脸/支付宝 | 免费2G/月 | Agent skill(仍需人工买) | 免费随机域/端口 | 二级域名 | 随机TCP | 排除 |
| playit.gg | 邮箱(13岁以上) | ✅ | ToS禁止C2/远程控制/自动化 | — | 随机 | ✅ | 排除 |
| Tailscale Funnel | 邮箱 | ✅ | CLI | 仅 443/8443/10000 = ≤3 | 魔法DNS | 受限端口 | 排除 |

## 三、三个纠结过的问题，最后都定了

筛的过程中有三个问题最容易吵起来，我把它们单独拎出来说清楚，免得看表的时候一头雾水。

#### Q1 · 「① 必须身份证实名」是硬条件吗？

**已定：不是。**放宽为「无强制实名」，身份证号 / 邮箱 / 零注册都算满足。于是 21tunnel（仅邮箱+OTP）、Cloudflare（仅邮箱）、bore.pub（零注册）全部满足①，与 ChmlFrp 一起进入候选。

说白了，我要的是「别拦我」，不是「非得查我身份证」。门槛越低越算过关，这才符合这一条的本意。

#### Q2 · 「④ ≥5 条」可放宽到 4 条吗？

**已定：可以。**于是 **ChmlFrp**（免费 4 条）也全中四项。四家全中名单：21tunnel、Cloudflare Tunnel、bore.pub、ChmlFrp。

4 条对大多数自托管场景其实够用了，为了多出来的那一条把一家整体不错的服务排除掉，不划算。

#### Q3 · 要「裸 IP:端口」还是「域名」为主？

**已定：都可以。**本页不强制单一形态——裸端口用 21tunnel `tcp://host:port` 或 bore.pub；域名用 Cloudflare；ChmlFrp 给节点 IP+固定 remote_port 或三级域名。

临时调试的时候裸端口最直接，要长期挂服务、给别人访问，域名又更体面。两种需求都真实存在，没必要二选一。

#### 最省事兜底

bore.pub：`bore local 8899 --to bore.pub` 立刻拿到 `bore.pub:随机端口`，零注册零实名、无流量限制，代价是随机端口、无域名、公益实例不稳定。

如果这篇文章你只记一件事，记这个就行：什么都不想折腾的时候，一行命令先把通道打通再说。

## 四、四家达标服务 · 实战教程（注册 + AI 自动开隧道）

好，前面都是筛选，下面才是正菜。以下四家已确认同时满足 ①②③④（ChmlFrp 实名方式待你最终确认，确认前建议优先 21tunnel / Cloudflare / bore.pub）。

四家的教程结构都一样：每段都可一键复制，先人工做「注册 / 拿令牌」这一步（令牌只你持有），之后把能力密钥 / CLI 交给 AI，AI 即可程序化开隧道，且你随时可吊销。这样分工的好处是，AI 能干活，但权限始终攥在你手里。

### 21tunnel（邮箱+OTP，无限隧道）

① 仅邮箱+6位邮件OTP（无卡/无证件） ② 免费不限带宽 fair-use ③ `MYTUNNEL_API_KEY` 能力密钥 ④ 无限隧道

这是我个人最看好的一家：认证最轻，隧道数量又不设限，还专门做了给 AI 用的密钥体系。

#### 1. 注册

打开 [21tunnel.com](https://www.21tunnel.com/) → 用邮箱注册 → 收 6 位邮件 OTP 完成登录，无需手机 / 身份证 / 卡 / 人脸。

#### 2. 给 AI 派发「能力密钥」（带预算上限）

这家的密钥设计值得多说一句：主密钥 `mtk_master_` 只能发 / 吊销子密钥、不能开隧道。给 AI 一个带预算上限的子密钥，AI 改不了自己的上限，你随时可吊销。等于给 AI 发了一张限额的副卡，跑偏了随时停掉。

```
# 1) 登录拿 JWT（仅人工做一次；也可用 Google/GitHub OAuth）
export API="https://login.21tunnel.com/api"
read -s -p "密码: " PW; echo
JWT=$(curl -s -X POST "$API/auth/login" \
  -H 'content-type: application/json' \
  -d "{\"email\":\"you@example.com\",\"password\":\"$PW\"}" | jq -r .token)

# 2) 派发能力子密钥（带预算上限，AI 改不了自己的上限）
export MYTUNNEL_API_KEY=$(curl -s -X POST "$API/tokens" \
  -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d '{"name":"ai-agent","ttlHours":720,"bandwidthLimitMbps":50,
       "tunnelQuota":20,"monthlyBudgetUsdCents":500}' | jq -r .key)
echo "$MYTUNNEL_API_KEY"   # 形如 mtk_xxx_能力令牌，仅显示一次，妥善保存
```

#### 3. AI 自动开隧道（mytunnel 自动读取环境变量）

密钥进了环境变量之后，开隧道就是两条命令的事，TCP 和 HTTP 各一条：

```
# 安装客户端：见 21tunnel 文档（mytunnel CLI）
# TCP 隧道 → 拿到裸端口 tcp://<host>:<port>
mytunnel tcp 8080
# HTTP 隧道 → 拿到保留子域名 https://<sub>.21tunnel.dev
mytunnel http 3000
```

坑：免费档无隧道级密码 / Google 边缘鉴权（需 Pro）；单区域 US-East，非美延迟偏高；MVP 阶段；浏览器访问有一次插页。需要更高可靠时升级 Pro（$10/月）。

### ChmlFrp（国产 frp，免费 4 条 / 8Mbps）

① 须实名（方式待确认）**② 不限流量、限 8Mbps ③ REST API v2 ④ 免费 4 条**

国产 frp 生态里比较能打的一家，节点在国内，延迟上有天然优势。它唯一的悬念就是实名方式，所以我把它排在后面讲。

#### 1. 注册

打开 [chmlfrp.net](https://www.chmlfrp.net/) 注册并登录，文档称需实名，具体方式未公开（确认是否仅身份证号）。登录后在后台拿 `usertoken` 用于 API。

#### 2. AI 用 usertoken 创建隧道（TCP 可指定 remote_port）

流程是先登录换 token，再建隧道，最后拉 frpc 配置启动，三步走完隧道就通了：

```
# 1) 登录拿 token（人工做一次；字段以官方文档为准）
TOKEN=$(curl -s -X POST https://cf-v2.uapis.cn/login \
  -H 'content-type: application/json' \
  -d '{"username":"你的账号","password":"你的密码"}' | jq -r .token)

# 2) 创建隧道：返回 data.name / data.node / data.type / data.dorp(远程端口)
curl -s -X POST https://cf-v2.uapis.cn/create_tunnel \
  -H 'content-type: application/json' \
  -d "{\"token\":\"$TOKEN\",\"tunnelname\":\"my-ssh\",
       \"node\":\"<节点名，去官网节点列表复制，如 cn-cd-01>\",
       \"porttype\":\"tcp\",\"localip\":\"127.0.0.1\",
       \"localport\":22,\"remoteport\":50022,
       \"encryption\":true,\"compression\":true,\"extraparams\":\"\"}"

# 3) 拉取 frpc 配置并启动
curl -s "https://cf-v2.uapis.cn/tunnel_config?token=$TOKEN&tunnel=my-ssh" -o frpc.toml
frpc -c frpc.toml
```

坑：免费仅 4 条隧道、限速 8Mbps；每日签到换会员；免费三级域名 1 条；公益实例稳定性一般。实名方式确认前，建议先用 21tunnel / Cloudflare / bore.pub。

### Cloudflare Tunnel（邮箱注册，1000 隧道）

① 邮箱即注册（无卡/无证件） ② 免费不限流量 ③ cloudflared / API / Terraform ④ 1000 条/账户

大厂出品，胜在稳和量大管饱。如果你本来就有域名放在 Cloudflare，这家基本是闭眼选。

#### 1. 注册

打开 [cloudflare.com](https://www.cloudflare.com/) 用邮箱注册（或 Google/Apple/GitHub 登录），无需实名、无需卡。无需自有域名也能用 Quick Tunnel。

#### 2. 免域名临时隧道（Quick Tunnel，一行）

只是临时给人看一眼的话，这一行就够了，不用注册隧道、不用配域名：

```
cloudflared tunnel --url http://localhost:3000
# 输出随机主机名 https://<随机>.trycloudflare.com
```

#### 3. 命名隧道 + 自有域名（AI 可全自动）

要长期用就走命名隧道，授权只做一次，剩下的创建、绑域名、拿令牌都能脚本化：

```
cloudflared tunnel login            # 浏览器授权一次，拿到 cert.pem
cloudflared tunnel create my-tun    # 生成隧道，返回隧道 ID
TOKEN=$(cloudflared tunnel token my-tun)   # 隧道令牌，可注入 CI/容器
cloudflared tunnel route dns my-tun app.example.com   # 需把域名 DNS 交给 CF
cloudflared tunnel run --token "$TOKEN"
```

坑：自定义域需把 DNS 交给 Cloudflare（或 CNAME 接入）；裸 TCP/UDP 需在客户端装 cloudflared；Quick Tunnel 主机名每次随机（适合临时）。完全程序化可用 Terraform `cloudflare_tunnel` + `cloudflared tunnel token`。

### bore.pub（零注册，最省事）

① 零注册零实名 ② 无限流量 ③ 一行命令 ④ 无上限（先到先得）

最后这家没什么好介绍的，因为它几乎什么都不需要——不注册、不拿令牌，装好就能用，是我心里的兜底选项。

#### 1. 安装

```
# 任选其一：
# go install github.com/ekzhang/bore/cmd/bore@latest
# 或下载单文件二进制：见 github.com/ekzhang/bore releases
# 或 Docker：docker run --rm -it essevangelista/bore ...
```

#### 2. 一行开隧道（AI 直接执行，无需密钥）

```
bore local 3000 --to bore.pub
# 输出：Forwarding tcp://bore.pub:<随机端口> -> localhost:3000

# 想固定端口（占用则失败，公共实例不推荐）
bore local 3000 --to bore.pub --port 50030
```

坑：无域名 / 无 HTTPS / 端口随机；公益实例无 SLA、不稳定。适合临时裸端口 / 内网调试。要域名或长期稳定请选 Cloudflare。

四家怎么选，我的建议很简单：临时用 bore.pub，长期挂域名用 Cloudflare，想让 AI 自动开隧道用 21tunnel，在意国内节点延迟再考虑 ChmlFrp。

## 五、这篇东西怎么部署 / 怎么当教程用

顺带交代一下这篇筛选本身的载体，方便你把它存下来反复查：本文件是**单文件 HTML**：无构建步骤、无外部依赖、无 JS 框架，双击即可打开，也可原样部署到任意静态托管。

- **本地预览：**`python3 -m http.server 8080` 然后浏览器开 `http://localhost:8080/免费隧道服务筛选.html`

- **静态托管：**把 `免费隧道服务筛选.html` 传到 GitHub Pages / Vercel / Netlify / 对象存储 / Nginx 根目录即可，文件名可改成 `index.html` 直接当站点首页。

- **Nginx 示例：**`server { listen 80; root /var/www/tunnel; location / { try_files /index.html /index.html; } }`

- **分享给 AI：**直接把本文件或其中某段代码发给 AI，可照「实战教程」里的脚本让它自动开隧道。

## 六、详细分服务档案

最后是每家的完整档案，包括被排除的那些。想知道某一家到底卡在哪一条、价格和规格具体是多少，往下翻着查就行；正文里没展开的细节都在这里。

### 21tunnel

$0永久无限隧道6协议Shield WAF团队RBAC

限制免费档无隧道级密码/Google边缘鉴权(需Pro)；单区域US-East，非美延迟高；MVP阶段；浏览器访问有一次插页价格$0 永久免费；Pro $10/月；Team $25/月认证门槛注册仅邮箱+6位邮件OTP。无需身份证/手机/卡/人脸登录方式邮箱+密码→OTP；Google/GitHub OAuth；可开TOTP备注/ai/页写 Hobby=3隧道/10Mbps，与 pricing 2026-09「无限」冲突，以 pricing 为准规格无限并发+带宽(不实按GB计费)；保留子域；6协议HTTP/TCP/UDP/gRPC/SSH/HTTP3；自定义域CNAME；365天请求检查其他限制主密钥 mtk_master_ 不能开隧道，只发/吊销子密钥(cascade revoke)；项目密钥默认24h最长90天

### ChmlFrp

¥0免费8Mbps4隧道frp生态国产

限制免费档8Mbps；隧道仅4条；每日签到换会员；免费域名1条；公益实例稳定性一般价格¥0(8Mbps/4隧道/1域/不限流量)；普通¥8/月(16Mbps/8隧道)；高级¥12；超级¥18认证门槛官网/文档称须实名，具体方式未公开（需确认是否仅身份证号）登录方式用户名或邮箱+密码；登录后拿 usertoken 用于API备注国产(南充轻爪网络,蜀ICP备2025175860号-1)；数据存阿里云RDS上海；TLS加密规格不限流量；4隧道；1免费三级域名(可自定义)；节点IP+固定remoteport；TCP/UDP/HTTP/HTTPS其他限制有完整REST API v2：POST /login、POST /create_tunnel(tcp/udp可填remoteport)、GET /tunnel；AI可程序化创建✅

### Cloudflare Tunnel

$01000隧道全球anycastWAF/DDoSZeroTrust

限制自定义域需放Cloudflare DNS或走CNAME；裸TCP/UDP需客户端装cloudflared；Quick Tunnel主机名每次变价格$0 免费不限流量；Zero Trust付费另计；Tunnels for Platforms $4.50/隧道/月认证门槛无实名无卡，邮箱注册 Cloudflare 账户登录方式Cloudflare账户(邮箱/Google/Apple/GitHub)；cloudflared login 拿令牌备注2026-10-16 changelog：每账户默认1000条隧道(原1000路由上限上调)规格1000隧道/账户；免费不限流量；HTTP/HTTPS/TCP/SSH/gRPC/RDP；任意自有域名；全球anycast其他限制AI可完全程序化：cloudflared tunnel create + token，Terraform/REST全自动；Quick Tunnel无需域名

### cpolar

¥01Mbps随机域/端口阿里云BGP

限制免费档仅1个在线cpolar进程(4条不能同时全在线)；随机URL+随机TCP；不定时强制更换价格¥0(1Mbps/随机域/随机TCP/4隧道/1进程)；Base¥99/年；Pro¥149；Business¥204认证门槛TOS称必须实名，方式未写明(第三方多称免实名)登录方式邮箱注册+邮箱/密码登录备注国内阿里云BGP多线；21天退款保证规格免费1Mbps；4隧道/进程；HTTP/TCP；随机域名/端口其他限制无官方API，AI难以稳定程序化创建(排除③)

### ngrok

$03端点老牌可靠随机域

限制免费档Up to 3 online endpoints、1GB数据、20k请求、HTTP/S有插页页；超$5额度即停价格$0(3端点/$5一次性额度)；Hobbyist$10/月；Pay-as-you-go$20/月(无限)认证门槛邮箱注册，无卡(免费档)登录方式邮箱/Google/GitHub备注老牌，可靠性高；端点少规格3端点(免费)；agent/CLI；随机dev域名；TCP/HTTP其他限制有agent API但非完整REST创建；免费仅3端点(不达标④)

排除

### zrok

$05GB日配额开源OpenZiti

限制免费档5GB/日硬配额，超限停服；公共share首访有反钓鱼插页(加卡移除)；开源可自托管无限价格$0/月(5GB日/25环境/50share/50私有前端)；商业定制议价认证门槛邮箱(Auth0)登录方式邮箱+账户token启用环境备注基于OpenZiti零信任；支持HTTP/TCP/UDP/VPN规格50 share backends；25 environments；公共/私有share其他限制5GB/日配额违反「不限量只限速」，出局(②不满足)

### OpenFrp

¥012MbpsREST API开源启动器

限制免费12Mbps；隧道数口径不一(约2条)；节点不支持IPv6；不推荐Minecraft(PPS打满)价格¥0免费(12Mbps/约2隧道)；增值按需认证门槛Natayark ID实人验证(是否仅身份证未明确；港台/外籍有真人通道)登录方式邮箱/用户名+密码；实人后拿token备注开源启动器(登记号2024SR0589290)；数据存阿里云RDS规格12Mbps；TCP/UDP/HTTP；REST API；二级域名其他限制有REST API(AI可编程✅)，但隧道数约2条(④不满足)

### 神卓互联

体验¥02映射1MbpsOray贝锐

限制体验/免费仅2条映射；带宽1Mbps；无API/CLI只能面板；并发5价格体验¥0(2映射/1Mbps/限1G月)；标准¥1299/年(3)；优选¥1899(4)；豪华¥2699(6)；臻享¥3699(8)认证门槛控制台填实名信息，「系统自动核验」——疑似身份证二要素(无明确人脸/支付宝)登录方式贝锐护照(邮箱/手机)+密码备注老牌(Oray贝锐)，企业BGP高防；体验版流量限1G月规格2映射(体验)；TCP/HTTP/HTTPS；二级域名；DDNS解析(体验60分钟/2域/无IPv6)其他限制实名门槛最像要求①，但2条+无API(③④不满足)

排除

### 花生壳

体验¥0人脸2映射Oray

限制体验版2映射/1Mbps/限1G月/并发5/等待重连60s；身份证拍照+本人刷脸价格体验版¥0；标准版¥1299/年起认证门槛身份证拍照 + 人脸(实人核验)登录方式贝锐护照+密码+实人备注详见神卓互联3.8规格体验版2映射；TCP/HTTP/HTTPS(HTTP/HTTPS为受限态)其他限制人脸→违反①；2条→违反④。排除

### LocalXpose

$02隧道无插页Freeport

限制免费档2 active tunnels；无时限无插页；Pro $8/月才10隧道+无限带宽+TCP/UDP/TLS+自定义域价格$0(2隧道)；Pro$8/月；企业议价认证门槛邮箱注册，无实名登录方式邮箱/Google/GitHub备注Freeport Cloud出品规格免费2 HTTP/HTTPS隧道；SSL/TLS；唯一子域；Pro含TCP/UDP/自定义域/通配符其他限制免费仅2条(④不满足)；有CLI但无明确agent API(③弱)

### bore.pub

$0零注册Rust可自托管

限制公共实例公益项目，无SLA/无域名/无HTTPS/端口随机；--secret可自托管并鉴权价格$0 永久免费，零注册认证门槛零注册零实名登录方式无需登录备注Rust写就约400行MIT；可bore server自托管规格TCP转发；bore.pub:<随机端口>；可指定--port(占用则失败)其他限制无域名无HTTPS；适合临时裸端口；AI一行命令即可(③✅④✅无上限)

### tunnelto.dev

$0随机子域开源AI友好

限制免费档隧道数未明确；付费$4/月才20自定义子域+5 active tunnels；开源核心可自托管价格$0免费(随机子域)；$4/月/用户(5隧道/20子域)认证门槛邮箱注册登录方式邮箱+API Key备注有/AGENTS.md、/llms.txt、npx skills add tunneltodev/tunnelto规格.tunnelto.dev；HTTP(S)；自定义子域其他限制免费隧道数不明，付费才5条(④不满足免费档)；AI友好

### MS dev tunnels

$0公开预览多端口Azure

限制公开预览无SLA非生产；默认仅创建者本人可访问价格$0 免费(Azure开发者预览)认证门槛微软/Microsoft Entra ID/GitHub账户登录方式devtunnel CLI 设备码登录备注多端口单隧道；全球区域就近规格单隧道多端口；HTTP/HTTPS等；持久URL其他限制额度未公开；可作AI备选(约10条)

排除

### SakuraFrp 樱花

排除支付宝刷脸2隧道

限制(证据)实名FAQ原文：「使用支付宝APP扫描弹出的二维码……此步骤需要刷脸，但无需支付额外费用」；无支付宝需退款价格免费10MiBps/2隧道/5GiB月认证门槛支付宝扫码+刷脸双重违规登录方式支付宝+刷脸备注有API但实名不过规格2隧道；TCP/UDP/HTTP其他限制支付宝+刷脸 → 违反①。排除

排除

### NATAPP

排除人脸支付宝随机域

限制(证据)FAQ原文：「TCP/UDP隧道：仅需手机号实名」；「Web(HTTP)隧道：需进行人脸识别验证(支持支付宝扫码)」价格免费1Mbps/2G月/随机域端口认证门槛人脸+支付宝违规登录方式手机号/人脸/支付宝备注有Agent skill但仍需人工买隧道规格HTTP/TCP；随机域/端口其他限制人脸 → 违反①。排除

排除

### playit.gg

排除ToS违规游戏隧道

限制(证据)ToS §3.3 禁止「operating services that remotely control/manage/automate multiple devices or agents」「hidden/encrypted/obfuscated tunnels」价格免费(邮箱)认证门槛邮箱(13岁以上)登录方式邮箱备注AI agent开隧道正是它要封的C2/远程控制类行为规格随机域；TCP/UDP其他限制ToS违规。排除

排除

### Tailscale Funnel

排除≤3条受限端口VPN

限制只能监听443/8443/10000三个端口，实质≤3条；需Tailscale账户与客户端价格免费(邮箱)认证门槛邮箱登录方式Tailscale账户备注零信任mesh VPN的funnel功能规格3端口；魔法DNS其他限制≤3条 → 违反④。排除

**参考来源（核实日期 2026-10-26）：**

[21tunnel Pricing](https://www.21tunnel.com/pricing/)
[ChmlFrp](https://www.chmlfrp.net/)
[ChmlFrp API](https://docs.chmlfrp.net/API/v2/Tunnel_operations/create_tunnel.html)
[cpolar](https://www.cpolar.com/pricing)
[Cloudflare Changelog](https://developers.cloudflare.com/tunnel/platform/changelog/)
[zrok](https://zrok.io/pricing/)
[OpenFrp](https://docs.openfrp.net/problems/)
[SakuraFrp FAQ](https://doc.natfrp.com/faq/realname.html)
[NATAPP FAQ](https://natapp.cn/article/faq)
[花生壳](https://hsk.oray.com/price/)
[LocalXpose](https://localxpose.io/pricing)
[bore](https://github.com/ekzhang/bore)
[tunnelto.dev](https://www.tunnelto.dev/)
[MS dev tunnels](https://learn.microsoft.com/en-us/azure/developer/dev-tunnels/overview)
[playit.gg ToS](https://playit.gg/terms/)
[ngrok](https://ngrok.com/pricing)
