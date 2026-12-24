'use client';

/**
 * 通用参数面板引擎（2026-12-11 落库）
 * 外壳沿用现有面板骨架：顶部状态栏 + 340 参数栏（单列滚动 + 吸底生成栏）
 * + 中间预览区 + 右侧历史栏。参数区按 PanelConfig 配置渲染
 * （创觉 23 功能参数栏复测规格 v2 / 已验收展示页）。
 * 提交走现有任务 API（useAiGeneration → callApi），参数字段全量传入。
 */

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { Clock, Plus, RefreshCw } from 'lucide-react';
import { getTaskCost } from '@/lib/power';
import { cn } from '@/lib/utils';
import { LoadingSpinner, LoadingProgressBar } from '@/components/ui/loading';
import { useAiGeneration } from '@/hooks/useAiGeneration';
import { useGenerationHistory } from '@/hooks/useGenerationHistory';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useDownload } from '@/hooks/useDownload';
import { HistorySidebar, PreviewModal, ImageToolbar, type HistoryItemData } from './sub-components';
import type { WorkspaceProps } from '@/constants/workspace';
import {
  type PanelConfig,
  type ParamGroup,
  type ParamState,
  type UploadItem,
  initParamState,
  OptsGroup,
  UploadBox,
  SmallUpload,
  JcadUpload,
  PromptBox,
  SliderRow,
  SelectRow,
  SwitchRow,
  MiniBtnRow,
  CheckboxRow,
  ParamLabel,
} from './param-controls';

interface ResultData {
  imageUrl?: string | null;
  images?: string[];
  modelUrl?: string | null;
  videoUrl?: string | null;
}

/** 把参数区状态组装为提交参数：全字段 + 与旧面板兼容的别名（image/images/prompt/resolution/ratio） */
function buildBaseParams(config: PanelConfig, ps: ParamState): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const allImages: string[] = [];
  let firstImage: string | undefined;

  for (const g of config.groups) {
    if (g.when && !g.when(ps)) continue;
    switch (g.type) {
      case 'opts': {
        const options = config.dynamicOptions?.(g.key, ps) ?? g.options;
        const idx = ps.sel[g.key];
        params[g.key] = idx >= 0 ? options[idx]?.[0] : null;
        if (g.key === 'res') params.resolution = params[g.key];
        if (g.key === 'ratio') params.ratio = params[g.key];
        break;
      }
      case 'select':
        params[g.key] = g.options[ps.sel[g.key]];
        break;
      case 'prompt':
        params[g.key] = (ps.prompt[g.key] || '').trim();
        if (g.key !== 'prompt' && params.prompt === undefined) params.prompt = params[g.key];
        break;
      case 'slider':
        params[g.key] = ps.num[g.key];
        break;
      case 'switch':
      case 'minibtn':
        params[g.key] = ps.sw[g.key];
        break;
      case 'checkbox':
        params[g.key] = ps.chk[g.key];
        break;
      case 'upload': {
        const item = ps.up[g.key]?.[0];
        params[g.key] = item?.dataUrl ?? null;
        if (item?.kind === 'image') {
          allImages.push(item.dataUrl);
          firstImage ??= item.dataUrl;
        }
        break;
      }
      case 'smallup': {
        const items = ps.up[g.key] ?? [];
        params[g.key] = items.map((i) => i.dataUrl);
        items.forEach((i) => {
          if (i.kind === 'image') {
            allImages.push(i.dataUrl);
            firstImage ??= i.dataUrl;
          }
        });
        break;
      }
      case 'quad': {
        const views: Record<string, string | null> = {};
        g.cells.forEach((c) => {
          const item = ps.up[c.key]?.[0];
          views[c.key] = item?.dataUrl ?? null;
          if (item) {
            allImages.push(item.dataUrl);
            firstImage ??= item.dataUrl;
          }
        });
        params[g.key] = views;
        break;
      }
      case 'jcadup': {
        const item = ps.up[g.key]?.[0];
        params.file = item?.dataUrl ?? null;
        params.fileName = item?.name ?? null;
        break;
      }
      case 'note':
        break;
    }
  }

  if (firstImage) params.image = firstImage;
  if (allImages.length) params.images = allImages;
  if (params.prompt === undefined) params.prompt = '';
  params.count = 1;
  return config.buildParams ? config.buildParams(ps, params) : params;
}

export function ParamWorkspace({
  power,
  onDeductPower,
  config,
}: WorkspaceProps & { config: PanelConfig }) {
  const [ps, setPs] = useState<ParamState>(() => initParamState(config));
  const [zoom, setZoom] = useState(1);
  const [showHistory, setShowHistory] = useState(false);
  const [result, setResult] = useState<ResultData | null>(null);
  const [previewItem, setPreviewItem] = useState<HistoryItemData | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<Set<string>>(new Set());
  const [likedImages, setLikedImages] = useState<Set<string>>(new Set());

  const cost = getTaskCost(config.featureId);
  const { history, addToHistory, clearHistory, removeWithUndo } = useGenerationHistory({
    featureId: config.featureId,
    limit: 20,
  });

  const { isGenerating, progress, error, generate, setError } = useAiGeneration({
    featureId: config.featureId,
    cost,
    power,
    onDeductPower,
    onSuccess: (data: ResultData) => {
      const d = data || {};
      const imageUrl = d.imageUrl || d.images?.[0] || null;
      setResult({ ...d, imageUrl });
      addToHistory({
        featureId: config.featureId,
        imageUrl: imageUrl || undefined,
        modelUrl: d.modelUrl || undefined,
        videoUrl: d.videoUrl || undefined,
        prompt: (ps.prompt.prompt || '').trim() || undefined,
      });
    },
  });

  const valid = useMemo(() => config.valid(ps), [config, ps]);
  // 未实现功能禁用+真实引导（2026-12-23 审计；与后端 generation-service 同表）
  const UNIMPLEMENTED_GUIDANCE: Record<string, string> = {
    'relief-lines': '尚未接通：缺高度图+矢量线（VS3D/JDP/DXF）真工作流，配置并激活 ComfyUI 工作流后启用。当前可用「图片转浮雕」。',
    'jcad-convert': '尚未接通：缺 .jcd→STL/OBJ/GLB 工程转换程序，接入本地转换工具后启用。',
    'vector-line': '尚未接通：缺 DXF/AI 矢量输出实现，接入矢量化工作流后启用。',
    'img2video-v2': '尚未接通：缺首尾帧视频 provider 接入。当前可用「图转视频V1」。',
    removebg: '尚未接通：本地缺 RMBG 去背景模型，下载 RMBG-2.0 放入 ComfyUI models/RMBG 并装 ComfyUI-RMBG 节点后启用。当前可用「产品精修」纯白背景替代。',
    'video-sd25': '尚未接通：缺 SD2.5 provider 接入。当前可用「SD 2.0视频」。',
  };
  const unimplemented = UNIMPLEMENTED_GUIDANCE[config.featureId];
  const canGenerate = valid && !isGenerating && !unimplemented;

  const handleGenerate = async () => {
    if (!valid) return;
    if (power < cost) {
      setError(`算力不足！需要: ${cost}`);
      return;
    }
    setError(null);
    await generate(buildBaseParams(config, ps), config.deductReason);
  };

  useKeyboardShortcuts({
    shortcuts: [
      {
        key: 'Enter',
        modifiers: ['ctrl', 'meta'],
        handler: () => {
          if (canGenerate) handleGenerate();
        },
        description: config.btn,
      },
    ],
    ignoreInput: false,
  });

  const { handleDownload } = useDownload(config.downloadPrefix);

  const patch = (fn: (draft: ParamState) => void) =>
    setPs((prev) => {
      const next: ParamState = {
        sel: { ...prev.sel },
        up: { ...prev.up },
        prompt: { ...prev.prompt },
        num: { ...prev.num },
        sw: { ...prev.sw },
        chk: { ...prev.chk },
      };
      fn(next);
      return next;
    });

  const taskId = `${config.title}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${new Date().toTimeString().slice(0, 5).replace(':', '')}`;

  const historyItems: HistoryItemData[] = history
    .filter((item) => item.imageUrl)
    .map((item) => ({
      id: item.id,
      imageUrl: item.imageUrl!,
      prompt: item.prompt,
      timestamp: item.timestamp,
    }));

  const renderGroup = (g: ParamGroup, i: number) => {
    if (g.when && !g.when(ps)) return null;
    const disabled = isGenerating;
    switch (g.type) {
      case 'opts': {
        const options = config.dynamicOptions?.(g.key, ps) ?? g.options;
        return (
          <OptsGroup
            key={`${g.key}-${i}`}
            label={g.label}
            cols={g.cols}
            options={options}
            value={ps.sel[g.key]}
            noteRight={g.noteRight}
            disabled={disabled}
            onChange={(idx) =>
              patch((d) => {
                // 可选组（def=-1）再点取消
                d.sel[g.key] = g.def === -1 && d.sel[g.key] === idx ? -1 : idx;
                config.onSel?.(g.key, d.sel[g.key], d);
              })
            }
          />
        );
      }
      case 'upload':
        return (
          <UploadBox
            key={`${g.key}-${i}`}
            label={g.label}
            text={g.text}
            sub={g.sub}
            note={g.note}
            accept={g.accept}
            kind={g.kind}
            items={ps.up[g.key] ?? []}
            disabled={disabled}
            onChange={(items: UploadItem[]) => patch((d) => (d.up[g.key] = items))}
          />
        );
      case 'smallup':
        return (
          <SmallUpload
            key={`${g.key}-${i}`}
            label={g.label}
            max={g.max}
            count={g.count}
            addText={g.addText}
            accept={g.accept}
            kind={g.kind}
            items={ps.up[g.key] ?? []}
            disabled={disabled}
            onChange={(items: UploadItem[]) => patch((d) => (d.up[g.key] = items))}
          />
        );
      case 'quad':
        return (
          <div key={`${g.key}-${i}`} className="mt-6">
            <ParamLabel>{g.label}</ParamLabel>
            <div className="grid grid-cols-2 gap-2.5">
              {g.cells.map((c) => (
                <div key={c.key}>
                  <div className="text-xs text-[#9CA3AF] mb-1.5">
                    {c.label}
                    {c.req && <span className="text-[var(--gold)]">*</span>}
                  </div>
                  <UploadBox
                    compact
                    items={ps.up[c.key] ?? []}
                    disabled={disabled}
                    onChange={(items: UploadItem[]) => patch((d) => (d.up[c.key] = items))}
                  />
                </div>
              ))}
            </div>
            {g.note && <p className="text-[11px] text-[#6B7280] mt-2 leading-relaxed">{g.note}</p>}
          </div>
        );
      case 'jcadup':
        return (
          <JcadUpload
            key={`${g.key}-${i}`}
            label={g.label}
            items={ps.up[g.key] ?? []}
            disabled={disabled}
            onChange={(items: UploadItem[]) => patch((d) => (d.up[g.key] = items))}
          />
        );
      case 'prompt':
        return (
          <PromptBox
            key={`${g.key}-${i}`}
            label={g.label}
            placeholder={g.placeholder}
            maxlen={g.maxlen}
            value={ps.prompt[g.key] || ''}
            disabled={disabled}
            onChange={(v) => patch((d) => (d.prompt[g.key] = v))}
          />
        );
      case 'slider':
        return (
          <SliderRow
            key={`${g.key}-${i}`}
            label={g.label}
            min={g.min}
            max={g.max}
            unit={g.unit}
            ends={g.ends}
            value={ps.num[g.key]}
            disabled={disabled}
            onChange={(v) => patch((d) => (d.num[g.key] = v))}
          />
        );
      case 'select':
        return (
          <SelectRow
            key={`${g.key}-${i}`}
            label={g.label}
            options={g.options}
            value={ps.sel[g.key]}
            note={g.note}
            disabled={disabled}
            onChange={(idx) => patch((d) => (d.sel[g.key] = idx))}
          />
        );
      case 'switch':
        return (
          <SwitchRow
            key={`${g.key}-${i}`}
            label={g.label}
            value={ps.sw[g.key]}
            disabled={disabled}
            onChange={(v) => patch((d) => (d.sw[g.key] = v))}
          />
        );
      case 'minibtn':
        return (
          <MiniBtnRow
            key={`${g.key}-${i}`}
            label={g.label}
            sub={g.sub}
            card={g.card}
            value={ps.sw[g.key]}
            disabled={disabled}
            onChange={(v) => patch((d) => (d.sw[g.key] = v))}
          />
        );
      case 'checkbox':
        return (
          <CheckboxRow
            key={`${g.key}-${i}`}
            label={g.label}
            value={ps.chk[g.key]}
            disabled={disabled}
            onChange={(v) => patch((d) => (d.chk[g.key] = v))}
          />
        );
      case 'note':
        return (
          <div key={`note-${i}`} className="mt-6">
            {g.label && <ParamLabel>{g.label}</ParamLabel>}
            <p className="text-[11px] text-[#6B7280] leading-relaxed">{g.text}</p>
          </div>
        );
    }
  };

  const hint = config.hint === undefined ? '⌘ + Enter to run' : config.hint;

  return (
    <div className="flex-1 flex flex-col overflow-hidden" data-ai-assistant-enabled>
      {/* 顶部状态栏 */}
      <div className="h-10 px-4 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span className="text-xs text-[var(--text-secondary)] tracking-wider">SYSTEM READY</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-[var(--text-muted)] font-mono">{taskId}</span>
          <button
            onClick={() => setShowHistory(!showHistory)}
            className={cn(
              'flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-medium transition-all',
              showHistory
                ? 'bg-[var(--gold)] text-black'
                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:border-[var(--gold)]'
            )}
          >
            <Clock className="w-3.5 h-3.5" />
            历史记录
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* 参数栏（340，单列滚动 + 吸底生成栏） */}
        <div className="w-[340px] min-w-[340px] bg-[#0F0F0F] border-r border-[var(--border-color)] flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto scrollbar-hide min-h-0 px-[18px] pt-[18px] pb-2">
            <h2 className="text-base font-bold text-[#E5E5E5]">{config.title}</h2>
            {config.subtitle && (
              <p className="text-xs text-[#8A8F98] mt-1.5 leading-relaxed">{config.subtitle}</p>
            )}
            {config.groups.map(renderGroup)}
            {error && (
              <div
                data-testid="generate-error"
                className="mt-6 p-3 bg-[var(--accent-red-light)] border border-[var(--accent-red)]/30 rounded-lg text-sm text-[var(--accent-red)]"
              >
                {error}
              </div>
            )}
            <div className="h-[18px]" />
          </div>

          {/* 吸底生成栏 */}
          <div className="flex-none px-[18px] pt-3.5 pb-3 border-t border-[var(--border-color)] bg-[#0F0F0F]">
            {unimplemented && (
              <p className="mb-2.5 p-2.5 rounded-lg border border-[var(--gold)]/40 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {unimplemented}
              </p>
            )}
            <button
              onClick={handleGenerate}
              disabled={!canGenerate}
              data-testid="generate-submit"
              className="w-full h-[43px] rounded-[9px] bg-[linear-gradient(135deg,#D4AF37,#B8860B)] text-[#141005] text-[15px] font-extrabold flex items-center justify-center gap-[7px] transition hover:brightness-105 disabled:bg-[#70653C] disabled:opacity-60 disabled:cursor-default"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  生成中...
                </>
              ) : (
                <>
                  {config.btn}
                  <span className="font-extrabold">
                    ⚡{cost}
                    {config.btnSuffix ?? '（优惠期）算力/次'}
                  </span>
                </>
              )}
            </button>
            {hint && <p className="text-center text-[11px] text-[#6B7280] mt-2">{hint}</p>}
          </div>
        </div>

        {/* 中间预览区域 */}
        <div className="flex-1 bg-[var(--bg-primary)] flex flex-col relative min-h-0">
          <div className="flex-1 flex items-center justify-center p-8 bg-dots overflow-auto relative">
            {isGenerating ? (
              <div className="text-center animate-fade-in">
                <div className="w-32 h-32 bg-[var(--bg-card)] rounded-2xl flex items-center justify-center mx-auto mb-6 border border-[var(--border-color)] relative">
                  <LoadingSpinner size="lg" className="text-[var(--gold)]" />
                  <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-24">
                    <LoadingProgressBar progress={progress} />
                  </div>
                </div>
                <p className="text-lg text-[var(--text-secondary)] mb-2">AI 正在创作中...</p>
                <p className="text-sm text-[var(--text-muted)]" data-testid="progress-bar">
                  {Math.round(progress)}%
                </p>
              </div>
            ) : result?.videoUrl ? (
              <div className="animate-scale-in relative">
                <video
                  src={result.videoUrl}
                  controls
                  className="max-w-full max-h-[65vh] rounded-xl shadow-2xl"
                />
              </div>
            ) : result?.imageUrl ? (
              <div className="animate-scale-in relative">
                <Image
                  src={result.imageUrl}
                  alt="Generated"
                  data-testid="result-image"
                  width={800}
                  height={600}
                  style={{ transform: `scale(${zoom})` }}
                  className="max-w-full max-h-[65vh] object-contain rounded-xl shadow-2xl transition-transform duration-300"
                  unoptimized
                />
                <div className="absolute -bottom-12 left-1/2 -translate-x-1/2">
                  <ImageToolbar
                    zoom={zoom}
                    onZoomIn={() => setZoom(Math.min(2, zoom + 0.25))}
                    onZoomOut={() => setZoom(Math.max(0.5, zoom - 0.25))}
                    onZoomReset={() => setZoom(1)}
                    onDownload={() => handleDownload(result.imageUrl!)}
                  />
                </div>
              </div>
            ) : result?.modelUrl ? (
              <div className="text-center animate-fade-in">
                <p className="text-base text-[var(--text-primary)] mb-3">模型已生成</p>
                <a
                  href={result.modelUrl}
                  download
                  className="inline-flex h-10 px-5 items-center rounded-[9px] bg-[linear-gradient(135deg,#D4AF37,#B8860B)] text-[#141005] text-sm font-bold"
                >
                  下载模型文件
                </a>
              </div>
            ) : (
              <div className="text-center animate-fade-in">
                <div className="w-48 h-48 border-2 border-dashed border-[var(--border-color)] rounded-xl flex flex-col items-center justify-center mb-4 hover:border-[var(--gold)] transition-colors">
                  <Plus className="w-10 h-10 text-[var(--text-muted)] mb-2" />
                </div>
                <p className="text-base text-[var(--text-primary)] mb-1">{config.emptyTitle}</p>
                <p className="text-sm text-[var(--text-muted)]">{config.emptyDesc}</p>
              </div>
            )}
          </div>
        </div>

        {/* 右侧历史记录 */}
        <HistorySidebar
          isOpen={showHistory}
          onClose={() => setShowHistory(false)}
          history={historyItems}
          selectedIds={selectedHistory}
          onToggleSelect={(id) =>
            setSelectedHistory((prev) => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          onSelectAll={() =>
            setSelectedHistory(
              selectedHistory.size === historyItems.length
                ? new Set()
                : new Set(historyItems.map((i) => i.id))
            )
          }
          onDeleteSelected={() => {
            selectedHistory.forEach((id) => removeWithUndo(id));
            setSelectedHistory(new Set());
          }}
          onClearAll={clearHistory}
          onPreview={setPreviewItem}
          onDownload={(item) => handleDownload(item.imageUrl)}
        />
      </div>

      <PreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onDownload={(item) => handleDownload(item.imageUrl)}
        likedImages={likedImages}
        onLike={(id) =>
          setLikedImages((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          })
        }
        onUsePrompt={(p) => {
          patch((d) => (d.prompt.prompt = p));
          setPreviewItem(null);
        }}
      />
    </div>
  );
}
