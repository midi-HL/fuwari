---
title: 一个作者的三个量化仓库：支撑阻力、强化学习和 LLM 交易决策
published: 2026-11-05T12:00:00
description: '同一作者的三个开源量化项目分析：支撑阻力位识别、强化学习因子挖掘、LLM 辅助价格行为交易决策，互相独立又能串成流水线。'
image: ''
tags: ['量化交易', 'GitHub', '开源项目']
category: '技术'
draft: false
lang: ''
---

前段时间看到有人在群里推广同一个作者的三个量化仓库，名字和方向都不太一样：一个看支撑和阻力，一个用强化学习挖因子，还有一个干脆接上 LLM 做交易决策。乍一看像是配套的一整套东西，仔细看完代码和文档之后，我发现关系比想象中松散一些，但也正因为松散，反而更容易按需取舍。这篇就把我查到的东西整理出来：它们各自是做什么的、能不能拼在一起用，以及 star 最多的 PA_Agent 在实时行情和模型配置上到底是怎么回事。

> 来源：QQ 564020069 / 群 922829084 推广，账号 `rosemarycox5334-debug` 下三个 GitHub 仓库。
> 分析日期：2026-11-04

## 0. 先说结论

如果只想先知道值不值得往下看，结论其实很短：三个仓库都是**完整开源代码项目**，**没有打包好的可执行程序 / Release**，想用就得自己拿 Python 自托管运行。它们**互相独立**（代码不互相 import），谁也不依赖谁；不过**数据格式可互通**，所以真想组合的话，也能串成一条流水线来用。下面逐个说。

---

## 1. 三个仓库分别是什么

先放一张总表，三个项目的定位、热度和授权方式一目了然：

| 仓库 | Stars / Forks | License | 定位 | 是否有 Release/EXE |
|------|--------------|---------|------|-------------------|
| `Detect_support_and_resistance_levels` | ≈200★ / 65 fork | GPL-3.0 | 本地 Flask+Plotly Web 应用，从 K 线 parquet 文件自动识别支撑/阻力位 | 无，纯源码 |
| `AlphaMaster` | ≈703★ / 251 fork | AGPL-3.0 | 强化学习（RL）量化因子挖掘 + 回测 + 实盘分析 | 无，纯源码（含实盘相关脚本） |
| `PA_Agent` | ≈2.3k★ / 875 fork | AGPL-3.0 | LLM 辅助的 Price Action 价格行为决策工具（需外接 AI API） | 无，纯源码 + 详细文档 |

### 1.1 Detect_support_and_resistance_levels

这是三者里最轻量的一个，本质上是一个跑在本地的 Web 应用（Flask + Plotly）。你给它 K 线 **parquet** 文件，它帮你自动检测支撑位 / 阻力位，再把结果可视化展示出来。源码是完整的，只是没有现成的 exe，想用就自己跑起来。

### 1.2 AlphaMaster

AlphaMaster 走的是强化学习路线，是一个量化因子挖掘框架，流程覆盖因子挖掘 → 回测 → 实盘分析，仓库里还包含 live-trade 相关脚本，也就是实盘交易方向的东西。和上面那个一样，源码完整，但没有 release 可以直接下载。

### 1.3 PA_Agent

PA_Agent 是三个里面 star 最多、文档也最齐的一个。它是一个 LLM 辅助的 Price Action 决策工具，换句话说，价格行为的判断要靠外接的 AI 来做，所以**需要外接 AI API**（DeepSeek / Claude / MiMo / PackyAPI 等）。除了完整源码，它还附了详尽的使用文档（`PA_Agent使用文档.md`、`config/README.md`）。同样地，没有 exe。这篇后半部分讲的实时延迟和模型配置，说的都是它。

---

## 2. 它们能一起用吗

这是我最开始最好奇的一点。答案是：能串，但不是必须。

它们**不是**互相依赖的关系。三个项目出自同一作者（`rosemarycox5334-debug`），也共用同一个 QQ 群（922829084），但代码上互不 import，每个都可以单独跑起来。

之所以说能串，是因为**数据格式能互通**（都用 `{品种}_{周期}.parquet` / K 线数据）。真要组合，一条典型的流水线大概是这样：AlphaMaster 挖因子 → Detect 看关键支撑/阻力位 → PA_Agent 做 AI 交易决策。所以我的理解是，不是"必须一起用"，而是"可以串起来用"——只对其中的某一环感兴趣的话，单独拿出来用也完全成立。

---

## 3. 实时行情延迟（PA_Agent）

PA_Agent 既然要做决策，大家多半会关心它的行情到底有多"实时"。它的实时刷新机制是默认 **1 秒（1000ms）** 拉一次最新 K 线快照，不过这只是刷新间隔，实际延迟还要看你接的是哪个数据源：

| 数据源 | 类型 | 延迟量级 | 说明 |
|--------|------|---------|------|
| **MT5**（Windows 本地） | 本地终端 | **毫秒级** | 最实时；刷新间隔可调至 500ms 下限 |
| **TradingView**（全平台） | WebSocket 流 | **秒级** | 频繁请求会触发限流，代码内置指数退避（0.5s 起，失败翻倍，上限 10s） |
| **yfinance / AkShare**（A股等） | HTTP 轮询 | **2.5~12 秒** | 刷新间隔强制下限 2.5s；快照缓存 TTL 8s；日线（1d）缓存 TTL 12s |

这里有个容易误会的地方：它的图表渲染是 30Hz，但**数据刷新是 1Hz**，所以整体感知延迟 = 1 秒量级（MT5 最快，HTTP 源 2.5~12 秒），画面动得快不等于数据来得快。

还有一个更**关键**的限制：未收盘的当前 K 线**不参与 AI 分析**，要等它收盘后才算。所以"分析实时性"实际上受 K 线周期限制：

  - 1m 周期 → 至少等 1 分钟
  - 1h 周期 → 至少等 1 小时
  - 1d 周期 → 至少等 1 天

也就是说，哪怕行情是毫秒级送到的，分析结论最快也要等当前这根 K 线走完。这一点在考虑用它做短线决策时，心里最好先有数。

### 刷新策略源码要点（`pa_agent/data/refresh_policy.py`）

上面那些数字不是我估的，是直接写在源码里的：

```python
HTTP_POLL_SOURCES = frozenset({"ashare", "akshare"})
HTTP_MIN_REFRESH_MS = 2500          # HTTP 源刷新下限 2.5s
HTTP_SNAPSHOT_CACHE_TTL_S = 8.0     # 快照缓存 8s
HTTP_SNAPSHOT_CACHE_TTL_1D_S = 12.0 # 日线缓存 12s
```
退避常量（`refresh_loop.py`）：
```python
_MAX_BACKOFF_S = 10.0    # 退避上限 10s
_BACKOFF_BASE_S = 0.5    # 初始退避 0.5s，每次失败翻倍
```

---

## 4. 模型配置与输出速度（PA_Agent）

再来看 PA_Agent 的模型这边。它的配置长什么样、默认用什么模型、输出速度由谁决定，是我翻文档时另外几个比较在意的问题。

### 4.1 默认配置（`config/settings.json`）

配置一共分四组：`provider`、`general`、`prompt`、`validation`。其中和日常使用关系最大的，是前两组。

**provider — AI 提供商**
| 字段 | 默认值 | 说明 |
|------|--------|------|
| `provider.model` | `"deepseek-flash"` | 模型名（须与网关支持的名称一致） |
| `provider.base_url` | `"https://api.deepseek.com"` | OpenAI 兼容 API 根地址。DeepSeek：`api.deepseek.com`；MiMo：`api.xiaomimimo.com/v1`（自动处理 `enable_thinking` / `reasoning_content` 回放） |
| `provider.api_key` | `""` | API Key（明文，内存临时使用，不持久化） |
| `provider.api_key_encrypted` | `""` | 加密后的 Key（GUI 保存时自动加密写入） |
| `provider.thinking` | `true` | 是否启用思考/推理类扩展参数。**关闭可 3–5 倍提速但分析质量下降** |
| `provider.reasoning_effort` | `"high"` | 推理深度：`low` / `medium` / `high` / `max` |
| `provider.context_window` | `2000000` | 上下文占用提示的窗口大小（tokens） |

**general — 通用设置（关键项）**
| 字段 | 默认值 | 说明 |
|------|--------|------|
| `general.last_data_source` | `"mt5"` | K 线数据源：`mt5` / `tradingview`（GUI 下拉）；`akshare` / `yfinance`（仅代码支持） |
| `general.last_symbol` | `"XAUUSDm"` | 默认品种（MT5 需含后缀如 `m`；TradingView 用标准名） |
| `general.last_timeframe` | `"15m"` | 周期：1m/5m/15m/1h/4h/1d |
| `general.analysis_bar_count` | `100` | 提交分析用的 K 线数量（2–5000） |
| `general.refresh_interval_ms` | `1000` | 图表自动刷新间隔（毫秒） |
| `general.decision_stance` | `"balanced"` | 阶段二交易倾向：conservative/balanced/aggressive/extreme_aggressive |

值得单独提一句的是表里那个思考开关：它默认是开着的，关掉之后能明显提速，代价是分析质量下降。速度和质量在这里就是一道二选一的题，没有两全的设置。

### 4.2 每秒输出（token/s）

很多人可能会想在项目配置里找"每秒输出多少 token"这个选项，但**这不是项目配置项**，它取决于你连的模型服务商：

- DeepSeek 官方 API：一般几十 ~ 上百 token/s。
- 第三方网关（PackyAPI 等）：看网关实际吞吐。
- 项目本身**不限制输出速率**，只设了 `context_window` 与推理深度。

所以想知道"每秒输出多少 token"，得看你实际接的 API 提供方，这不是项目能决定的，调项目里的设置也调不出这个数来。

### 4.3 环境要求（PA_Agent）

最后是跑起来之前的门槛，系统方面是有硬性要求的：

| 项目 | 要求 |
|------|------|
| 操作系统 | **Windows 10/11**（MT5 数据源需要；TradingView 源可跨平台） |
| Python | 3.11+ |
| MT5 终端 | 需运行并登录（用于获取实时行情） |
| 网络 | 需访问 AI API 服务（DeepSeek / PackyAPI 等） |

---

## 5. 写在最后

把前面几节收拢一下，我对这三个仓库的整体印象是这样的：

1. **三个都是完整开源代码仓库**，无打包 exe，需自托管（Python）。想开箱即用的话，它们都不符合预期。
2. **互相独立**，但数据格式互通，可组合成流水线（AlphaMaster → Detect → PA_Agent）。用一个还是串三个，取决于你自己的需求。
3. **实时行情延迟**：默认 1s 刷新；MT5 最快（毫秒级），TradingView 秒级，HTTP 源 2.5~12s。未收盘 K 线不参与分析，这一条对实际使用节奏的影响，可能比刷新间隔本身还大。
4. **模型输出速度**：非项目配置，取决于 API 服务商；项目默认模型 `deepseek-flash`，思考模式开（可关以 3–5 倍提速），推理深度 high，上下文窗口 200 万 token。

总的来说，这更像是三个可以自由拼拆的零件，而不是一个打包好的成品。对愿意自己折腾环境的人来说，这种形态反而灵活；只想下载下来点开就用的人，先了解清楚这一点，能省下不少找 Release 的时间。
