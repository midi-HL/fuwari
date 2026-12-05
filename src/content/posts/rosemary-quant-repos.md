---
title: 一个作者、三个量化仓库：支撑阻力、强化学习、LLM 交易决策
published: 2026-11-05T12:00:00
description: '同一作者的三个开源量化项目分析：支撑阻力位识别、强化学习因子挖掘、LLM 辅助价格行为交易决策，互相独立又能串成流水线。'
image: ''
tags: ['量化交易', 'GitHub', '开源项目']
category: '技术'
draft: false
lang: ''
---

> 来源：QQ 564020069 / 群 922829084 推广，账号 `rosemarycox5334-debug` 下三个 GitHub 仓库。
> 分析日期：2026-11-04

## 0. 一句话结论

三个仓库都是**完整开源代码项目**，**没有打包好的可执行程序 / Release**，需要自己用 Python 自托管运行。它们**互相独立**（代码不互相 import），但**数据格式可互通**，可以组合成一条流水线使用。

---

## 1. 三仓库概览

| 仓库 | Stars / Forks | License | 定位 | 是否有 Release/EXE |
|------|--------------|---------|------|-------------------|
| `Detect_support_and_resistance_levels` | ≈200★ / 65 fork | GPL-3.0 | 本地 Flask+Plotly Web 应用，从 K 线 parquet 文件自动识别支撑/阻力位 | 无，纯源码 |
| `AlphaMaster` | ≈703★ / 251 fork | AGPL-3.0 | 强化学习（RL）量化因子挖掘 + 回测 + 实盘分析 | 无，纯源码（含实盘相关脚本） |
| `PA_Agent` | ≈2.3k★ / 875 fork | AGPL-3.0 | LLM 辅助的 Price Action 价格行为决策工具（需外接 AI API） | 无，纯源码 + 详细文档 |

### 1.1 Detect_support_and_resistance_levels
- 本地 Web 应用（Flask + Plotly）。
- 输入：K 线 **parquet** 文件。
- 功能：自动检测支撑位 / 阻力位，可视化展示。
- 完整源码齐全，无 exe。

### 1.2 AlphaMaster
- 基于强化学习的量化因子挖掘框架。
- 功能：因子挖掘 → 回测 → 实盘分析。
- 包含 live-trade 相关脚本（实盘交易方向）。
- 完整源码齐全，无 release。

### 1.3 PA_Agent
- LLM 辅助的 Price Action 决策工具。
- **需要外接 AI API**（DeepSeek / Claude / MiMo / PackyAPI 等）。
- 完整源码 + 详尽使用文档（`PA_Agent使用文档.md`、`config/README.md`）。
- 无 exe。

---

## 2. 是否互相共同使用

- **不是**互相依赖的关系。三个项目是同一作者（`rosemarycox5334-debug`）的**独立项目**，共用同一个 QQ 群（922829084），但代码上互不 import，可以单独跑。
- **可以组合**：数据格式能互通（都用 `{品种}_{周期}.parquet` / K 线数据）。
  - 典型流水线：AlphaMaster 挖因子 → Detect 看关键支撑/阻力位 → PA_Agent 做 AI 交易决策。
- 不是"必须一起用"，是"可以串起来用"。

---

## 3. 实时行情延迟（PA_Agent）

PA_Agent 实时刷新机制：默认 **1 秒（1000ms）** 拉一次最新 K 线快照。实际延迟取决于数据源：

| 数据源 | 类型 | 延迟量级 | 说明 |
|--------|------|---------|------|
| **MT5**（Windows 本地） | 本地终端 | **毫秒级** | 最实时；刷新间隔可调至 500ms 下限 |
| **TradingView**（全平台） | WebSocket 流 | **秒级** | 频繁请求会触发限流，代码内置指数退避（0.5s 起，失败翻倍，上限 10s） |
| **yfinance / AkShare**（A股等） | HTTP 轮询 | **2.5~12 秒** | 刷新间隔强制下限 2.5s；快照缓存 TTL 8s；日线（1d）缓存 TTL 12s |

- 图表渲染 30Hz，但**数据刷新是 1Hz**，整体感知延迟 = 1 秒量级（MT5 最快，HTTP 源 2.5~12 秒）。
- **关键**：未收盘的当前 K 线**不参与 AI 分析**，要等它收盘后才算。所以"分析实时性"受 K 线周期限制：
  - 1m 周期 → 至少等 1 分钟
  - 1h 周期 → 至少等 1 小时
  - 1d 周期 → 至少等 1 天

### 刷新策略源码要点（`pa_agent/data/refresh_policy.py`）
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

### 4.1 默认配置（`config/settings.json`）

配置分四组：`provider`、`general`、`prompt`、`validation`。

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

### 4.2 每秒输出（token/s）

**这不是项目配置项**，取决于你连的模型服务商：
- DeepSeek 官方 API：一般几十 ~ 上百 token/s。
- 第三方网关（PackyAPI 等）：看网关实际吞吐。
- 项目本身**不限制输出速率**，只设了 `context_window` 与推理深度。

要"每秒输出多少 token"，得看你实际接的 API 提供方，不是项目能决定的。

### 4.3 环境要求（PA_Agent）
| 项目 | 要求 |
|------|------|
| 操作系统 | **Windows 10/11**（MT5 数据源需要；TradingView 源可跨平台） |
| Python | 3.11+ |
| MT5 终端 | 需运行并登录（用于获取实时行情） |
| 网络 | 需访问 AI API 服务（DeepSeek / PackyAPI 等） |

---

## 5. 汇总

1. **三个都是完整开源代码仓库**，无打包 exe，需自托管（Python）。
2. **互相独立**，但数据格式互通，可组合成流水线（AlphaMaster → Detect → PA_Agent）。
3. **实时行情延迟**：默认 1s 刷新；MT5 最快（毫秒级），TradingView 秒级，HTTP 源 2.5~12s。未收盘 K 线不参与分析。
4. **模型输出速度**：非项目配置，取决于 API 服务商；项目默认模型 `deepseek-flash`，思考模式开（可关以 3–5 倍提速），推理深度 high，上下文窗口 200 万 token。
