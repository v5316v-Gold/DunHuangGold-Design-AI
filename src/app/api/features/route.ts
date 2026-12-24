import { NextResponse } from 'next/server';
import { db } from '@/db';
import { features } from '@/db/schema/features';
import { FEATURE_DEFINITIONS, FEATURE_LIST } from '@/config/features';
import { randomUUID } from 'crypto';

// Phase 3.6：统一 requestId 注入（envelope 可追踪性）
function reqId(): string {
  return `req_${randomUUID()}`;
}

export const dynamic = 'force-dynamic';

/**
 * GET /api/features
 * 公开功能列表（Sidebar / WorkspacePanel 共用）
 *
 * 数据源优先级：
 *   1. DB features 表（enabled=true）
 *   2. 静态 FEATURE_DEFINITIONS（开发/Dev fallback）
 *
 * 修复 2026-08-04：原代码 if (db) 走 DB 分支，但 db 已被 module-load 创建，
 * 即使无 DATABASE_URL。DB query 失败会抛错导致 500。
 * 现在 try-catch 兜底，确保 fallback 永远生效。
 */
export async function GET() {
  // 1. 尝试 DB
  try {
    if (db) {
      const rows = await db.select().from(features);
      if (rows.length > 0) {
        // 以静态 23 功能为基底合并 DB 行：旧库缺行/分组过期时侧边栏仍齐全，
        // DB 只覆盖开关、分组、排序等运营字段（2026-12-24 真机发现侧边栏只剩14个）。
        const byId = new Map(rows.map((r) => [r.id, r]));
        const merged = FEATURE_LIST.map(({ id, order }) => {
          const base = { ...FEATURE_DEFINITIONS[id], order, sortOrder: order, enabled: true };
          const row = byId.get(id);
          if (!row) return base;
          const { cost: _c, workflowId: _w, loras: _l, ...safe } = row;
          return {
            ...base,
            ...safe,
            // DB 分组为空时不覆盖前端兜底分组
            displayGroup: safe.displayGroup ?? undefined,
            sortOrder: safe.sortOrder ?? order,
          };
        });
        return NextResponse.json({
          requestId: reqId(), success: true,
          data: { features: merged, source: 'database-merged-static' },
          error: null,
          meta: {},
        });
      }
      // DB 通了但表为空：继续 fallback
    }
  } catch (err) {
    // DB query 失败（连接错误/表不存在/超时）→ fallback
    console.warn('[api/features] DB query 失败,使用静态 fallback:', (err as Error).message);
  }

  // 2. 静态 fallback（开发环境 / DB 不可用时）
  return NextResponse.json({
    requestId: reqId(), success: true,
    data: {
      features: FEATURE_LIST.map(({ id, order }) => ({ ...FEATURE_DEFINITIONS[id], order })),
      source: 'static-fallback',
    },
    error: null,
    meta: {},
  });
}
