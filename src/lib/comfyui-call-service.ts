/**
 * ComfyUI 统一调用服务
 * 
 * 根据数据库配置，动态执行 ComfyUI 工作流
 * 支持：
 * - 节点映射：把前端参数注入到正确的节点
 * - 默认参数：工作流的预设参数
 * - 固定参数：敦煌风格前缀等固定内容
 * - 连接选择：从多个连接中选择在线的
 * - 自动回退：本地失败自动切换云端
 */

import { db } from '@/storage/database/db';
import { memoryDb } from '@/storage/database/memory-db';
import { comfyuiConfigs, comfyuiConnections } from '@/storage/database/shared/schema';
import { eq, and } from 'drizzle-orm';
import { readWorkflowOverride } from './config-folder';

/* eslint-disable @typescript-eslint/no-explicit-any */


// ==================== 类型定义 ====================

export interface ComfyUICallOptions {
  featureId: string;
  prompt?: string;
  negativePrompt?: string;
  inputImage?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  seed?: number;
  count?: number;
  model?: string;
  sampler?: string;
  [key: string]: any;
}

export interface ComfyUICallResult {
  success: boolean;
  source: 'local' | 'cloud';
  images?: string[];
  error?: string;
  promptId?: string;
  workflowId?: string;
  executionTimeMs?: number;
  usedConnection?: {
    id: string;
    name: string;
    host: string;
  };
}

export interface WorkflowConfig {
  id: string;
  featureId: string;
  workflowJson: Record<string, any>;
  nodeMapping: {
    prompt?: string;
    negativePrompt?: string;
    inputImage?: string;
    width?: string;
    height?: string;
    model?: string;
    seed?: string;
    steps?: string;
    cfg?: string;
    sampler?: string;
    denoise?: string;
    outputImage?: string;
    [key: string]: string | [string, number] | undefined;
  };
  defaultParams: {
    width?: number;
    height?: number;
    steps?: number;
    cfg?: number;
    sampler?: string;
    model?: string;
    denoise?: number;
    batchSize?: number;
    [key: string]: any;
  };
  fixedParams: {
    promptPrefix?: string;
    promptSuffix?: string;
    negativePrompt?: string;
    /** 按面板参数值切换的提示词模板，如 sketch 的 mode、relief 的 reliefType */
    conditionalTemplates?: { param: string; map: Record<string, string> };
    [key: string]: any;
  };
  connectionId: string;
  enabled: boolean;
}

export interface ConnectionConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  authToken?: string;
  enabled: boolean;
  isDefault: boolean;
  priority: number;
  timeout: number;
}

// ==================== ComfyUI 调用 ====================

const COMFYUI_HOST = process.env.COMFYUI_HOST || '127.0.0.1';
const COMFYUI_PORT = process.env.COMFYUI_PORT || '8188';
const DEFAULT_TIMEOUT = 120000;

/**
 * 提交 Prompt 到 ComfyUI
 */
async function queuePrompt(host: string, workflow: Record<string, any>): Promise<{ success: boolean; promptId?: string; error?: string }> {
  try {
    const response = await fetch(`http://${host}/api/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow }),
      // Phase 4：硬超时保护（ComfyUI 未运行时不挂起，8s 内快速失败触发 fallback）
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const error = await response.text();
      return { success: false, error: `HTTP ${response.status}: ${error}` };
    }

    const data = await response.json();
    return { success: true, promptId: data.prompt_id };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : '提交失败' };
  }
}

/**
 * 获取执行历史
 */
async function getHistory(host: string, promptId: string): Promise<any> {
  try {
    const response = await fetch(`http://${host}/api/history/${promptId}`, {
      // Phase 4：硬超时保护（8s）
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * 获取输出图片
 */
async function getOutputImages(host: string, promptId: string): Promise<string[]> {
  const history = await getHistory(host, promptId);
  if (!history || !history[promptId]) return [];

  const outputs = history[promptId].outputs || {};
  const images: string[] = [];

  for (const nodeId of Object.keys(outputs)) {
    const nodeOutput = outputs[nodeId];
    
    if (nodeOutput.images) {
      for (const img of nodeOutput.images) {
        const filename = typeof img === 'string' ? img : img.filename;
        if (filename) {
          images.push(`/api/comfyui-image?filename=${encodeURIComponent(filename)}`);
        }
      }
    }
  }

  return images;
}

/**
 * 轮询等待执行完成
 */
async function waitForCompletion(
  host: string,
  promptId: string,
  maxWaitMs: number = 300000,
  intervalMs: number = 2000
): Promise<{ completed: boolean; images?: string[]; error?: string }> {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitMs) {
    const history = await getHistory(host, promptId);

    if (history && history[promptId]) {
      const status = history[promptId].status;

      if (status?.err) {
        return { completed: true, error: '执行失败: ' + (status.err || '未知错误') };
      }

      if (status?.completed) {
        const images = await getOutputImages(host, promptId);
        return { completed: true, images };
      }
    }

    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }

  return { completed: false, error: '执行超时' };
}

/**
 * 注入参数到工作流节点
 */
/**
 * 前端参数对齐：分辨率档位(1K/2K/4K) + 图片比例 -> 像素宽高。
 * 长边按档位，短边按比例，取整到 16 的倍数（Qwen-Image latent 要求）。
 * Auto 比例按 1:1。无 res/ratio 时返回空，调用方回落 defaultParams。
 */
export function sizeFromResRatio(options: Record<string, any>): { width?: number; height?: number } {
  const res = String(options.resolution || options.res || '').toUpperCase();
  const longEdge = res === '8K' ? 8192 : res === '4K' ? 4096 : res === '2K' ? 2048 : res === '1K' ? 1024 : 0;
  if (!longEdge) return {};
  const ratio = String(options.ratio || 'Auto');
  // watermark 面板比例是像素值（1024×1536），直接按长边档位等比缩放
  const px = ratio.match(/^(\d+)\s*[×x]\s*(\d+)$/);
  if (px) {
    const pw = Number(px[1]); const ph = Number(px[2]);
    const scale = longEdge / Math.max(pw, ph);
    const r16 = (v: number) => Math.max(256, Math.round(v / 16) * 16);
    return { width: r16(pw * scale), height: r16(ph * scale) };
  }
  const m = ratio.match(/^(\d+)\s*:\s*(\d+)$/);
  const rw = m ? Number(m[1]) : 1;
  const rh = m ? Number(m[2]) : 1;
  const round16 = (v: number) => Math.max(256, Math.round(v / 16) * 16);
  if (rw >= rh) return { width: longEdge, height: round16((longEdge * rh) / rw) };
  return { width: round16((longEdge * rw) / rh), height: longEdge };
}

export function injectParamsToWorkflow(
  workflow: Record<string, any>,
  nodeMapping: WorkflowConfig['nodeMapping'],
  options: ComfyUICallOptions,
  defaultParams: WorkflowConfig['defaultParams'],
  fixedParams: WorkflowConfig['fixedParams']
): Record<string, any> {
  const modified = JSON.parse(JSON.stringify(workflow));

  // 构建完整的提示词：条件模板（按面板参数值）优先于固定前缀；
  // 用户提示词为空时模板本身即完整指令（兜底，不提交空提示词）
  let finalPrompt = options.prompt || '';
  const cond = fixedParams.conditionalTemplates;
  const condTemplate = cond ? cond.map[String(options[cond.param] ?? '')] : undefined;
  const template = condTemplate || fixedParams.promptPrefix;
  if (template) {
    finalPrompt = finalPrompt ? template + '。补充要求：' + finalPrompt : template;
  }
  if (fixedParams.promptSuffix) {
    finalPrompt = finalPrompt + fixedParams.promptSuffix;
  }

  // 构建完整的负向提示词
  let finalNegativePrompt = options.negativePrompt || '';
  if (fixedParams.negativePrompt) {
    finalNegativePrompt = finalNegativePrompt 
      ? `${finalNegativePrompt}, ${fixedParams.negativePrompt}`
      : fixedParams.negativePrompt;
  }

  // 遍历节点映射，注入参数
  // nodeMapping 值可能是字符串 nodeId，也可能是 bundle 写入的 [nodeId, slot]
  let promptInjected = false;
  for (const [paramName, mapped] of Object.entries(nodeMapping)) {
    const nodeId = Array.isArray(mapped) ? mapped[0] : mapped;
    if (!nodeId || nodeId === '') continue;

    const node = modified[nodeId];
    if (!node || !node.inputs) continue;

    switch (paramName) {
      case 'prompt':
        // CLIPTextEncode 的真字段是 text；TextEncodeQwenImage21 是 prompt；
        // KSampler.positive 是连线，绝不能覆盖
        if ('text' in node.inputs || node.class_type === 'CLIPTextEncode') {
          node.inputs.text = finalPrompt;
          promptInjected = true;
        } else if (typeof node.inputs.prompt === 'string') {
          node.inputs.prompt = finalPrompt;
          promptInjected = true;
        } else if (typeof node.inputs.positive === 'string') {
          node.inputs.positive = finalPrompt;
          promptInjected = true;
        }
        break;
      case 'negativePrompt':
        if ('text' in node.inputs || node.class_type === 'CLIPTextEncode') {
          node.inputs.text = finalNegativePrompt;
        } else if (typeof node.inputs.negative_prompt === 'string') {
          node.inputs.negative_prompt = finalNegativePrompt;
        } else if (typeof node.inputs.negative === 'string') {
          node.inputs.negative = finalNegativePrompt;
        }
        break;
      case 'inputImage':
      case 'image':
        if (options.inputImage !== undefined) node.inputs.image = options.inputImage;
        break;
      case 'image2':
        if (options.image2 !== undefined) node.inputs.image = options.image2;
        break;
      case 'image3':
        if (options.image3 !== undefined) node.inputs.image = options.image3;
        break;
      case 'resolution': {
        // SeedVR2 resolution = 目标短边像素；面板 1K/2K/4K 档位换算
        const res = String(options.resolution || options.res || '').toUpperCase();
        const px = res === '4K' || res === '8K' ? 4096 : res === '2K' ? 2048 : res === '1K' ? 1024 : 0;
        if (px) node.inputs.resolution = px;
        else if (defaultParams.resolution) node.inputs.resolution = defaultParams.resolution;
        break;
      }
      case 'sampler':
        node.inputs.sampler_name = options.sampler || defaultParams.sampler || node.inputs.sampler_name;
        break;
      case 'width':
        node.inputs.width = options.width || sizeFromResRatio(options).width || defaultParams.width || 512;
        break;
      case 'height':
        node.inputs.height = options.height || sizeFromResRatio(options).height || defaultParams.height || 512;
        break;
      case 'steps':
        node.inputs.steps = options.steps || defaultParams.steps || 20;
        break;
      case 'cfg':
        node.inputs.cfg = options.cfg || defaultParams.cfg || 7.0;
        break;
      case 'seed':
        node.inputs.seed = options.seed ?? Math.floor(Math.random() * 9999999999);
        break;
      case 'model': {
        const modelName = options.model || defaultParams.model;
        if (modelName && 'ckpt_name' in node.inputs) node.inputs.ckpt_name = modelName;
        else if (modelName && 'unet_name' in node.inputs) node.inputs.unet_name = modelName;
        break;
      }
      case 'denoise':
        node.inputs.denoise = options.denoise || defaultParams.denoise || 1.0;
        break;
      case 'batchSize':
        node.inputs.batch_size = options.count || defaultParams.batchSize || 1;
        break;
      default:
        if (options[paramName] !== undefined) {
          node.inputs[paramName] = options[paramName];
        }
    }
  }

  // 兜底：映射缺失/节点对不上时，替换工作流里的 {{prompt}} 占位符，
  // 避免把占位符原样提交给 ComfyUI
  if (!promptInjected && finalPrompt) {
    for (const node of Object.values(modified) as any[]) {
      if (node?.inputs && typeof node.inputs.text === 'string' && node.inputs.text.includes('{{prompt}}')) {
        node.inputs.text = node.inputs.text.replaceAll('{{prompt}}', finalPrompt);
      }
      if (node?.inputs && typeof node.inputs.prompt === 'string' && node.inputs.prompt.includes('{{prompt}}')) {
        node.inputs.prompt = node.inputs.prompt.replaceAll('{{prompt}}', finalPrompt);
      }
    }
  }

  return modified;
}

/**
 * 上传图片到 ComfyUI（base64 → /upload/image）
 * 返回上传后的文件名（LoadImage 节点 image 参数使用）
 */
async function uploadImageToComfyUI(
  host: string,
  imageData: string,
  authToken?: string
): Promise<{ success: boolean; filename?: string; error?: string }> {
  try {
    // 提取 base64（支持 data:image/png;base64,xxx 或纯 base64）
    const m = imageData.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
    const b64 = m ? m[1] : imageData;
    const buffer = Buffer.from(b64, 'base64');

    // ComfyUI /upload/image 接口：multipart form-data, 字段名 image, 可加 overwrite=1
    const form = new FormData();
    const blob = new Blob([buffer]);
    form.append('image', blob, `input_${Date.now()}.png`);
    form.append('overwrite', 'true');

    const headers: Record<string, string> = {};
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const response = await fetch(`http://${host}/upload/image`, {
      method: 'POST',
      body: form,
      headers,
      // Phase 4：上传超时保护（15s）
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const err = await response.text();
      return { success: false, error: `上传图片失败 HTTP ${response.status}: ${err}` };
    }

    const data = (await response.json()) as { name?: string };
    if (!data.name) {
      return { success: false, error: '上传图片响应缺少文件名' };
    }
    return { success: true, filename: data.name };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '上传图片失败',
    };
  }
}

// ==================== 配置获取 ====================

/**
 * 获取可用的 ComfyUI 连接 (在线的优先)
 */
export async function getAvailableConnection(connectionId?: string): Promise<ConnectionConfig | null> {
  // 无数据库时使用默认配置
  if (!db) {
    if (connectionId && connectionId !== 'default') {
      return null;
    }
    return {
      id: 'default',
      name: '本地 ComfyUI',
      host: COMFYUI_HOST,
      port: parseInt(COMFYUI_PORT),
      enabled: true,
      isDefault: true,
      priority: 0,
      timeout: DEFAULT_TIMEOUT,
    };
  }

  try {
    if (connectionId) {
      const conns = await db
        .select()
        .from(comfyuiConnections)
        .where(and(
          eq(comfyuiConnections.id, connectionId),
          eq(comfyuiConnections.enabled, true)
        ))
        .limit(1);

      if (conns.length > 0) {
        return {
          id: conns[0].id,
          name: conns[0].name,
          host: conns[0].host,
          port: conns[0].port || 8188,
          authToken: conns[0].authToken || undefined,
          enabled: conns[0].enabled || false,
          isDefault: conns[0].isDefault || false,
          priority: conns[0].priority || 0,
          timeout: conns[0].timeout || DEFAULT_TIMEOUT,
        };
      }
    }

    const conns = await db
      .select()
      .from(comfyuiConnections)
      .where(eq(comfyuiConnections.enabled, true))
      .orderBy(comfyuiConnections.priority);

    for (const conn of conns) {
      const isOnline = await checkConnectionOnline(conn.host, conn.port || 8188);
      if (isOnline) {
        return {
          id: conn.id,
          name: conn.name,
          host: conn.host,
          port: conn.port || 8188,
          authToken: conn.authToken || undefined,
          enabled: conn.enabled || false,
          isDefault: conn.isDefault || false,
          priority: conn.priority || 0,
          timeout: conn.timeout || DEFAULT_TIMEOUT,
        };
      }
    }

    if (conns.length > 0) {
      return {
        id: conns[0].id,
        name: conns[0].name,
        host: conns[0].host,
        port: conns[0].port || 8188,
        authToken: conns[0].authToken || undefined,
        enabled: conns[0].enabled || false,
        isDefault: conns[0].isDefault || false,
        priority: conns[0].priority || 0,
        timeout: conns[0].timeout || DEFAULT_TIMEOUT,
      };
    }

    return null;
  } catch (error) {
    console.error('[ComfyUI] 获取连接失败:', error);
    return null;
  }
}

/**
 * 检查连接是否在线
 */
async function checkConnectionOnline(host: string, port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://${host}:${port}/system_stats`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * 获取功能的工作流配置
 */
export async function getWorkflowConfig(featureId: string): Promise<WorkflowConfig | null> {
  // 使用内存数据库
  if (!db) {
    try {
      const config = await memoryDb.configs.findFirst(featureId);
      if (!config) return null;
      return {
        id: config.id,
        featureId: config.featureId,
        workflowJson: config.workflowJson || {},
        nodeMapping: (config.nodeMapping || {}) as WorkflowConfig['nodeMapping'],
        defaultParams: config.defaultParams || {},
        fixedParams: config.fixedParams || {},
        connectionId: config.connectionId || '',
        enabled: config.enabled || false,
      };
    } catch (error) {
      console.error('[ComfyUI] 获取工作流配置失败:', error);
      return null;
    }
  }

  try {
    const configs = await db
      .select()
      .from(comfyuiConfigs)
      .where(and(
        eq(comfyuiConfigs.featureId, featureId),
        eq(comfyuiConfigs.enabled, true)
      ))
      .limit(1);

    if (configs.length === 0) {
      return null;
    }

    const config = configs[0];
    return {
      id: config.id,
      featureId: config.featureId,
      workflowJson: config.workflowJson || {},
      nodeMapping: (config.nodeMapping || {}) as WorkflowConfig['nodeMapping'],
      defaultParams: config.defaultParams || {},
      fixedParams: config.fixedParams || {},
      connectionId: config.connectionId || '',
      enabled: config.enabled || false,
    };
  } catch (error) {
    console.error('[ComfyUI] 获取工作流配置失败:', error);
    return null;
  }
}

// ==================== 主调用函数 ====================

/**
 * 执行 ComfyUI 工作流
 */
export async function callComfyUI(options: ComfyUICallOptions): Promise<ComfyUICallResult> {
  const startTime = Date.now();
  const { featureId } = options;

  // 1. 获取工作流配置
  // oneclick/free/inspiration/tryon 无参考图时切文生图 W1（有图走各自 edit 绑定）
  const hasImage = !!(options.inputImage || options.image ||
    (Array.isArray(options.images) && options.images.length > 0));
  const T2I_FALLBACK = new Set(['oneclick', 'free', 'inspiration', 'tryon']);
  // 配置文件夹覆盖优先（sov 自升级：换 image|video/workflows/<id>.json+mapping 即可）
  const withOverride = (cfg: WorkflowConfig | null, fid: string): WorkflowConfig | null => {
    const ov = readWorkflowOverride(fid);
    if (!ov) return cfg;
    return {
      id: cfg?.id || `config-${fid}`,
      featureId: fid,
      workflowJson: ov.workflowJson as Record<string, any>,
      nodeMapping: ov.nodeMapping as WorkflowConfig['nodeMapping'],
      defaultParams: ov.defaultParams as WorkflowConfig['defaultParams'],
      fixedParams: ov.fixedParams as WorkflowConfig['fixedParams'],
      connectionId: cfg?.connectionId || '',
      enabled: true,
    };
  };
  let workflowConfig = withOverride(await getWorkflowConfig(featureId), featureId);
  if (!hasImage && T2I_FALLBACK.has(featureId) && options.prompt) {
    const t2i = withOverride(await getWorkflowConfig('text2img'), 'text2img');
    if (t2i) {
      workflowConfig = {
        ...t2i,
        fixedParams: { ...t2i.fixedParams, ...(workflowConfig?.fixedParams || {}) },
      };
    }
  }
  
  if (!workflowConfig) {
    return {
      success: false,
      source: 'local',
      error: `功能 ${featureId} 未配置 ComfyUI 工作流，请先在管理后台配置`,
    };
  }

  if (!workflowConfig.workflowJson || Object.keys(workflowConfig.workflowJson).length === 0) {
    return {
      success: false,
      source: 'local',
      error: `功能 ${featureId} 的工作流 JSON 为空，请配置工作流`,
    };
  }

  // 2. 获取可用连接
  const connection = await getAvailableConnection(workflowConfig.connectionId);
  
  if (!connection) {
    return {
      success: false,
      source: 'local',
      error: '没有可用的 ComfyUI 连接，请先添加并检测连接',
    };
  }

  const host = `${connection.host}:${connection.port}`;

  // 3. 检查连接是否在线
  const isOnline = await checkConnectionOnline(connection.host, connection.port);
  if (!isOnline) {
    return {
      success: false,
      source: 'local',
      error: `ComfyUI 连接 ${connection.name} (${host}) 不在线，请检查服务是否启动`,
      usedConnection: {
        id: connection.id,
        name: connection.name,
        host: host,
      },
    };
  }

  // 4. 注入参数到工作流
  //    若含 base64 图片，先上传到 ComfyUI 换取文件名（LoadImage 节点需要）
  const callOptions = { ...options };
  // 多图：images 数组逐张上传，前 3 张注入 image1(inputImage)/image2/image3
  // （Qwen-Edit-Plus 上限 3 张参考图；面板允许更多时超出部分不参与，见配置中心说明）
  const rawImages: string[] = [];
  if (Array.isArray(options.images)) rawImages.push(...options.images.filter((x: any) => typeof x === 'string'));
  if (options.inputImage && !rawImages.includes(options.inputImage)) rawImages.unshift(options.inputImage);
  const uploaded: string[] = [];
  for (const raw of rawImages.slice(0, 3)) {
    if (raw.startsWith('data:')) {
      const upload = await uploadImageToComfyUI(host, raw, connection.authToken);
      if (!upload.success || !upload.filename) {
        return {
          success: false,
          source: 'local',
          error: upload.error || '上传图片失败',
          usedConnection: { id: connection.id, name: connection.name, host },
        };
      }
      uploaded.push(upload.filename);
    } else {
      uploaded.push(raw);
    }
  }
  if (uploaded[0]) callOptions.inputImage = uploaded[0];
  if (uploaded[1]) callOptions.image2 = uploaded[1];
  if (uploaded[2]) callOptions.image3 = uploaded[2];

  const workflow = injectParamsToWorkflow(
    workflowConfig.workflowJson,
    workflowConfig.nodeMapping,
    callOptions,
    workflowConfig.defaultParams,
    workflowConfig.fixedParams
  );

  // 5. 提交执行
  const submitResult = await queuePrompt(host, workflow);
  if (!submitResult.success || !submitResult.promptId) {
    return {
      success: false,
      source: 'local',
      error: submitResult.error || '提交工作流失败',
      usedConnection: {
        id: connection.id,
        name: connection.name,
        host: host,
      },
    };
  }

  // 6. 等待执行完成 —— 严格限制 timeout,避免 ComfyUI 异常时 fallback 链被
  //    5 分钟 polling 拖死 worker。默认 connection.timeout(已 120s),
  //    这里再额外夹一道 30s 上限,逼迫走 fallback / dead_letter。
  const waitBudgetMs = Math.min(connection.timeout || 180000, 300_000);
  const completion = await waitForCompletion(
    host,
    submitResult.promptId,
    waitBudgetMs
  );

  return {
    success: completion.completed,
    source: 'local',
    images: completion.images,
    error: completion.error,
    promptId: submitResult.promptId,
    workflowId: workflowConfig.id,
    executionTimeMs: Date.now() - startTime,
    usedConnection: {
      id: connection.id,
      name: connection.name,
      host: host,
    },
  };
}

/**
 * 检查 ComfyUI 健康状态
 */
export async function checkComfyUIHealth(connectionId?: string): Promise<{
  online: boolean;
  connection?: ConnectionConfig;
  version?: string;
  gpu?: string;
  error?: string;
}> {
  const connection = await getAvailableConnection(connectionId);
  
  if (!connection) {
    return { online: false, error: '没有配置 ComfyUI 连接' };
  }

  const host = `${connection.host}:${connection.port}`;

  try {
    const response = await fetch(`http://${host}/system_stats`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      return { online: false, error: `HTTP ${response.status}`, connection };
    }

    const stats = await response.json();
    return {
      online: true,
      connection,
      version: stats.system?.comfyui_version,
      gpu: stats.devices?.[0]?.name,
    };
  } catch (error) {
    return {
      online: false,
      error: error instanceof Error ? error.message : '连接失败',
      connection,
    };
  }
}
