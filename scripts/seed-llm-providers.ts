/**
 * Seed LLM Providers
 *
 * 数据源：system_settings 表的 jsonb value 字段（key = 'cloud_connections'）
 * 写入：MiniMax + DeepSeek 两个 LLM 连接
 *
 * 运行：pnpm tsx scripts/seed-llm-providers.ts
 */

import * as dotenv from 'dotenv';
import path from 'path';

// 与 scripts/backup-db.ts 等保持一致：显式加载 .env.local（tsx 不会自动加载）
// 注意：ESM 的 import 会被提升到所有语句之前求值，所以必须先 dotenv，
// 再在 main() 里动态 import '@/db'（否则 DATABASE_URL 未注入，db 为 null）
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const CLOUD_CONNECTIONS_KEY = 'cloud_connections';

const SEED_LLM_CONNS: Record<string, any> = {
  'llm-minimax-main': {
    id: 'llm-minimax-main',
    name: 'MiniMax (China) - 主账号',
    provider: 'minimax',
    providerLabel: 'MiniMax (China)',
    apiKey: process.env.MINIMAX_API_KEY || '',
    endpoint: 'https://api.minimax.chat/v1',
    model: 'MiniMax-M3',
    enabled: Boolean(process.env.MINIMAX_API_KEY),
    isDefault: true,
    timeout: 60000,
    availableModels: [
      { id: 'MiniMax-M2', label: 'MiniMax-M2', enabled: false },
      { id: 'MiniMax-M2.1', label: 'MiniMax-M2.1', enabled: false },
      { id: 'MiniMax-M2.1-highspeed', label: 'MiniMax-M2.1-highspeed', enabled: false },
      { id: 'MiniMax-M2.5', label: 'MiniMax-M2.5', enabled: false },
      { id: 'MiniMax-M2.5-highspeed', label: 'MiniMax-M2.5-highspeed', enabled: false },
      { id: 'MiniMax-M2.7', label: 'MiniMax-M2.7', enabled: false },
      { id: 'MiniMax-M2.7-highspeed', label: 'MiniMax-M2.7-highspeed', enabled: true },
      { id: 'MiniMax-M3', label: 'MiniMax-M3', enabled: true },
    ],
  },
  'llm-deepseek-main': {
    id: 'llm-deepseek-main',
    name: 'DeepSeek - 主账号',
    provider: 'deepseek',
    providerLabel: 'DeepSeek',
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    endpoint: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    enabled: Boolean(process.env.DEEPSEEK_API_KEY),
    isDefault: false,
    timeout: 60000,
    availableModels: [
      // 现行模型（官方 API 2026-09）
      { id: 'deepseek-flash', label: 'deepseek-flash (V4.1 · 原生多模态)', enabled: true },
      { id: 'deepseek-v4-pro', label: 'deepseek-v4-pro (V4 Pro · 1M 上下文)', enabled: true },
      // 兼容别名：官方暂时路由到 V4.1 Flash
      { id: 'deepseek-v4-flash', label: 'deepseek-v4-flash (别名 → V4.1 Flash)', enabled: true },
      { id: 'deepseek-v4-flash-vision-exp', label: 'deepseek-v4-flash-vision-exp (别名 → V4.1 Flash)', enabled: true },
      // 已停用：2026-07-24 官方下线，调用直接报 model not found
      { id: 'deepseek-chat', label: 'deepseek-chat (已停用 2026-07-24)', enabled: false },
      { id: 'deepseek-reasoner', label: 'deepseek-reasoner (已停用 2026-07-24)', enabled: false },
    ],
  },
};

async function main() {
  // 动态导入：确保上面的 dotenv.config 已把 DATABASE_URL 注入 process.env
  const { db, schema } = await import('@/db');
  const { eq } = await import('drizzle-orm');

  if (!db) {
    console.error('❌ 数据库未连接');
    process.exit(1);
  }

  // 读现有 cloud_connections
  const existing = await db
    .select()
    .from(schema.systemSettings)
    .where(eq(schema.systemSettings.key, CLOUD_CONNECTIONS_KEY))
    .limit(1);

  let conns: Record<string, any> = {};
  if (existing.length > 0 && existing[0].value) {
    conns = (existing[0].value as Record<string, any>) || {};
  }

  // merge（不覆盖其他连接，只添加/更新 llm-*）
  for (const [id, conn] of Object.entries(SEED_LLM_CONNS)) {
    conns[id] = conn;
  }

  if (existing.length > 0) {
    await db
      .update(schema.systemSettings)
      .set({ value: conns, updatedAt: new Date() })
      .where(eq(schema.systemSettings.key, CLOUD_CONNECTIONS_KEY));
    console.log('✓ cloud_connections updated');
  } else {
    await db.insert(schema.systemSettings).values({
      key: CLOUD_CONNECTIONS_KEY,
      value: conns,
      description: '云端AI服务连接配置（含 LLM）',
    });
    console.log('✓ cloud_connections inserted');
  }

  console.log(`\n已 seed ${Object.keys(SEED_LLM_CONNS).length} 个 LLM provider：`);
  for (const [id, conn] of Object.entries(SEED_LLM_CONNS)) {
    const enabledModels = (conn.availableModels as any[]).filter((m) => m.enabled).length;
    console.log(
      `  - ${id}: provider=${conn.provider} enabled=${conn.enabled} 启用模型=${enabledModels}/${conn.availableModels.length}`
    );
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Seed 失败:', err);
  process.exit(1);
});
