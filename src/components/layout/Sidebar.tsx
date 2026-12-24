'use client';

/**
 * 左栏工具卡片网格（前端落库一期 2026-12-11，创觉一比一）
 * 规格：宽 293px、#090909；顶部 COMMAND 区（齿轮金方块 + COMMAND/ONLINE + 折叠按钮）；
 * 五组金字分组条；卡片每行 2 张约 118×95（图标方块 + 中文名 + 英文大写名），
 * 选中整卡暗金填充 + 金描边 + 图标方块变实金；6 个新功能带金色「新」角标。
 * 数据仍走 useFeatures（/api/features 下发开关/分组/排序）；停用功能卡片置灰锁定不可点；
 * API 无数据（未 seed）时用 23 功能静态兜底，保证局域网首跑可见。
 */

import { useState, useEffect } from 'react';
import {
  Mountain,
  DraftingCompass,
  Box,
  Layers,
  FileOutput,
  MessageSquare,
  Image,
  Wand2,
  Blend,
  PenTool,
  Grid3X3,
  Palette,
  Lightbulb,
  Sparkles,
  Shirt,
  Film,
  Clapperboard,
  Video,
  MonitorPlay,
  Eraser,
  Maximize2,
  Droplet,
  Spline,
  Settings,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Lock,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useFeatures, type PublicFeature } from '@/lib/use-features';
import { isFeatureRegistered } from '@/lib/feature-registry';
import { preloadFeatureCosts } from '@/lib/feature-costs';
import { apiClient, API_ROUTES } from '@/lib/api-client';

// feature_id → lucide 图标（与 scripts/seed-features.ts 的 icon 字段对齐）
const ICON_MAP: Record<string, LucideIcon> = {
  relief: Mountain,
  'relief-lines': DraftingCompass,
  image3d: Box,
  '2dto3d': Layers,
  'jcad-convert': FileOutput,
  dialogue: MessageSquare,
  text2img: Image,
  oneclick: Wand2,
  blend: Blend,
  sketch: PenTool,
  multiview: Grid3X3,
  free: Palette,
  inspiration: Lightbulb,
  refine: Sparkles,
  tryon: Shirt,
  img2video: Film,
  'img2video-v2': Clapperboard,
  text2video: Video,
  'video-sd25': MonitorPlay,
  removebg: Eraser,
  upscale: Maximize2,
  watermark: Droplet,
  'vector-line': Spline,
};

// feature_id → 中文标签（fallback，与 seed-features.ts 名称一致）
const LABEL_MAP: Record<string, string> = {
  relief: '图片转浮雕',
  'relief-lines': '带线浮雕',
  image3d: '图转3D模型',
  '2dto3d': '图像转立体化',
  'jcad-convert': 'JCAD格式转换',
  dialogue: 'AI对话',
  text2img: '文案生图',
  oneclick: '一键设计',
  blend: '多图融合',
  sketch: '线稿/写实',
  multiview: '生成多视图',
  free: '自由创作区',
  inspiration: '灵感创作',
  refine: '产品精修',
  tryon: '详情页/佩戴',
  img2video: '图转视频V1',
  'img2video-v2': '图转视频V2',
  text2video: 'SD 2.0视频',
  'video-sd25': 'SD 2.5视频',
  removebg: '移除背景',
  upscale: '模糊变高清',
  watermark: '一键去水印',
  'vector-line': '图转矢量线',
};

// feature_id → 英文大写名（创觉卡片样式）
const EN_MAP: Record<string, string> = {
  relief: 'RELIEF PRO',
  'relief-lines': 'LINED RELIEF',
  image3d: 'IMAGE TO 3D',
  '2dto3d': '2D TO 3D',
  'jcad-convert': 'JCAD CONVERT',
  dialogue: 'AI CHAT',
  text2img: 'TEXT TO IMAGE',
  oneclick: 'ONE-CLICK DESIGN',
  blend: 'IMAGE FUSION',
  sketch: 'LINE & REAL',
  multiview: 'MULTI VIEW',
  free: 'FREE CREATE',
  inspiration: 'INSPIRATION',
  refine: 'RETOUCH',
  tryon: 'DETAIL & TRYON',
  img2video: 'IMAGE TO VIDEO',
  'img2video-v2': 'VIDEO V2',
  text2video: 'SD VIDEO 2.0',
  'video-sd25': 'SD VIDEO 2.5',
  removebg: 'REMOVE BG',
  upscale: 'UPSCALE',
  watermark: 'WATERMARK',
  'vector-line': 'VECTOR LINE',
};

// 2026-12-09 新增的 6 个功能（卡片「新」角标）
const NEW_FEATURE_IDS = new Set([
  'relief-lines',
  'jcad-convert',
  'inspiration',
  'img2video-v2',
  'video-sd25',
  'vector-line',
]);

// kebab-case（/api/features 返回）→ 短 id（feature-registry/组件层）归一化
const FEATURE_ID_ALIAS: Record<string, string> = {
  'image-3d': 'image3d',
  stereo: '2dto3d',
  'product-refine': 'refine',
  'multi-image': 'blend',
  'one-click-design': 'oneclick',
  'multi-view': 'multiview',
  'sketch-realistic': 'sketch',
  'free-creation': 'free',
  image2video: 'img2video',
  'remove-background': 'removebg',
  'remove-watermark': 'watermark',
  'ai-chat': 'dialogue',
};

function normalizeFeatureId(id: string): string {
  return FEATURE_ID_ALIAS[id] || id;
}

// 创觉五组（固定顺序）
const GROUP_ORDER = ['浮雕+3D建模', '灵感与创作', '电商美工', '生成视频', '实用工具'];

// feature_id → 显示分组（前端兜底，与 seed displayGroup 一致）
function getDisplayGroup(id: string): string {
  if (['relief', 'relief-lines', 'image3d', '2dto3d', 'jcad-convert'].includes(id)) return '浮雕+3D建模';
  if (['refine', 'tryon'].includes(id)) return '电商美工';
  if (['img2video', 'img2video-v2', 'text2video', 'video-sd25'].includes(id)) return '生成视频';
  if (['removebg', 'upscale', 'watermark', 'vector-line'].includes(id)) return '实用工具';
  return '灵感与创作';
}

// /api/features 无数据时的静态兜底（与 seed-features.ts 的 23 功能、sortOrder 一致）
const FALLBACK_FEATURES: PublicFeature[] = [
  { id: 'relief', sortOrder: 1 }, { id: 'relief-lines', sortOrder: 2 },
  { id: 'image3d', sortOrder: 3 }, { id: '2dto3d', sortOrder: 4 },
  { id: 'jcad-convert', sortOrder: 5 },
  { id: 'dialogue', sortOrder: 0 }, { id: 'text2img', sortOrder: 6 },
  { id: 'oneclick', sortOrder: 7 }, { id: 'blend', sortOrder: 8 },
  { id: 'sketch', sortOrder: 9 }, { id: 'multiview', sortOrder: 10 },
  { id: 'free', sortOrder: 11 }, { id: 'inspiration', sortOrder: 12 },
  { id: 'refine', sortOrder: 13 }, { id: 'tryon', sortOrder: 14 },
  { id: 'img2video', sortOrder: 15 }, { id: 'img2video-v2', sortOrder: 16 },
  { id: 'text2video', sortOrder: 17 }, { id: 'video-sd25', sortOrder: 18 },
  { id: 'removebg', sortOrder: 19 }, { id: 'upscale', sortOrder: 20 },
  { id: 'watermark', sortOrder: 21 }, { id: 'vector-line', sortOrder: 22 },
].map((f) => ({ ...f, name: LABEL_MAP[f.id], enabled: true }));

// 按创觉五组构造卡片分组（停用功能保留展示，置灰锁定）
function buildMenuGroups(features: PublicFeature[]) {
  const items = features
    .map((f) => ({ ...f, id: normalizeFeatureId(f.id) }))
    .filter((f) => f.id && isFeatureRegistered(f.id));
  const groups: Record<string, PublicFeature[]> = {};
  for (const f of items) {
    const rawGroup = (f as { displayGroup?: string | null }).displayGroup;
    // DB 旧分组名不在五组内时回落到前端分组，避免整组功能被过滤消失
    const group = rawGroup && GROUP_ORDER.includes(rawGroup) ? rawGroup : getDisplayGroup(f.id);
    if (!groups[group]) groups[group] = [];
    groups[group].push(f);
  }
  return GROUP_ORDER
    .filter((k) => groups[k]?.length)
    .map((k) => ({
      title: k,
      items: groups[k].sort((a, b) => (a.sortOrder ?? a.order ?? 99) - (b.sortOrder ?? b.order ?? 99)),
    }));
}

interface SidebarProps {
  activePanel: string;
  onPanelChange: (panel: string) => void;
  onNavigate?: (path: string) => void;
}

export default function Sidebar({ activePanel, onPanelChange }: SidebarProps) {
  const { features, loading } = useFeatures();
  // API 无数据（未 seed / 未登录）时用静态兜底，卡片网格照常呈现
  // API 返回不全（旧库缺行）时与静态23功能合并，API 字段优先，保证侧边栏齐全
  const sourceFeatures = loading
    ? features
    : FALLBACK_FEATURES.map((fb) => {
        const hit = features.find((f) => normalizeFeatureId(f.id) === fb.id);
        return hit ? { ...fb, ...hit, id: fb.id } : fb;
      });
  const menuGroups = buildMenuGroups(sourceFeatures);
  const [featuresStatus, setFeaturesStatus] = useState<
    Record<string, { enabled: boolean; reason?: string }>
  >({});
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // 响应式：窄屏默认折叠
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const handleResize = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        if (window.innerWidth < 768) setCollapsed(true);
      }, 150);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(timeoutId);
    };
  }, []);

  // 应用启动时加载最新算力配置（同步 DB → localStorage）
  useEffect(() => {
    preloadFeatureCosts();
  }, []);

  // 检查所有功能的启用状态（需要登录）
  useEffect(() => {
    const checkAuthAndFetchStatus = async () => {
      try {
        const meRes = await apiClient.get(API_ROUTES.me, { withCredentials: true, auth: false });
        if (!meRes.success) return;

        const result = await apiClient.get<{ features: Array<{ id: string; enabled: boolean; reason?: string }> }>(API_ROUTES.features, { withCredentials: true, auth: false });
        if (result.success) {
          const status: Record<string, { enabled: boolean; reason?: string }> = {};
          (result.data?.features ?? []).forEach((f) => {
            status[normalizeFeatureId(f.id)] = { enabled: f.enabled, reason: f.reason };
          });
          setFeaturesStatus(status);
        }
      } catch (error) {
        console.error('检查登录态失败:', error);
      }
    };
    checkAuthAndFetchStatus();
  }, []);

  const handlePanelChange = (id: string) => {
    const status = featuresStatus[id];
    if (status && status.enabled === false) return;
    onPanelChange(id);
    setMobileOpen(false);
  };

  // 库原有交互：折叠后鼠标悬停自动展开（sov 2026-12-11 纠偏保留）
  const isExpanded = !collapsed || hovering;

  return (
    <>
      {/* 移动端遮罩 */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden animate-fade-in"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* 移动端菜单触发按钮 */}
      <button
        onClick={() => setMobileOpen(true)}
        className="fixed bottom-6 left-4 z-30 md:hidden w-14 h-14 rounded-full text-black flex items-center justify-center animate-scale-in"
        style={{ background: 'var(--cj-generate-gradient)' }}
        aria-label="打开菜单"
      >
        <Menu className="w-6 h-6" />
      </button>

      {/* 左栏：293px 卡片网格 / 折叠 76px 图标卡 */}
      <aside
        suppressHydrationWarning
        className={cn(
          'h-full flex-col overflow-hidden transition-all duration-300 relative shrink-0',
          'hidden md:flex',
          isExpanded ? 'w-[293px]' : 'w-[76px]',
          'fixed md:relative inset-y-0 left-0 z-40',
          mobileOpen ? 'flex translate-x-0 w-[293px]' : '-translate-x-full md:translate-x-0'
        )}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
        style={{ background: 'var(--cj-bg-sidebar)', borderRight: '1px solid var(--cj-border)' }}
      >
        {/* COMMAND 区（约 65px） */}
        <div className={cn('h-[65px] flex items-center shrink-0', isExpanded || mobileOpen ? 'px-4 gap-2.5' : 'justify-center')}>
          <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'var(--cj-generate-gradient)' }}>
            <Settings className="w-5 h-5 text-black" />
          </div>
          {(isExpanded || mobileOpen) && (
            <div className="flex flex-col leading-tight flex-1 min-w-0">
              <span className="text-sm font-bold text-white tracking-wide">COMMAND</span>
              <span className="text-[10px] text-[var(--cj-gold)] tracking-[3px]">ONLINE</span>
            </div>
          )}
          <button
            onClick={() => {
              setCollapsed(!collapsed);
              setHovering(false);
            }}
            className={cn(
              'w-7 h-7 rounded-lg hidden md:flex items-center justify-center text-[var(--cj-text-secondary)] hover:text-[var(--cj-gold)] transition-colors shrink-0',
              !isExpanded && 'absolute top-[70px] left-1/2 -translate-x-1/2'
            )}
            title={collapsed ? '展开' : '收起'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            className="md:hidden w-7 h-7 rounded-lg flex items-center justify-center text-[var(--cj-text-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 卡片网格（独立滚动） */}
        <div className={cn('flex-1 overflow-y-auto scrollbar-thin pb-4', !isExpanded && !mobileOpen && 'pt-8')}>
          {!loading && menuGroups.map((group) => (
            <div key={group.title} className="mb-1">
              {isExpanded || mobileOpen ? (
                <>
                  {/* 分组条：全宽、高 40px、金字居中 */}
                  <div
                    className="mx-3 mt-3 mb-3 h-10 rounded-[9px] flex items-center justify-center border border-[var(--cj-border)]"
                    style={{ background: 'var(--cj-bg-card)' }}
                  >
                    <span className="text-sm font-bold text-[var(--cj-gold)]">{group.title}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 px-3">
                    {group.items.map((item) => {
                      const label = LABEL_MAP[item.id] || item.name || item.id;
                      const Icon = ICON_MAP[item.id] || Sparkles;
                      const isActive = activePanel === item.id;
                      const featureStatus = featuresStatus[item.id];
                      const isEnabled = item.enabled !== false && (featureStatus ? featureStatus.enabled : true);
                      return (
                        <button
                          key={item.id}
                          onClick={() => handlePanelChange(item.id)}
                          disabled={!isEnabled}
                          data-testid={`feature-${item.id}`}
                          title={!isEnabled ? (featureStatus?.reason || '已停用') : label}
                          className={cn(
                            'relative h-[95px] rounded-[11px] border flex flex-col items-center justify-center gap-1.5 px-1 transition-all',
                            isEnabled
                              ? isActive
                                ? 'border-[var(--cj-gold-border)]'
                                : 'border-[var(--cj-border)] hover:border-[var(--cj-gold-border)] hover:shadow-[0_0_0_1px_rgba(212,175,55,0.25),0_0_12px_rgba(212,175,55,0.12)]'
                              : 'border-[var(--cj-border)] opacity-40 cursor-not-allowed'
                          )}
                          style={{ background: isActive && isEnabled ? 'var(--cj-gold-card-selected-bg)' : 'var(--cj-bg-card)' }}
                        >
                          {NEW_FEATURE_IDS.has(item.id) && (
                            <span className="absolute top-1.5 right-1.5 text-[9px] font-bold text-black bg-[var(--cj-gold)] rounded px-1 leading-4">
                              新
                            </span>
                          )}
                          <div
                            className="w-9 h-9 rounded-lg flex items-center justify-center"
                            style={{ background: isActive && isEnabled ? 'var(--cj-gold)' : 'var(--cj-bg-icon)' }}
                          >
                            {!isEnabled ? (
                              <Lock className="w-5 h-5 text-[var(--cj-text-secondary)]" />
                            ) : (
                              <Icon className={cn('w-5 h-5', isActive ? 'text-black' : 'text-[var(--cj-text)]')} strokeWidth={1.5} />
                            )}
                          </div>
                          <span className={cn('text-[13px] leading-tight text-center', isActive && isEnabled ? 'text-[var(--cj-gold)] font-medium' : 'text-white')}>
                            {label}
                          </span>
                          <span className="text-[9px] tracking-[1.5px] text-[var(--cj-text-secondary)] uppercase leading-tight text-center">
                            {EN_MAP[item.id] || item.id.toUpperCase()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                /* 折叠态：图标卡单列，分组细线分隔 */
                <div className="flex flex-col items-center gap-2 px-2">
                  <div className="w-8 h-px bg-[var(--cj-border)] my-1" />
                  {group.items.map((item) => {
                    const label = LABEL_MAP[item.id] || item.name || item.id;
                    const Icon = ICON_MAP[item.id] || Sparkles;
                    const isActive = activePanel === item.id;
                    const featureStatus = featuresStatus[item.id];
                    const isEnabled = item.enabled !== false && (featureStatus ? featureStatus.enabled : true);
                    return (
                      <button
                        key={item.id}
                        onClick={() => handlePanelChange(item.id)}
                        disabled={!isEnabled}
                        data-testid={`feature-${item.id}`}
                        title={!isEnabled ? `${label}（已停用）` : label}
                        className={cn(
                          'relative w-12 h-12 rounded-[11px] border flex items-center justify-center transition-all',
                          isEnabled
                            ? isActive
                              ? 'border-[var(--cj-gold-border)]'
                              : 'border-[var(--cj-border)] hover:border-[var(--cj-gold-border)]'
                            : 'border-[var(--cj-border)] opacity-40 cursor-not-allowed'
                        )}
                        style={{ background: isActive && isEnabled ? 'var(--cj-gold-card-selected-bg)' : 'var(--cj-bg-card)' }}
                      >
                        {NEW_FEATURE_IDS.has(item.id) && (
                          <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[var(--cj-gold)]" />
                        )}
                        {!isEnabled ? (
                          <Lock className="w-5 h-5 text-[var(--cj-text-secondary)]" />
                        ) : (
                          <Icon className={cn('w-5 h-5', isActive ? 'text-[var(--cj-gold)]' : 'text-[var(--cj-text)]')} strokeWidth={1.5} />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 底部状态 */}
        <div className="shrink-0 border-t border-[var(--cj-border)] px-4 py-3">
          <div className={cn('flex items-center gap-2 text-xs', !isExpanded && !mobileOpen && 'justify-center')}>
            <div className="w-2 h-2 rounded-full bg-[var(--cj-green)] animate-pulse" />
            {(isExpanded || mobileOpen) && (
              <>
                <span className="text-[var(--cj-text-secondary)]">系统运行正常</span>
                <span className="ml-auto text-[var(--cj-green)] text-[10px] tracking-wider">ONLINE</span>
              </>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
