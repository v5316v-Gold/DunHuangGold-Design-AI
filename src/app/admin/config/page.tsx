'use client';

/**
 * 配置中心 (Admin) — 路径: /admin/config
 * 展示项目内 DunHuangGold-Config/ 扫描结果：23功能红绿灯、Key 配置状态、
 * 对话后端当前选择、缺失项引导。数据来自 GET /api/admin/config-center，
 * 只显示状态，绝不回显 Key 内容。样式沿用 admin/system 敦煌金主题变量。
 */
import { useState, useEffect, useCallback } from 'react';
import { FolderCog, RefreshCw, KeyRound, MessageSquare, Workflow } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { getAuthHeader } from '@/hooks/useAuth';

interface FeatureStatus {
  id: string; name: string; group: string; category: 'image' | 'video' | 'agent';
  source: 'config' | 'database' | 'none'; mode: string;
  workflow: string | null; workflowFilePlaced: boolean;
  keyProvider: string | null; keyConfigured: boolean | null; note: string;
}
interface ScanData {
  scan: {
    configDir: string; exists: boolean;
    configJson: { present: boolean; error?: string };
    agent: { backend: string; fallbackOrder: string[]; configured: boolean; error?: string;
             ollama: { baseUrl: string; model: string }; minimax: { model: string } };
    keys: { provider: string; configured: boolean }[];
    categories: {
      image: { workflows: unknown[]; models: unknown[] };
      video: { workflows: unknown[]; models: unknown[] };
      agent: { configured: boolean; backend: string };
    };
    workflows: { file: string; featureId: string; hasMapping: boolean }[];
    models: { file: string; sizeBytes: number }[];
  };
  features: FeatureStatus[];
}

function Dot({ ok }: { ok: boolean | null }) {
  const color = ok === null ? 'bg-[var(--text-muted)]' : ok ? 'bg-[var(--success)]' : 'bg-[var(--error)]';
  return <span className={`inline-block w-2.5 h-2.5 rounded-full ${color}`} />;
}

export default function AdminConfigPage() {
  const [data, setData] = useState<ScanData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<ScanData>('/api/admin/config-center', { headers: getAuthHeader() });
      if (!res.success || !res.data) throw new Error(res.error || '请求失败');
      setData(res.data); setError('');
    } catch (err) {
      setError(`加载失败: ${(err as Error).message}`);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const scan = data?.scan;
  return (
    <div className="p-6 min-h-screen bg-[var(--bg-primary)]">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <FolderCog className="w-6 h-6 text-[var(--gold)]" /> 配置中心
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            配置目录：{scan ? scan.configDir : '加载中…'}
            {scan && !scan.exists && '（不存在：请确认 DunHuangGold-Config 已挂载到容器 /config）'}
          </p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3 py-2 rounded border border-[var(--border-color)] text-[var(--text-primary)]">
          <RefreshCw className="w-4 h-4" /> 重新扫描
        </button>
      </div>

      {error && <p className="text-[var(--error)] mb-4">{error}</p>}
      {loading && !data && <p className="text-[var(--text-muted)]">扫描中…</p>}

      {scan && (
        <>
          <div className="grid md:grid-cols-3 gap-4 mb-6">
            <div className="rounded border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
              <h2 className="font-bold text-[var(--text-primary)] flex items-center gap-2 mb-2">
                <MessageSquare className="w-4 h-4 text-[var(--gold)]" /> AI对话后端
              </h2>
              <p className="text-sm text-[var(--text-primary)]">
                当前：{scan.agent.backend}（降级顺序 {scan.agent.fallbackOrder.join(' → ')}）
              </p>
              <p className="text-sm text-[var(--text-muted)] mt-1">
                Ollama {scan.agent.ollama.baseUrl} · {scan.agent.ollama.model}；MiniMax {scan.agent.minimax.model}
              </p>
              {!scan.agent.configured && (
                <p className="text-sm text-[var(--warning)] mt-1">{scan.agent.error}</p>
              )}
              <p className="text-sm text-[var(--text-muted)] mt-1">
                切换方法：改 DunHuangGold-Config/agent/agent.json 的 backend（ollama/hermes/openclaw/minimax），无需重启。
              </p>
            </div>
            <div className="rounded border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
              <h2 className="font-bold text-[var(--text-primary)] flex items-center gap-2 mb-2">
                <KeyRound className="w-4 h-4 text-[var(--gold)]" /> API Key 文件
              </h2>
              {scan.keys.length === 0
                ? <p className="text-sm text-[var(--text-muted)]">keys/ 下暂无 .key 文件。把 Key 一行写进 keys/minimax.key 等文件即可，界面不回显内容。</p>
                : scan.keys.map((k) => (
                    <p key={k.provider} className="text-sm text-[var(--text-primary)] flex items-center gap-2">
                      <Dot ok={k.configured} /> {k.provider}.key {k.configured ? '已配置' : '文件为空'}
                    </p>
                  ))}
            </div>
            <div className="rounded border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
              <h2 className="font-bold text-[var(--text-primary)] flex items-center gap-2 mb-2">
                <Workflow className="w-4 h-4 text-[var(--gold)]" /> 工作流 / 模型文件
              </h2>
              <p className="text-sm text-[var(--text-primary)]">
                生图 image/：工作流 {scan.categories.image.workflows.length} 个、模型 {scan.categories.image.models.length} 项；
                生视频 video/：工作流 {scan.categories.video.workflows.length} 个、模型 {scan.categories.video.models.length} 项。
              </p>
              <p className="text-sm text-[var(--text-muted)] mt-1">
                自己升级：覆盖 image|video/workflows/&lt;功能ID&gt;.json 并同步 .mapping.json，重启 worker 即生效；
                未放文件的功能沿用数据库绑定。
              </p>
            </div>
          </div>

          {([
            ['image', '生图 image/'],
            ['video', '生视频 video/'],
            ['agent', 'Agent对话 agent/'],
          ] as const).map(([cat, title]) => (
          <div key={cat} className="rounded border border-[var(--border-color)] bg-[var(--bg-card)] overflow-x-auto mb-6">
            <h2 className="font-bold text-[var(--text-primary)] p-3 pb-0">{title}</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-color)]">
                  <th className="p-3">功能</th><th className="p-3">执行方式</th><th className="p-3">工作流</th>
                  <th className="p-3">来源</th><th className="p-3">Key</th><th className="p-3">备注</th>
                </tr>
              </thead>
              <tbody>
                {data!.features.filter((f) => f.category === cat).map((f) => (
                  <tr key={f.id} className="border-b border-[var(--border-color)] text-[var(--text-primary)]">
                    <td className="p-3">{f.name}<span className="text-[var(--text-muted)]">（{f.id}）</span></td>
                    <td className="p-3">{f.mode}</td>
                    <td className="p-3">{f.workflow || '—'}</td>
                    <td className="p-3"><Dot ok={f.source === 'config' ? true : f.source === 'database' ? null : false} /> {f.source === 'config' ? '配置文件夹' : f.source === 'database' ? '数据库绑定' : '未配置'}</td>
                    <td className="p-3"><Dot ok={f.keyConfigured} /> {f.keyProvider ? `${f.keyProvider} ${f.keyConfigured ? '已配置' : '未配置'}` : '不依赖'}</td>
                    <td className="p-3 text-[var(--text-muted)]">{f.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          ))}
        </>
      )}
    </div>
  );
}
