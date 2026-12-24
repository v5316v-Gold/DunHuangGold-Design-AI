/**
 * 配置文件夹扫描（23功能工作流与配置文件夹方案 · 第一阶段，2026-12-24）
 *
 * 配置目录在项目内 DunHuangGold-Config/，容器内只读挂载 /config（CONFIG_DIR）。
 * 分类结构（2026-12-24 重组）：image/ 生图、video/ 生视频、agent/ 对话，
 * 各含 workflows/<featureId>.json(+.mapping.json) 与 models/；
 * keys/<provider>.key、config.json 在根。旧 agents/agent.json 兼容兜底。
 * sov 自升级入口：配置目录放工作流+mapping 即优先于数据库绑定
 * （readWorkflowOverride），删文件回落数据库。
 *
 * 安全红线：扫描结果只返回 provider 名与是否已配置，绝不返回 Key 内容。
 * Key 原文只有 readProviderKey() 在服务端内部读取。
 * 目录不存在/文件缺失时返回明确的未配置状态，不抛错、不冒充已配置。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

export type ChatBackend = 'ollama' | 'hermes' | 'openclaw' | 'minimax';
export const CHAT_BACKENDS: ChatBackend[] = ['ollama', 'hermes', 'openclaw', 'minimax'];

export interface AgentConfig {
  backend: ChatBackend;
  fallbackOrder: ChatBackend[];
  ollama: { baseUrl: string; model: string };
  hermes: { command: string };
  openclaw: { baseUrl: string };
  minimax: { model: string; models: string[] };
  /** agent.json 是否真实存在并解析成功；false 时为内置默认（未配置） */
  configured: boolean;
  error?: string;
}

export type ConfigCategory = 'image' | 'video' | 'agent';
export interface WorkflowFileStatus { file: string; featureId: string; hasMapping: boolean; category: 'image' | 'video' }
export interface ModelFileStatus { file: string; sizeBytes: number; category: 'image' | 'video' }

export interface ConfigFolderScan {
  configDir: string;
  exists: boolean;
  configJson: { present: boolean; value: Record<string, unknown> | null; error?: string };
  agent: AgentConfig;
  /** 只含 provider 名与状态，绝不含 Key 内容 */
  keys: { provider: string; configured: boolean }[];
  /** 三类分别扫描：生图/生视频各有 workflows+models，agent 为对话配置 */
  categories: {
    image: { workflows: WorkflowFileStatus[]; models: ModelFileStatus[] };
    video: { workflows: WorkflowFileStatus[]; models: ModelFileStatus[] };
    agent: { configured: boolean; backend: ChatBackend };
  };
  /** 兼容旧调用方：image+video 合并 */
  workflows: WorkflowFileStatus[];
  models: ModelFileStatus[];
}

/** 配置文件夹工作流覆盖（sov 自升级入口）：有 JSON+mapping 且解析成功才返回 */
export interface WorkflowOverride {
  featureId: string;
  category: 'image' | 'video';
  workflowJson: Record<string, unknown>;
  nodeMapping: Record<string, unknown>;
  defaultParams: Record<string, unknown>;
  fixedParams: Record<string, unknown>;
}

export function getConfigDir(): string {
  return process.env.CONFIG_DIR || join(process.cwd(), 'DunHuangGold-Config');
}

function readJsonFile(path: string): { present: boolean; value: Record<string, unknown> | null; error?: string } {
  if (!existsSync(path)) return { present: false, value: null };
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    return { present: true, value: parsed && typeof parsed === 'object' ? parsed : null };
  } catch (err) {
    return { present: true, value: null, error: `JSON 解析失败: ${(err as Error).message}` };
  }
}

const DEFAULT_AGENT: Omit<AgentConfig, 'configured' | 'error'> = {
  backend: 'ollama',
  fallbackOrder: ['ollama', 'minimax'],
  ollama: { baseUrl: 'http://host.docker.internal:11434', model: 'qwen4-35b-a3b' },
  hermes: { command: 'hermes' },
  openclaw: { baseUrl: 'http://host.docker.internal:18789' },
  minimax: { model: 'MiniMax-M4', models: ['MiniMax-M4', 'MiniMax-M4-Highspeed', 'MiniMax-M3.1-Flash', 'MiniMax-M3'] },
};

function asBackend(v: unknown): ChatBackend | null {
  return typeof v === 'string' && (CHAT_BACKENDS as string[]).includes(v) ? (v as ChatBackend) : null;
}

/** 读取 agents/agent.json；缺失/损坏时返回内置默认并标 configured=false，不冒充已配置。 */
export function readAgentConfig(configDir: string = getConfigDir()): AgentConfig {
  // 新路径 agent/agent.json 优先，旧 agents/agent.json 兼容兜底
  let file = readJsonFile(join(configDir, 'agent', 'agent.json'));
  if (!file.present) file = readJsonFile(join(configDir, 'agents', 'agent.json'));
  if (!file.present || !file.value) {
    return { ...structuredClone(DEFAULT_AGENT), configured: false, error: file.error || 'agent/agent.json 未找到，使用内置默认（ollama → minimax）' };
  }
  const v = file.value as Record<string, unknown> & { backend?: unknown; fallbackOrder?: unknown; ollama?: Record<string, unknown>; hermes?: Record<string, unknown>; openclaw?: Record<string, unknown>; minimax?: Record<string, unknown> };
  const backend = asBackend(v.backend) || DEFAULT_AGENT.backend;
  const fallbackOrder = Array.isArray(v.fallbackOrder)
    ? [...new Set(v.fallbackOrder.map(asBackend).filter(Boolean) as ChatBackend[])]
    : [...DEFAULT_AGENT.fallbackOrder];
  return {
    backend,
    fallbackOrder: fallbackOrder.length ? fallbackOrder : [backend],
    ollama: {
      baseUrl: String(v.ollama?.baseUrl || DEFAULT_AGENT.ollama.baseUrl).replace(/\/$/, ''),
      model: String(v.ollama?.model || DEFAULT_AGENT.ollama.model),
    },
    hermes: { command: String(v.hermes?.command || DEFAULT_AGENT.hermes.command) },
    openclaw: { baseUrl: String(v.openclaw?.baseUrl || DEFAULT_AGENT.openclaw.baseUrl).replace(/\/$/, '') },
    minimax: {
      model: String(v.minimax?.model || DEFAULT_AGENT.minimax.model),
      models: Array.isArray(v.minimax?.models) && v.minimax.models.length
        ? v.minimax.models.map(String)
        : [...new Set([String(v.minimax?.model || DEFAULT_AGENT.minimax.model), ...DEFAULT_AGENT.minimax.models])],
    },
    configured: true,
  };
}

/**
 * 服务端内部读 Key：keys/<provider>.key 优先，env 兜底。
 * 返回值绝不能进入任何 API 响应/日志。
 */
export function readProviderKey(provider: string, configDir: string = getConfigDir()): string {
  const safe = provider.toLowerCase().replace(/[^a-z0-9-]/g, '');
  const keyPath = join(configDir, 'keys', `${safe}.key`);
  if (existsSync(keyPath)) {
    const content = readFileSync(keyPath, 'utf8').trim().split(/\r?\n/)[0]?.trim() || '';
    if (content) return content;
  }
  const envName = `${safe.replace(/-/g, '_').toUpperCase()}_API_KEY`;
  return process.env[envName] || '';
}

function scanCategory(configDir: string, category: 'image' | 'video') {
  const workflows: WorkflowFileStatus[] = [];
  const models: ModelFileStatus[] = [];
  const wfDir = join(configDir, category, 'workflows');
  if (existsSync(wfDir)) {
    const names = readdirSync(wfDir).sort();
    for (const name of names) {
      if (!name.endsWith('.json') || name.endsWith('.mapping.json')) continue;
      const featureId = name.slice(0, -5);
      workflows.push({ file: name, featureId, hasMapping: names.includes(`${featureId}.mapping.json`), category });
    }
  }
  const modelsDir = join(configDir, category, 'models');
  if (existsSync(modelsDir)) {
    for (const name of readdirSync(modelsDir).sort()) {
      if (name === 'README.md') continue;
      try {
        const st = statSync(join(modelsDir, name));
        models.push({ file: name, sizeBytes: st.isDirectory() ? 0 : st.size, category });
      } catch { /* 跳过不可读项 */ }
    }
  }
  return { workflows, models };
}

/**
 * 读配置文件夹工作流覆盖：image/workflows 或 video/workflows 下
 * <featureId>.json + <featureId>.mapping.json 都在且解析成功才生效，
 * 否则返回 null 回落数据库绑定（不冒充已配置）。
 */
export function readWorkflowOverride(featureId: string, configDir: string = getConfigDir()): WorkflowOverride | null {
  const safe = featureId.replace(/[^a-zA-Z0-9-]/g, '');
  if (!safe) return null;
  for (const category of ['image', 'video'] as const) {
    const wf = readJsonFile(join(configDir, category, 'workflows', `${safe}.json`));
    const mapping = readJsonFile(join(configDir, category, 'workflows', `${safe}.mapping.json`));
    if (!wf.present || !wf.value || !mapping.present || !mapping.value) continue;
    const m = mapping.value as Record<string, unknown>;
    return {
      featureId: safe,
      category,
      workflowJson: wf.value,
      nodeMapping: (m.nodeMapping || {}) as Record<string, unknown>,
      defaultParams: (m.defaultParams || {}) as Record<string, unknown>,
      fixedParams: (m.fixedParams || {}) as Record<string, unknown>,
    };
  }
  return null;
}

/** 扫描整个配置目录（image/video/agent 三类）。只读，不写任何文件。 */
export function scanConfigFolder(configDir: string = getConfigDir()): ConfigFolderScan {
  const exists = existsSync(configDir);
  const keys: ConfigFolderScan['keys'] = [];
  if (exists) {
    const keysDir = join(configDir, 'keys');
    if (existsSync(keysDir)) {
      for (const name of readdirSync(keysDir).sort()) {
        if (!name.endsWith('.key')) continue;
        const provider = name.slice(0, -4);
        // 只判断非空，内容不读进扫描结果
        let configured = false;
        try {
          configured = readFileSync(join(keysDir, name), 'utf8').trim().length > 0;
        } catch { configured = false; }
        keys.push({ provider, configured });
      }
    }
  }
  const image = exists ? scanCategory(configDir, 'image') : { workflows: [], models: [] };
  const video = exists ? scanCategory(configDir, 'video') : { workflows: [], models: [] };
  const agent = readAgentConfig(configDir);
  return {
    configDir,
    exists,
    configJson: readJsonFile(join(configDir, 'config.json')),
    agent,
    keys,
    categories: {
      image,
      video,
      agent: { configured: agent.configured, backend: agent.backend },
    },
    workflows: [...image.workflows, ...video.workflows],
    models: [...image.models, ...video.models],
  };
}
