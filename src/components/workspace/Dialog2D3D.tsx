'use client';

/** 参数区按创觉复测规格 v2 复刻（配置见 panel-configs.tsx，引擎见 ParamWorkspace.tsx） */
import { ParamWorkspace } from './ParamWorkspace';
import { dialog2d3dConfig } from './panel-configs';
import type { WorkspaceProps } from '@/constants/workspace';

export default function Dialog2D3D(props: WorkspaceProps) {
  return <ParamWorkspace {...props} config={dialog2d3dConfig} />;
}
