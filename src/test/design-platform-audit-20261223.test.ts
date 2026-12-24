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

describe('文案生图 Qwen-Image 2.1 对齐（2026-12-24）', () => {
  it('提示词注入 Qwen prompt 字段，分辨率/比例换算宽高，种子随机', async () => {
    const { sizeFromResRatio } = await import('@/lib/comfyui-call-service');
    expect(sizeFromResRatio({ resolution: '1K', ratio: 'Auto' })).toEqual({ width: 1024, height: 1024 });
    expect(sizeFromResRatio({ resolution: '2K', ratio: '3:4' })).toEqual({ width: 1536, height: 2048 });
    expect(sizeFromResRatio({ res: '1K', ratio: '16:9' })).toEqual({ width: 1024, height: 576 });
    expect(sizeFromResRatio({})).toEqual({});

    const wf = {
      '4': { class_type: 'TextEncodeQwenImage21', inputs: { clip: ['2', 0], prompt: '{{prompt}}', negative_prompt: '', resolution: 1024 } },
      '5': { class_type: 'EmptyLatentImage', inputs: { width: 1024, height: 1024, batch_size: 1 } },
      '6': { class_type: 'KSampler', inputs: { seed: 0, positive: ['4', 0], negative: ['4', 1] } },
    };
    const out = injectParamsToWorkflow(
      wf,
      { prompt: ['4', 0], negativePrompt: ['4', 1], width: ['5', 0], height: ['5', 1], seed: ['6', 0] } as never,
      { featureId: 'text2img', prompt: '敦煌藻井黄金吊坠', resolution: '2K', ratio: '3:4' },
      {},
      {}
    );
    expect(out['4'].inputs.prompt).toBe('敦煌藻井黄金吊坠');
    expect(out['5'].inputs.width).toBe(1536);
    expect(out['5'].inputs.height).toBe(2048);
    expect(out['6'].inputs.seed).toBeGreaterThan(0);
    expect(out['6'].inputs.positive).toEqual(['4', 0]);
  });
});

describe('配置文件夹扫描（2026-12-24 第一阶段）', () => {
  it('扫描 keys/workflows/models 只报状态不泄露 Key，agent.json 正确解析', async () => {
    const fs = await import('fs');
    const os = await import('os');
    const path = await import('path');
    const { scanConfigFolder, readAgentConfig, readProviderKey } = await import('@/lib/config-folder');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dhg-config-'));
    try {
      fs.mkdirSync(path.join(dir, 'keys'));
      fs.mkdirSync(path.join(dir, 'image', 'workflows'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'image', 'models'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'video', 'workflows'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'agent'));
      fs.writeFileSync(path.join(dir, 'keys', 'minimax.key'), 'SECRET-KEY-DO-NOT-LEAK\n');
      fs.writeFileSync(path.join(dir, 'keys', 'seedance.key'), '  \n');
      fs.writeFileSync(path.join(dir, 'image', 'workflows', 'text2img.json'), '{}');
      fs.writeFileSync(path.join(dir, 'image', 'workflows', 'text2img.mapping.json'), '{}');
      fs.writeFileSync(path.join(dir, 'image', 'models', 'demo.safetensors'), 'x');
      fs.writeFileSync(path.join(dir, 'config.json'), '{"comfyui":{"port":8188}}');
      fs.writeFileSync(path.join(dir, 'agent', 'agent.json'),
        JSON.stringify({ backend: 'hermes', fallbackOrder: ['hermes', 'ollama', 'bogus'],
          ollama: { baseUrl: 'http://host.docker.internal:11434/', model: 'qwen4-35b-a3b' } }));

      const scan = scanConfigFolder(dir);
      expect(scan.exists).toBe(true);
      expect(scan.keys).toEqual([
        { provider: 'minimax', configured: true },
        { provider: 'seedance', configured: false },
      ]);
      expect(JSON.stringify(scan)).not.toContain('SECRET-KEY-DO-NOT-LEAK');
      expect(scan.categories.image.workflows).toEqual([{ file: 'text2img.json', featureId: 'text2img', hasMapping: true, category: 'image' }]);
      expect(scan.categories.video.workflows).toEqual([]);
      expect(scan.categories.agent).toEqual({ configured: true, backend: 'hermes' });
      expect(scan.workflows).toEqual(scan.categories.image.workflows);
      expect(scan.models.map((m) => m.file)).toEqual(['demo.safetensors']);
      expect(scan.configJson.present).toBe(true);

      const agent = readAgentConfig(dir);
      expect(agent.configured).toBe(true);
      expect(agent.backend).toBe('hermes');
      expect(agent.fallbackOrder).toEqual(['hermes', 'ollama']);
      expect(agent.ollama.baseUrl).toBe('http://host.docker.internal:11434');
      expect(readProviderKey('minimax', dir)).toBe('SECRET-KEY-DO-NOT-LEAK');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  it('目录不存在时明确未配置，不抛错不冒充', async () => {
    const { scanConfigFolder, readAgentConfig } = await import('@/lib/config-folder');
    const scan = scanConfigFolder('/nonexistent-dhg-config-dir');
    expect(scan.exists).toBe(false);
    expect(scan.keys).toEqual([]);
    expect(scan.agent.configured).toBe(false);
    expect(readAgentConfig('/nonexistent-dhg-config-dir').backend).toBe('ollama');
  });
});

describe('第二阶段出图工作流绑定（2026-12-24）', () => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const load = (f: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/comfyui-workflows', f), 'utf-8'));

  it('多图注入 image1/2/3 + 模板兜底 + 条件模板', () => {
    const wf = load('qwen-edit-multi.json');
    const mapping = { prompt: ['6', 0], width: ['5', 0], height: ['5', 1], seed: ['11', 0], inputImage: ['4', 0], image2: ['14', 0], image3: ['15', 0] } as never;
    const out = injectParamsToWorkflow(wf, mapping,
      { featureId: 'blend', prompt: '', inputImage: 'a.png', image2: 'b.png', image3: 'c.png', resolution: '2K', ratio: '3:4' },
      {}, { promptPrefix: '多图融合模板' });
    expect(out['4'].inputs.image).toBe('a.png');
    expect(out['14'].inputs.image).toBe('b.png');
    expect(out['15'].inputs.image).toBe('c.png');
    expect(out['6'].inputs.prompt).toBe('多图融合模板');
    expect(out['5'].inputs.width).toBe(1536);
    expect(out['5'].inputs.height).toBe(2048);
    expect(out['11'].inputs.seed).toBeGreaterThan(0);

    const cond = injectParamsToWorkflow(load('qwen-edit.json'), mapping,
      { featureId: 'sketch', prompt: '保留纹样', inputImage: 'a.png', mode: 'real2sketch' },
      {}, { conditionalTemplates: { param: 'mode', map: { real2sketch: '黑白线稿模板', sketch2real: '写实模板' } } });
    expect(cond['6'].inputs.prompt).toBe('黑白线稿模板。补充要求：保留纹样');
  });

  it('映射完整性：迁移020 每功能映射节点在工作流中存在', () => {
    const sql = fs.readFileSync(path.join(process.cwd(), 'src/db/migrations/020_image_features_qwen_edit.sql'), 'utf-8');
    const blocks = sql.split('UPDATE comfyui_configs').slice(1);
    expect(blocks.length).toBe(12);
    for (const b of blocks) {
      const wf = JSON.parse(b.match(/workflow_json = '(.+)'::jsonb/)[1].replace(/''/g, "'"));
      const mapping = JSON.parse(b.match(/node_mapping = '(.+)'::jsonb/)[1].replace(/''/g, "'"));
      for (const nodeId of Object.values(mapping) as [string, number][]) {
        expect(wf[nodeId[0]], `node ${nodeId[0]} missing`).toBeTruthy();
      }
      expect(JSON.stringify(wf)).not.toContain('juggernautXL');
    }
    // SeedVR2 分辨率档位换算
    const up = injectParamsToWorkflow(load('seedvr2-upscale.json'),
      { inputImage: ['1', 0], resolution: ['4', 0], seed: ['4', 0] } as never,
      { featureId: 'upscale', inputImage: 'a.png', resolution: '4K' }, {}, {});
    expect(up['4'].inputs.resolution).toBe(4096);
  });
});

describe('配置文件夹分类重组与自升级 override（2026-12-24）', () => {
  it('override 需 JSON+mapping 齐才生效，旧 agents 路径兼容', async () => {
    const fs = await import('fs'); const os = await import('os'); const path = await import('path');
    const { readWorkflowOverride, readAgentConfig } = await import('@/lib/config-folder');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dhg-config2-'));
    try {
      fs.mkdirSync(path.join(dir, 'image', 'workflows'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'video', 'workflows'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'agents'));
      // 只有 JSON 没有 mapping -> 不生效
      fs.writeFileSync(path.join(dir, 'image', 'workflows', 'refine.json'), '{"1":{"class_type":"X","inputs":{}}}');
      expect(readWorkflowOverride('refine', dir)).toBeNull();
      fs.writeFileSync(path.join(dir, 'image', 'workflows', 'refine.mapping.json'),
        JSON.stringify({ nodeMapping: { prompt: ['1', 0] }, defaultParams: { width: 512 }, fixedParams: { promptPrefix: '模板' } }));
      const ov = readWorkflowOverride('refine', dir);
      expect(ov?.category).toBe('image');
      expect(ov?.defaultParams).toEqual({ width: 512 });
      expect(ov?.fixedParams).toEqual({ promptPrefix: '模板' });
      // 视频类同样可覆盖；不存在的功能返回 null
      fs.writeFileSync(path.join(dir, 'video', 'workflows', 'text2video.json'), '{"1":{"class_type":"Y","inputs":{}}}');
      fs.writeFileSync(path.join(dir, 'video', 'workflows', 'text2video.mapping.json'), '{}');
      expect(readWorkflowOverride('text2video', dir)?.category).toBe('video');
      expect(readWorkflowOverride('nope', dir)).toBeNull();
      // 旧 agents/agent.json 兼容
      fs.writeFileSync(path.join(dir, 'agents', 'agent.json'), JSON.stringify({ backend: 'minimax' }));
      expect(readAgentConfig(dir).backend).toBe('minimax');
      expect(readAgentConfig(dir).configured).toBe(true);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
