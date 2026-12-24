# DunHuangGold-Config 配置文件夹

平台后台「配置中心」扫描本目录。路径可在后台设置，默认项目内本目录。

- `models/` 模型文件，或放联接/快捷方式指向 ComfyUI 的 models 目录
- `workflows/` 每功能一个 API 格式工作流 JSON + 同名 `.mapping.json` 参数映射
- `keys/` API Key 识别文件：一个 provider 一个文件（如 `minimax.key`），
  纯文本一行 Key。本目录已被 .gitignore 排除，Key 不进 Git、不回显界面。
- `agents/agent.json` AI对话后端选择：ollama | hermes | openclaw | minimax
- `config.json` 总开关：ComfyUI 地址、执行器顺序、功能启用/禁用
