/**
 * 17个AI功能配置定义
 * 每个功能对应云端API、本地ComfyUI（16个）、本地大模型（1个）
 *
 * ⚠️ key 与 id 必须使用短 id，与 src/lib/feature-registry.ts 的 featureComponents key 完全一致：
 * text2img, dialogue, relief, image3d, 2dto3d, refine, blend, oneclick, multiview,
 * sketch, free, text2video, img2video, removebg, upscale, watermark, tryon
 */

// ==================== 功能定义 ====================

export interface FeatureDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: 'image' | '3d' | 'video' | 'chat';
  defaultCloudProvider: string;
  defaultLocalProvider: 'comfyui' | 'ollama';
  priority: ('cloud' | 'local')[];
  autoFallback: boolean;
}

export const FEATURE_DEFINITIONS: Record<string, FeatureDefinition> = {
  // ========== 图片生成类 ==========
  'text2img': {
    id: 'text2img',
    name: '文案生图',
    description: '根据文本描述生成图片',
    icon: 'Image',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'refine': {
    id: 'refine',
    name: '产品精修',
    description: 'AI智能精修产品图片',
    icon: 'Sparkles',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'blend': {
    id: 'blend',
    name: '多图融合',
    description: '多张图片融合创意合成',
    icon: 'Layers',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'oneclick': {
    id: 'oneclick',
    name: '一键设计',
    description: '智能一键生成设计方案',
    icon: 'Zap',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'multiview': {
    id: 'multiview',
    name: '生成多视图',
    description: '生成商品多角度视图',
    icon: 'Box',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'sketch': {
    id: 'sketch',
    name: '线稿/写实',
    description: '线稿图转换为写实照片',
    icon: 'Pencil',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'free': {
    id: 'free',
    name: '自由创作区',
    description: '自由发挥的AI创作空间',
    icon: 'Palette',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'removebg': {
    id: 'removebg',
    name: '移除背景',
    description: 'AI智能移除图片背景',
    icon: 'Eraser',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'upscale': {
    id: 'upscale',
    name: '高清放大',
    description: 'AI超分辨率图片放大',
    icon: 'Maximize2',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'watermark': {
    id: 'watermark',
    name: '一键去水印',
    description: 'AI智能去除图片水印',
    icon: 'Wand2',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },

  // ========== 3D类 ==========
  'relief': {
    id: 'relief',
    name: '图片转浮雕',
    description: '生成敦煌风格浮雕效果',
    icon: 'Mountain',
    category: '3d',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'image3d': {
    id: 'image3d',
    name: '图转3D模型',
    description: '图片转换为3D模型',
    icon: 'Box',
    category: '3d',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  '2dto3d': {
    id: '2dto3d',
    name: '图像转立体化',
    description: '生成深度立体效果',
    icon: 'Scan',
    category: '3d',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },

  // ========== 视频类 ==========
  'text2video': {
    id: 'text2video',
    name: 'SD 2.0视频',
    description: '文本描述生成视频',
    icon: 'Video',
    category: 'video',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: false,
  },
  'img2video': {
    id: 'img2video',
    name: '图转视频V1',
    description: '图片生成动态视频',
    icon: 'Film',
    category: 'video',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: false,
  },

  // ========== 对话类 ==========
  'dialogue': {
    id: 'dialogue',
    name: 'AI对话',
    description: '智能AI对话助手',
    icon: 'MessageCircle',
    category: 'chat',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'ollama',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },

  // ========== 佩戴效果 (新增 2026-08-03) ==========
  // 业务侧: src/components/workspace/TryOnEffect.tsx、算力 25、Sidebar/WorkspacePanel 已挂载
  // 这里补齐 FEATURE_DEFINITIONS + FEATURE_LIST,使其在功能管理、算力配置等统一管线可见
  'tryon': {
    id: 'tryon',
    name: '详情页/佩戴',
    description: '电商详情页设计与佩戴效果图',
    icon: 'Shirt',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  // ========== 创觉覆盖新增 6 功能 (2026-12-11 前端落库第一期) ==========
  'relief-lines': {
    id: 'relief-lines',
    name: '带线浮雕',
    description: '生成带线稿的浮雕图，导出 VS3D/JDP/DXF/AI',
    icon: 'DraftingCompass',
    category: '3d',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'jcad-convert': {
    id: 'jcad-convert',
    name: 'JCAD格式转换',
    description: 'JCD 文件转换为 STL/OBJ/GLB 模型',
    icon: 'FileOutput',
    category: '3d',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['local'],
    autoFallback: false,
  },
  'inspiration': {
    id: 'inspiration',
    name: '灵感创作',
    description: '可选参考图结合提示词自由生成灵感图',
    icon: 'Lightbulb',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: true,
  },
  'img2video-v2': {
    id: 'img2video-v2',
    name: '图转视频V2',
    description: '首尾帧或参考图生成视频',
    icon: 'Clapperboard',
    category: 'video',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: false,
  },
  'video-sd25': {
    id: 'video-sd25',
    name: 'SD 2.5视频',
    description: '文生/图生视频，支持配音、音效与链式超分',
    icon: 'MonitorPlay',
    category: 'video',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['cloud', 'local'],
    autoFallback: false,
  },
  'vector-line': {
    id: 'vector-line',
    name: '图转矢量线',
    description: '图片转 DXF/AI 矢量线，用于激光切割',
    icon: 'Spline',
    category: 'image',
    defaultCloudProvider: 'minimax',
    defaultLocalProvider: 'comfyui',
    priority: ['local'],
    autoFallback: false,
  },
};

// ==================== 功能列表 ====================

export const FEATURE_LIST = [
  { id: 'dialogue', order: 0 },       // 灵感与创作 组内置顶
  { id: 'relief', order: 1 },         // 浮雕+3D建模
  { id: 'relief-lines', order: 2 },
  { id: 'image3d', order: 3 },
  { id: '2dto3d', order: 4 },
  { id: 'jcad-convert', order: 5 },
  { id: 'text2img', order: 6 },       // 灵感与创作
  { id: 'oneclick', order: 7 },
  { id: 'blend', order: 8 },
  { id: 'sketch', order: 9 },
  { id: 'multiview', order: 10 },
  { id: 'free', order: 11 },
  { id: 'inspiration', order: 12 },
  { id: 'refine', order: 13 },        // 电商美工
  { id: 'tryon', order: 14 },
  { id: 'img2video', order: 15 },     // 生成视频
  { id: 'img2video-v2', order: 16 },
  { id: 'text2video', order: 17 },
  { id: 'video-sd25', order: 18 },
  { id: 'removebg', order: 19 },      // 实用工具
  { id: 'upscale', order: 20 },
  { id: 'watermark', order: 21 },
  { id: 'vector-line', order: 22 },
];

// ==================== 获取功能信息 ===================

export function getFeature(id: string): FeatureDefinition | undefined {
  return FEATURE_DEFINITIONS[id];
}

export function getAllFeatures(): FeatureDefinition[] {
  return FEATURE_LIST.map(f => FEATURE_DEFINITIONS[f.id]).filter(Boolean);
}

export function getFeaturesByCategory(category: FeatureDefinition['category']): FeatureDefinition[] {
  return getAllFeatures().filter(f => f.category === category);
}
