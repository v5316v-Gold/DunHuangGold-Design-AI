-- 021 · 出图/出视频/3D 先走本地 ComfyUI，第三方 API 只作降级（sov 2026-12-24 定）
-- 种子配置本就是 comfyui 优先，但数据库旧记录 default_executor='third-party' 盖住了种子，
-- 导致任务先打 MiniMax（Key 无效时白等一次失败）再降级本地。本迁移把存量记录对齐。
-- AI 对话（dialogue）不动：走 agent.json 的本地 LLM/Agent 链。
UPDATE features
SET default_executor = 'comfyui',
    fallback_executors = '["third-party"]'::jsonb,
    updated_at = now()
WHERE category IN ('image', 'video', '3d')
  AND default_executor <> 'comfyui';

-- 清理重建/重启时被杀掉的卡死任务（processing 超过 15 分钟无进展），释放预留算力，
-- 前端轮询拿到 dead_letter 后报错释放，不再永远停在 0%。
UPDATE tasks
SET status = 'dead_letter',
    completed_at = now(),
    error = '任务中断（服务重启），请重新提交',
    updated_at = now()
WHERE status IN ('processing', 'pending')
  AND created_at < now() - interval '15 minutes';

UPDATE power_reservations pr
SET status = 'released',
    settled_at = now()
FROM tasks t
WHERE pr.task_id = t.id::text
  AND pr.status = 'reserved'
  AND t.status = 'dead_letter'
  AND t.error LIKE '任务中断%';
