'use client';

/** 参数区按创觉复测规格 v2 复刻（配置见 panel-configs.tsx，引擎见 ParamWorkspace.tsx） */
import { ParamWorkspace } from './ParamWorkspace';
import { removebgConfig } from './panel-configs';
import type { WorkspaceProps } from '@/constants/workspace';

export default function RemoveBackground(props: WorkspaceProps) {
  return <ParamWorkspace {...props} config={removebgConfig} />;
}
