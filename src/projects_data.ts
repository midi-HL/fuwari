import type { ImageMetadata } from "astro";
import moonlightImg from "./assets/images/projects/moonlight-vplus.jpg";
import picoclawImg from "./assets/images/projects/picoclaw.jpg";
import starnoteImg from "./assets/images/projects/starnote.png";
import stickerStudioImg from "./assets/images/projects/sticker-studio.png";

export interface Project {
	name: string;
	repo: string;
	about: string;
	language: string;
	url: string;
	image?: ImageMetadata;
	pinned?: boolean;
}

export const projects: Project[] = [
	{
		name: "Sticker Studio",
		repo: "wastickers-importer",
		about:
			"免费开源、无广告的安卓贴纸制作应用。能把图片、GIF 和短视频做成贴纸，自带裁剪、抠图、文字、描边等一整套编辑工具；也能导入 .wastickers 文件和 Telegram 贴纸包，再一键添加到 WhatsApp、WhatsApp Business 或 Telegram。",
		language: "Kotlin",
		url: "https://github.com/midi-HL/wastickers-importer",
		image: stickerStudioImg,
		pinned: true,
	},
	{
		name: "星音 StarNote",
		repo: "myune_music_android_tv",
		about:
			"本地音乐播放器 Myune Music 的 Android / Android TV 移植改版，播放功能与桌面版基本一致。同一个 APK 会自动识别电视，遥控器、键盘、手柄都能完整操作；还支持 WebDAV、FTP、哔哩哔哩和只读 Google Drive 等网络音乐来源。",
		language: "Dart",
		url: "https://github.com/midi-HL/myune_music_android_tv",
		image: starnoteImg,
		pinned: true,
	},
	{
		name: "Muse Bridge",
		repo: "muse-bridge",
		about:
			"纯 Go 的单二进制服务，把 Muse 网页账号接出来给其他程序用：自带网页管理台、OpenAI 兼容 API 和命令行工具，还能接 Telegram 机器人。支持多账号池、人设预设和加密备份，Cookie 与密钥都加密存储。",
		language: "Go",
		url: "https://github.com/midi-HL/muse-bridge",
	},
	{
		name: "PicoClaw",
		repo: "picoclaw-edition",
		about:
			"基于 PicoClaw 重开发的个人版本，一个能跑在小设备上的 AI 助手平台，带语音、视觉、视频的配置界面。相比上游加了 32 位平台支持、MiMo 多模态与视频理解、Telegram 视频消息和贴纸、本地语音转文字（sherpa-onnx）等功能。",
		language: "Go",
		url: "https://github.com/midi-HL/picoclaw-edition",
		image: picoclawImg,
	},
	{
		name: "Telegram MCP",
		repo: "telegram-mcp",
		about:
			"让 AI 直接操作你自己的 Telegram 账号的 MCP 服务器，走的是完整 MTProto 客户端，而不是机器人接口。AI 能读聊天、发消息、管群组和联系人、转写语音，新消息到了还能主动唤醒 AI；自带网页管理后台，扫码就能登录，不用申请 api_id。",
		language: "Go",
		url: "https://github.com/midi-HL/telegram-mcp",
	},
	{
		name: "ncp-tts",
		repo: "ncp-tts",
		about:
			"用 Go 写的文字转语音服务，使用微软 Edge 的神经网络音色（晓晓、云希等 300 多种），不需要 API Key，也不用注册 Azure。同时提供 MCP 工具和 OpenAI 兼容的 HTTP API，下载一个可执行文件就能跑。",
		language: "Go",
		url: "https://github.com/midi-HL/ncp-tts",
	},
	{
		name: "Moonlight V+",
		repo: "moonlight-vr-android",
		about:
			"基于 Moonlight V+ 改造的安卓游戏串流客户端。在上游的高刷新率、HDR、自定义按键等串流功能之外，加了整窗 VR 投影：用 Cardboard SDK 把串流画面投进 VR 眼镜，手柄还能操作 2D 界面。",
		language: "Kotlin",
		url: "https://github.com/midi-HL/moonlight-vr-android",
		image: moonlightImg,
	},
];
