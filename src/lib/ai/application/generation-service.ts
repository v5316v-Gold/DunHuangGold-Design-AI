/**
 * Phase 3 · GenerationService（统一生成入口）
 *
 * Spec: docs/03-L2-API.md §4 + ADR-002（orchestrator 强制 AI 入口）
 *       + ADR-004（异步优先 BullMQ）+ ADR-008（算力预扣无双扣）+ ADR-011（任务状态机集中）
 *
 * 职责（对齐 EXECUTION-PLAN Phase 3.1~3.5）：
 *   1. create      —— 统一任务创建：校验 → 算力预扣 → 落库 → 入队
 *   2. query       —— 统一任务查询（含权限校验）
 *   3. cancel      —— 统一任务取消（状态机限制）
 *   4. retry       —— 统一失败重试（释放/重建幂等键）
 *   5. reserve/consume/release —— 算力预扣三态，杜绝双扣
 *   6. audit + telemetry —— requestId/traceId 贯通，全部操作留审计
 *
 * 边界规则：
 *   - L2 路由只做 HTTP 解析/鉴权/限流，业务全部委托本服务
 *   - 本服务不直接触碰 Redis/ComfyUI/BullMQ 之外的第三方（队列经 task-queue 封装）
 *   - DB 不可用时降级为内存态（本地开发/测试可运行），生产依赖 PG
 */

import { randomUUID } from 'crypto';
import { db } from '@/db';
import { tasks } from '@/db/schema/_tables';
import { eq } from 'drizzle-orm';
import { createLogger } from '@/lib/error-handler';
import { logAudit } from '@/lib/audit-logger';
import {
  enqueueTask,
  releaseIdempotency,
  type TaskPayload,
} from '@/lib/queue/task-queue';
import { getTaskState } from '@/lib/queue/task-state';
import {
  checkUserPower,
  deductUserPower,
  refundUserPower,
} from '@/lib/ai-service/power-helper';
import { powerLedger } from '@/lib/ai/application/power-ledger';
import { getFeatureCost } from '@/lib/feature-costs';
import { policyOrchestrator } from '@/lib/ai/orchestration/policy-orchestrator';
import {
  memoryTasks,
  createMemoryTask,
  updateMemoryTask,
} from '@/lib/queue/memory-task-store';
// Phase 9.24: AIServiceType 已简化（删 lib/ai-service/types.ts，统一为 string 联合）
type AIServiceType = string;

const logger = createLogger('generation-service');

// ============================================================
// 类型定义
// ============================================================

export interface GenerationCreateInput {
  /** 功能 ID（短 id：text2img / refine / relief …） */
  featureId: string;
  /** 请求参数（prompt / image / …） */
  params: Record<string, unknown>;
  /** 幂等键（可选，缺省由 userId+featureId+params 派生） */
  idempotencyKey?: string;
}

export interface GenerationCreateResult {
  success: boolean;
  taskId?: string;
  status?: string;
  duplicate?: boolean;
  code?: string;
  message?: string;
  details?: unknown;
  /** 本次预扣算力 */
  reservedPower?: number;
  /** 队列不可用时降级标记（任务已记录，待 Worker 补消费） */
  enqueueDegraded?: boolean;
}

export interface GenerationQueryResult {
  found: boolean;
  owned: boolean;
  task?: {
    id: string;
    status: string;
    progress: number;
    error: string | null;
    output: Record<string, unknown> | null;
    type: string;
    powerCost: number;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  };
}

export interface GenerationCancelResult {
  success: boolean;
  code?: string;
  message?: string;
  status?: string;
}

export interface GenerationRetryResult {
  success: boolean;
  taskId?: string;
  duplicate?: boolean;
  code?: string;
  message?: string;
}

// 任务状态机允许的流转（ADR-011）
const CANCELLABLE_STATUSES = new Set(['pending', 'processing']);
const RETRYABLE_STATUSES = new Set(['failed', 'dead_letter']);

// ============================================================
// 幂等键派生
// ============================================================

function deriveIdempotencyKey(
  userId: string,
  featureId: string,
  params: Record<string, unknown>
): string {
  const sorted = JSON.stringify(params, Object.keys(params).sort());
  return `${userId}:${featureId}:${sorted}`;
}

function isKnownServiceType(value: string): value is AIServiceType {
  // Phase 9.26 · 使用新 id(对齐 DB features 表)
  // 兼容老 id(stereo → 2dto3d, tryon 已在列表)
  const known: AIServiceType[] = [
    'text2img', 'refine', 'relief', 'image3d', '2dto3d',
    'removebg', 'upscale', 'watermark', 'sketch', 'blend',
    'oneclick', 'multiview', 'free', 'text2video', 'img2video',
    'tryon', 'dialogue', 'ai-assistant',
    'relief-lines', 'jcad-convert', 'inspiration',
    'img2video-v2', 'video-sd25', 'vector-line',
  ];
  return known.includes(value as AIServiceType);
}

// ============================================================
// GenerationService
// ============================================================

class GenerationService {
  /**
   * 统一任务创建（Phase 3.2 路由委托入口）
   *
   * 流程：校验 → 算力预扣(reserve) → tasks 落库 → 入队(BullMQ)
   * 幂等：重复提交返回 duplicate（不双扣，ADR-008）
   */
  async create(
    userId: string,
    input: GenerationCreateInput,
    ctx: { requestId: string; traceId?: string }
  ): Promise<GenerationCreateResult> {
    const { featureId, params } = input;
    const traceId = ctx.traceId ?? ctx.requestId;

    // 1. 功能/服务类型校验
    if (!featureId) {
      return { success: false, code: 'INVALID_INPUT', message: '缺少 featureId 参数' };
    }
    if (!isKnownServiceType(featureId)) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: `不支持的服务类型: ${featureId}`,
      };
    }

    // 1.5 Phase 9.23 · 禁止字段：用户不可指定 workflow/model/lora/controlnet/provider
    // 架构约束（docs §15 禁止事项）：API Route 和前端严禁绕过 featureId 直接指定底层资源
    const FORBIDDEN_KEYS = [
      'workflowId', 'workflow_id', 'workflowVersion', 'workflow_version',
      'model', 'modelId', 'model_id', 'modelName',
      'lora', 'loras', 'loraId', 'lora_id',
      'controlnet', 'controlnets', 'controlnetId',
      'provider', 'executor', 'executorId', 'executorType',
    ];
    const foundForbidden = FORBIDDEN_KEYS.filter((k) => k in (params ?? {}));
    if (foundForbidden.length > 0) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: `普通用户不可指定底层资源: ${foundForbidden.join(', ')}。请仅提交 featureId + 业务参数`,
      };
    }

    // 1.6 未实现功能明确禁用引导（2026-12-23 审计）：不入队、不预扣算力、不假成功。
    // 这些功能缺的不是 Key，而是真工作流/工程转换/provider，补齐后从此表移除即可启用。
    const UNIMPLEMENTED: Record<string, string> = {
      'relief-lines': '带线浮雕尚未接通：缺高度图+矢量线（VS3D/JDP/DXF）真工作流。请先在管理后台为该功能配置并激活 ComfyUI 工作流，开发接通后再启用；当前可用「图片转浮雕」。',
      'jcad-convert': 'JCAD格式转换尚未接通：缺 .jcd→STL/OBJ/GLB 工程转换程序（非生图，ComfyUI/MiniMax 无法完成），需接入本地转换工具后启用。',
      'vector-line': '图转矢量线尚未接通：缺 DXF/AI 矢量输出实现，需接入矢量化工作流/程序后启用。',
      'img2video-v2': '图转视频V2尚未接通：缺首尾帧视频 provider 接入。当前可用「图转视频V1」。',
      'removebg': '移除背景尚未接通：本地 ComfyUI 缺 RMBG 去背景模型。请下载 RMBG-2.0 模型文件放入 E:\\ComfyUI\\ComfyUI\\models\\RMBG\\ 并安装 ComfyUI-RMBG 节点后启用；当前可用「产品精修」描述纯白背景替代。',
      'video-sd25': 'SD 2.5视频尚未接通：缺 SD2.5 provider（配音/音效/链式超分）接入。当前可用「SD 2.0视频」。',
    };
    if (UNIMPLEMENTED[featureId]) {
      return { success: false, code: 'FEATURE_NOT_IMPLEMENTED', message: UNIMPLEMENTED[featureId] };
    }

    // 2. 算力预扣（前置检查，不落账——落账在任务完成时 consume）
    const cost = getFeatureCost(featureId);
    const hasPower = await checkUserPower(userId, cost);
    if (!hasPower) {
      return {
        success: false,
        code: 'INSUFFICIENT_POWER',
        message: '算力不足',
        details: { required: cost },
      };
    }

    // 3. 幂等键
    const idempotencyKey =
      input.idempotencyKey || deriveIdempotencyKey(userId, featureId, params);

    // 4. 先生成 taskId（供 reserve 绑定 + 落库，二者必须同 id）
    const taskId = randomUUID();

    // 4.5 算力预留（ADR-008：reserve 不立即扣减，任务完成 consume / 失败 release）
    //     必须带 taskId，否则 settlePower 的 findByTask 永远查不到预留
    const reservation = await powerLedger.reserve({
      userId,
      taskId,
      featureId,
      amount: cost,
      idempotencyKey,
    }).catch(() => null);
    if (reservation && !reservation.success) {
      return {
        success: false,
        code: 'INSUFFICIENT_POWER',
        message: reservation.error || '算力不足',
        details: { required: cost },
      };
    }

    // 4.6 构造 ExecutionPlan 快照（ADR-009 冻结语义，Phase 9.23 资产快照）
    // 持久化到 tasks.execution_plan，Worker 重试时按 plan 执行（不再重新路由）
    const planResult = await policyOrchestrator.buildPlan({
      featureId,
      userId,
      inputs: params,
      taskId,
    });
    if ('error' in planResult) {
      // 路由/功能不可用 → 退还预留算力并返回
      await this.settlePower(userId, taskId, 'release').catch(() => undefined);
      return {
        success: false,
        code: planResult.code,
        message: planResult.error,
      };
    }
    const executionPlan = planResult;

    // 5. 任务落库（统一走 tasks 表，不做散落 insert；显式使用上面的 taskId）
    try {
      if (db) {
        await db.insert(tasks).values({
          id: taskId,
          userId,
          type: featureId,
          featureCode: featureId,
          status: 'pending',
          input: params,
          powerCost: cost,
          executionPlan,
        });
      } else {
        // DB 不可用 → 内存降级（本地开发/测试；生产 DB 正常时走真实落库）
        createMemoryTask({ id: taskId, userId, type: featureId, params, powerCost: cost });
      }
    } catch (error) {
      // DB 连接失败 → 降级内存态（fail-open），不阻断业务
      logger.warn('任务落库失败，降级内存态', error as Error);
      createMemoryTask({ id: taskId, userId, type: featureId, params, powerCost: cost });
    }

    // 5. 入队（幂等检查在 enqueueTask 内：SETNX）
    const payload: TaskPayload = {
      taskId,
      userId,
      serviceType: featureId as AIServiceType,
      params,
      idempotencyKey,
    };
    let enqueue;
    try {
      enqueue = await enqueueTask(payload);
    } catch (error) {
      // 队列（Redis/BullMQ）不可用 → 任务已在 tasks 表/内存态创建成功，
      // 降级为"已记录待消费"（不阻断创建；Worker 恢复后任务可补消费）。
      // 生产依赖 Redis 正常，此处仅为 fail-open 降级路径。
      logger.warn('任务入队失败，降级为已记录待消费', error as Error);
      await logAudit({
        action: 'task.enqueue_degraded',
        resourceType: 'task',
        resourceId: taskId,
        actorId: userId,
        details: { featureId, traceId, error: (error as Error).message },
      }).catch(() => undefined);
      return {
        success: true,
        taskId,
        status: 'pending',
        reservedPower: cost,
        enqueueDegraded: true,
      };
    }

    if (enqueue.duplicate) {
      // 幂等键重复：不双扣（未扣账），返回 duplicate 提示
      return {
        success: false,
        code: 'DUPLICATE_REQUEST',
        message: '任务提交过于频繁，请稍后重试',
        duplicate: true,
        taskId,
      };
    }

    // 6. 审计
    await logAudit({
      action: 'task.create',
      resourceType: 'task',
      resourceId: taskId,
      actorId: userId,
      details: { featureId, cost, traceId },
    }).catch((e) => logger.warn('审计写入失败', e));

    logger.info(`任务已创建: ${taskId} (${featureId}) trace=${traceId}`);
    return {
      success: true,
      taskId,
      status: 'pending',
      reservedPower: cost,
    };
  }

  /**
   * 统一任务查询（含归属校验）
   */
  async query(
    userId: string,
    taskId: string,
    ctx: { requestId: string }
  ): Promise<GenerationQueryResult> {
    const state = await getTaskState(taskId);
    if (!state) {
      return { found: false, owned: false };
    }
    if (state.userId !== userId) {
      return { found: true, owned: false };
    }
    return {
      found: true,
      owned: true,
      task: {
        id: state.id,
        status: state.status,
        progress: state.progress,
        error: state.error,
        output: state.output,
        type: state.type,
        powerCost: state.powerCost,
        startedAt: state.startedAt ? state.startedAt.toISOString() : null,
        completedAt: state.completedAt ? state.completedAt.toISOString() : null,
        createdAt: state.createdAt.toISOString(),
      },
    };
  }

  /**
   * 统一任务取消（状态机限制：仅 pending/processing 可取消）
   */
  async cancel(
    userId: string,
    taskId: string,
    ctx: { requestId: string }
  ): Promise<GenerationCancelResult> {
    const state = await getTaskState(taskId);
    if (!state) {
      return { success: false, code: 'TASK_NOT_FOUND', message: '任务不存在' };
    }
    if (state.userId !== userId) {
      return { success: false, code: 'PERMISSION_DENIED', message: '无权操作他人任务' };
    }
    if (!CANCELLABLE_STATUSES.has(state.status)) {
      return {
        success: false,
        code: 'TASK_NOT_CANCELLABLE',
        message: `当前状态(${state.status})不可取消`,
        status: state.status,
      };
    }

    // 标记取消
    if (db) {
      await db
        .update(tasks)
        .set({ status: 'cancelled', cancelledAt: new Date(), completedAt: new Date() })
        .where(eq(tasks.id, taskId));
    } else {
      updateMemoryTask(taskId, { status: 'cancelled', completedAt: new Date().toISOString() });
    }

    // 释放算力预留（任务取消 → release，不扣减）
    await this.settlePower(userId, taskId, 'release').catch(() => undefined);

    // 释放幂等键（允许同参数重新提交）
    const key = deriveIdempotencyKey(userId, state.type, state.input ?? {});
    await releaseIdempotency(key).catch(() => undefined);

    await logAudit({
      action: 'task.cancel',
      resourceType: 'task',
      resourceId: taskId,
      actorId: userId,
      details: { fromStatus: state.status },
    }).catch(() => undefined);

    return { success: true, status: 'cancelled' };
  }

  /**
   * 统一失败重试（failed/dead_letter 可重试）
   */
  async retry(
    userId: string,
    taskId: string,
    ctx: { requestId: string }
  ): Promise<GenerationRetryResult> {
    const state = await getTaskState(taskId);
    if (!state) {
      return { success: false, code: 'TASK_NOT_FOUND', message: '任务不存在' };
    }
    if (state.userId !== userId) {
      return { success: false, code: 'PERMISSION_DENIED', message: '无权操作他人任务' };
    }
    if (!RETRYABLE_STATUSES.has(state.status)) {
      return {
        success: false,
        code: 'TASK_NOT_CANCELLABLE',
        message: `当前状态(${state.status})不可重试`,
      };
    }

    // 重置状态回 pending + 清错误
    if (db) {
      await db
        .update(tasks)
        .set({
          status: 'pending',
          error: null,
          progress: 0,
          completedAt: null,
          startedAt: null,
        })
        .where(eq(tasks.id, taskId));
    } else {
      updateMemoryTask(taskId, { status: 'pending', error: null, progress: 0 });
    }

    // 重新入队（释放幂等键后重建）
    const key = deriveIdempotencyKey(userId, state.type, state.input ?? {});
    await releaseIdempotency(key).catch(() => undefined);

    const payload: TaskPayload = {
      taskId,
      userId,
      serviceType: state.type as AIServiceType,
      params: (state.input ?? {}) as Record<string, unknown>,
      idempotencyKey: key,
    };
    const enqueue = await enqueueTask(payload).catch(() => null);

    if (!enqueue) {
      return { success: false, code: 'PROVIDER_UNAVAILABLE', message: '任务队列不可用' };
    }
    if (enqueue.duplicate) {
      return {
        success: false,
        code: 'DUPLICATE_REQUEST',
        message: '任务提交过于频繁，请稍后重试',
        duplicate: true,
        taskId,
      };
    }

    await logAudit({
      action: 'task.retry',
      resourceType: 'task',
      resourceId: taskId,
      actorId: userId,
      details: { fromStatus: state.status },
    }).catch(() => undefined);

    return { success: true, taskId };
  }

  /**
   * 算力结算（任务完成时 consume；失败/取消时 release 退还）
   * 与 task-state 状态变更联动，杜绝双扣（ADR-008）
   */
  async settlePower(
    userId: string,
    taskId: string,
    outcome: 'consume' | 'release'
  ): Promise<{ success: boolean; error?: string }> {
    // Phase 6.5：优先走 PowerLedger 三态结算（reserve 已在 create 时建立）
    const reservation = await powerLedger.findByTask(userId, taskId).catch(() => null);
    if (reservation && reservation.status === 'reserved') {
      const res = await powerLedger.settle(reservation.id, outcome);
      if (res.success) {
        await logAudit({
          action: outcome === 'consume' ? 'power.consume' : 'power.release',
          resourceType: 'task',
          resourceId: taskId,
          actorId: userId,
          details: { cost: reservation.amount, ledger: true },
        }).catch(() => undefined);
        return { success: true };
      }
      return res;
    }

    // 兜底：无 ledger 预留时走旧 deduct/refund（兼容历史任务）
    const state = await getTaskState(taskId);
    if (!state) return { success: false, error: '任务不存在' };

    const cost = state.powerCost || 0;
    if (outcome === 'consume') {
      const res = await deductUserPower(userId, state.type, cost);
      if (!res.success) {
        await logAudit({
          action: 'power.consume_failed',
          resourceType: 'task',
          resourceId: taskId,
          actorId: userId,
          details: { cost, error: res.error },
        }).catch(() => undefined);
        return { success: false, error: res.error };
      }
    } else {
      await refundUserPower(userId, state.type, cost).catch(() => undefined);
    }

    await logAudit({
      action: outcome === 'consume' ? 'power.consume' : 'power.release',
      resourceType: 'task',
      resourceId: taskId,
      actorId: userId,
      details: { cost },
    }).catch(() => undefined);

    return { success: true };
  }

  /**
   * 同步执行（兼容旧 /api/ai/generate：内部走 orchestrator）
   */
  async executeSync(
    userId: string,
    input: GenerationCreateInput,
    ctx: { requestId: string; traceId?: string }
  ): Promise<{
    success: boolean;
    result?: unknown;
    error?: { code: string; message: string };
    traceId?: string;
  }> {
    const traceId = ctx.traceId ?? ctx.requestId;

    // Phase 9.23 · executeSync 也需禁止字段校验（防止用户绕过 create 走 sync）
    const FORBIDDEN_KEYS = [
      'workflowId', 'workflow_id', 'workflowVersion', 'workflow_version',
      'model', 'modelId', 'model_id', 'modelName',
      'lora', 'loras', 'loraId', 'lora_id',
      'controlnet', 'controlnets', 'controlnetId',
      'provider', 'executor', 'executorId', 'executorType',
    ];
    const foundForbidden = FORBIDDEN_KEYS.filter((k) => k in (input.params ?? {}));
    if (foundForbidden.length > 0) {
      return {
        success: false,
        error: { code: 'INVALID_INPUT', message: `普通用户不可指定底层资源: ${foundForbidden.join(', ')}` },
      };
    }

    const result = await policyOrchestrator.execute({
      featureId: input.featureId,
      userId,
      inputs: input.params,
      traceId,
    });
    if (result.success) {
      await logAudit({
        action: 'feature.execute',
        resourceType: 'feature',
        resourceId: input.featureId,
        actorId: userId,
        details: { executorUsed: result.executorUsed, cost: result.cost, traceId },
      }).catch(() => undefined);
    }
    return {
      success: result.success,
      result: result.success ? result : undefined,
      error: result.success ? undefined : result.error,
      traceId: result.traceId,
    };
  }
}

export const generationService = new GenerationService();
