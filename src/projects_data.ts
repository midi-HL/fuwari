export interface Project {
	name: string;
	description: string;
	language: string;
	url: string;
	pinned?: boolean;
}

export const projects: Project[] = [
	{
		name: "wastickers-importer",
		description: "Telegram 贴纸包离线导入 WhatsApp 的安卓应用",
		language: "Kotlin",
		url: "https://github.com/midi-HL/wastickers-importer",
		pinned: true,
	},
	{
		name: "myune_music_android_tv",
		description: "MyuneMusic 安卓 TV 移植版，支持遥控/手柄",
		language: "Dart",
		url: "https://github.com/midi-HL/myune_music_android_tv",
		pinned: true,
	},
	{
		name: "muse-bridge",
		description: "自研聊天桥，纯 Go 把 Muse 接到 Telegram 与 OpenAI 兼容接口，带管理台",
		language: "Go",
		url: "https://github.com/midi-HL/muse-bridge",
	},
	{
		name: "picoclaw-edition",
		description: "他重开发的 PicoClaw AI 助手版本，带语音/视觉配置 UI",
		language: "Go",
		url: "https://github.com/midi-HL/picoclaw-edition",
	},
	{
		name: "telegram-mcp",
		description: "让 AI 使用本人 Telegram 账号的 MCP 服务器",
		language: "Go",
		url: "https://github.com/midi-HL/telegram-mcp",
	},
	{
		name: "ncp-tts",
		description: "微软 Edge 神经 TTS 的 MCP 服务器，免 API key",
		language: "Go",
		url: "https://github.com/midi-HL/ncp-tts",
	},
	{
		name: "moonlight-vr-android",
		description: "Moonlight 加整窗 VR 投影的改造版",
		language: "Kotlin",
		url: "https://github.com/midi-HL/moonlight-vr-android",
	},
];
