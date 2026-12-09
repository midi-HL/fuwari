---
title: GLM-5.3 上线了：三条免费渠道速报（SenseNova、ZCode、OpenRouter）
published: 2026-11-06T12:00:00
description: 'GLM-5.3 在 SenseNova 上线、ZCode 每日赠送 GLM-5.3-Flash token 池、OpenRouter :free 免费模型列表，三条免费渠道速报。'
image: ''
tags: ['GLM', '免费模型', 'AI', 'OpenRouter']
category: '技术'
draft: false
lang: ''
---

> 这篇速报的线索来自群里有人分享的三张截图（sensenova 公告 / zcode token 池 / Hermes 免费模型列表），我又去网上核实了一圈（OpenRouter / ZCode / TTFF.NET 等），确认没问题才写出来。

最近免费模型这边又有新动静了。一共三条消息，分别来自三个不同的渠道，我一条一条说，感兴趣的可以先收藏着，免得过期了才想起来。

## 1. SenseNova 上线 GLM-5.3（2026-11-04 生效）

先说最正式的一条。

**商汤日日新（SenseNova）** 平台已经上线了 **GLM-5.3** 模型，2026-11-04 生效。相比上一代，这次在**推理能力、指令遵循、长文本处理、输出稳定性**上都有优化，官方也是推荐开发者接入切换使用的，有在用上一代的可以考虑换过去试试。

公告之外，截图里还能看到对应的 token 池：`GLM-5.3 3000万`、`GLM-5.3-Flash 3亿`、`GLM-5.3-Flash 500万`，都带过期时间（2026/11/4 23:59:59 等），所以这批额度不是能一直留着的，到期就没了。

这里要特别澄清一句，免得有人被带偏：⚠️ **404.li/cfsolve 不是 sensenova 白嫖站**，那个链接实际是 GitHub 上的 **cfsolve**（Cloudflare Turnstile 求解器，Rust 写的，620★），跟 GLM-5.3 无关。最早流传出来的那个链接其实是有误导性的，真正的白嫖信息还是在截图里，别跑错地方。

## 2. ZCode 每日赠送 GLM-5.3-Flash token

第二条是编程工具这边的羊毛。

**ZCode**（智谱 AI 的智能编程助手）有一个 **GLM-5.3-Flash** 免费 token 池。群里聊到的说法是「**每晚 0 点送 3 亿 token，限制 3 并发，半夜可用**」，跟截图里对得上（`GLM-5.3-Flash 3亿`），所以半夜写代码的时候拿来用正合适。

其实智谱之前就搞过类似的活动：比如「GLM-5.3-Flash 夜间免费」（9/3-9/20 每天 23:00-次日 9:00 额度全免）；另外还有「1024 大礼包 GLM-5.3-Flash 3 亿」等。

所以结论也很明确：ZCode 的免费 token 是**限时/限活动**性质的，每日 0 点重置，适合夜间低峰使用；再加上 3 并发限制，真要跑高并发任务它也扛不住，别指望拿它当主力。

## 3. Hermes 免费模型（实为 OpenRouter 免费模型列表）

最后一条稍微有点标题党，我先把真相说在前面。

截图里标题写的是「Hermes 官方免费模型」，但实际扒下来看，它是 **OpenRouter 上的一批 `:free` 模型**，全部 -100%：

  - `stealth/crouton-alpha`（**匿名 stealth 模型**，1M 上下文，$0/$0，多模态输入文本/图/音/视频/文件，输出纯文本，内置推理可调 effort，主打子代理高频小任务，输出速度 ~114-129 tok/s，初始延迟 ~1.5-1.8s）
  - `upstage/solar-mini4:free`
  - `poolside/laguna-xs-2.1:free`
  - `poolside/laguna-s-2.1:free`
  - `stepfun/step-3.7-flash:free`

这批里面最值得多说两句的是 **crouton-alpha**：它是匿名提供方（stealth preview），现在的免费只是**临时测试期**，一旦官方认领/命名模型就会转成付费档。所以我的看法是，它适合做子代理/小任务，不适合当主力对话模型，趁现在免费多试试就行，别对它产生依赖。

顺带一提，相关的帖子也能对上：TTFF.NET 2026-11-04「Hermes 官方现已提供免费模型，其中包含 stealth/crouton-alpha」。

## 快速备注

最后留几条我自己的备注，方便以后回来看：

- **GLM-5.3** 本体在智谱/OpenRouter（`z-ai/glm-5.3`）也有，可作主力模型。
- 说到底，三个来源都是「限时/限量」白嫖，不是永久免费；要长期稳定还是得自部署或付费。
- 我的建议是：多备几个免费 key 轮询，防跑路/限流。
