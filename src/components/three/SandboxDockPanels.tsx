import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Cable,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  HardDrive,
  Network,
  Plus,
  RotateCcw,
  Router,
  Send,
  Shield,
  Sliders,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  byteToHex,
  encodeTcpFlagsByte,
  formatByteAsCharToken,
  isValidIpv4,
  type TcpFlagSet,
} from '../../simulation/packetEngine';
import {
  FAMOUS_WEBSITES,
  matchPcClashRule,
  type CableMedium,
  type ClashRuleAction,
  type CustomTopologyState,
  type DeviceRuntimeConfig,
  type FamousWebsiteSpec,
  type PcClashRuleItem,
} from '../../simulation/networkSandbox';
import {
  getEncapsulatedByteSlice,
  type ByteProvenanceItem,
  type Device3DId,
  type Device3DSpec,
  type LifecycleStage3D,
  type PacketIntervention,
} from '../../simulation/packetLifecycle3d';
import type { HopActionStory } from '../../simulation/lifecycle3d/hopActionStory';

const MEDIUM_LABELS: Record<CableMedium, string> = {
  wifi: 'Wi-Fi 6 无线',
  ethernet: 'Cat6 千兆网线',
  fiber: '单模光纤',
  submarine: '跨洋海底光缆',
};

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

const TONE_TEXT: Record<ByteProvenanceItem['stampTone'], string> = {
  emerald: 'text-emerald-700',
  violet: 'text-indigo-700',
  sky: 'text-sky-700',
  teal: 'text-cyan-700',
  amber: 'text-amber-700',
  rose: 'text-rose-700',
};

const LAYER_HEX_CELL: Record<ByteProvenanceItem['layer'], string> = {
  L2: 'border-cyan-200 bg-cyan-50/70 text-cyan-900',
  L3: 'border-sky-200 bg-sky-50/70 text-sky-900',
  L4: 'border-indigo-200 bg-indigo-50/70 text-indigo-900',
  L7: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
};

const LAYER_DOT: Record<ByteProvenanceItem['layer'], string> = {
  L2: 'bg-cyan-500',
  L3: 'bg-sky-500',
  L4: 'bg-indigo-500',
  L7: 'bg-emerald-500',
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

interface TopologyBuilderPanelProps {
  topology: CustomTopologyState;
  allDevices: Record<string, Device3DSpec>;
  sourceDeviceId: Device3DId;
  onChangeSourceDevice: (id: Device3DId) => void;
  onAddCustomDevice: (kind: 'host' | 'switch' | 'router' | 'firewall') => void;
  onRemoveCustomDevice: (id: string) => void;
  onAddCable: (from: string, to: string, medium: CableMedium) => void;
  onRemoveCable: (cableId: string) => void;
  onUpdateDeviceConfig: (deviceId: string, patch: Partial<DeviceRuntimeConfig>) => void;
  onResetTopology: () => void;
  onFocusDevice: (id: Device3DId) => void;
}

export function TopologyBuilderPanel({
  topology,
  allDevices,
  sourceDeviceId,
  onChangeSourceDevice,
  onAddCustomDevice,
  onRemoveCustomDevice,
  onAddCable,
  onRemoveCable,
  onUpdateDeviceConfig,
  onResetTopology,
  onFocusDevice,
}: TopologyBuilderPanelProps) {
  const deviceList = Object.values(allDevices);
  const [wireFrom, setWireFrom] = useState<string>('pc-host');
  const [wireTo, setWireTo] = useState<string>('home-router');
  const [wireMedium, setWireMedium] = useState<CableMedium>('ethernet');
  const [configDeviceId, setConfigDeviceId] = useState<string>('home-router');

  const selectedConfigDev = allDevices[configDeviceId] ?? allDevices['home-router'];
  const selectedCfg = topology.deviceConfigs[selectedConfigDev.id] ?? { ipAddress: '' };

  return (
    <div className="divide-y divide-slate-200">
      {/* Section 1: Add Hardware Devices */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900">新增 3D 硬件设备</span>
          <button
            type="button"
            onClick={onResetTopology}
            className="inline-flex items-center gap-1 text-xs text-slate-500 transition-colors hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>恢复默认拓扑</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onAddCustomDevice('host')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
          >
            <Plus className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            <span>电脑</span>
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('switch')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-900"
          >
            <Plus className="h-3.5 w-3.5 text-cyan-600" aria-hidden="true" />
            <span>交换机</span>
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('firewall')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-900"
          >
            <Shield className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
            <span>防火墙</span>
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('router')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
          >
            <Plus className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>路由器</span>
          </button>
        </div>
      </div>

      {/* Section 2: Physical Wiring Manager */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Cable className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            <span>物理接线与拆线</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            {topology.cables.length} 条链路
          </span>
        </div>

        <div className="space-y-1.5 rounded-md bg-slate-50 p-2.5">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            <select
              aria-label="接线起点设备"
              value={wireFrom}
              onChange={(e) => setWireFrom(e.target.value)}
              className="h-8 min-w-0 rounded border border-slate-200 bg-white px-2 text-xs text-slate-800"
            >
              {deviceList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortLabel}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-400">⇄</span>
            <select
              aria-label="接线终点设备"
              value={wireTo}
              onChange={(e) => setWireTo(e.target.value)}
              className="h-8 min-w-0 rounded border border-slate-200 bg-white px-2 text-xs text-slate-800"
            >
              {deviceList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortLabel}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="物理线缆类型"
              value={wireMedium}
              onChange={(e) => setWireMedium(e.target.value as CableMedium)}
              className="h-8 flex-1 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
            >
              <option value="wifi">Wi-Fi 6 无线</option>
              <option value="ethernet">Cat6 千兆网线</option>
              <option value="fiber">单模光纤</option>
              <option value="submarine">跨洋海底光缆</option>
            </select>
            <button
              type="button"
              disabled={wireFrom === wireTo}
              onClick={() => onAddCable(wireFrom, wireTo, wireMedium)}
              className="inline-flex h-8 items-center gap-1 rounded bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>接入</span>
            </button>
          </div>
        </div>

        <div className="max-h-[190px] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
          {topology.cables.map((c) => {
            const fromName = allDevices[c.from]?.shortLabel ?? c.from;
            const toName = allDevices[c.to]?.shortLabel ?? c.to;
            return (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-800">
                    {fromName} ⇄ {toName}
                  </div>
                  <div className="text-[11px] text-slate-500">{MEDIUM_LABELS[c.medium]}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCable(c.id)}
                  className="shrink-0 rounded px-2 py-1 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-50"
                >
                  拔线
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Device Parameter Configuration */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Router className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>设备参数配置</span>
          </div>
          <button
            type="button"
            onClick={() => onFocusDevice(selectedConfigDev.id)}
            className="text-xs font-medium text-sky-700 hover:underline"
          >
            3D 定位
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="选择要配置的设备"
            value={selectedConfigDev.id}
            onChange={(e) => setConfigDeviceId(e.target.value)}
            className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900"
          >
            {deviceList.map((d) => (
              <option key={d.id} value={d.id}>
                {d.shortLabel} ({d.maxLayer})
              </option>
            ))}
          </select>
          {selectedConfigDev.id.startsWith('custom-') && (
            <button
              type="button"
              onClick={() => {
                onRemoveCustomDevice(selectedConfigDev.id);
                setConfigDeviceId('home-router');
              }}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>删除</span>
            </button>
          )}
        </div>

        <div className="space-y-2 text-xs">
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-600">设备 IP</span>
            <input
              type="text"
              value={selectedCfg.ipAddress ?? ''}
              onChange={(e) =>
                onUpdateDeviceConfig(selectedConfigDev.id, { ipAddress: e.target.value })
              }
              className="h-8 w-40 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </label>

          {(selectedConfigDev.category === 'router' || selectedConfigDev.id === 'home-router') && (
            <>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-600">WAN 上行 IP</span>
                <input
                  type="text"
                  value={selectedCfg.wanIp ?? ''}
                  onChange={(e) =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { wanIp: e.target.value })
                  }
                  className="h-8 w-40 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </label>
              <label className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-slate-700">开启 SNAT 源地址转换</span>
                <input
                  type="checkbox"
                  checked={selectedCfg.snatEnabled !== false}
                  onChange={(e) =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { snatEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-600"
                />
              </label>
            </>
          )}

          {selectedConfigDev.category === 'switch' && (
            <label className="flex items-center justify-between gap-2">
              <span className="text-slate-600">VLAN ID</span>
              <input
                type="number"
                min={1}
                max={4094}
                value={selectedCfg.vlanId ?? 10}
                onChange={(e) =>
                  onUpdateDeviceConfig(selectedConfigDev.id, {
                    vlanId: Math.max(1, Number(e.target.value) || 1),
                  })
                }
                className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900"
              />
            </label>
          )}

          {selectedConfigDev.category === 'firewall' && (
            <div className="space-y-1.5 rounded-md border border-rose-200/80 bg-rose-50/60 p-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-medium text-rose-900">
                  <Shield className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                  <span>L4 状态防火墙策略</span>
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    selectedCfg.firewallAction === 'DENY' ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {selectedCfg.firewallAction === 'DENY' ? 'DENY · 拦截丢包' : 'ALLOW · 放行检测'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { firewallAction: 'ALLOW' })
                  }
                  className={`h-8 rounded-md text-xs font-medium transition-colors ${
                    selectedCfg.firewallAction !== 'DENY'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  放行 (ALLOW)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { firewallAction: 'DENY' })
                  }
                  className={`h-8 rounded-md text-xs font-medium transition-colors ${
                    selectedCfg.firewallAction === 'DENY'
                      ? 'bg-rose-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                  }`}
                >
                  拦截 (DROP)
                </button>
              </div>
            </div>
          )}

          {selectedConfigDev.id === 'cdn-edge' && (
            <label className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-slate-700">CDN 边缘缓存命中 (HIT)</span>
              <input
                type="checkbox"
                checked={selectedCfg.cdnCacheHit !== false}
                onChange={(e) =>
                  onUpdateDeviceConfig(selectedConfigDev.id, { cdnCacheHit: e.target.checked })
                }
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          )}

          {selectedConfigDev.category === 'host' && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-slate-600">发包源电脑</span>
              <button
                type="button"
                onClick={() => onChangeSourceDevice(selectedConfigDev.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  sourceDeviceId === selectedConfigDev.id
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {sourceDeviceId === selectedConfigDev.id ? '当前主控' : '设为发包源'}
              </button>
            </div>
          )}

          <p className="border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-slate-500">
            {selectedConfigDev.unpackedBoundaryNote}
          </p>
        </div>
      </div>
    </div>
  );
}

interface ByteProvenanceDissectorPanelProps {
  currentStage: LifecycleStage3D;
  hopStory: HopActionStory;
  stageIndex: number;
  totalStages: number;
  onStepToStage: (idx: number) => void;
  byteProvenance: ByteProvenanceItem[];
  selectedFieldId: string | null;
  onSelectField: (id: string) => void;
  intervention: PacketIntervention;
  intervened: boolean;
  onUpdateIntervention: (patch: Partial<PacketIntervention>) => void;
  onToggleTcpFlag: (flag: keyof TcpFlagSet) => void;
  onResetIntervention: () => void;
}

export function ByteProvenanceDissectorPanel({
  currentStage,
  hopStory,
  stageIndex,
  totalStages,
  onStepToStage,
  byteProvenance,
  selectedFieldId,
  onSelectField,
  intervention,
  intervened,
  onUpdateIntervention,
  onToggleTcpFlag,
  onResetIntervention,
}: ByteProvenanceDissectorPanelProps) {
  const [byteViewMode, setByteViewMode] = useState<'dual' | 'hex' | 'ascii'>('dual');
  const encap = getEncapsulatedByteSlice(currentStage);
  const activeProv =
    byteProvenance.find((p) => p.id === selectedFieldId) ??
    byteProvenance.find((p) => p.changedAtThisHop) ??
    byteProvenance[0];

  const byteOwnerMap = new Map<number, ByteProvenanceItem>();
  for (const item of byteProvenance) {
    for (let b = item.byteStart; b < item.byteStart + item.byteLength; b++) {
      byteOwnerMap.set(b, item);
    }
  }

  const missingLayerLabels = encap.missingOuterLayers.map((l) =>
    l === 'L2' ? 'L2 MAC' : l === 'L3' ? 'L3 IP' : 'L4 TCP/UDP'
  );
  const isDecapDelivery =
    currentStage.index > 0 &&
    !encap.presentLayers.L2 &&
    !encap.presentLayers.L3 &&
    !encap.presentLayers.L4;

  return (
    <div className="divide-y divide-slate-200">
      {/* Section 0: Hop-by-Hop Action & Byte-Change Story (Who did what to the packet at THIS hop) */}
      <div
        data-testid="hop-action-story-card"
        className={`space-y-2 p-3.5 ${
          hopStory.category === 'dropped'
            ? 'bg-rose-50/70'
            : hopStory.isMajorRewrite
              ? 'bg-amber-50/65'
              : 'bg-slate-50/75'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-slate-900">
            <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
              第 {stageIndex + 1}/{totalStages} 跳
            </span>
            <span className="truncate">{hopStory.actor}</span>
          </div>
          <span
            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
              hopStory.category === 'dropped'
                ? 'border-rose-300 bg-rose-100 text-rose-900'
                : hopStory.isMajorRewrite
                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                  : hopStory.category === 'layer_encap' || hopStory.category === 'origin_create'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {hopStory.actionBadge}
          </span>
        </div>

        <p className="text-[11px] leading-relaxed text-slate-700">{hopStory.whatHappened}</p>

        {hopStory.changes.length > 0 ? (
          <div className="space-y-1 rounded-md border border-slate-200/90 bg-white/95 p-2">
            <div className="text-[10px] font-semibold text-slate-500">
              本跳对比上一跳的具体改动（点击字段可定位下方字节）
            </div>
            <div className="space-y-1">
              {hopStory.changes.map((c) => {
                const interactive = Boolean(c.fieldId);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!interactive}
                    onClick={() => c.fieldId && onSelectField(c.fieldId)}
                    className={`flex w-full flex-wrap items-center gap-1 rounded px-1.5 py-0.5 text-left font-mono text-[10px] transition-colors ${
                      interactive
                        ? 'hover:bg-sky-50 cursor-pointer'
                        : 'cursor-default'
                    }`}
                  >
                    <span className="font-semibold text-slate-800">{c.label}</span>
                    <span className="text-slate-400 line-through">{c.before}</span>
                    <ArrowRight className="h-2.5 w-2.5 shrink-0 text-amber-600" aria-hidden="true" />
                    <span className="font-semibold text-slate-950">{c.after}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          hopStory.unchangedNote && (
            <div className="rounded border border-slate-200 bg-white/80 px-2 py-1 text-[10px] text-slate-600">
              {hopStory.unchangedNote}
            </div>
          )
        )}
      </div>

      {/* Section 1: Wire-Level Clickable Hex Bytes + Selected Field Attribution */}
      <div className="space-y-3 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Network className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            <span>
              {encap.presentLayers.L2
                ? '原始字节帧'
                : isDecapDelivery
                  ? '已解封 L7 载荷字节'
                  : '当前已封装字节'}
            </span>
            <span className="font-mono text-[11px] font-normal text-slate-500">
              {encap.bytes.length} B
            </span>
          </div>
          <div className="flex items-center gap-2.5 font-mono text-[10px] text-slate-600">
            {(['L2', 'L3', 'L4', 'L7'] as const).map((layer) => {
              const present = encap.presentLayers[layer];
              return (
                <span
                  key={layer}
                  className={`inline-flex items-center gap-1 ${
                    present ? 'text-slate-700 font-medium' : 'text-slate-300 line-through'
                  }`}
                  title={
                    present
                      ? `${layer} 已存在`
                      : isDecapDelivery
                        ? `${layer} 已被接收端拆封剥离`
                        : `${layer} 本跳尚未封装`
                  }
                >
                  <span
                    className={`h-2 w-2 rounded-full ${present ? LAYER_DOT[layer] : 'bg-slate-200'}`}
                    aria-hidden="true"
                  />
                  {layer}
                </span>
              );
            })}
          </div>
        </div>

        {missingLayerLabels.length > 0 && (
          <div className="rounded-md border border-slate-200 bg-slate-50/90 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-600">
            {isDecapDelivery ? (
              <>
                <span className="font-semibold text-emerald-700">接收端已逐层拆封剥离 L2/L3/L4 外壳</span>
                ：网卡与内核校验完 MAC、IP 和端口后已剥离外层首部，应用进程此刻只收到还原后的纯 L7 载荷。
              </>
            ) : !encap.presentLayers.L3 && !encap.presentLayers.L4 ? (
              <>
                <span className="font-semibold text-emerald-700">当前仅生成了 L7 应用层载荷</span>
                ：此时还没有 <span className="font-mono text-slate-800">{missingLayerLabels.join(' / ')}</span> 首部；随着点击「下一步」，协议栈会依次在最前面追加各层外壳字节。
              </>
            ) : !encap.presentLayers.L3 ? (
              <>
                <span className="font-semibold text-indigo-700">当前已封装 L4 + L7</span>
                ：尚未套上 <span className="font-mono text-slate-800">{missingLayerLabels.join(' / ')}</span> 首部（下一跳将添加 IP 头）。
              </>
            ) : (
              <>
                <span className="font-semibold text-sky-700">当前已封装 L3 + L4 + L7</span>
                ：暂未封装 <span className="font-mono text-slate-800">L2 MAC 帧头</span>（主机内回环 / TUN / 待出物理网卡）。
              </>
            )}
          </div>
        )}

        {/* Byte Display Mode Switcher + Matrix */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="字节显示格式切换"
              className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]"
            >
              {(
                [
                  { id: 'dual', label: 'Hex/ASCII 对照' },
                  { id: 'hex', label: 'Hex' },
                  { id: 'ascii', label: 'ASCII 字符' },
                ] as const
              ).map((opt) => {
                const active = byteViewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setByteViewMode(opt.id)}
                    className={`rounded px-2 py-0.5 font-medium transition-colors ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {byteViewMode !== 'hex' && (
              <span className="font-mono text-[10px] text-slate-500">
                ␣ 空格 · \r\n 换行 · · 非可见字节
              </span>
            )}
          </div>

          <div
            data-testid="byte-matrix-grid"
            className="flex flex-wrap gap-1 rounded-md bg-slate-50 p-2 font-mono text-[11px]"
          >
            {encap.bytes.map((byte, idx) => {
              const owner = byteOwnerMap.get(idx);
              const isSelected = owner && activeProv && owner.id === activeProv.id;
              const colorCls = owner
                ? LAYER_HEX_CELL[owner.layer]
                : 'border-slate-200 bg-white text-slate-600';
              const hex = byteToHex(byte);
              const token = formatByteAsCharToken(byte);
              const tokenToneCls =
                token.kind === 'binary'
                  ? 'opacity-45'
                  : token.kind === 'control'
                    ? 'text-amber-700'
                    : token.kind === 'space'
                      ? 'text-slate-400'
                      : '';
              const titleText = owner
                ? `[${idx}] 0x${hex} · ${token.description} · ${owner.name} (${owner.stampBadge})`
                : `[${idx}] 0x${hex} · ${token.description}`;

              return (
                <button
                  key={idx}
                  type="button"
                  title={titleText}
                  onClick={() => owner && onSelectField(owner.id)}
                  className={`rounded border transition-colors ${colorCls} ${
                    byteViewMode === 'dual'
                      ? 'flex min-w-[28px] flex-col items-center px-1 py-0.5 leading-tight'
                      : 'min-w-[28px] px-1.5 py-0.5 text-center'
                  } ${
                    isSelected ? 'ring-2 ring-slate-900 font-bold' : 'hover:border-slate-400'
                  }`}
                >
                  {byteViewMode === 'hex' ? (
                    hex
                  ) : byteViewMode === 'ascii' ? (
                    <span className={tokenToneCls}>{token.label}</span>
                  ) : (
                    <>
                      <span className="text-[9px] font-normal opacity-65">{hex}</span>
                      <span className={`text-[11px] font-semibold ${tokenToneCls}`}>
                        {token.label}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {byteViewMode !== 'hex' && hopStory.asciiTip && (
            <p className="text-[10px] leading-relaxed text-slate-500">{hopStory.asciiTip}</p>
          )}
        </div>

        {/* Active Byte Attribution Spotlight */}
        {activeProv && (
          <div className="space-y-1.5 rounded-md bg-sky-50/70 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${LAYER_DOT[activeProv.layer]}`} />
                <span className="font-semibold text-slate-900">
                  {activeProv.layer} · {activeProv.name}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  [{activeProv.byteStart}..{activeProv.byteStart + activeProv.byteLength - 1}]
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                {activeProv.changedAtThisHop && (
                  <span className="font-semibold text-amber-700">本跳改写</span>
                )}
                <span className={`font-medium ${TONE_TEXT[activeProv.stampTone]}`}>
                  {activeProv.stampBadge}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
              <div>
                <span className="text-slate-500">值：</span>
                <span className="font-mono font-medium text-slate-900">
                  {activeProv.valueDisplay}
                </span>
                <span className="ml-1 font-mono text-[10px] text-slate-500">
                  ({activeProv.hexSnippet})
                </span>
              </div>
              <div>
                <span className="text-slate-500">来源：</span>
                <span className="font-medium text-slate-800">{activeProv.stampedBy}</span>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-600">{activeProv.purpose}</p>
          </div>
        )}

        {/* Provenance Field List */}
        <div className="max-h-[175px] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
          {byteProvenance.map((p) => {
            const selected = activeProv?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectField(p.id)}
                className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                  selected ? 'bg-sky-50/90' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${LAYER_DOT[p.layer]}`} />
                  <span className="font-mono text-[10px] text-slate-500">{p.layer}</span>
                  <span className="truncate font-medium text-slate-900">{p.name}</span>
                  <span className="truncate font-mono text-[10px] text-slate-500">
                    {p.valueDisplay}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-[10px]">
                  {p.changedAtThisHop && (
                    <span className="font-semibold text-amber-700">本跳</span>
                  )}
                  <span className={`font-medium ${TONE_TEXT[p.stampTone]}`}>{p.stampBadge}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 2: Mid-Flight Packet Mutation Controls */}
      <div className="space-y-3 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Sliders className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>手工改包实验</span>
          </div>
          {intervened && (
            <button
              type="button"
              onClick={onResetIntervention}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>还原默认</span>
            </button>
          )}
        </div>

        {/* TTL Control */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600">IPv4 TTL 生存跳数</span>
            <span className="font-mono font-semibold text-sky-700">TTL = {intervention.ttl}</span>
          </div>
          <input
            type="range"
            aria-label="IPv4 TTL"
            min={0}
            max={64}
            value={intervention.ttl}
            onChange={(e) => onUpdateIntervention({ ttl: Number(e.target.value) })}
            className="w-full accent-sky-600"
          />
          <div className="flex flex-wrap gap-1">
            {[0, 1, 2, 3, 4, 64].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateIntervention({ ttl: v })}
                className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                  intervention.ttl === v
                    ? 'border-sky-600 bg-sky-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Checksum & L2 Strip Toggles */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateIntervention({ corruptChecksum: !intervention.corruptChecksum })}
            className={`flex items-center justify-between rounded-md border px-2.5 py-2 text-xs transition-colors ${
              intervention.corruptChecksum
                ? 'border-rose-300 bg-rose-50 text-rose-900 font-semibold'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>校验和</span>
            <span className="font-mono text-[11px]">
              {intervention.corruptChecksum ? '损坏' : '正常'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateIntervention({
                hasEthernetOverride:
                  intervention.hasEthernetOverride === 'force_raw_tun' ? 'auto' : 'force_raw_tun',
              })
            }
            className={`flex items-center justify-between rounded-md border px-2.5 py-2 text-xs transition-colors ${
              intervention.hasEthernetOverride === 'force_raw_tun'
                ? 'border-indigo-300 bg-indigo-50 text-indigo-900 font-semibold'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>L2 外壳</span>
            <span className="font-mono text-[11px]">
              {intervention.hasEthernetOverride === 'force_raw_tun' ? '裸 L3' : '自动'}
            </span>
          </button>
        </div>

        {/* Dst IP & TCP Flags */}
        <div className="space-y-2 text-xs">
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-600">目的 IPv4</span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={intervention.dstIp}
                onChange={(e) => onUpdateIntervention({ dstIp: e.target.value })}
                className={`h-8 w-36 rounded-md border bg-white px-2 font-mono text-xs focus:outline-none ${
                  isValidIpv4(intervention.dstIp)
                    ? 'border-slate-200 text-slate-900 focus:border-sky-500'
                    : 'border-rose-400 text-rose-700'
                }`}
              />
              {isValidIpv4(intervention.dstIp) ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-500" aria-hidden="true" />
              )}
            </div>
          </label>

          {intervention.protocol === 'TCP' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                TCP 标志{' '}
                <span className="font-mono text-[11px] text-slate-500">
                  0x{encodeTcpFlagsByte(intervention.tcpFlags).toString(16).padStart(2, '0')}
                </span>
              </span>
              <div className="flex flex-wrap gap-1">
                {(['syn', 'ack', 'psh', 'fin', 'rst'] as const).map((flag) => (
                  <button
                    key={flag}
                    type="button"
                    onClick={() => onToggleTcpFlag(flag)}
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase transition-colors ${
                      intervention.tcpFlags[flag]
                        ? flag === 'rst'
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {flag}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Quick Hop Stepper so users can watch bytes & diffs evolve hop-by-hop */}
      <div className="flex items-center justify-between gap-2 bg-slate-50/70 p-3">
        <button
          type="button"
          disabled={stageIndex <= 0}
          onClick={() => onStepToStage(Math.max(0, stageIndex - 1))}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>上一跳</span>
        </button>
        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
          Hop {stageIndex + 1} / {totalStages}
        </span>
        <button
          type="button"
          disabled={stageIndex >= totalStages - 1}
          onClick={() => onStepToStage(Math.min(totalStages - 1, stageIndex + 1))}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>下一跳</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
