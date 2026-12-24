'use client';

/**
 * 22 个功能参数区配置（2026-12-11 落库）
 * 依据：创觉 23 功能参数栏复测规格 v2 + sov 已验收展示页 preview.html。
 * 价格用我们自己的定价（seed-features / feature-costs），不在此配置。
 * AI对话不在此列（保留 sov 自调版 AIDialog）。
 */

import {
  type PanelConfig,
  type ParamGroup,
  type OptTuple,
  upN,
  promptOk,
} from './param-controls';

const RES3: OptTuple[] = [
  ['1K', '快速'],
  ['2K', '推荐'],
  ['4K', '高质量'],
];
const RES4: OptTuple[] = [...RES3, ['8K', '极致']];
const RATIO: OptTuple[] = [
  ['Auto', '自动'],
  ['1:1', '方形'],
  ['2:3', '竖版'],
  ['3:2', '横版'],
  ['3:4', '竖版'],
  ['4:3', '横版'],
  ['4:5', '竖版'],
  ['5:4', '横版'],
  ['9:16', '手机'],
  ['16:9', '宽屏'],
  ['21:9', '超宽'],
];
const FMT_NOTE = 'PNG / JPEG / WEBP，小于 29MiB。';
const VIDEO_PH = '描述镜头、动作或台词...';
const DESC_PH = '可在此补充更多细节描述...';
const secOpts = (a: number, b: number) =>
  Array.from({ length: b - a + 1 }, (_, i) => `${a + i}秒`);

type Opts = Extract<ParamGroup, { type: 'opts' }>;
type Up = Extract<ParamGroup, { type: 'upload' }>;
type Small = Extract<ParamGroup, { type: 'smallup' }>;
type Prompt = Extract<ParamGroup, { type: 'prompt' }>;

const gOpts = (
  key: string,
  label: string,
  cols: 2 | 3 | 4,
  options: OptTuple[],
  def: number,
  extra?: Partial<Opts>
): ParamGroup => ({ type: 'opts', key, label, cols, options, def, ...extra });
const gUp = (key: string, label: string, extra?: Partial<Up>): ParamGroup => ({
  type: 'upload',
  key,
  label,
  text: '点击或拖拽上传图片',
  ...extra,
});
const gSmall = (key: string, label: string, max: number, extra?: Partial<Small>): ParamGroup => ({
  type: 'smallup',
  key,
  label,
  max,
  addText: '+ 添加图片',
  ...extra,
});
const gPrompt = (
  key: string,
  label: string,
  placeholder: string,
  extra?: Partial<Prompt>
): ParamGroup => ({ type: 'prompt', key, label, placeholder, ...extra });
const gRes = (cols: 3 | 4) => gOpts('res', '分辨率', cols, cols === 4 ? RES4 : RES3, 1);
const gRatio = (def = 0) => gOpts('ratio', '图片比例', 3, RATIO, def);
const gDesc = () => gPrompt('prompt', '补充描述（可选）', DESC_PH);

/* ==================== 浮雕+3D建模 ==================== */

export const reliefConfig: PanelConfig = {
  featureId: 'relief',
  title: '图片转浮雕',
  btn: '开始生成',
  deductReason: '图片转浮雕',
  downloadPrefix: 'relief',
  emptyTitle: '上传参考图片后生成浮雕',
  emptyDesc: '图片转浮雕引擎就绪',
  groups: [
    gUp('ref', '参考图片', { text: '点击或拖拽上传', sub: FMT_NOTE }),
    gOpts('reliefType', '浮雕类型', 3, [['浅浮雕'], ['中浮雕'], ['高浮雕']], 1),
    gOpts(
      'fmt',
      '工程文件格式',
      4,
      [
        ['VSM', '无噪点'],
        ['TIF', '无噪点', '推荐'],
        ['EXR', '无噪点'],
        ['PNG', '有噪点'],
      ],
      1
    ),
  ],
  valid: (ps) => upN(ps, 'ref') > 0,
};

export const reliefLinesConfig: PanelConfig = {
  featureId: 'relief-lines',
  title: '带线VS浮雕',
  subtitle: '生成带线条的浮雕工程文件',
  btn: '开始生成',
  deductReason: '带线浮雕',
  downloadPrefix: 'relief-lines',
  emptyTitle: '上传参考图片后生成带线浮雕',
  emptyDesc: '带线VS浮雕引擎就绪',
  groups: [
    gUp('ref', '参考图片', {
      text: '点击或拖拽上传',
      sub: '选择一张参考图片',
      note: '参考图片上传至本站，生成完成后保存工程文件。',
    }),
    gOpts('reliefType', '浮雕类型', 3, [['浅浮雕'], ['中浮雕'], ['高浮雕']], 1),
    gOpts(
      'fmt',
      '工程文件格式',
      4,
      [
        ['VS3D', '高度+线', '推荐'],
        ['JDP', '高度+线'],
        ['DXF', '二维线'],
        ['AI', '二维线'],
      ],
      0
    ),
  ],
  valid: (ps) => upN(ps, 'ref') > 0,
  buildParams: (_ps, base) => ({ ...base, withLines: true, outputFormat: base.fmt }),
};

export const image3dConfig: PanelConfig = {
  featureId: 'image3d',
  title: '图转3D模型',
  btn: '开始生成',
  deductReason: '图转3D模型',
  downloadPrefix: 'image3d',
  emptyTitle: '上传图片或输入描述后生成 3D 模型',
  emptyDesc: '图转3D模型引擎就绪',
  groups: [
    gOpts('modelMode', '建模模式', 2, [['通用模式'], ['进阶模式']], 0),
    gOpts('genMode', '生成模式', 2, [['文生3D'], ['图生3D']], 1),
    gOpts('imgMode', '图片模式', 2, [['单张图片'], ['多张图片']], 0, {
      when: (ps) => ps.sel.genMode === 1,
    }),
    gUp('ref', '上传图片', { when: (ps) => ps.sel.genMode === 1 && ps.sel.imgMode === 0 }),
    {
      type: 'quad',
      key: 'views',
      label: '多视角图片',
      when: (ps) => ps.sel.genMode === 1 && ps.sel.imgMode === 1,
      cells: [
        { key: 'v-front', label: '正视图', req: true },
        { key: 'v-back', label: '后视图' },
        { key: 'v-left', label: '左视图' },
        { key: 'v-right', label: '右视图' },
      ],
      note: '正视图必传，且需再上传至少一张其他视图（后/左/右）；只有一张图请使用"单张图片"模式',
    },
    {
      type: 'checkbox',
      key: 'enhance',
      label: '低清图片增强',
      when: (ps) => ps.sel.modelMode === 1 && ps.sel.genMode === 1,
    },
    gPrompt('prompt', '提示词', '请描述您想要生成的3D模型，例如：一枚镶嵌蓝宝石的复古戒指...', {
      maxlen: 150,
      when: (ps) => ps.sel.genMode === 0,
    }),
    gOpts('faces', '模型面数', 4, [['2m'], ['1.5m'], ['1m'], ['500k']], 1),
    gOpts('modelType', '模型类型', 2, [['几何+纹理'], ['几何白模']], 1),
    gOpts('precision', '几何精度', 2, [['标准'], ['超清']], 1),
    { type: 'minibtn', key: 'parts', label: '分部件生成', def: false },
  ],
  onSel: (key, idx, ps) => {
    if (key === 'modelMode') ps.sel.faces = idx === 1 ? 0 : 2;
  },
  dynamicOptions: (key, ps) =>
    key === 'faces'
      ? ps.sel.modelMode === 1
        ? [['100万'], ['200万'], ['300万'], ['500万']]
        : [['2m'], ['1.5m'], ['1m'], ['500k']]
      : null,
  valid: (ps) => {
    if (ps.sel.genMode === 0) return promptOk(ps, 'prompt');
    if (ps.sel.imgMode === 1)
      return (
        upN(ps, 'v-front') > 0 &&
        upN(ps, 'v-back') + upN(ps, 'v-left') + upN(ps, 'v-right') > 0
      );
    return upN(ps, 'ref') > 0;
  },
  buildParams: (_ps, base) => ({ ...base, polygonCount: base.faces }),
};

export const dialog2d3dConfig: PanelConfig = {
  featureId: '2dto3d',
  title: '图像转立体化',
  btn: '开始生成',
  deductReason: '图像转立体化',
  downloadPrefix: '2dto3d',
  emptyTitle: '上传主体图片后生成立体化图像',
  emptyDesc: '图像转立体化引擎就绪',
  groups: [gUp('ref', '主体图片', { sub: '默认生成立体化图像' }), gDesc(), gRes(3), gRatio()],
  valid: (ps) => upN(ps, 'ref') > 0,
};

export const jcadConfig: PanelConfig = {
  featureId: 'jcad-convert',
  title: 'JCAD 格式转换',
  btn: '开始转换',
  btnSuffix: '起',
  hint: 'Ctrl + Enter to run',
  deductReason: 'JCAD格式转换',
  downloadPrefix: 'jcad-convert',
  emptyTitle: '上传 JCAD 工程文件后开始转换',
  emptyDesc: 'JCAD 格式转换引擎就绪',
  groups: [
    { type: 'jcadup', key: 'file', label: '工程文件' },
    gOpts('fmt', '输出格式', 3, [['STL'], ['OBJ'], ['GLB']], 0, {
      noteRight: '不会还原相减物件',
    }),
    gOpts('scope', '导出范围', 2, [['仅可见物件'], ['包含隐藏物件']], 0),
    gOpts('gem', '宝石', 2, [['保留宝石'], ['去除宝石']], 0),
    gOpts('precision', '精度', 2, [['原始精度'], ['紧凑保真']], 0),
  ],
  valid: (ps) => upN(ps, 'file') > 0,
  buildParams: (ps, base) => ({
    ...base,
    outputFormat: base.fmt,
    exportScope: ps.sel.scope === 1 ? 'all' : 'visible',
    keepGems: ps.sel.gem === 0,
  }),
};

/* ==================== 灵感与创作 ==================== */

export const text2imgConfig: PanelConfig = {
  featureId: 'text2img',
  title: '文案生图',
  btn: '开始生成',
  deductReason: '文案生图',
  downloadPrefix: 'dunhuang-ai',
  emptyTitle: '输入提示词后开始生成图片',
  emptyDesc: 'AI 文案生图引擎就绪',
  groups: [gPrompt('prompt', '提示词', '描述您的创意...'), gRes(3), gRatio()],
  valid: (ps) => promptOk(ps, 'prompt'),
};

export const oneclickConfig: PanelConfig = {
  featureId: 'oneclick',
  title: '一键设计',
  btn: '开始设计',
  deductReason: '一键设计',
  downloadPrefix: 'oneclick',
  emptyTitle: '上传图片或输入提示词后开始设计',
  emptyDesc: '一键设计引擎就绪',
  groups: [
    gSmall('ref', '参考图片（可选）', 4),
    gPrompt('prompt', '提示词', '描述您想要的设计效果...'),
    gRes(3),
    gRatio(),
  ],
  valid: (ps) => promptOk(ps, 'prompt') || upN(ps, 'ref') > 0,
};

export const blendConfig: PanelConfig = {
  featureId: 'blend',
  title: '多图融合',
  btn: '开始融合',
  deductReason: '多图融合',
  downloadPrefix: 'blend',
  emptyTitle: '上传至少 2 张图片后开始融合',
  emptyDesc: '多图融合引擎就绪',
  groups: [
    gSmall('ref', '参考图片（至少2张）', 4),
    gPrompt('prompt', '提示词', '描述您想要的融合效果...'),
    gRes(3),
    gRatio(),
  ],
  valid: (ps) => upN(ps, 'ref') >= 2,
};

export const sketchConfig: PanelConfig = {
  featureId: 'sketch',
  title: '线稿/写实',
  btn: '开始生成',
  deductReason: '线稿/写实',
  downloadPrefix: 'sketch',
  emptyTitle: '上传主体图片后开始转换',
  emptyDesc: '线稿/写实引擎就绪',
  groups: [
    gUp('ref', '主体图片'),
    gOpts('mode', '转换模式', 2, [['线稿转写实'], ['写实转线稿']], 0),
    gDesc(),
    gRes(3),
    gRatio(),
  ],
  valid: (ps) => upN(ps, 'ref') > 0,
  buildParams: (ps, base) => ({
    ...base,
    mode: ps.sel.mode === 1 ? 'real2sketch' : 'sketch2real',
  }),
};

export const multiviewConfig: PanelConfig = {
  featureId: 'multiview',
  title: '生成多视图',
  btn: '开始生成',
  deductReason: '生成多视图',
  downloadPrefix: 'multiview',
  emptyTitle: '上传主体图片后生成多视图',
  emptyDesc: '生成多视图引擎就绪',
  groups: [gUp('ref', '主体图片', { sub: '默认生成四视图' }), gDesc(), gRes(3), gRatio(10)],
  valid: (ps) => upN(ps, 'ref') > 0,
};

export const freeConfig: PanelConfig = {
  featureId: 'free',
  title: '自由创作区',
  btn: '开始生成',
  deductReason: '自由创作',
  downloadPrefix: 'free',
  emptyTitle: '上传图片或输入提示词后开始创作',
  emptyDesc: '自由创作区引擎就绪',
  groups: [
    gSmall('ref', '参考图片（可选，最多6张）', 6, { count: true }),
    gPrompt('prompt', '提示词', '描述您想要的设计效果...'),
    gRes(4),
    gRatio(),
  ],
  valid: (ps) => promptOk(ps, 'prompt') || upN(ps, 'ref') > 0,
};

export const inspirationConfig: PanelConfig = {
  featureId: 'inspiration',
  title: '灵感创作',
  btn: '开始生成',
  deductReason: '灵感创作',
  downloadPrefix: 'inspiration',
  emptyTitle: '输入提示词后开始创作',
  emptyDesc: '灵感创作引擎就绪',
  groups: [
    gSmall('ref', '参考图片（可选，最多16张）', 16, { count: true }),
    gPrompt('prompt', '提示词', '描述您的创意...'),
    gRes(3),
    gRatio(),
  ],
  valid: (ps) => promptOk(ps, 'prompt'),
};

/* ==================== 电商美工 ==================== */

export const refineConfig: PanelConfig = {
  featureId: 'refine',
  title: '产品精修',
  btn: '开始生成',
  deductReason: '产品精修',
  downloadPrefix: 'refine',
  emptyTitle: '上传主体图片后开始精修',
  emptyDesc: '产品精修引擎就绪',
  groups: [gUp('ref', '主体图片'), gDesc(), gRes(4), gRatio()],
  valid: (ps) => upN(ps, 'ref') > 0,
};

export const tryonConfig: PanelConfig = {
  featureId: 'tryon',
  title: '详情页/佩戴',
  btn: '开始生成',
  deductReason: '详情页/佩戴',
  downloadPrefix: 'tryon',
  emptyTitle: '上传参考图片后开始生成',
  emptyDesc: '详情页/佩戴引擎就绪',
  groups: [
    gSmall('ref', '参考图片（可选，最多16张）', 16, { count: true }),
    gDesc(),
    gOpts('mode', '模式（可选）', 2, [['产品详情页'], ['模特佩戴']], -1),
    gRes(3),
    gRatio(),
  ],
  valid: (ps) => upN(ps, 'ref') > 0 || promptOk(ps, 'prompt'),
};

/* ==================== 生成视频 ==================== */

export const img2videoConfig: PanelConfig = {
  featureId: 'img2video',
  title: '图转视频 V1',
  btn: '开始生成',
  hint: '',
  deductReason: '图转视频V1',
  downloadPrefix: 'img2video',
  emptyTitle: '上传首帧图片后生成视频',
  emptyDesc: '图转视频V1引擎就绪',
  groups: [
    gOpts('genMode', '生成方式', 2, [['单图生视频'], ['多图生视频']], 0),
    gUp('first', '首帧图片', {
      text: '点击或拖拽上传首帧图片',
      when: (ps) => ps.sel.genMode === 0,
    }),
    gUp('last', '尾帧图片（可选）', {
      text: '点击或拖拽上传尾帧图片',
      when: (ps) => ps.sel.genMode === 0,
    }),
    gSmall('refs', '参考图片（最多9张）', 9, {
      count: true,
      when: (ps) => ps.sel.genMode === 1,
    }),
    gPrompt('prompt', '提示词', VIDEO_PH),
    gOpts('vratio', '视频比例', 3, [['16:9'], ['9:16'], ['1:1']], 0),
    gOpts('vres', '分辨率', 2, [['720P'], ['1080P']], 0),
    { type: 'slider', key: 'duration', label: '时长', min: 3, max: 15, def: 10, unit: '秒' },
    { type: 'switch', key: 'audio', label: '生成音频', def: true },
  ],
  valid: (ps) => (ps.sel.genMode === 1 ? upN(ps, 'refs') > 0 : upN(ps, 'first') > 0),
};

export const img2videoV2Config: PanelConfig = {
  featureId: 'img2video-v2',
  title: '图转视频 V2',
  btn: '开始生成',
  deductReason: '图转视频V2',
  downloadPrefix: 'img2video-v2',
  emptyTitle: '上传首帧图片后生成视频',
  emptyDesc: '图转视频V2引擎就绪',
  groups: [
    gOpts('genMode', '生成方式', 2, [['首尾帧'], ['参考素材']], 0),
    gUp('first', '首帧图片', {
      text: '点击或拖拽上传首帧图片',
      when: (ps) => ps.sel.genMode === 0,
    }),
    gUp('last', '尾帧图片（可选）', {
      text: '点击或拖拽上传尾帧图片',
      when: (ps) => ps.sel.genMode === 0,
    }),
    gSmall('refImg', '图片（最多9张）', 9, {
      count: true,
      addText: '+ 添加',
      when: (ps) => ps.sel.genMode === 1,
    }),
    gSmall('refVid', '视频（最多3个）', 3, {
      count: true,
      addText: '+ 添加',
      accept: 'video/*',
      kind: 'video',
      when: (ps) => ps.sel.genMode === 1,
    }),
    gSmall('refAud', '音频（最多3个）', 3, {
      count: true,
      addText: '+ 添加',
      accept: 'audio/*',
      kind: 'audio',
      when: (ps) => ps.sel.genMode === 1,
    }),
    gPrompt('prompt', '提示词', VIDEO_PH),
    { type: 'note', label: '视频比例', text: '跟随首帧图片', when: (ps) => ps.sel.genMode === 0 },
    gOpts('vratio', '视频比例', 3, [['16:9'], ['9:16'], ['1:1']], 0, {
      when: (ps) => ps.sel.genMode === 1,
    }),
    gOpts('vres', '分辨率', 2, [['768P'], ['2K']], 0),
    { type: 'slider', key: 'duration', label: '时长', min: 4, max: 15, def: 5, unit: '秒' },
  ],
  valid: (ps) =>
    ps.sel.genMode === 1
      ? upN(ps, 'refImg') + upN(ps, 'refVid') + upN(ps, 'refAud') > 0
      : upN(ps, 'first') > 0,
};

export const sd20Config: PanelConfig = {
  featureId: 'text2video',
  title: 'SD 2.0 视频',
  btn: '开始生成',
  deductReason: 'SD 2.0视频',
  downloadPrefix: 'sd20-video',
  emptyTitle: '输入提示词后生成视频',
  emptyDesc: 'SD 2.0视频引擎就绪',
  groups: [
    gOpts('genMode', '生成方式', 2, [['文生视频'], ['图生视频']], 0),
    gSmall('refImg', '参考图（最多9张）', 9, {
      count: true,
      addText: '+ 添加',
      when: (ps) => ps.sel.genMode === 1,
    }),
    gSmall('refVid', '参考视频（最多3个）', 3, {
      count: true,
      addText: '+ 添加',
      accept: 'video/*',
      kind: 'video',
      when: (ps) => ps.sel.genMode === 1,
    }),
    gSmall('refAud', '参考音频（最多3个）', 3, {
      count: true,
      addText: '+ 添加',
      accept: 'audio/*',
      kind: 'audio',
      when: (ps) => ps.sel.genMode === 1,
    }),
    {
      type: 'note',
      text: '参考素材为可选，不上传则按提示词生成',
      when: (ps) => ps.sel.genMode === 1,
    },
    gPrompt('prompt', '提示词', '描述您想要生成的视频内容...'),
    gOpts('vratio', '视频比例', 4, [['16:9'], ['9:16'], ['1:1'], ['自适应']], 0),
    gOpts('vres', '分辨率', 3, [['480P'], ['720P'], ['1080P']], 1),
    { type: 'select', key: 'duration', label: '时长', options: secOpts(4, 15), def: 1 },
    { type: 'switch', key: 'audio', label: '生成音频', def: true },
  ],
  valid: (ps) => promptOk(ps, 'prompt'),
};

export const sd25Config: PanelConfig = {
  featureId: 'video-sd25',
  title: 'SD 2.5 视频',
  btn: '开始生成',
  deductReason: 'SD 2.5视频',
  downloadPrefix: 'sd25-video',
  emptyTitle: '输入提示词后生成视频',
  emptyDesc: 'SD 2.5视频引擎就绪',
  groups: [
    gOpts('genMode', '生成方式', 2, [['文生视频'], ['图生视频']], 0),
    gOpts('subMode', '图生模式', 2, [['首尾帧'], ['多模态参考']], 0, {
      when: (ps) => ps.sel.genMode === 1,
    }),
    gUp('first', '首帧图片', {
      text: '点击或拖拽上传首帧图片',
      when: (ps) => ps.sel.genMode === 1 && ps.sel.subMode === 0,
    }),
    gUp('last', '尾帧图片（可选）', {
      text: '点击或拖拽上传尾帧图片',
      when: (ps) => ps.sel.genMode === 1 && ps.sel.subMode === 0,
    }),
    gSmall('refImg', '图片（最多30张）', 30, {
      count: true,
      addText: '+ 添加',
      when: (ps) => ps.sel.genMode === 1 && ps.sel.subMode === 1,
    }),
    gSmall('refVid', '视频（最多10个）', 10, {
      count: true,
      addText: '+ 添加',
      accept: 'video/*',
      kind: 'video',
      when: (ps) => ps.sel.genMode === 1 && ps.sel.subMode === 1,
    }),
    gSmall('refAud', '音频（最多10个）', 10, {
      count: true,
      addText: '+ 添加',
      accept: 'audio/*',
      kind: 'audio',
      when: (ps) => ps.sel.genMode === 1 && ps.sel.subMode === 1,
    }),
    {
      type: 'note',
      text: '参考素材为可选，不上传则按提示词生成',
      when: (ps) => ps.sel.genMode === 1 && ps.sel.subMode === 1,
    },
    gPrompt('prompt', '提示词', '描述您想要生成的视频内容...'),
    gOpts('vratio', '视频比例', 4, [['16:9'], ['9:16'], ['1:1'], ['自适应']], 0),
    gOpts('vres', '分辨率', 2, [['480P'], ['720P']], 1),
    {
      type: 'select',
      key: 'duration',
      label: '时长',
      options: ['智能', ...secOpts(4, 30)],
      def: 0,
      note: '智能=由模型自动选择 4-30 秒',
    },
    { type: 'switch', key: 'audio', label: '生成音频', def: true },
    {
      type: 'minibtn',
      key: 'upscaleChain',
      label: '链式超分',
      sub: '生成完成后继续提升清晰度，会产生额外费用',
      def: false,
      card: true,
    },
  ],
  valid: (ps) => promptOk(ps, 'prompt'),
};

/* ==================== 实用工具 ==================== */

export const removebgConfig: PanelConfig = {
  featureId: 'removebg',
  title: '移除背景',
  btn: '开始去背景',
  deductReason: '移除背景',
  downloadPrefix: 'removebg',
  emptyTitle: '上传主体图片后移除背景',
  emptyDesc: '移除背景引擎就绪',
  groups: [gUp('ref', '主体图片', { sub: '智能抠图去背景' }), gRes(3), gRatio()],
  valid: (ps) => upN(ps, 'ref') > 0,
};

export const upscaleConfig: PanelConfig = {
  featureId: 'upscale',
  title: '画质增强',
  btn: '开始增强',
  deductReason: '模糊变高清',
  downloadPrefix: 'upscale',
  emptyTitle: '上传主体图片后增强画质',
  emptyDesc: '画质增强引擎就绪',
  groups: [gUp('ref', '主体图片'), gRes(3), gRatio()],
  valid: (ps) => upN(ps, 'ref') > 0,
  buildParams: (_ps, base) => ({
    ...base,
    scale: base.resolution === '4K' ? 4 : base.resolution === '2K' ? 2 : 1,
  }),
};

export const watermarkConfig: PanelConfig = {
  featureId: 'watermark',
  title: '一键去水印',
  btn: '开始生成',
  deductReason: '一键去水印',
  downloadPrefix: 'remove-watermark',
  emptyTitle: '上传主体图片后去水印',
  emptyDesc: '一键去水印引擎就绪',
  groups: [
    gUp('ref', '主体图片'),
    gRes(3),
    gOpts(
      'ratio',
      '图片比例',
      3,
      [
        ['Auto', '自动'],
        ['1024×1024'],
        ['1024×1536'],
        ['1536×1024'],
        ['1080×1920'],
        ['1920×1080'],
        ['2048×1152'],
      ],
      0
    ),
  ],
  valid: (ps) => upN(ps, 'ref') > 0,
};

export const vectorConfig: PanelConfig = {
  featureId: 'vector-line',
  title: '图转矢量线',
  subtitle: '生成用于激光雕刻的二维矢量线',
  btn: '开始生成',
  deductReason: '图转矢量线',
  downloadPrefix: 'vector-line',
  emptyTitle: '上传参考图片后提取矢量线',
  emptyDesc: '图转矢量线引擎就绪',
  groups: [
    gUp('ref', '参考图片', { text: '点击或拖拽上传', sub: FMT_NOTE }),
    gOpts('fmt', '输出格式', 2, [['DXF'], ['AI']], 0),
    gOpts('lineType', '线条类型', 3, [['中心线'], ['轮廓线'], ['双线']], 0),
    {
      type: 'slider',
      key: 'fineness',
      label: '精细度',
      min: 0,
      max: 10,
      def: 5,
      unit: '',
      ends: ['粗糙', '精细'],
      when: (ps) => ps.sel.fmt === 0,
    },
    gOpts('trace', '描摹精度', 3, [['标准'], ['高精度'], ['极致']], 0, {
      when: (ps) => ps.sel.fmt === 1,
    }),
  ],
  valid: (ps) => upN(ps, 'ref') > 0,
};
