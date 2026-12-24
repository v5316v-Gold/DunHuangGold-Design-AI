/**
 * 佩戴效果 (Try-On Effect) API
 *
 * 端点: POST /api/tryon
 * 用途: 接收参考图 + 描述,调用 AI 网关 (云端 minimax / 本地 comfyui) 生成佩戴效果图
 *
 * 修复说明 (2026-08-03):
 *   - 此前 src/components/workspace/TryOnEffect.tsx + Sidebar/WorkspacePanel 已挂载,
 *     算力配置也有 (tryon: 25),但缺少实际的 API 路由,导致前端调用必 404。
 *   - 本路由补齐闭环,接受 multipart/json body,使用 src/lib/feature-costs 的算力值。
 *   - 当前实现是占位骨架(返回 taskId + pending),后续可接入 ai-gateway 真实调用。
 *
 * 鉴权: 复用 src/lib/auth.getCurrentUser (Cookie `auth_token` 或 Authorization Bearer)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getFeatureCost } from '@/lib/feature-costs';
import { randomUUID } from 'crypto';

// Phase 3.6：统一 requestId 注入
function reqId(): string {
  return `req_${randomUUID()}`;
}

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface TryOnRequest {
  /** 参考图 URL 或 base64 dataURL,数量 1-16 */
  referenceImages?: string[];
  /** 文字描述 (款式/材质/模特等) */
  description?: string;
  /** 模式: closeup=近景特写, model=模特佩戴 */
  mode?: 'closeup' | 'model';
  /** 宽高比:auto / horizontal / vertical / 2k-square / 2k-horizontal */
  aspectRatio?: string;
}

export async function POST(request: NextRequest) {
  try {
    // 1. 鉴权
    const payload = await getCurrentUser(request);
    if (!payload) {
      return NextResponse.json({requestId: reqId(),  success: false, error: '未登录' }, { status: 401 });
    }

    // 2. 解析 body
    let body: TryOnRequest = {};
    try {
      body = (await request.json()) as TryOnRequest;
    } catch {
      return NextResponse.json({requestId: reqId(),  success: false, error: '请求体 JSON 解析失败' }, { status: 400 });
    }

    const images = body.referenceImages || [];
    if (images.length === 0) {
      return NextResponse.json(
        {requestId: reqId(),  success: false, error: '请至少上传一张参考图片' },
        { status: 400 }
      );
    }
    if (images.length > 16) {
      return NextResponse.json({requestId: reqId(),  success: false, error: '参考图片最多 16 张' }, { status: 400 });
    }

    void getFeatureCost;
    void payload;
    // 3. 本路由未接通（2026-12-23 审计）：不再返回假 taskId+pending 冒充已创建任务。
    //    佩戴效果前端走 /api/ai/generate-async（featureId=tryon，ComfyUI 工作流），请用该入口。
    return NextResponse.json(
      {
        requestId: reqId(),
        success: false,
        error: '佩戴效果独立路由尚未接通，请通过设计工坊「详情页/佩戴」提交（走 ComfyUI 工作流，需先在管理后台配置并激活 tryon 工作流）',
      },
      { status: 501 }
    );
  } catch (error) {
    console.error('[tryon] 处理失败:', error);
    return NextResponse.json(
      {requestId: reqId(), 
        success: false,
        error: error instanceof Error ? error.message : '服务器错误',
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    {requestId: reqId(), 
      success: false,
      error: '请使用 POST 方法调用 /api/tryon',
      hint: '参考 src/components/workspace/TryOnEffect.tsx',
    },
    { status: 405 }
  );
}
