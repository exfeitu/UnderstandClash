import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Globe,
  HardDrive,
  Plus,
  Send,
  Shield,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  FAMOUS_WEBSITES,
  matchPcClashRule,
  type ClashRuleAction,
  type FamousWebsiteSpec,
  type PcClashRuleItem,
} from '../../../simulation/networkSandbox';
import { type Device3DId, type Device3DSpec } from '../../../simulation/packetLifecycle3d';

const ACTION_TEXT: Record<ClashRuleAction, string> = {
  PROXY: 'text-indigo-700',
  DIRECT: 'text-emerald-700',
  REJECT: 'text-rose-700',
};

const ACTION_ACTIVE_BTN: Record<ClashRuleAction, string> = {
  PROXY: 'bg-indigo-600 text-white',
  DIRECT: 'bg-emerald-600 text-white',
  REJECT: 'bg-rose-600 text-white',
};

export interface TerminalEntry {
  id: number;
  command: string;
  output: string[];
}

interface PcDesktopPanelProps {
  allDevices: Record<string, Device3DSpec>;
  sourceDeviceId: Device3DId;
  onChangeSourceDevice: (id: Device3DId) => void;
  sourceApp: 'antigravity' | 'chrome';
  onChangeSourceApp: (app: 'antigravity' | 'chrome') => void;
  currentDomain: string;
  tunEnabled: boolean;
  onToggleTun: () => void;
  fakeIpEnabled: boolean;
  onToggleFakeIp: () => void;
  cdnCacheHit: boolean;
  onToggleCdnCacheHit: () => void;
  tailscaleEnabled: boolean;
  onToggleTailscale: () => void;
  clashBypassOverlays: boolean;
  onToggleClashBypass: () => void;
  clashRules: PcClashRuleItem[];
  onChangeRuleAction: (ruleId: string, action: ClashRuleAction) => void;
  onAddClashRule: (domain: string, action: ClashRuleAction) => void;
  onDeleteClashRule: (ruleId: string) => void;
  onVisitWebsite: (site: FamousWebsiteSpec) => void;
  terminalHistory: TerminalEntry[];
  onRunCommand: (cmd: string) => void;
  onFocusPcHardware: () => void;
}

export function PcDesktopPanel({
  allDevices,
  sourceDeviceId,
  onChangeSourceDevice,
  sourceApp,
  onChangeSourceApp,
  currentDomain,
  tunEnabled,
  onToggleTun,
  fakeIpEnabled,
  onToggleFakeIp,
  cdnCacheHit,
  onToggleCdnCacheHit,
  tailscaleEnabled,
  onToggleTailscale,
  clashBypassOverlays,
  onToggleClashBypass,
  clashRules,
  onChangeRuleAction,
  onAddClashRule,
  onDeleteClashRule,
  onVisitWebsite,
  terminalHistory,
  onRunCommand,
  onFocusPcHardware,
}: PcDesktopPanelProps) {
  const [cmdInput, setCmdInput] = useState('');
  const [newRuleDomain, setNewRuleDomain] = useState('');
  const [newRuleAction, setNewRuleAction] = useState<ClashRuleAction>('PROXY');
  const [rulesExpanded, setRulesExpanded] = useState(true);

  const pcDevices = Object.values(allDevices).filter((d) => d.category === 'host');
  const quickCommands = [
    'route print',
    'ipconfig',
    'tailscale status',
    'ngrok status',
    'ping gemini.google.com',
    'traceroute gemini.google.com',
    'nslookup gemini.google.com',
    'curl -I youtube.com',
  ];

  const handleSubmitCmd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cmdInput.trim();
    if (!cleaned) return;
    onRunCommand(cleaned);
    setCmdInput('');
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newRuleDomain.trim().toLowerCase();
    if (!cleaned) return;
    onAddClashRule(cleaned, newRuleAction);
    setNewRuleDomain('');
  };

  return (
    <div className="divide-y divide-slate-200">
      {/* Section 1: Active PC, Source App & Network Stack Toggles */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <select
              aria-label="选择发起流量的电脑"
              value={sourceDeviceId}
              onChange={(e) => onChangeSourceDevice(e.target.value)}
              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              {pcDevices.map((pc) => (
                <option key={pc.id} value={pc.id}>
                  {pc.shortLabel}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => onChangeSourceApp('antigravity')}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  sourceApp === 'antigravity'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Antigravity
              </button>
              <button
                type="button"
                onClick={() => onChangeSourceApp('chrome')}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  sourceApp === 'chrome'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chrome
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onFocusPcHardware}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-50"
          >
            <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>透视主板</span>
          </button>
        </div>

        {/* Clean Toggle Strip */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onToggleTun}
            className={`flex flex-col items-start rounded-md border px-2.5 py-1.5 text-left transition-colors ${
              tunEnabled
                ? 'border-indigo-300 bg-indigo-50/70 text-indigo-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span className="text-[10px] font-medium text-slate-500">Clash TUN</span>
            <span className="mt-0.5 text-xs font-semibold">
              {tunEnabled
                ? 'L3 接管开启'
                : sourceApp === 'chrome'
                  ? '关闭 (系统代理 :7890)'
                  : '已关闭 (软件直连)'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleFakeIp}
            disabled={!tunEnabled}
            className={`flex flex-col items-start rounded-md border px-2.5 py-1.5 text-left transition-colors disabled:opacity-45 ${
              fakeIpEnabled && tunEnabled
                ? 'border-sky-300 bg-sky-50/70 text-sky-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span className="text-[10px] font-medium text-slate-500">DNS 模式</span>
            <span className="mt-0.5 font-mono text-xs font-semibold">
              {fakeIpEnabled ? 'Fake-IP' : 'Real-IP'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleCdnCacheHit}
            className={`flex flex-col items-start rounded-md border px-2.5 py-1.5 text-left transition-colors ${
              cdnCacheHit
                ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                : 'border-amber-300 bg-amber-50/70 text-amber-950'
            }`}
          >
            <span className="text-[10px] font-medium text-slate-500">CDN 缓存</span>
            <span className="mt-0.5 font-mono text-xs font-semibold">
              {cdnCacheHit ? 'HIT 命中' : 'MISS 回源'}
            </span>
          </button>
        </div>

        {/* Overlay Stack Toggles (Tailscale + Clash Bypass Conflict) */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleTailscale}
            className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
              tailscaleEnabled
                ? 'border-teal-300 bg-teal-50/70 text-teal-950'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span className="text-[11px] font-medium">Tailscale (tailscale0)</span>
            <span className="font-mono text-[11px] font-semibold">
              {tailscaleEnabled ? '/10 UP' : 'OFF'}
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleClashBypass}
            className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
              clashBypassOverlays
                ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <span className="text-[11px] font-medium">Clash 叠加放行</span>
            <span className="font-mono text-[11px] font-semibold">
              {clashBypassOverlays ? '已放行' : '⚠️ 误劫持'}
            </span>
          </button>
        </div>
      </div>

      {/* Section 2: Famous Websites Launcher */}
      <div className="p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Globe className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            <span>访问网站</span>
          </div>
          <span className="text-[11px] text-slate-500">点击即从当前电脑发包</span>
        </div>

        <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
          {FAMOUS_WEBSITES.map((site) => {
            const active = currentDomain.toLowerCase() === site.domain;
            const matched = matchPcClashRule(site.domain, clashRules);
            const willHitCdn = site.usesCdn && site.cacheableByCdn && cdnCacheHit;
            return (
              <button
                key={site.id}
                type="button"
                onClick={() => onVisitWebsite(site)}
                className={`flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors ${
                  active ? 'bg-sky-50/90' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`truncate text-xs font-medium ${
                        active ? 'font-semibold text-sky-900' : 'text-slate-900'
                      }`}
                    >
                      {site.name}
                    </span>
                    <span className="truncate font-mono text-[11px] text-slate-500">
                      {site.domain}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                  {site.usesCdn && (
                    <span className="text-[10px] text-slate-500">
                      {willHitCdn ? 'CDN HIT' : '回源'}
                    </span>
                  )}
                  <span
                    className={`font-semibold ${
                      site.isLan
                        ? 'text-cyan-700'
                        : tunEnabled || sourceApp === 'chrome'
                          ? ACTION_TEXT[matched.action]
                          : 'text-slate-500'
                    }`}
                  >
                    {site.isLan
                      ? 'LAN'
                      : tunEnabled || sourceApp === 'chrome'
                        ? matched.action
                        : '直连'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 3: Real Network CLI Terminal */}
      <div className="space-y-2 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Terminal className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            <span>网络命令终端</span>
          </div>
          <button
            type="button"
            onClick={() => onRunCommand('help')}
            className="font-mono text-[11px] text-slate-500 transition-colors hover:text-slate-900"
          >
            help
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {quickCommands.map((qc) => (
            <button
              key={qc}
              type="button"
              onClick={() => onRunCommand(qc)}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
            >
              {qc}
            </button>
          ))}
        </div>

        <div className="max-h-[168px] min-h-[118px] overflow-y-auto rounded-md bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
          {terminalHistory.map((entry) => (
            <div key={entry.id} className="mb-2 last:mb-0">
              <div className="text-sky-300">
                <span className="text-emerald-400">tokyo@pc</span>:~$ {entry.command}
              </div>
              {entry.output.map((line, i) => (
                <div
                  key={i}
                  className={`whitespace-pre-wrap break-words ${
                    line.includes('中断') ||
                    line.includes('断开') ||
                    line.includes('拦截') ||
                    line.includes('403')
                      ? 'text-rose-300'
                      : line.includes('HIT') || line.includes('200 OK')
                        ? 'text-emerald-300'
                        : 'text-slate-300'
                  }`}
                >
                  {line}
                </div>
              ))}
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmitCmd} className="flex items-center gap-1.5">
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            placeholder="ping gemini.google.com / traceroute / ipconfig"
            className="h-9 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-md bg-sky-600 px-3 text-xs font-medium text-white transition-colors hover:bg-sky-700"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>执行</span>
          </button>
        </form>
      </div>

      {/* Section 4: Collapsible Clash Rules Editor */}
      <div className="p-3.5">
        <button
          type="button"
          onClick={() => setRulesExpanded((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Shield className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
            <span>Clash 分流规则</span>
            <span className="font-mono text-[11px] font-normal text-slate-500">
              ({clashRules.length})
            </span>
          </span>
          {rulesExpanded ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {rulesExpanded && (
          <div className="mt-2.5 space-y-2">
            <div className="max-h-[190px] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
              {clashRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                >
                  <span className="truncate font-mono text-[11px] font-medium text-slate-800">
                    {rule.domain}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <div className="inline-flex overflow-hidden rounded border border-slate-200">
                      {(['PROXY', 'DIRECT', 'REJECT'] as const).map((act) => (
                        <button
                          key={act}
                          type="button"
                          onClick={() => onChangeRuleAction(rule.id, act)}
                          className={`px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                            rule.action === act
                              ? ACTION_ACTIVE_BTN[act]
                              : 'bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                          }`}
                        >
                          {act}
                        </button>
                      ))}
                    </div>
                    {rule.id.startsWith('custom-') && (
                      <button
                        type="button"
                        onClick={() => onDeleteClashRule(rule.id)}
                        aria-label={`删除规则 ${rule.domain}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddRule} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newRuleDomain}
                onChange={(e) => setNewRuleDomain(e.target.value)}
                placeholder="新增域名如 openai.com"
                className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              <select
                aria-label="新规则动作"
                value={newRuleAction}
                onChange={(e) => setNewRuleAction(e.target.value as ClashRuleAction)}
                className="h-8 rounded-md border border-slate-200 bg-white px-1.5 font-mono text-[11px] font-medium text-slate-700"
              >
                <option value="PROXY">PROXY</option>
                <option value="DIRECT">DIRECT</option>
                <option value="REJECT">REJECT</option>
              </select>
              <button
                type="submit"
                aria-label="添加规则"
                className="inline-flex h-8 items-center rounded-md bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
