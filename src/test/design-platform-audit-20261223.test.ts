/**
 * 2026-12-23 设计平台审计回归测试
 * - ComfyUI 提示词注入真字段（text / sampler_name / 数组形 node_mapping / {{prompt}} 兜底）
 * - 23 功能在 featureConfigs / FEATURE_API_MAP 注册齐全（新增 6 功能不再断链）
 * - MiniMax 真支持集包含 oneclick/free/inspiration
 */
import { describe, it, expect, vi } from 'vitest';
import { injectParamsToWorkflow } from '@/lib/comfyui-call-service';
import { FEATURE_LIST } from '@/config/features';
import { featureConfigs, FEATURE_API_MAP } from '@/config/api-config';
import { MINIMAX_SUPPORTED_FEATURES, hasMinimaxHandler } from '@/lib/minimax-feature-adapter';

const workflow = () => ({
  '3': { class_type: 'KSampler', inputs: { seed: 42, steps: 24, cfg: 7, sampler_name: 'euler', positive: ['6', 0], negative: ['7', 0] } },
  '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'old.safetensors' } },
  '6': { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}', clip: ['4', 1] } },
  '7': { class_type: 'CLIPTextEncode', inputs: { text: 'low quality', clip: ['4', 1] } },
});

describe('injectParamsToWorkflow', () => {
  it('数组形 node_mapping + text 真字段 + 不覆盖 KSampler 连线', () => {
    const out = injectParamsToWorkflow(
      workflow(),
      { prompt: ['6', 0], negativePrompt: ['7', 0], sampler: '3', model: '4' } as never,
      { featureId: 'text2img', prompt: '敦煌金吊坠', negativePrompt: '模糊', sampler: 'dpmpp_2m', model: 'new.safetensors' },
      {},
      {}
    );
    expect(out['6'].inputs.text).toBe('敦煌金吊坠');
    expect(out['6'].inputs.positive).toBeUndefined();
    expect(out['7'].inputs.text).toBe('模糊');
    expect(out['3'].inputs.sampler_name).toBe('dpmpp_2m');
    expect(out['3'].inputs.positive).toEqual(['6', 0]);
    expect(out['4'].inputs.ckpt_name).toBe('new.safetensors');
  });

  it('映射缺失时替换 {{prompt}} 占位符', () => {
    const out = injectParamsToWorkflow(
      workflow(),
      {} as never,
      { featureId: 'text2img', prompt: '胡杨叶金牌' },
      {},
      {}
    );
    expect(out['6'].inputs.text).toBe('胡杨叶金牌');
  });
});

describe('23 功能注册一致性', () => {
  it('FEATURE_LIST 23 个全部在 featureConfigs 与 FEATURE_API_MAP 中', () => {
    expect(FEATURE_LIST).toHaveLength(23);
    const configIds = new Set(featureConfigs.map((f) => f.id));
    for (const { id } of FEATURE_LIST) {
      expect(configIds.has(id), `featureConfigs 缺 ${id}`).toBe(true);
      expect(FEATURE_API_MAP[id], `FEATURE_API_MAP 缺 ${id}`).toBeTruthy();
    }
  });

  it('MiniMax 真支持集含 oneclick/free/inspiration 且有 handler', () => {
    for (const id of ['text2img', 'oneclick', 'free', 'inspiration', 'text2video', 'img2video']) {
      expect(MINIMAX_SUPPORTED_FEATURES).toContain(id);
      expect(hasMinimaxHandler(id)).toBe(true);
    }
  });
});

describe('2026-12-24 真机 401 回归', () => {
  it('getAuthHeader 不发送旧 localStorage token（cookie 鉴权）', async () => {
    const store = new Map<string, string>([['dunhuang_token', 'stale.jwt.token']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    try {
      const { getAuthHeader } = await import('@/lib/auth-client');
      expect(getAuthHeader()).toEqual({});
      expect(store.has('dunhuang_token')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('文案生图空提示词不可提交', async () => {
    const { text2imgConfig } = await import('@/components/workspace/panel-configs');
    const empty = {
      sel: {}, up: {}, num: {}, sw: {}, chk: {},
      prompt: { prompt: '   ' },
    } as never;
    const filled = {
      sel: {}, up: {}, num: {}, sw: {}, chk: {},
      prompt: { prompt: '敦煌金吊坠' },
    } as never;
    expect(text2imgConfig.valid(empty)).toBe(false);
    expect(text2imgConfig.valid(filled)).toBe(true);
  });
});
