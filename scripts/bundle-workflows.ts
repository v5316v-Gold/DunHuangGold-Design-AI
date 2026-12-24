/**
 * scripts/bundle-workflows.ts
 *
 * 真实把 assets/comfyui-workflows/ 下 16 个 workflow JSON 在本地打包成一个
 * `comfyui_configs` upsert 批量 — 跑 8 项门禁 + 写 workflow_versions。
 *
 * 设计:
 *   1) 不依赖 web 路由,直接读 DB(因为 web 容器里的代码可能还未 rebuild)
 *   2) 使用真实的 8 项 gate(lib/comfyui/workflow-gate.runGate)
 *   3) 成功 = workflow_configs.active_version_id 指向新 version
 *
 * 用法:
 *   pnpm tsx scripts/bundle-workflows.ts
 *   BASE_URL=https://host pnpm tsx scripts/bundle-workflows.ts   # 通过 web API
 */

import { db } from '@/db';
import { sql } from 'drizzle-orm';
import { comfyuiConfigs, comfyuiConnections } from '@/db/schema/_tables';
import { features } from '@/db/schema/features';
import { eq } from 'drizzle-orm';
import { runGate } from '@/lib/comfyui/workflow-gate';
import { createWorkflowVersion, activateWorkflowVersion } from '@/lib/comfyui/workflow-gate';
import { promises as fs } from 'fs';
import { join } from 'path';

interface Spec {
  featureId: string;
  workflowFile: string;
  description: string;
  /** 自定义 output mapping */
  outputMapping: Record<string, unknown>;
  /** 自定义 input mapping */
  inputMapping: Record<string, unknown>;
  /** 默认参数 */
  defaultParams: Record<string, unknown>;
  /** 固定参数（提示词模板等） */
  fixedParams?: Record<string, unknown>;
}

// 16 个 design features 都用真实的 minial workflow;comfyui_configs 行由 seed-comfyui-bindings 已经创建
// 包含: text2img / refine / blend / oneclick / multiview / sketch / free /
//        relief / image3d / 2dto3d / removebg / upscale / watermark /
//        tryon / text2video / img2video
//
// 对话(dialogue)由 HermesAgentExecutor 处理,不归 comfyui_configs
const SPECS: Spec[] = [
  // 13 个 R1 已存在的 binding(它们绑定的 workflowJSON 已在数据库里)
  { featureId: 'refine', workflowFile: 'qwen-edit.json', description: '产品精修（Qwen-Edit 2509）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "产品精修：保持产品主体造型、材质与颜色完全不变，去除瑕疵与杂乱背景，背景改为干净纯白， studio 产品摄影光影，细节锐利高清"} },
  { featureId: 'blend', workflowFile: 'qwen-edit-multi.json', description: '多图融合（Qwen-Edit 2509 多图）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0], "image2": ["14", 0], "image3": ["15", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "多图融合：将参考图中的主体元素自然融合为一张完整画面，光影、透视与色调统一，主体清晰完整"} },
  { featureId: 'oneclick', workflowFile: 'qwen-edit-multi.json', description: '一键设计（Qwen-Edit 2509 多图/无图切文生图）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0], "image2": ["14", 0], "image3": ["15", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "一键设计：基于参考图进行首饰设计再创作，保留敦煌纹样元素，24K黄金材质，产品摄影，正面视图，纯白背景"} },
  { featureId: 'multiview', workflowFile: 'qwen-edit-multiview.json', description: '生成多视图（Qwen-Edit 2509+Multiple-angles LoRA）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "生成多视图：同一主体的四视图（正面、侧面、背面、45度角）横向排列，造型材质完全一致，纯白背景，产品摄影"} },
  { featureId: 'sketch', workflowFile: 'qwen-edit.json', description: '线稿/写实（Qwen-Edit 2509）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"conditionalTemplates": {"param": "mode", "map": {"sketch2real": "线稿转写实：将这张线稿转化为写实产品照片，保持线条结构与造型不变，赋予真实材质、光影与质感，纯白背景", "real2sketch": "写实转线稿：将这张图片转化为黑白线稿，只保留轮廓线与结构线，线条干净流畅，纯白背景，无阴影无灰阶填充"}}} },
  { featureId: 'free', workflowFile: 'qwen-edit-multi.json', description: '自由创作区（Qwen-Edit 2509 多图/无图切文生图）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0], "image2": ["14", 0], "image3": ["15", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "自由创作：基于参考图按要求创作，画面完整精致"} },
  { featureId: 'relief', workflowFile: 'qwen-edit.json', description: '图片转浮雕（Qwen-Edit 2509 灰度高度图）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"conditionalTemplates": {"param": "reliefType", "map": {"浅浮雕": "图片转浅浮雕高度图：将主体转化为灰度高度图，背景纯黑，主体以低对比度灰阶表现浅浮雕起伏，边缘平滑，无颜色无纹理噪点", "中浮雕": "图片转中浮雕高度图：将主体转化为灰度高度图，背景纯黑，主体以中等对比度灰阶表现浮雕起伏层次，边缘平滑，无颜色无纹理噪点", "高浮雕": "图片转高浮雕高度图：将主体转化为灰度高度图，背景纯黑，主体以高对比度灰阶表现强烈浮雕起伏，层次分明，边缘平滑，无颜色无纹理噪点"}}} },
  { featureId: 'image3d', workflowFile: 'text2img.json', description: '图转3D模型(共用 text2img workflow;TripoSplat 替换)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  { featureId: '2dto3d', workflowFile: 'qwen-edit.json', description: '图像转立体化（Qwen-Edit 2509）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "图像转立体化：将平面主体转化为立体浮雕效果，保留原造型与纹样，增加真实厚度与光影层次，纯白背景"} },
  { featureId: 'removebg', workflowFile: 'text2img.json', description: '移除背景(未接通:本地缺RMBG模型,保持禁用引导)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  { featureId: 'upscale', workflowFile: 'seedvr2-upscale.json', description: '模糊变高清（SeedVR2 7B）', outputMapping: { image: ['5', 0] }, inputMapping: {"inputImage": ["1", 0], "resolution": ["4", 0], "seed": ["4", 0]}, defaultParams: {"resolution": 2048}, fixedParams: {} },
  { featureId: 'watermark', workflowFile: 'qwen-edit.json', description: '一键去水印（Qwen-Edit 2509）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "一键去水印：去除画面中所有水印、文字标记与logo，其余内容保持完全不变，修复区域自然无痕"} },
  // 缺 4 行: 由 bundle-workflows 补上
  { featureId: 'text2img', workflowFile: 'text2img-qwen21.json', description: '文案生图（Qwen-Image 2.1 本地，中文提示词）', outputMapping: { image: ['8', 0] }, inputMapping: { prompt: ['4', 0], negativePrompt: ['4', 1], width: ['5', 0], height: ['5', 1], seed: ['6', 0] }, defaultParams: { width: 1024, height: 1024, steps: 25, cfg: 1 } },
  { featureId: 'tryon', workflowFile: 'qwen-edit-multi.json', description: '详情页/佩戴（Qwen-Edit 2509 多图）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0], "image2": ["14", 0], "image3": ["15", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"conditionalTemplates": {"param": "mode", "map": {"产品详情页": "产品详情页主图：保持产品主体不变，置于高级感场景中，突出材质与工艺细节，电商详情页摄影风格", "模特佩戴": "模特佩戴图：将参考图中的首饰自然佩戴在模特身上，尺寸比例真实，光影与肤色协调，突出首饰主体"}}, "promptPrefix": "详情页/佩戴：保持产品主体造型与材质不变，生成高级感产品展示图，突出工艺细节"} },
  { featureId: 'text2video', workflowFile: 'text2img.json', description: 'SD 2.0视频(共用,演示阶段)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  { featureId: 'img2video', workflowFile: 'text2img.json', description: '图转视频V1(共用,演示阶段)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  // 2026-12-09 新增 6 个功能（对齐创觉智能工坊）：暂共用 text2img workflow 占位，真实工作流按改造优先级逐个替换
  { featureId: 'relief-lines', workflowFile: 'text2img.json', description: '带线浮雕(共用,占位;目标:高度图+矢量线 VS3D/JDP/DXF)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  { featureId: 'jcad-convert', workflowFile: 'text2img.json', description: 'JCAD格式转换(共用,占位;目标:.jcd→STL/OBJ/GLB 工程转换,非生图)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  { featureId: 'inspiration', workflowFile: 'qwen-edit-multi.json', description: '灵感创作（Qwen-Edit 2509 多图/无图切文生图）', outputMapping: { image: ['13', 0] }, inputMapping: {"prompt": ["6", 0], "negativePrompt": ["7", 0], "width": ["5", 0], "height": ["5", 1], "seed": ["11", 0], "inputImage": ["4", 0], "image2": ["14", 0], "image3": ["15", 0]}, defaultParams: {"width": 1024, "height": 1024, "steps": 20, "cfg": 2.5}, fixedParams: {"promptPrefix": "灵感创作：参考图片的风格与元素进行创意再设计，保留敦煌文化意象，画面完整精致"} },
  { featureId: 'img2video-v2', workflowFile: 'text2img.json', description: '图转视频V2(共用,演示阶段;目标:首尾帧)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  { featureId: 'video-sd25', workflowFile: 'text2img.json', description: 'SD 2.5视频(共用,演示阶段)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
  { featureId: 'vector-line', workflowFile: 'text2img.json', description: '图转矢量线(共用,占位;目标:DXF/AI 矢量输出,100mm画布/0.05mm留缝)', outputMapping: { image: ['9', 0] }, inputMapping: { prompt: ['6', 0] }, defaultParams: { width: 1024, height: 1024 } },
];

async function main() {
  if (!db) {
    console.error('DB 不可用');
    process.exit(1);
  }

  const [conn] = await db.select().from(comfyuiConnections).where(eq(comfyuiConnections.isDefault, true)).limit(1);
  if (!conn) {
    console.error('未找到默认 ComfyUI connection (comfyui-local)');
    process.exit(1);
  }
  const connHost = `http://${conn.host}:${conn.port}`;

  let ok = 0;
  let skipped = 0;
  let failed = 0;

  for (const spec of SPECS) {
    const [f] = await db.select().from(features).where(eq(features.id, spec.featureId)).limit(1);
    if (!f) {
      console.log(`[skip] feature 不存在: ${spec.featureId}`);
      skipped += 1;
      continue;
    }
    const wfId = `${spec.featureId}-comfyui`;
    const filePath = join(process.cwd(), 'assets', 'comfyui-workflows', spec.workflowFile);
    let workflowJson: Record<string, unknown> = {};
    try {
      workflowJson = JSON.parse(await fs.readFile(filePath, 'utf-8'));
    } catch (e) {
      console.log(`[fail] ${spec.featureId} workflow 文件缺失: ${filePath}`);
      failed += 1;
      continue;
    }

    // 1) 写 comfyui_configs(不替换 executionCount)
    await db.execute(sql`
      INSERT INTO comfyui_configs (id, feature_id, workflow_id, workflow_json, node_mapping, default_params, fixed_params, connection_id, enabled, is_default, description, execution_count, last_executed_at, created_at, updated_at)
      VALUES (${wfId}, ${spec.featureId}, ${spec.workflowFile}, ${JSON.stringify(workflowJson)}::jsonb, ${JSON.stringify(spec.inputMapping)}::jsonb, ${JSON.stringify(spec.defaultParams)}::jsonb, ${JSON.stringify(spec.fixedParams || {})}::jsonb, ${conn.id}, true, true, ${spec.description}, 0, NULL, NOW(), NOW())
      ON CONFLICT (id) DO UPDATE SET workflow_json = EXCLUDED.workflow_json, node_mapping = EXCLUDED.node_mapping, default_params = EXCLUDED.default_params, fixed_params = EXCLUDED.fixed_params, description = EXCLUDED.description, updated_at = NOW()
    `);

    // 2) 创建新 version
    const versionId = await createWorkflowVersion({
      workflowId: wfId,
      workflowJson,
      inputMapping: spec.inputMapping,
      outputMapping: spec.outputMapping,
      nodeMapping: spec.inputMapping,
      defaultParams: spec.defaultParams,
      fixedParams: spec.fixedParams || {},
      changelog: 'bundle-upload via scripts/bundle-workflows.ts',
    });

    // 3) 跑 8 项门禁 + 升级 active
    try {
      const r = await activateWorkflowVersion({
        workflowId: wfId,
        workflowVersionId: versionId,
        featureId: spec.featureId,
        connectionHost: connHost,
      });
      if (r.success) {
        await db.execute(sql`UPDATE comfyui_configs SET active_version_id = ${versionId}, lifecycle = 'active', enabled = true, last_validation_at = NOW(), dependency_status = 'resolved' WHERE id = ${wfId}`);
        console.log(`  ✓ ${spec.featureId} → ${versionId} (active)`);
        ok += 1;
      } else {
        console.log(`  ✗ ${spec.featureId} 失败 blockers=${r.gateReport.blockers.join(',')}`);
        failed += 1;
      }
    } catch (e) {
      console.log(`  ✗ ${spec.featureId} 异常: ${(e as Error).message}`);
      failed += 1;
    }
  }

  console.log(`\n汇总: ok=${ok} skip=${skipped} failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error('bundle-workflows 异常:', e);
  process.exit(1);
});
