/**
 * Seed features 表（V2 功能配置）
 *
 * 关键：ID 必须与前端 featureComponents 注册的 key 一致
 * 对照:
 *   frontend key      DB id
 *   text2img   →  text2img
 *   refine     →  refine        (不是 product-refine)
 *   blend      →  blend         (不是 multi-image)
 *   image3d    →  image3d       (不是 image-3d)
 *   oneclick   →  oneclick      (不是 one-click-design)
 *   multiview  →  multiview     (不是 multi-view)
 *   sketch     →  sketch        (不是 sketch-realistic)
 *   free       →  free          (不是 free-creation)
 *   text2video →  text2video
 *   img2video  →  img2video     (不是 image2video)
 *   removebg   →  removebg      (不是 remove-background)
 *   upscale    →  upscale
 *   watermark  →  watermark     (不是 remove-watermark)
 *   dialogue   →  dialogue      (不是 ai-chat)
 *   relief     →  relief
 *   tryon      →  tryon
 *   2dto3d     →  2dto3d
 *   relief-lines → relief-lines （2026-12-09 新增，对齐创觉「带线VS浮雕」）
 *   jcad-convert → jcad-convert （2026-12-09 新增，对齐创觉「JCAD格式转换」）
 *   inspiration  → inspiration  （2026-12-09 新增，对齐创觉「灵感创作」）
 *   img2video-v2 → img2video-v2 （2026-12-09 新增，对齐创觉「图转视频V2」）
 *   video-sd25   → video-sd25   （2026-12-09 新增，对齐创觉「SD 2.5视频」）
 *   vector-line  → vector-line  （2026-12-09 新增，对齐创觉「图转矢量线」）
 */
import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const FEATURES = [
  // 2026-12-09 功能层重构：以创觉珠宝AI「智能工坊」左侧栏 23 个工具（2026-12-09 登录实测）为蓝本覆盖。
  // 分组/命名/计价对齐创觉实测值（文案生图15、一键设计20、多图融合15、产品精修20、图转视频V1 40、V2 34）；
  // 创觉未标价的工具沿用本平台原 cost 档位。原 17 个 id 尽量保留（前端组件 key 不变），新增 6 个 id。
  // AI 对话：主执行器 = Hermes Agent（Phase 9.23 收口）
  { id: 'dialogue', name: 'AI对话', category: 'chat', cost: 2, defaultExecutor: 'hermes', fallback: ['third-party'], sortOrder: 0, displayGroup: '灵感与创作', icon: 'MessageSquare' },
  // 浮雕+3D建模（对齐创觉同名分组）
  { id: 'relief', name: '图片转浮雕', category: '3d', cost: 20, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 1, displayGroup: '浮雕+3D建模', icon: 'Mountain' },
  { id: 'relief-lines', name: '带线浮雕', category: '3d', cost: 20, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 2, displayGroup: '浮雕+3D建模', icon: 'DraftingCompass' },
  { id: 'image3d', name: '图转3D模型', category: '3d', cost: 30, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 3, displayGroup: '浮雕+3D建模', icon: 'Box' },
  { id: '2dto3d', name: '图像转立体化', category: '3d', cost: 25, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 4, displayGroup: '浮雕+3D建模', icon: 'Layers' },
  { id: 'jcad-convert', name: 'JCAD格式转换', category: '3d', cost: 20, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 5, displayGroup: '浮雕+3D建模', icon: 'FileOutput' },
  // 灵感与创作
  { id: 'text2img', name: '文案生图', category: 'image', cost: 15, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 6, displayGroup: '灵感与创作', icon: 'Image' },
  { id: 'oneclick', name: '一键设计', category: 'image', cost: 20, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 7, displayGroup: '灵感与创作', icon: 'Wand2' },
  { id: 'blend', name: '多图融合', category: 'image', cost: 15, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 8, displayGroup: '灵感与创作', icon: 'Blend' },
  { id: 'sketch', name: '线稿/写实', category: 'image', cost: 15, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 9, displayGroup: '灵感与创作', icon: 'PenTool' },
  { id: 'multiview', name: '生成多视图', category: 'image', cost: 20, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 10, displayGroup: '灵感与创作', icon: 'Grid3X3' },
  { id: 'free', name: '自由创作区', category: 'image', cost: 15, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 11, displayGroup: '灵感与创作', icon: 'Palette' },
  { id: 'inspiration', name: '灵感创作', category: 'image', cost: 15, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 12, displayGroup: '灵感与创作', icon: 'Lightbulb' },
  // 电商美工
  { id: 'refine', name: '产品精修', category: 'image', cost: 20, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 13, displayGroup: '电商美工', icon: 'Sparkles' },
  { id: 'tryon', name: '详情页/佩戴', category: 'image', cost: 25, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 14, displayGroup: '电商美工', icon: 'Shirt' },
  // 生成视频
  { id: 'img2video', name: '图转视频V1', category: 'video', cost: 40, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 15, displayGroup: '生成视频', icon: 'Film' },
  { id: 'img2video-v2', name: '图转视频V2', category: 'video', cost: 34, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 16, displayGroup: '生成视频', icon: 'Clapperboard' },
  { id: 'text2video', name: 'SD 2.0视频', category: 'video', cost: 50, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 17, displayGroup: '生成视频', icon: 'Video' },
  { id: 'video-sd25', name: 'SD 2.5视频', category: 'video', cost: 50, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 18, displayGroup: '生成视频', icon: 'MonitorPlay' },
  // 实用工具
  { id: 'removebg', name: '移除背景', category: 'image', cost: 5, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 19, displayGroup: '实用工具', icon: 'Eraser' },
  { id: 'upscale', name: '模糊变高清', category: 'image', cost: 15, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 20, displayGroup: '实用工具', icon: 'Maximize2' },
  { id: 'watermark', name: '一键去水印', category: 'image', cost: 5, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 21, displayGroup: '实用工具', icon: 'Droplet' },
  { id: 'vector-line', name: '图转矢量线', category: 'image', cost: 10, defaultExecutor: 'comfyui', fallback: ['third-party', 'mock'], sortOrder: 22, displayGroup: '实用工具', icon: 'Spline' },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL 未配置');
  const client = new Client({ connectionString: url });
  await client.connect();
  console.log('🔗 已连接数据库\n');

  // 先清空（避免重复）
  await client.query('DELETE FROM features');
  console.log('🗑️ 已清空 features 表');

  let inserted = 0;
  for (const f of FEATURES) {
    await client.query(
      `INSERT INTO features
       (id, name, description, category, icon, cost, enabled, default_executor, fallback_executors, sort_order, display_group, supports_ai_assistant)
       VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8::jsonb, $9, $10, $11)`,
      [f.id, f.name, `${f.name}功能`, f.category, f.icon, f.cost,
       f.defaultExecutor, JSON.stringify(f.fallback), f.sortOrder, f.displayGroup,
       f.id === 'dialogue' || f.id === 'ai-assistant']
    );
    inserted++;
    console.log(`✅ ${f.id} (${f.name}) - ${f.displayGroup} - cost ${f.cost}`);
  }

  // 验证
  const { rows } = await client.query(
    'SELECT id, name, enabled, sort_order FROM features ORDER BY sort_order'
  );
  console.log(`\n📊 共 ${rows.length} 条功能配置`);
  for (const r of rows) {
    console.log(`  ${r.enabled ? '✅' : '❌'} ${r.id} (${r.name}) order=${r.sort_order}`);
  }

  await client.end();
  console.log('\n🎉 features 表 seed 完成');
}

main().catch((err) => {
  console.error('❌ 失败:', err);
  process.exit(1);
});