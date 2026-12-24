# DunHuangGold-Config 配置文件夹

部署配置按三类分开，一眼看清、自己升级换文件即可，不用改代码：

| 目录 | 是什么 | 里面放什么 |
|---|---|---|
| `image/` | 生图 | `workflows/` 每功能工作流+映射，`models/` 生图模型 |
| `video/` | 生视频 | `workflows/` 每功能工作流+映射，`models/` 视频模型 |
| `agent/` | Agent对话 | `agent.json` 后端选择（Ollama/Hermes/OpenClaw/MiniMax） |
| `keys/` | API Key | 一个 provider 一个 `.key` 文件，一行 Key（不进 Git、不回显） |
| `config.json` | 总开关 | ComfyUI 地址、执行器顺序 |

## 自己升级工作流（三步）
1. 在 ComfyUI 里调好工作流，导出 **API 格式** JSON。
2. 覆盖 `image/workflows/<功能ID>.json`（视频放 `video/workflows/`）；
   节点编号变了就同步改同名 `<功能ID>.mapping.json` 的 nodeMapping。
3. 重启 worker（或重建容器）后到后台「配置中心」确认来源显示「配置文件夹」，
   再用该功能出一次图验收。删掉这两个文件即回落数据库绑定。

配置文件夹里有工作流+mapping 的功能优先用配置文件夹，没有的沿用数据库绑定。
