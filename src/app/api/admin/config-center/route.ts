/**
 * GET /api/admin/config-center
 * 配置中心：扫描项目内 DunHuangGold-Config/（容器 /config），
 * 返回扫描结果 + 23功能状态表。只报状态，绝不返回 Key 内容。
 * 鉴权照抄 /api/admin/system 模式（getCurrentUser + role=admin）。
 */
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { scanConfigFolder, readProviderKey } from '@/lib/config-folder';
import { featureConfigs } from '@/config/api-config';
import { randomUUID } from 'crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 每功能执行方式与依赖（方案 2026-12-24：9条ComfyUI工作流+2本地程序+1对话链） */
const EXECUTION: Record<string, { mode: string; workflow: string | null; keyProvider: string | null; note: string }> = {
  'text2img': { mode: 'ComfyUI', workflow: 'W1 Qwen-Image2.1文生图', keyProvider: null, note: '已对齐，待真机复测' },
  'oneclick': { mode: 'ComfyUI', workflow: 'W1/W2', keyProvider: null, note: '' },
  'free': { mode: 'ComfyUI', workflow: 'W1/W2', keyProvider: null, note: '' },
  'inspiration': { mode: 'ComfyUI', workflow: 'W2 Qwen-Edit多参考图', keyProvider: null, note: '' },
  'refine': { mode: 'ComfyUI', workflow: 'W2 Qwen-Edit', keyProvider: null, note: '' },
  'blend': { mode: 'ComfyUI', workflow: 'W2 多图版', keyProvider: null, note: '' },
  'sketch': { mode: 'ComfyUI', workflow: 'W2 + 线稿模板', keyProvider: null, note: '' },
  'tryon': { mode: 'ComfyUI', workflow: 'W2 + 佩戴模板', keyProvider: null, note: '' },
  'watermark': { mode: 'ComfyUI', workflow: 'W2 修复模板', keyProvider: null, note: '' },
  'relief': { mode: 'ComfyUI', workflow: 'W3 灰度高度图', keyProvider: null, note: '' },
  'relief-lines': { mode: 'ComfyUI+程序', workflow: 'W3 + 矢量线提取', keyProvider: null, note: '矢量程序待接' },
  'vector-line': { mode: '本地程序', workflow: null, keyProvider: null, note: 'potrace/vtracer 待装' },
  'image3d': { mode: 'ComfyUI', workflow: 'W4 Trellis2/Pixal3D', keyProvider: null, note: '' },
  '2dto3d': { mode: 'ComfyUI', workflow: 'W4 TripoSplat', keyProvider: null, note: '' },
  'jcad-convert': { mode: '本地程序', workflow: null, keyProvider: null, note: '.jcd 转换待开发' },
  'multiview': { mode: 'ComfyUI', workflow: 'W5 多视图LoRA', keyProvider: null, note: 'LoRA 待下载核实' },
  'removebg': { mode: 'ComfyUI', workflow: 'W6 RMBG/BiRefNet', keyProvider: null, note: '模型待下载' },
  'upscale': { mode: 'ComfyUI', workflow: 'W7 SeedVR2', keyProvider: null, note: '' },
  'text2video': { mode: 'ComfyUI/API', workflow: 'W8 MiniMax H3文生视频', keyProvider: 'seedance', note: '本地H3或云端API' },
  'img2video': { mode: 'ComfyUI/API', workflow: 'W9 H3图生视频', keyProvider: 'seedance', note: '本地H3或云端API' },
  'img2video-v2': { mode: 'ComfyUI/API', workflow: 'W9 首尾帧版', keyProvider: 'seedance', note: '本地H3或云端API' },
  'video-sd25': { mode: 'API', workflow: null, keyProvider: 'seedance', note: '待 provider 选型与 Key' },
  'dialogue': { mode: '本地LLM/Agent/API', workflow: null, keyProvider: 'minimax', note: '后端由 agent/agent.json 决定' },
};

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  if (!user || user.role !== 'admin') {
    return NextResponse.json(
      { requestId: `req_${randomUUID()}`, success: false, error: '权限不足' },
      { status: 403 }
    );
  }

  const scan = scanConfigFolder();
  const placed = new Map(scan.workflows.map((w) => [w.featureId, w]));
  const VIDEO = new Set(['text2video', 'img2video', 'img2video-v2', 'video-sd25']);

  const features = featureConfigs.map((f) => {
    const exec = EXECUTION[f.id] || { mode: '未登记', workflow: null, keyProvider: null, note: '' };
    const category = f.id === 'dialogue' ? 'agent' : VIDEO.has(f.id) ? 'video' : 'image';
    const placedWf = placed.get(f.id);
    /** 来源：配置文件夹（JSON+mapping 齐）/ 数据库绑定 / 未配置 */
    const source = f.id === 'dialogue'
      ? (scan.agent.configured ? 'config' : 'none')
      : placedWf?.hasMapping ? 'config' : exec.workflow ? 'database' : 'none';
    return {
      id: f.id,
      name: f.name,
      group: f.group,
      category,
      source,
      mode: exec.mode,
      workflow: exec.workflow,
      /** image|video/workflows/<id>.json 是否已放入配置文件夹 */
      workflowFilePlaced: !!placedWf,
      keyProvider: exec.keyProvider,
      /** null = 该功能不依赖 Key；boolean = keys 文件或 env 是否已配置（不含内容） */
      keyConfigured: exec.keyProvider ? readProviderKey(exec.keyProvider).length > 0 : null,
      note: exec.note,
    };
  });

  return NextResponse.json({
    requestId: `req_${randomUUID()}`,
    success: true,
    data: { scan, features },
  });
}
