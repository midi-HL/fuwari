---
title: WorkBuddy 反代项目全景：八个仓库挨个看了一遍
published: 2026-11-08T12:00:00
description: '把腾讯 CodeBuddy / WorkBuddy 账号包装成 OpenAI 兼容 API 的非官方开源网关项目全景：八个仓库的维护状态、能力与风险逐个梳理。'
image: ''
tags: ['WorkBuddy', 'API', '开源项目']
category: '技术'
draft: false
lang: ''
---

最近在 GitHub 上扒了一圈 WorkBuddy 的反代项目，发现同名的、fork 来 fork 去的一大堆，到底哪个还活着、哪个已经跑路，光看仓库名根本分不清。干脆花点时间挨个查了一遍，整理成这篇，省得后面的人再踩一遍。

先交代一下口径。这篇写于 2026-11-08，数据来自 GitHub API（stars / pushed_at / releases）再加上各仓库自己的 README。这里说的 WorkBuddy，指腾讯的 CodeBuddy / workbuddy.ai（国际版）与 codebuddy.cn（国内版）账号体系。下面这八个仓库都是**非官方反代/网关**项目，干的事都差不多：把 WorkBuddy 账号包装成 OpenAI 兼容 API。

---

## 一、先放一张总览表

懒得看长文的，先看这张表就够了——谁在维护、谁停更了，一目了然。

| 仓库 | 星数 | 最近 push | 最近 Release | 状态 | 一句话定位 |
|---|---|---|---|---|---|
| [linguo2625469/workbuddy2api-panel](https://github.com/linguo2625469/workbuddy2api-panel) | 4.7k | 2026-10-21 | v1.13.0 (10-08) | ⚠️ **已停止维护** | CN 版网关 + Web 管理面板，最火分支 |
| [ardeyouxipianyi/workbuddy2api-hub](https://github.com/ardeyouxipianyi/workbuddy2api-hub) | 3.7k | 2026-11-08 | v2.0.1 (11-07) | 🟢 **活跃维护** | 国际+国内双区域多账号网关中枢，功能最全 |
| [misakano7545/workbuddy2api-panel](https://github.com/misakano7545/workbuddy2api-panel) | 979 | 2026-11-08 | v2026.11.8.1203 (11-08) | 🟢 **活跃维护** | linguo 分支的独立演进版，仍自用维护 |
| [HanawaBanana/workbuddy2api](https://github.com/HanawaBanana/workbuddy2api) | 144 | 2026-10-16 | 无 release | 🟡 低活跃 | 原 Sliverkiss 删库后的延续副本 |
| [ckldy/workbuddy2api](https://github.com/ckldy/workbuddy2api) | 27 | 2026-07-28 | 无 release | 🔴 停更 | 早期 CN 版网关（fork 自 Sliverkiss） |
| [Eason677/wb2api](https://github.com/Eason677/wb2api) | 7 | 2026-09-12 | 无 release | 🔴 停更 | CN 版网关（fork 自 ckldy） |
| [YiPort/workbuddy2api-hub](https://github.com/YiPort/workbuddy2api-hub) | 0 | 2026-10-16 | 无 release | 🟡 低活跃 | hub 的 fork，无独立演进 |
| [ddGuo/workbuddy-hub](https://github.com/ddGuo/workbuddy-hub) | 7 | 2026-10-29 | v0.1.18 (10-29) | 🟡 低活跃 | **桌面客户端工具**：多账号切号/聚合，非网关 |

---

## 二、挨个聊聊这八个仓库

### 1. linguo2625469/workbuddy2api-panel ⭐4.7k（已停更）

先说星数最高的这个。它做的就是把腾讯 CodeBuddy 账号变成 OpenAI 兼容 API 的多账号网关，还能自动完成任务中心的全部任务，外加一个 Web 管理面板。它是在 Sliverkiss/workbuddy2api 的基础上增强出来的分支，也是这一堆仓库里曾经最火的一个。

它能干的事不少：

- 🔑 OAuth 浏览器登录（login.sh 设备授权流程）
- 🔄 账号池轮转：三因子加权随机选号（积分占比×10 + 闲置补偿 + 成功率×3），Top-5 候选 + 防惊群
- 🛡️ 熔断与冷却：429 软冷却 600s 起指数退避、404 固定 60s、402 硬冷却至次日 04:00、连续失败熔断、在途租约限流
- 🧲 会话粘性：同一 conversation_id 尽量绑定同一账号，TTL 滚动续期，失败自动解绑，可镜像 Redis 防重启丢失
- ⏰ 定时任务：签到（09/21 点）+ 活跃上报（10 点）+ 猫猫旅行（09/21 点）+ token 保活（22 点），四类独立开关
- 📊 成长任务一键完成（17/18）
- ⚡ 流式 + 非流式：出站强制 stream:true；SSE 帧按规范白名单重建；非流式本地聚合
- 🧠 推理模型兼容：DeepSeek 思维链注入、reasoning_content 多轮回填、effort 档位自动降级
- 💬 系统提示词体系：网关自有提示词替换客户端 system（默认 custom）
- 🗑️ 指纹脱敏：出站请求体黑名单指纹字段清洗
- 📊 可观测：每请求一行表格日志（TTFB/token 速率/uid）；/healthz 带 service 身份标识
- 💾 状态持久化：池状态本地原子落盘 + Upstash Redis 异步镜像（可选）
- 🖥️ Web 管理面板：账号池可视化 / 积分任务 / 配置热更新

可惜的是，它已经停更了。最近一次 push 是 2026-10-21，最后一个 release 是 v1.13.0（2026-10-08）。就在 2026-10-21，作者**官方宣布停止维护**，给出的原因有三个：①上游已开始禁用反代（通道校验、账号限制收紧）②个人精力有限 ③非法转卖泛滥（批量小号/售卖额度/卡密分发）。仓库本身保持现状还能用，但作者也说了，风险自担。

至于它的出身：它 fork 自 Sliverkiss/workbuddy2api（原仓库已经删库，同步至删库前最后一次 ea8b1e5）。

---

### 2. ardeyouxipianyi/workbuddy2api-hub ⭐3.7k（活跃）

如果现在只让我推荐一个，那就是这个。它是一个 WorkBuddy 国际国内多账号反代网关，支持 Codex / Claude Code / DSH 与标准 OpenAI 客户端，把腾讯 www.workbuddy.ai（国际版）与 codebuddy.cn（国内版）封装成标准 OpenAI 兼容接口。

它的功能是这几个里面最全的：

- 🚀 开箱即用：绿色包自带精简 Python（Windows），双击脚本即启
- 🌐 双区域独立路由：国际版/国内版各自配置与调度，看板一键切换，状态落盘
- 📡 协议支持：默认支持 Chat Completions、Responses API（Codex）；Anthropic Messages（Claude Code/Anthropic SDK）经协议转换且缓存兼容性未验证，**默认禁用**，仅可显式启用
- 📦 模型目录对齐官方桌面端：剔除补全通道与专线变体，能力规格按桌面端宣告，上游新模型无需发版即进 /v1/models
- 🆔 设备指纹隔离（derive_id）：以账号 UID 稳定派生机器码与会话标识，同一账号不漂移、不同账号互不关联
- 🔑 账号接入：看板点链接走浏览器 OAuth；Windows 可从运行中桌面客户端导入（加密 token 就地解密）；macOS/Linux 手动粘贴解码密钥
- ⏰ 每日自动化：国内版签到/成长与积分任务/猫猫旅行；国际版每日活跃打卡（真跑完网页会话）；调度器按 09:00 & 21:00、22:00、01:00 排程
- 🛡️ 限额护栏：保留积分 · 每日 Token 限额
- 🧪 测试：224 个套件（167 Python + 57 JS），本机与 CI 全矩阵通过

维护状态也是最好的一个：我查的时候，它今天（2026-11-08）还在 push，最近的 release 是 v2.0.1（2026-11-07）。往前翻，v1.7.31（10-23）修了模型别名恢复、后台任务误改道、CN 专属误判、OpenCode 上下文声明、流式静默断连（SSE 心跳 15s）这些问题，紧接着 v2.0.0（11-06）、v2.0.1（11-07）就连着发了出来。说它是**当前最活跃、功能最全的维护中项目**，不夸张。

---

### 3. misakano7545/workbuddy2api-panel ⭐979（活跃）

这个是 linguo2625469/workbuddy2api-panel 的增强分支（fork），主要重构了可视化运维层。它对上游的同步止于上游停更前最后一次更新（ea8b1e5），之后就自己独立往下走了。

能力方面，它先把 linguo 分支的本事全继承了过来：

- 继承 linguo 分支全部能力：Web 面板、OAuth 登录、账号池轮转、熔断冷却、会话粘性、定时签到/活跃/旅行/保活、成长任务一键完成（17/18）、流式/非流式
- ➕ **联网检索**（新增，区别于 linguo 版）
- 🛠️ AutoBot CI（开发中）：每天定时 clone 一批同类实现做对比
- 维护方式：issue/PR 处置、代码审查、测试与修复由 Ekko Studio + AI 辅助完成

更新节奏相当猛：最近一次 push 就在今天（2026-11-08），最近的 release 是 v2026.11.8.1203（2026-11-08）。它的版本号是按日期命名的（v2026.11.x），更新非常频繁。

把它的来历捋一下就是：Sliverkiss/workbuddy2api（删库）→ linguo2625469/workbuddy2api-panel（停更）→ 本仓。属于非官方延续，自用增强分支。

---

### 4. HanawaBanana/workbuddy2api ⭐144（低活跃）

这个仓库的存在感，主要来自它的「身世」。原 Sliverkiss/workbuddy2api 已于 2026-09-24 从 GitHub 消失（删除或转私有），而本仓是它的完整历史延续副本（含上游最后公开提交 9a26ae7），按 MIT 继续维护，定位就是 WorkBuddy2API 延续仓库——账号池转 OpenAI 兼容 API。

它保留的能力有这些：

- 🔐 OAuth 登录（设备授权）
- 🔄 账号池轮转、熔断与冷却、会话粘性
- 💰 积分补充（credit.sh 一键查询全部账号剩余/总量/百分比）
- ⏰ 定时签到（09:00/21:00）
- 🏗️ Docker 部署，含 Windows 启停脚本（start/stop/status-workbuddy2api.cmd）

不过别指望它有什么新东西：最近一次 push 停在 2026-10-16，也没有 release，活跃度很低，基本就是原版能力的延续，无重大新功能。

---

### 5. ckldy/workbuddy2api ⭐27（停更）

再往前追，就是这种早期 fork 了。它是 WorkBuddy CN（CodeBuddy / copilot.tencent.com）的 OpenAI 兼容反向代理，属于这一脉比较早的版本。

放到当时看，它该有的都有：

- 🔐 OAuth 登录（/v2/plugin/auth/state 设备授权流程），token 自动刷新
- 🔄 多账号轮转：按积分降序选号，自动冷却/禁用/恢复，防雪崩
- 🛠️ 工具调用：完整支持 OpenAI tools/tool_choice，流式 tool_calls 按 index 合并
- 📡 流式+非流式：上游 SSE 透传，非流式聚合 tool_calls + reasoning_content
- ⏰ 定时签到：每日 09:00/21:00 + 积分查询
- 📊 积分监控：credit.sh
- 🔑 登录工具：login.sh 交互式登录
- 🏗️ Docker 部署

但它早就停了：最近一次 push 是 2026-07-28，没有 release，**已停更**（2 commits 历史，早期版本）。

---

### 6. Eason677/wb2api ⭐7（停更）

这个是 fork 自 ckldy/workbuddy2api 的 CN 版网关，能力与 ckldy 基本一致（OAuth 登录、多账号轮转、工具调用、流式响应），简单过一遍就行。

- 与 ckldy 相同：OAuth 登录、账号池轮转、工具调用、流式/非流式、定时签到、积分监控
- 额外：signin.sh 活跃上报、猫猫旅行（较 ckldy 增强）

状态也一样不乐观：最近一次 push 是 2026-09-12，没有 release，**已停更**。

---

### 7. YiPort/workbuddy2api-hub ⭐0（低活跃）

这个就更没什么可说的了。它 fork 自 ardeyouxipianyi/workbuddy2api-hub，没有独立演进，能力同 hub 版。

换句话说，它有的东西就是 hub 的那一套：同 ardeyouxipianyi/workbuddy2api-hub（双区域路由、多协议、模型目录、设备指纹、每日自动化等）。

最近一次 push 是 2026-10-16，没有 release。就是个纯 fork，无独立维护，真要用直接去看原仓库就好。

---

### 8. ddGuo/workbuddy-hub ⭐7（低活跃，特殊定位）

最后一个有点特别，得先强调一句：它**不是网关**，是一个桌面客户端工具（Tauri + Rust + React）。它解决的问题也不一样——把散落在多个 WorkBuddy 账号里的任务收拢成一个列表，需要时一键切换客户端登录的账号，并接管每日签到。

它的能力都围绕「切号」这件事展开：

- 🔄 换号不断档：切号后任务不丢、上下文跟着走，接着原对话继续
- 📋 任务总览：跨账号聚合，状态筛选、标题/路径/账号搜索（按 / 聚焦），按账号或时间分组
- 💾 账号自动存档：客户端登录新账号，hub 就存一份到账号库
- 🆔 账号识别：脱敏手机号、签到天数与剩余积分
- 🗑️ 删除账号：只清本机存档，当前账号不可删
- 🔐 凭据导出/导入：PBKDF2-HMAC-SHA256 + AES-256-GCM 加密文件
- 🔀 一键切号：备份凭据与数据库 → 原子写入 → 归集 → 重启客户端，失败自动回滚
- 📦 任务归集：改写 sessions.user_id，原始归属单独存档，可回滚
- 🚦 限流检测：从会话正文读 429 原文，识别范围与重置时间
- 📄 任务详情：点卡片看完整对话，工具调用可展开
- ⏰ 每日签到：多账号自动签，连签天数、失败原因可见

它的最近一次 push 是 2026-10-29，最近的 release 是 v0.1.18（2026-10-29）。活跃度不算高，但胜在功能独特（桌面端切号工具，非 API 网关），和前面那些网关不是一个赛道。

---

## 三、它们之间是怎么 fork 来 fork 去的

看完单个仓库，再把关系理一理就清楚多了。这八个仓库加上已经删库的原版，大致是这么一条演进线：

```
Sliverkiss/workbuddy2api（原版，已删库 2026-09-24）
 ├─→ ckldy/workbuddy2api（fork，停更 07-28）
 │    └─→ Eason677/wb2api（fork，停更 09-12）
 ├─→ HanawaBanana/workbuddy2api（延续副本，低活跃 10-16）
 └─→ linguo2625469/workbuddy2api-panel（增强+面板，停更 10-21）
      └─→ misakano7545/workbuddy2api-panel（独立演进，活跃 11-08）

ardeyouxipianyi/workbuddy2api-hub（独立分支，活跃 11-08）
 └─→ YiPort/workbuddy2api-hub（fork，低活跃 10-16）

ddGuo/workbuddy-hub（独立项目，桌面客户端工具，低活跃 10-29）
```

简单说，Sliverkiss 那条线基本是「原版删库、分支接力」的故事；真正跳出来自己做成另一套的，是 ardeyouxipianyi 的 hub；而 ddGuo 那个从一开始就不是网关，算是误入名单的邻居。

---

## 四、最后给个结论

八个看下来，我的判断是这样的：

1. **现在真正值得用的活跃网关只有一个**：`ardeyouxipianyi/workbuddy2api-hub`（3.7k⭐，今天还在更新，v2.0.1）。功能最全：双区域路由、多协议（Chat/Responses/Anthropic）、模型目录同步、设备指纹、每日自动化、限额护栏。

2. **退而求其次可以看这个**：`misakano7545/workbuddy2api-panel`（979⭐，今天还在更新）。继承 linguo 面板能力 + 联网检索，版本号按日期迭代，活跃度高。

3. **下面这几个就别抱期望了**：ckldy、Eason677（停更）、linguo（2026-10-21 官方停更）、HanawaBanana（低活跃）、YiPort（纯 fork）。

4. **有个特殊的别搞混**：`ddGuo/workbuddy-hub` 不是 API 网关，是桌面客户端切号/聚合工具，解决的是「多账号任务分散」问题，与网关类互补。

5. **最后必须泼一盆冷水**：上游腾讯已开始收紧反代（通道校验、账号限制），多个项目因此停更。**所有反代项目都有账号风控/封禁风险**，使用需自担。linguo 停更声明明确提到「非法转卖泛滥」也是重要原因。

6. **时间线关键点**：
   - 2026-07-28：ckldy 最后更新（最早停更）
   - 2026-09-12：Eason677 最后更新；linguo 创建
   - 2026-09-24：Sliverkiss 原版删库；HanawaBanana 延续副本创建
   - 2026-10-08：linguo 最后 release v1.13.0
   - 2026-10-16：HanawaBanana、YiPort 最后更新
   - 2026-10-21：linguo 宣布停止维护（最后 push）
   - 2026-10-29：ddGuo 最后更新 v0.1.18
   - 2026-11-07：ardeyouxipianyi 发布 v2.0.1（最新 release）
   - 2026-11-08：ardeyouxipianyi、misakano7545 今日仍有 push（最活跃）
