# Agent对话 agent/

改 `agent.json` 的 `backend` 切换对话后端，无需改代码、无需重启（下次对话生效）：
- `ollama`：本地语言模型，baseUrl/model 在 agent.json 里改；
  Ollama 需设 OLLAMA_HOST=0.0.0.0 容器才连得上，模型先 ollama pull。
- `hermes`：本地 Hermes Agent CLI（command 可改）。
- `openclaw`：本地 OpenClaw，baseUrl 在 agent.json 里改。
- `minimax`：云端 MiniMax，Key 放 ../keys/minimax.key，模型名在 agent.json 里改。
`fallbackOrder` 是失败降级顺序；全部失败时界面逐项报原因，不假回复。
