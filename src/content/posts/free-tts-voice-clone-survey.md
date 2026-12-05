---
title: 长期免费的 TTS + 语音克隆，到底能白嫖到什么程度
published: 2026-11-05T12:00:00
description: '长期免费、可程序调用、支持语音克隆的 TTS 方案调研：Fish Audio、MiniMax 与自部署的 GPT-SoVITS / CosyVoice / sherpa-onnx 对比。'
image: ''
tags: ['TTS', '语音克隆', '免费方案']
category: '技术'
draft: false
lang: ''
---

> 调研日期：2026-11-04
> 需求：长期免费、可被程序调用、支持语音克隆
> 结论：云端"免费"都不是永久保证；真正长期免费只有自部署。

---

## 一、Fish Audio（云端 API）

- 免费模型 `s2.1-pro-free`，83 种语言，REST / WebSocket / Python·TS SDK 均可调
- 语音克隆：IVC 即时克隆，约 30 秒音频即可
- 注册不绑卡，免费层限个人非商用
- 官方 SDK：`fish-audio-sdk`（Python）、`fish-audio`（TS）

> <span style="color:red">⚠️ 重大风险：`s2.1-pro-free` 免费期到 2026-11-30，今天 2026-11-04 已临近到期，政策可能随时变（收费或取消）。要试趁现在，别当长期方案。</span>

调用示例：
```bash
curl -X POST https://api.fish.audio/v1/tts \
  -H "Authorization: Bearer $FISH_API_KEY" \
  -H "Content-Type: application/json" \
  -H "model: s2.1-pro-free" \
  -d '{"text": "你好，欢迎使用 Fish Audio。"}' \
  --output output.mp3
```

---

## 二、MiniMax Speech（云端 API）

- 有语音克隆接口，中文效果不错
- 新注册用户有免费额度，之后按量计费
- 文档：https://www.minimax.io/api
- 具体免费档位以官网实时为准（抓取官网仅拿到首页，未获精确数字）

---

## 三、GPT-SoVITS / CosyVoice（开源自部署，真正长期免费）

- 完全自己跑，无调用费，几秒~1 分钟音频即可克隆
- 均带 API：GPT-SoVITS 有 `api_v2.py`；CosyVoice 提供推理+部署栈
- 缺点：需自备机器 / 显卡
- GPT-SoVITS：64.8k⭐ MIT 协议
- CosyVoice（QwenAudio）：24.3k⭐ Apache-2.0

---

## 结论

| 方案 | 免费是否长期 | 可程序调用 | 语音克隆 | 备注 |
|---|---|---|---|---|
| Fish Audio | ❌ 快到期 | ✅ | ✅ IVC 30s | 临时可用，别指望永久 |
| MiniMax Speech | ⚠️ 注册送额度 | ✅ | ✅ | 之后按量 |
| GPT-SoVITS / CosyVoice | ✅ 自部署永久 | ✅ | ✅ | 要自己有硬件 |

- 想要**零成本永久** → 只能选自部署（③）
- 想**省事直接调** → ① ② 现在能用，但都不是"永久免费"保证

---

## 后续可做的事
1. 注册 Fish Audio 拿 Key，趁免费期用 `s2.1-pro-free` 试一版 TTS
2. 想要克隆音色：Fish Audio 上传 30 秒做 IVC，或自部署 GPT-SoVITS
3. MiniMax 注册看实际免费额度再决定
4. 若机器够，直接上 GPT-SoVITS 自部署，彻底免调用费


---

## 四、超小体积中英 TTS（无需克隆）追加调研 2026-11-04

> 需求收窄：支持**中文 + 英文**、模型**总大小 ≤50MB**、可在弱设备/嵌入式运行、**不需要语音克隆**（用户明确放弃克隆要求）

### 候选与体积

- **Kokoro-82M**（Apache-2.0，82M 参数）
  - 原生支持中文（声音如 `zf_001`）+ 英文
  - 有 ONNX 版 `kokoro-onnx`，在 CPU（如 M1）上接近实时
  - int8 量化后模型约 **80MB**，是"最小且音质好"的边界方案，但**严格超过 50MB**
  - 只有预设几十个固定音色，无克隆

- **sherpa-onnx VITS / Matcha-TTS（int8 量化）**
  - 中文 VITS 模型 int8 约 **30–40MB**，英文 VITS 约 **10–20MB**
  - 纯 CPU / 嵌入式（Android、树莓派）友好
  - 固定多说话人，**无克隆**
  - **最符合"每个模型 ≤50MB"且中英都覆盖**（中英各下载一个模型即可）

- **Piper**（VITS 架构）
  - 英文模型最小仅 **10–40MB**
  - 但中文支持弱、可用中文模型少，**不算合格的中英方案**
  - 仓库已于 2025-10 归档停更

### 结论（不克隆场景）

| 方案 | 中英支持 | 体积 | 可嵌入式 | 克隆 |
|---|---|---|---|---|
| Kokoro-82M (int8) | ✅ 原生中英 | ~80MB（略超50） | ✅ CPU 实时 | ❌ |
| sherpa-onnx VITS int8 | ✅ 中文+英文各一模型 | 中文~35MB / 英文~15MB | ✅ 嵌入式 | ❌ |
| Piper | ⚠️ 英文强、中文弱 | 10–40MB | ✅ | ❌ |

- 要**严格每个模型 ≤50MB 且中英都覆盖** → 选 **sherpa-onnx int8 VITS**（中文、英文分开下载）
- 要**质量好又尽量小** → 选 **Kokoro-82M 量化版**（代价：体积略超 50MB，约 80MB）
- 两者都**不带语音克隆**，符合本次收窄后的需求
