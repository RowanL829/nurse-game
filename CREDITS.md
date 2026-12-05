# 素材来源与许可证

## 音效采样（assets/sfx/*.mp3，v6.3 起）

全部来自 Kenney（https://kenney.nl），许可证 **CC0 1.0（公有领域，可商用，无需署名）**。
2026-12-05 用 `tools/fetch_kenney_v63.mjs` 从官网素材页下载，原始 zip 和 License.txt 留在 `_downloads/v63_kenney_*/`；
用 ffmpeg 转成单声道 44.1 kHz / 64 kbps mp3（截到 0.7 秒以内 + 响度归一），共 24 个文件、约 90 KB。

| 游戏里的用途 | 文件 | 原文件（包） |
|---|---|---|
| 普攻 / 连环拳命中 | punch0–3.mp3 | impactPunch_medium_000–003.ogg（Impact Sounds 1.0） |
| 重击 / 寸劲 / 结尾大回旋踢 | heavy0–2.mp3 | impactPunch_heavy_000–002.ogg（Impact Sounds） |
| 踢命中 | kick0–2.mp3 | impactSoft_heavy_000–002.ogg（Impact Sounds） |
| 倒地 | thump0–1.mp3 | impactSoft_medium_000–001.ogg（Impact Sounds） |
| 过肩摔砸地 | slam0–1.mp3 | impactWood_heavy_000–001.ogg（Impact Sounds） |
| 木人桩 | wood0–2.mp3 | impactWood_medium_000–002.ogg（Impact Sounds） |
| 格挡 | block0–1.mp3 | impactMetal_light_000–001.ogg（Impact Sounds） |
| 结尾人群脚步 | step0–2.mp3 | footstep_concrete_000–002.ogg（Impact Sounds） |
| 过肩摔抓衣服 | grab0–1.mp3 | cloth1.ogg / cloth2.ogg（RPG Audio 1.0） |

- Impact Sounds：https://kenney.nl/assets/impact-sounds （CC0）
- RPG Audio：https://kenney.nl/assets/rpg-audio （CC0）
- Interface Sounds：https://kenney.nl/assets/interface-sounds （CC0；已下载备用，本版没用到）

没有用到任何商业游戏的原声。

## 其余声音

说话的 blip（打字机逐字音）、人物受击 / 发力 / 被摔飞的嗓音、警报、挥空破风、闪避、烟头熄灭等，全部是 WebAudio 实时合成（game.js 里的 `blip()` / `vox()` / `tone()` / `noise()`），不含外部素材。
采样没加载完或解码失败时，打斗音自动回退到 v6.2 的合成音。
