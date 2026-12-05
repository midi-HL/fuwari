---
title: GLM-5.3 上线与免费模型速报：SenseNova、ZCode、OpenRouter 免费档
published: 2026-11-06T12:00:00
description: 'GLM-5.3 在 SenseNova 上线、ZCode 每日赠送 GLM-5.3-Flash token 池、OpenRouter :free 免费模型列表，三条免费渠道速报。'
image: ''
tags: ['GLM', '免费模型', 'AI', 'OpenRouter']
category: '技术'
draft: false
lang: ''
---

> 来源：用户提供的三张截图（sensenova 公告 / zcode token 池 / Hermes 免费模型列表）
> + 网络核实（OpenRouter / ZCode / TTFF.NET 等）

## 1. SenseNova 上线 GLM-5.3（2026-11-04 生效）

- **商汤日日新（SenseNova）** 平台上线 **GLM-5.3** 模型，2026-11-04 生效。
- 相比上一代，**推理能力、指令遵循、长文本处理、输出稳定性** 均有优化，官方推荐开发者接入切换使用。
- 用户截图显示 token 池：`GLM-5.3 3000万`、`GLM-5.3-Flash 3亿`、`GLM-5.3-Flash 500万`，均带过期时间（2026/11/4 23:59:59 等）。
- ⚠️ 注意：**404.li/cfsolve 不是 sensenova 白嫖站**，那个链接实际是 GitHub 上的 **cfsolve**（Cloudflare Turnstile 求解器，Rust 写的，620★），跟 GLM-5.3 无关。用户最初发的链接有误导性，实际白嫖信息在截图里。

## 2. ZCode 每日赠送 GLM-5.3-Flash token

- **ZCode**（智谱 AI 的智能编程助手）有 **GLM-5.3-Flash** 免费 token 池。
- 用户语音所述「**每晚 0 点送 3 亿 token，限制 3 并发，半夜可用**」与截图吻合（`GLM-5.3-Flash 3亿`）。
- 历史活动：智谱曾推「GLM-5.3-Flash 夜间免费」（9/3-9/20 每天 23:00-次日 9:00 额度全免）；另有「1024 大礼包 GLM-5.3-Flash 3 亿」等。
- 结论：ZCode 的免费 token 是**限时/限活动**性质，每日 0 点重置，适合夜间低峰使用；3 并发限制意味着不适合高并发任务。

## 3. Hermes 免费模型（实为 OpenRouter 免费模型列表）

- 用户截图标题「Hermes 官方免费模型」实际是 **OpenRouter 上的一批 `:free` 模型**，全部 -100%：
  - `stealth/crouton-alpha`（**匿名 stealth 模型**，1M 上下文，$0/$0，多模态输入文本/图/音/视频/文件，输出纯文本，内置推理可调 effort，主打子代理高频小任务，输出速度 ~114-129 tok/s，初始延迟 ~1.5-1.8s）
  - `upstage/solar-mini4:free`
  - `poolside/laguna-xs-2.1:free`
  - `poolside/laguna-s-2.1:free`
  - `stepfun/step-3.7-flash:free`
- **crouton-alpha 关键点**：匿名提供方（stealth preview），免费是**临时测试期**，一旦官方认领/命名模型就会转成付费档。适合做子代理/小任务，不适合当主力对话模型。
- 相关帖子：TTFF.NET 2026-11-04「Hermes 官方现已提供免费模型，其中包含 stealth/crouton-alpha」。

## 快速备注

- **GLM-5.3** 本体在智谱/OpenRouter（`z-ai/glm-5.3`）也有，可作主力模型。
- 三个来源都是「限时/限量」白嫖，不是永久免费；要长期稳定还是得自部署或付费。
- 建议：多备几个免费 key 轮询，防跑路/限流。
