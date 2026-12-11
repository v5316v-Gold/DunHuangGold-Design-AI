'use client';

/**
 * 参数区共享控件（2026-12-11 落库）
 * 视觉/交互参照已验收展示页 preview.html（创觉 23 功能参数栏复测规格 v2）：
 * 340 参数栏、选项格子选中态暗金底 #1D1B12 + 金描边、上传虚线框、
 * 小方格上传计数、滑杆、开关、下拉、吸底金色生成按钮。
 */

import { useRef } from 'react';
import { Upload, Check, X, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ==================== 类型 ==================== */

export interface UploadItem {
  name: string;
  /** dataURL（图片/视频/音频/JCD 均走现有 base64 上传逻辑） */
  dataUrl: string;
  kind: 'image' | 'video' | 'audio' | 'file';
}

/** 参数区状态（与展示页 ps 同构） */
export interface ParamState {
  sel: Record<string, number>;
  up: Record<string, UploadItem[]>;
  prompt: Record<string, string>;
  num: Record<string, number>;
  sw: Record<string, boolean>;
  chk: Record<string, boolean>;
}

/** 选项：[主文字, 副文字?, 角标?] */
export type OptTuple = [string, string?, string?];

export type ParamGroup =
  | {
      type: 'opts';
      key: string;
      label: string;
      cols: 2 | 3 | 4;
      options: OptTuple[];
      /** 默认选中下标；-1 = 默认均未选（可选组，再点取消） */
      def: number;
      noteRight?: string;
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'upload';
      key: string;
      label: string;
      max?: 1;
      text?: string;
      sub?: string;
      /** 框下注文 */
      note?: string;
      accept?: string;
      kind?: UploadItem['kind'];
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'smallup';
      key: string;
      label: string;
      max: number;
      count?: boolean;
      addText?: string;
      accept?: string;
      kind?: UploadItem['kind'];
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'quad';
      key: string;
      label: string;
      cells: { key: string; label: string; req?: boolean }[];
      note?: string;
      when?: (ps: ParamState) => boolean;
    }
  | { type: 'jcadup'; key: string; label: string; when?: (ps: ParamState) => boolean }
  | {
      type: 'prompt';
      key: string;
      label: string;
      placeholder: string;
      maxlen?: number;
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'slider';
      key: string;
      label: string;
      min: number;
      max: number;
      def: number;
      unit?: string;
      ends?: [string, string];
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'select';
      key: string;
      label: string;
      options: string[];
      def: number;
      note?: string;
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'switch';
      key: string;
      label: string;
      def: boolean;
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'minibtn';
      key: string;
      label: string;
      sub?: string;
      def: boolean;
      card?: boolean;
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'checkbox';
      key: string;
      label: string;
      when?: (ps: ParamState) => boolean;
    }
  | {
      type: 'note';
      label?: string;
      text: string;
      when?: (ps: ParamState) => boolean;
    };

export interface PanelConfig {
  featureId: string;
  /** 参数栏标题（缺省用功能名） */
  title: string;
  subtitle?: string;
  /** 生成按钮文字 */
  btn: string;
  /** 价格后缀，缺省「（优惠期）算力/次」；JCAD 为「起」 */
  btnSuffix?: string;
  /** 按钮旁小字，缺省「⌘ + Enter to run」；空串不显示 */
  hint?: string;
  deductReason: string;
  downloadPrefix: string;
  emptyTitle: string;
  emptyDesc: string;
  groups: ParamGroup[];
  valid: (ps: ParamState) => boolean;
  onSel?: (key: string, idx: number, ps: ParamState) => void;
  /** 动态选项（如图转3D面数随建模模式切换） */
  dynamicOptions?: (key: string, ps: ParamState) => OptTuple[] | null;
  /** 追加/覆盖提交参数（后端暂不消费的字段也一并传入） */
  buildParams?: (ps: ParamState, base: Record<string, unknown>) => Record<string, unknown>;
}

/* ==================== 状态工具 ==================== */

export function initParamState(config: PanelConfig): ParamState {
  const ps: ParamState = { sel: {}, up: {}, prompt: {}, num: {}, sw: {}, chk: {} };
  for (const g of config.groups) {
    switch (g.type) {
      case 'opts':
      case 'select':
        ps.sel[g.key] = g.def;
        break;
      case 'upload':
      case 'smallup':
      case 'jcadup':
        ps.up[g.key] = [];
        break;
      case 'quad':
        g.cells.forEach((c) => (ps.up[c.key] = []));
        break;
      case 'prompt':
        ps.prompt[g.key] = '';
        break;
      case 'slider':
        ps.num[g.key] = g.def;
        break;
      case 'switch':
      case 'minibtn':
        ps.sw[g.key] = g.def;
        break;
      case 'checkbox':
        ps.chk[g.key] = false;
        break;
      case 'note':
        break;
    }
  }
  return ps;
}

export const upN = (ps: ParamState, key: string) => ps.up[key]?.length ?? 0;
export const promptOk = (ps: ParamState, key: string) => !!(ps.prompt[key] || '').trim();

/** 读取文件为 dataURL（与现有面板上传逻辑一致） */
export function readFiles(files: FileList | File[], kind: UploadItem['kind']): Promise<UploadItem[]> {
  return Promise.all(
    Array.from(files).map(
      (file) =>
        new Promise<UploadItem>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve({ name: file.name, dataUrl: String(reader.result || ''), kind });
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        })
    )
  );
}

/* ==================== 共用样式片段 ==================== */

export function ParamLabel({
  children,
  noteRight,
  value,
}: {
  children: React.ReactNode;
  noteRight?: string;
  value?: string;
}) {
  return (
    <div className="text-[13px] text-[#E5E5E5] mb-2.5 flex items-baseline gap-2">
      <span>{children}</span>
      {noteRight && <span className="ml-auto text-[11px] text-[#6B7280]">{noteRight}</span>}
      {value && <span className="ml-auto font-mono text-[13px] text-[var(--gold)]">{value}</span>}
    </div>
  );
}

/* ==================== 选项格子组 ==================== */

export function OptsGroup({
  label,
  cols,
  options,
  value,
  noteRight,
  disabled,
  onChange,
}: {
  label: string;
  cols: 2 | 3 | 4;
  options: OptTuple[];
  value: number;
  noteRight?: string;
  disabled?: boolean;
  onChange: (idx: number) => void;
}) {
  return (
    <div className="mt-6">
      <ParamLabel noteRight={noteRight}>{label}</ParamLabel>
      <div
        className={cn(
          'grid gap-2',
          cols === 2 && 'grid-cols-2',
          cols === 3 && 'grid-cols-3',
          cols === 4 && 'grid-cols-4'
        )}
      >
        {options.map(([t, s, badge], i) => {
          const on = value === i;
          return (
            <button
              key={`${t}-${i}`}
              type="button"
              disabled={disabled}
              onClick={() => onChange(i)}
              className={cn(
                'relative rounded-[9px] border text-center flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-50',
                cols === 4 ? 'min-h-[52px] px-0.5 py-2' : 'min-h-[55px] px-1 py-[9px]',
                on
                  ? 'bg-[#1D1B12] border-[#C9A227]'
                  : 'bg-[#131313] border-[#262626] hover:border-[#3A3B3E]'
              )}
            >
              {badge && (
                <span className="absolute -top-[7px] -right-1 bg-[var(--gold)] text-[#141005] text-[10px] font-extrabold rounded-[5px] px-[5px] py-px leading-[1.4] z-[1]">
                  {badge}
                </span>
              )}
              <span
                className={cn(
                  'font-semibold leading-tight',
                  cols === 4 ? 'text-xs' : 'text-[13px]',
                  on ? 'text-[var(--gold)]' : 'text-[#E5E5E5]'
                )}
              >
                {t}
              </span>
              {s && (
                <span
                  className={cn(
                    'leading-tight',
                    cols === 4 ? 'text-[10px]' : 'text-[11px]',
                    on ? 'text-[var(--gold)]' : 'text-[#8A8F98]'
                  )}
                >
                  {s}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== 上传 ==================== */

function useFilePicker(accept: string, multiple: boolean, onFiles: (files: File[]) => void) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={multiple}
      className="hidden"
      onChange={(e) => {
        if (e.target.files?.length) onFiles(Array.from(e.target.files));
        e.target.value = '';
      }}
    />
  );
  return { input, open: () => ref.current?.click() };
}

/** 大框上传（单张） */
export function UploadBox({
  label,
  text = '点击或拖拽上传图片',
  sub,
  note,
  accept = 'image/*',
  kind = 'image',
  items,
  disabled,
  onChange,
  compact,
}: {
  label?: string;
  text?: string;
  sub?: string;
  note?: string;
  accept?: string;
  kind?: UploadItem['kind'];
  items: UploadItem[];
  disabled?: boolean;
  onChange: (items: UploadItem[]) => void;
  compact?: boolean;
}) {
  const { input, open } = useFilePicker(accept, false, async (files) => {
    onChange(await readFiles(files.slice(0, 1), kind));
  });
  const item = items[0];
  return (
    <div className={label ? 'mt-6' : undefined}>
      {label && <ParamLabel>{label}</ParamLabel>}
      {input}
      <button
        type="button"
        disabled={disabled}
        onClick={open}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files).slice(0, 1);
          if (files.length) onChange(await readFiles(files, kind));
        }}
        className={cn(
          'relative w-full rounded-[10px] border-[1.5px] flex flex-col items-center justify-center gap-2 px-3 py-4 text-center transition-colors disabled:opacity-50',
          compact ? 'min-h-[92px]' : 'min-h-[118px]',
          item
            ? 'border-solid border-[rgba(212,175,55,.6)] bg-[linear-gradient(150deg,rgba(212,175,55,.13),rgba(212,175,55,.03))]'
            : 'border-dashed border-[#2E2E2E] bg-[#0B0B0C] hover:border-[rgba(212,175,55,.55)]'
        )}
      >
        {item ? (
          <>
            {item.kind === 'image' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.dataUrl}
                alt={item.name}
                className="max-h-[86px] max-w-full rounded-md object-contain"
              />
            ) : (
              <Check className="w-6 h-6 text-[var(--gold)]" />
            )}
            <span className="font-mono text-xs text-[var(--gold-bright,#F5D76E)] break-all">
              {item.name}
            </span>
          </>
        ) : (
          <>
            <Upload className="w-6 h-6 text-[#8A8F98]" />
            <span className="text-xs text-[#9CA3AF]">{text}</span>
            {sub && <span className="text-[11px] text-[#6B7280]">{sub}</span>}
          </>
        )}
      </button>
      {item && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([])}
          className="mt-2 text-[11px] text-[#6B7280] hover:text-[var(--gold)]"
        >
          移除
        </button>
      )}
      {note && <p className="text-[11px] text-[#6B7280] mt-2 leading-relaxed">{note}</p>}
    </div>
  );
}

/** 小方格多图上传 */
export function SmallUpload({
  label,
  max,
  count,
  addText = '+ 添加图片',
  accept = 'image/*',
  kind = 'image',
  items,
  disabled,
  onChange,
}: {
  label: string;
  max: number;
  count?: boolean;
  addText?: string;
  accept?: string;
  kind?: UploadItem['kind'];
  items: UploadItem[];
  disabled?: boolean;
  onChange: (items: UploadItem[]) => void;
}) {
  const { input, open } = useFilePicker(accept, true, async (files) => {
    const room = Math.max(0, max - items.length);
    if (!room) return;
    onChange([...items, ...(await readFiles(files.slice(0, room), kind))]);
  });
  return (
    <div className="mt-6">
      <ParamLabel noteRight={count ? `${items.length}/${max}` : undefined}>{label}</ParamLabel>
      {input}
      <div className="flex gap-2 flex-wrap items-start">
        {items.map((item, i) => (
          <div
            key={`${item.name}-${i}`}
            className="relative w-[72px] h-[72px] rounded-[10px] overflow-hidden border border-[rgba(212,175,55,.45)] bg-[#101012] grid place-items-center"
            title={item.name}
          >
            {item.kind === 'image' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.dataUrl} alt={item.name} className="w-full h-full object-cover" />
            ) : (
              <span className="text-[10px] text-[#9CA3AF] px-1 break-all text-center">
                {item.name}
              </span>
            )}
            <button
              type="button"
              disabled={disabled}
              aria-label="移除"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              className="absolute -top-0 -right-0 w-[18px] h-[18px] rounded-full bg-[#262626] text-[#E5E5E5] border border-[#3A3B3E] grid place-items-center"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
        {items.length < max && (
          <button
            type="button"
            disabled={disabled}
            onClick={open}
            onDragOver={(e) => e.preventDefault()}
            onDrop={async (e) => {
              e.preventDefault();
              const room = Math.max(0, max - items.length);
              const files = Array.from(e.dataTransfer.files).slice(0, room);
              if (files.length) onChange([...items, ...(await readFiles(files, kind))]);
            }}
            className="w-[72px] h-[72px] rounded-[10px] border-[1.5px] border-dashed border-[#2E2E2E] bg-[#0B0B0C] flex flex-col items-center justify-center gap-[3px] text-[#9CA3AF] text-[11px] hover:border-[rgba(212,175,55,.55)] disabled:opacity-50"
          >
            <Plus className="w-5 h-5 text-[#8A8F98]" />
            {addText.replace(/^\+\s*/, '')}
          </button>
        )}
      </div>
    </div>
  );
}

/** JCAD 工程文件上传（大框 + 金色按钮） */
export function JcadUpload({
  label,
  items,
  disabled,
  onChange,
}: {
  label: string;
  items: UploadItem[];
  disabled?: boolean;
  onChange: (items: UploadItem[]) => void;
}) {
  const { input, open } = useFilePicker('.jcd', false, async (files) => {
    onChange(await readFiles(files.slice(0, 1), 'file'));
  });
  const item = items[0];
  return (
    <div className="mt-6">
      <ParamLabel>{label}</ParamLabel>
      {input}
      <button
        type="button"
        disabled={disabled}
        onClick={open}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files).slice(0, 1);
          if (files.length) onChange(await readFiles(files, 'file'));
        }}
        className={cn(
          'w-full min-h-[118px] rounded-[10px] border-[1.5px] flex flex-col items-center justify-center gap-2 px-3 py-4 text-center transition-colors disabled:opacity-50',
          item
            ? 'border-solid border-[rgba(212,175,55,.6)] bg-[linear-gradient(150deg,rgba(212,175,55,.13),rgba(212,175,55,.03))]'
            : 'border-dashed border-[#2E2E2E] bg-[#0B0B0C] hover:border-[rgba(212,175,55,.55)]'
        )}
      >
        {item ? (
          <>
            <Check className="w-6 h-6 text-[var(--gold)]" />
            <span className="font-mono text-xs text-[var(--gold-bright,#F5D76E)] break-all">
              {item.name}
            </span>
          </>
        ) : (
          <>
            <Upload className="w-6 h-6 text-[#8A8F98]" />
            <span className="text-xs text-[#9CA3AF]">点击或拖拽上传 JCD 文件</span>
            <span className="text-[11px] text-[#6B7280]">支持 .jcd 格式</span>
          </>
        )}
      </button>
      {!item && (
        <button
          type="button"
          disabled={disabled}
          onClick={open}
          className="w-full h-10 mt-2.5 rounded-[9px] bg-[linear-gradient(135deg,#D4AF37,#B8860B)] text-[#141005] text-sm font-bold disabled:opacity-50"
        >
          请上传 JCAD 文件
        </button>
      )}
    </div>
  );
}

/* ==================== 提示词 / 滑杆 / 下拉 / 开关 ==================== */

export function PromptBox({
  label,
  placeholder,
  maxlen,
  value,
  disabled,
  onChange,
}: {
  label: string;
  placeholder: string;
  maxlen?: number;
  value: string;
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="mt-6">
      <ParamLabel>{label}</ParamLabel>
      <div className="relative">
        <textarea
          value={value}
          maxLength={maxlen}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full h-[105px] resize-y bg-[#070708] border border-[#262626] rounded-[10px] p-3 text-[13px] leading-relaxed outline-none text-[#E5E5E5] placeholder:text-[#6B7280] focus:border-[rgba(212,175,55,.55)] disabled:opacity-50"
        />
        {maxlen && (
          <span className="absolute right-2.5 bottom-2 text-[11px] text-[#6B7280] font-mono">
            {value.length}/{maxlen}
          </span>
        )}
      </div>
    </div>
  );
}

export function SliderRow({
  label,
  min,
  max,
  unit = '',
  ends,
  value,
  disabled,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  unit?: string;
  ends?: [string, string];
  value: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="mt-6">
      <ParamLabel value={`${value}${unit}`}>{label}</ParamLabel>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-9 accent-[var(--gold)]"
      />
      <div className="flex justify-between text-[11px] text-[#6B7280] font-mono">
        <span>{ends ? ends[0] : `${min}${unit}`}</span>
        <span>{ends ? ends[1] : `${max}${unit}`}</span>
      </div>
    </div>
  );
}

export function SelectRow({
  label,
  options,
  value,
  note,
  disabled,
  onChange,
}: {
  label: string;
  options: string[];
  value: number;
  note?: string;
  disabled?: boolean;
  onChange: (idx: number) => void;
}) {
  return (
    <div className="mt-6">
      <ParamLabel>{label}</ParamLabel>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-11 bg-[#070708] border border-[#262626] rounded-[9px] text-[#E5E5E5] text-[13px] px-3 outline-none focus:border-[rgba(212,175,55,.55)] disabled:opacity-50"
      >
        {options.map((o, i) => (
          <option key={o} value={i}>
            {o}
          </option>
        ))}
      </select>
      {note && <p className="text-[11px] text-[#6B7280] mt-1.5">{note}</p>}
    </div>
  );
}

export function SwitchRow({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!value)}
      className="mt-6 flex items-center gap-2.5 py-2 px-0.5 min-h-[48px] w-full text-left disabled:opacity-50"
    >
      <span className="flex-1 text-[13px] text-[#E5E5E5]">{label}</span>
      <span
        className={cn(
          'relative w-[46px] h-[26px] rounded-full flex-none transition-colors',
          value ? 'bg-[var(--gold)]' : 'bg-[#26262F]'
        )}
      >
        <span
          className={cn(
            'absolute top-[3px] w-5 h-5 rounded-full transition-all',
            value ? 'left-[23px] bg-[#141005]' : 'left-[3px] bg-[#8A8680]'
          )}
        />
      </span>
    </button>
  );
}

export function MiniBtnRow({
  label,
  sub,
  card,
  value,
  disabled,
  onChange,
}: {
  label: string;
  sub?: string;
  card?: boolean;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  const inner = (
    <div className="flex items-center gap-2.5 py-2 px-0.5 min-h-[48px] w-full">
      <span className="flex-1 text-left">
        <span className="block text-[13px] text-[#E5E5E5]">{label}</span>
        {sub && <span className="block text-[11px] text-[#6B7280] mt-0.5">{sub}</span>}
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(!value)}
        className={cn(
          'h-8 px-4 rounded-lg border text-[13px] flex-none disabled:opacity-50',
          value
            ? 'bg-[#1D1B12] border-[#C9A227] text-[var(--gold)]'
            : 'border-[#3A3B3E] text-[#E5E5E5]'
        )}
      >
        {value ? '已开启' : '开启'}
      </button>
    </div>
  );
  return card ? (
    <div className="mt-6 border border-[#262626] rounded-[10px] bg-[#101012] px-3.5 py-1.5">
      {inner}
    </div>
  ) : (
    <div className="mt-6">{inner}</div>
  );
}

export function CheckboxRow({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!value)}
      className="flex items-center gap-[9px] mt-3 text-[13px] text-[#E5E5E5] text-left w-full disabled:opacity-50"
    >
      <span
        className={cn(
          'w-[19px] h-[19px] rounded-[5px] border-[1.5px] flex-none grid place-items-center text-[#141005]',
          value ? 'bg-[var(--gold)] border-[var(--gold)]' : 'border-[#3A3B3E]'
        )}
      >
        {value && <Check className="w-3.5 h-3.5" />}
      </span>
      {label}
    </button>
  );
}
