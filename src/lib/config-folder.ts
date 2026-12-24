/**
 * 配置文件夹扫描（23功能工作流与配置文件夹方案 · 第一阶段，2026-12-24）
 *
 * 配置目录在项目内 DunHuangGold-Config/，容器内只读挂载 /config（CONFIG_DIR）。
 * 结构：config.json / agents/agent.json / keys/<provider>.key /
 *       workflows/<featureId>.json(+.mapping.json) / models/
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
  minimax: { model: string };
  /** agent.json 是否真实存在并解析成功；false 时为内置默认（未配置） */
  configured: boolean;
  error?: string;
}

export interface ConfigFolderScan {
  configDir: string;
  exists: boolean;
  configJson: { present: boolean; value: Record<string, unknown> | null; error?: string };
  agent: AgentConfig;
  /** 只含 provider 名与状态，绝不含 Key 内容 */
  keys: { provider: string; configured: boolean }[];
  workflows: { file: string; featureId: string; hasMapping: boolean }[];
  models: { file: string; sizeBytes: number }[];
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
  minimax: { model: 'MiniMax-M2.5' },
};

function asBackend(v: unknown): ChatBackend | null {
  return typeof v === 'string' && (CHAT_BACKENDS as string[]).includes(v) ? (v as ChatBackend) : null;
}

/** 读取 agents/agent.json；缺失/损坏时返回内置默认并标 configured=false，不冒充已配置。 */
export function readAgentConfig(configDir: string = getConfigDir()): AgentConfig {
  const file = readJsonFile(join(configDir, 'agents', 'agent.json'));
  if (!file.present || !file.value) {
    return { ...structuredClone(DEFAULT_AGENT), configured: false, error: file.error || 'agents/agent.json 未找到，使用内置默认（ollama → minimax）' };
  }
  const v = file.value as Record<string, any>;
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
    minimax: { model: String(v.minimax?.model || DEFAULT_AGENT.minimax.model) },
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

/** 扫描整个配置目录。只读，不写任何文件。 */
export function scanConfigFolder(configDir: string = getConfigDir()): ConfigFolderScan {
  const exists = existsSync(configDir);
  const keys: ConfigFolderScan['keys'] = [];
  const workflows: ConfigFolderScan['workflows'] = [];
  const models: ConfigFolderScan['models'] = [];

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
    const wfDir = join(configDir, 'workflows');
    if (existsSync(wfDir)) {
      const names = readdirSync(wfDir).sort();
      for (const name of names) {
        if (!name.endsWith('.json') || name.endsWith('.mapping.json')) continue;
        const featureId = name.slice(0, -5);
        workflows.push({ file: name, featureId, hasMapping: names.includes(`${featureId}.mapping.json`) });
      }
    }
    const modelsDir = join(configDir, 'models');
    if (existsSync(modelsDir)) {
      for (const name of readdirSync(modelsDir).sort()) {
        if (name === 'README.md') continue;
        try {
          const st = statSync(join(modelsDir, name));
          models.push({ file: name, sizeBytes: st.isDirectory() ? 0 : st.size });
        } catch { /* 跳过不可读项 */ }
      }
    }
  }

  return {
    configDir,
    exists,
    configJson: readJsonFile(join(configDir, 'config.json')),
    agent: readAgentConfig(configDir),
    keys,
    workflows,
    models,
  };
}
