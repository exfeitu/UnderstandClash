import { useState } from 'react';
import {
  Cable,
  CheckCircle2,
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
  Wifi,
} from 'lucide-react';
import {
  byteToHex,
  encodeTcpFlagsByte,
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
import type {
  ByteProvenanceItem,
  Device3DId,
  Device3DSpec,
  LifecycleStage3D,
  PacketIntervention,
} from '../../simulation/packetLifecycle3d';

const MEDIUM_LABELS: Record<CableMedium, string> = {
  wifi: 'Wi-Fi 6 无线',
  ethernet: 'Cat6 千兆网线',
  fiber: '单模光纤',
  submarine: '跨洋海底光缆',
};

const ACTION_STYLES: Record<ClashRuleAction, string> = {
  PROXY: 'border-indigo-300 bg-indigo-50 text-indigo-700',
  DIRECT: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  REJECT: 'border-rose-300 bg-rose-50 text-rose-700',
};

const TONE_BADGE_LIGHT: Record<ByteProvenanceItem['stampTone'], string> = {
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  violet: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  sky: 'border-sky-200 bg-sky-50 text-sky-800',
  teal: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  rose: 'border-rose-200 bg-rose-50 text-rose-800',
};

const LAYER_HEX_LIGHT: Record<ByteProvenanceItem['layer'], string> = {
  L2: 'border-cyan-300 bg-cyan-50 text-cyan-800',
  L3: 'border-sky-300 bg-sky-50 text-sky-800',
  L4: 'border-indigo-300 bg-indigo-50 text-indigo-800',
  L7: 'border-emerald-300 bg-emerald-50 text-emerald-800',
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

  const pcDevices = Object.values(allDevices).filter((d) => d.category === 'host');
  const quickCommands = [
    'ping gemini.google.com',
    'traceroute gemini.google.com',
    'nslookup gemini.google.com',
    'curl -I youtube.com',
    'curl -I cloudflare.com',
    'ipconfig',
    'route print',
    'arp -a',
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
    <div className="space-y-3">
      {/* Row 1: Real PC Control Header (Source PC + App + Clash TUN + Fake-IP + CDN Cache) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Cpu className="h-3.5 w-3.5 text-sky-600" />
            <span>当前操作电脑:</span>
          </div>
          <select
            aria-label="选择发起流量的电脑"
            value={sourceDeviceId}
            onChange={(e) => onChangeSourceDevice(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 shadow-xs focus:border-sky-500 focus:outline-none"
          >
            {pcDevices.map((pc) => (
              <option key={pc.id} value={pc.id}>
                {pc.shortLabel}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => onChangeSourceApp('antigravity')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                sourceApp === 'antigravity'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Antigravity
            </button>
            <button
              type="button"
              onClick={() => onChangeSourceApp('chrome')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                sourceApp === 'chrome'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Chrome 浏览器
            </button>
          </div>

          <button
            type="button"
            onClick={onFocusPcHardware}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
          >
            <HardDrive className="h-3.5 w-3.5" />
            透视电脑主板与内部软件
          </button>
        </div>

        {/* Core Clash & CDN Switches */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTun}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              tunEnabled
                ? 'border-indigo-300 bg-indigo-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Clash TUN: {tunEnabled ? '已开启 (L3 全局接管)' : '已关闭 (直连)'}
          </button>

          <button
            type="button"
            onClick={onToggleFakeIp}
            disabled={!tunEnabled}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-45 ${
              fakeIpEnabled && tunEnabled
                ? 'border-sky-300 bg-sky-50 text-sky-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            DNS: {fakeIpEnabled ? 'Fake-IP (198.18.x)' : 'Real-IP'}
          </button>

          <button
            type="button"
            onClick={onToggleCdnCacheHit}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              cdnCacheHit
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-800'
            }`}
          >
            CDN 缓存: {cdnCacheHit ? '命中 HIT (边缘直返)' : '未命中 MISS (回源站)'}
          </button>
        </div>
      </div>

      {/* Row 2: 3-Column Real PC Desktop (Famous Websites | Clash Rules | Network CLI Terminal) */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Col 1: 7 Famous Websites Launcher */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 xl:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Globe className="h-3.5 w-3.5 text-sky-600" />
              <span>模拟访问知名网站（点击即发包）</span>
            </div>
            <span className="font-mono text-[10px] text-slate-500">含 CDN / Anycast</span>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-1">
            {FAMOUS_WEBSITES.map((site) => {
              const active = currentDomain.toLowerCase() === site.domain;
              const matched = matchPcClashRule(site.domain, clashRules);
              const willHitCdn = site.usesCdn && site.cacheableByCdn && cdnCacheHit;
              return (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => onVisitWebsite(site)}
                  className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-50/80 ring-1 ring-sky-200'
                      : 'border-slate-200 bg-slate-50/50 hover:border-sky-300 hover:bg-sky-50/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {site.name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">{site.domain}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] text-slate-600">{site.description}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        site.isLan
                          ? 'border-cyan-200 bg-cyan-50 text-cyan-800'
                          : tunEnabled
                            ? ACTION_STYLES[matched.action]
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {site.isLan ? 'LAN' : tunEnabled ? matched.action : '直连'}
                    </span>
                    {site.usesCdn && (
                      <span className="font-mono text-[9px] text-slate-500">
                        {willHitCdn ? 'CDN HIT' : '回源'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Col 2: Live Clash Rules Editor */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 xl:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Shield className="h-3.5 w-3.5 text-indigo-600" />
              <span>Clash 分流规则</span>
            </div>
            <span className="font-mono text-[10px] text-indigo-600">实时生效</span>
          </div>

          <div className="max-h-[205px] space-y-1.5 overflow-y-auto pr-1">
            {clashRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-[11px] font-semibold text-slate-800">
                    {rule.domain}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {(['PROXY', 'DIRECT', 'REJECT'] as const).map((act) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => onChangeRuleAction(rule.id, act)}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                        rule.action === act
                          ? ACTION_STYLES[act]
                          : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      {act}
                    </button>
                  ))}
                  {rule.id.startsWith('custom-') && (
                    <button
                      type="button"
                      onClick={() => onDeleteClashRule(rule.id)}
                      aria-label={`删除规则 ${rule.domain}`}
                      className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddRule} className="mt-2 flex items-center gap-1">
            <input
              type="text"
              value={newRuleDomain}
              onChange={(e) => setNewRuleDomain(e.target.value)}
              placeholder="新增域名如 openai.com"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            <select
              aria-label="新规则动作"
              value={newRuleAction}
              onChange={(e) => setNewRuleAction(e.target.value as ClashRuleAction)}
              className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 font-mono text-[10px] font-semibold text-slate-700"
            >
              <option value="PROXY">PROXY</option>
              <option value="DIRECT">DIRECT</option>
              <option value="REJECT">REJECT</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center rounded-lg bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>

        {/* Col 3: Real PC Network Command Terminal */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 xl:col-span-5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Terminal className="h-3.5 w-3.5 text-emerald-600" />
              <span>电脑网络命令终端 (真实链路联动)</span>
            </div>
            <button
              type="button"
              onClick={() => onRunCommand('help')}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
            >
              help
            </button>
          </div>

          {/* 1-Click Command Pills */}
          <div className="mb-2 flex flex-wrap gap-1">
            {quickCommands.map((qc) => (
              <button
                key={qc}
                type="button"
                onClick={() => onRunCommand(qc)}
                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
              >
                {qc}
              </button>
            ))}
          </div>

          {/* Terminal Console Output (Crisp bright laboratory code console) */}
          <div className="max-h-[160px] min-h-[130px] flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-900 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100">
            {terminalHistory.map((entry) => (
              <div key={entry.id} className="mb-2 last:mb-0">
                <div className="text-sky-300">
                  <span className="text-emerald-400">tokyo@pc</span>:~$ {entry.command}
                </div>
                {entry.output.map((line, i) => (
                  <div
                    key={i}
                    className={`whitespace-pre-wrap break-words ${
                      line.includes('中断') || line.includes('断开') || line.includes('拦截') || line.includes('403')
                        ? 'text-rose-300'
                        : line.includes('HIT') || line.includes('200 OK')
                          ? 'text-emerald-300'
                          : 'text-slate-200'
                    }`}
                  >
                    {line}
                  </div>
                ))}
              </div>
            ))}
          </div>

          <form onSubmit={handleSubmitCmd} className="mt-2 flex items-center gap-1.5">
            <input
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder="输入命令，例如: ping gemini.google.com / traceroute youtube.com / ipconfig"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <Send className="h-3.5 w-3.5" />
              执行
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

interface TopologyBuilderPanelProps {
  topology: CustomTopologyState;
  allDevices: Record<string, Device3DSpec>;
  sourceDeviceId: Device3DId;
  onChangeSourceDevice: (id: Device3DId) => void;
  onAddCustomDevice: (kind: 'host' | 'switch' | 'router') => void;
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
    <div className="space-y-3">
      {/* Row 1: Add New 3D Hardware Devices */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-900">动态新增 3D 设备:</span>
          <button
            type="button"
            onClick={() => onAddCustomDevice('host')}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
          >
            <Plus className="h-3.5 w-3.5" />
            新增电脑 (含主板硬件)
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('switch')}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100"
          >
            <Plus className="h-3.5 w-3.5" />
            新增二层交换机 (L1~L2)
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('router')}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            <Plus className="h-3.5 w-3.5" />
            新增三层路由器 (L1~L3)
          </button>
        </div>

        <button
          type="button"
          onClick={onResetTopology}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          恢复默认东京-美西拓扑
        </button>
      </div>

      {/* Row 2: Custom Wiring + Device Parameter Config */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Custom Physical Wiring Manager */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Cable className="h-3.5 w-3.5 text-sky-600" />
              <span>自定义物理接线 / 拆线（断开必经线缆将真实触发 NO CARRIER 丢包！）</span>
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              共 {topology.cables.length} 条物理链路
            </span>
          </div>

          <div className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <select
              aria-label="接线起点设备"
              value={wireFrom}
              onChange={(e) => setWireFrom(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
            >
              {deviceList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortLabel}
                </option>
              ))}
            </select>
            <span className="text-xs font-bold text-slate-400">⇄</span>
            <select
              aria-label="接线终点设备"
              value={wireTo}
              onChange={(e) => setWireTo(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
            >
              {deviceList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortLabel}
                </option>
              ))}
            </select>
            <select
              aria-label="物理线缆类型"
              value={wireMedium}
              onChange={(e) => setWireMedium(e.target.value as CableMedium)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700"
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
              className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              接入线缆
            </button>
          </div>

          <div className="grid max-h-[168px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {topology.cables.map((c) => {
              const fromName = allDevices[c.from]?.shortLabel ?? c.from;
              const toName = allDevices[c.to]?.shortLabel ?? c.to;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-800">
                      {fromName} ⇄ {toName}
                    </div>
                    <div className="text-[10px] text-slate-500">{MEDIUM_LABELS[c.medium]}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveCable(c.id)}
                    className="shrink-0 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    拔线
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Device Parameter Configuration */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Router className="h-3.5 w-3.5 text-amber-600" />
              <span>设备配置面板 (路由器 / 交换机 / CDN / 电脑)</span>
            </div>
            <button
              type="button"
              onClick={() => onFocusDevice(selectedConfigDev.id)}
              className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-100"
            >
              3D 定位此设备
            </button>
          </div>

          <div className="mb-2.5 flex items-center gap-2">
            <select
              aria-label="选择要配置的设备"
              value={selectedConfigDev.id}
              onChange={(e) => setConfigDeviceId(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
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
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除
              </button>
            )}
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">设备 IP / 管理地址:</span>
              <input
                type="text"
                value={selectedCfg.ipAddress ?? ''}
                onChange={(e) =>
                  onUpdateDeviceConfig(selectedConfigDev.id, { ipAddress: e.target.value })
                }
                className="w-40 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900"
              />
            </div>

            {(selectedConfigDev.category === 'router' || selectedConfigDev.id === 'home-router') && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">WAN 公网 / 上行 IP:</span>
                  <input
                    type="text"
                    value={selectedCfg.wanIp ?? ''}
                    onChange={(e) =>
                      onUpdateDeviceConfig(selectedConfigDev.id, { wanIp: e.target.value })
                    }
                    className="w-40 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
                <label className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-medium text-slate-700">开启 SNAT 源地址转换:</span>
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">二层交换机 VLAN ID:</span>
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
                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900"
                />
              </div>
            )}

            {selectedConfigDev.id === 'cdn-edge' && (
              <label className="flex items-center justify-between gap-2 pt-1">
                <span className="font-medium text-slate-700">CDN 边缘缓存命中 (X-Cache: HIT):</span>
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
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-slate-600">作为当前发包源电脑:</span>
                <button
                  type="button"
                  onClick={() => onChangeSourceDevice(selectedConfigDev.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    sourceDeviceId === selectedConfigDev.id
                      ? 'bg-emerald-600 text-white'
                      : 'border border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                  }`}
                >
                  {sourceDeviceId === selectedConfigDev.id ? '✓ 当前主控电脑' : '设为发包源电脑'}
                </button>
              </div>
            )}

            <p className="border-t border-slate-200 pt-1.5 text-[11px] leading-relaxed text-slate-500">
              {selectedConfigDev.unpackedBoundaryNote}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ByteProvenanceDissectorPanelProps {
  currentStage: LifecycleStage3D;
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
  byteProvenance,
  selectedFieldId,
  onSelectField,
  intervention,
  intervened,
  onUpdateIntervention,
  onToggleTcpFlag,
  onResetIntervention,
}: ByteProvenanceDissectorPanelProps) {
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

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
      {/* Left: Wire-Level Clickable Hex Dump + Selected Byte Attribution */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <Network className="h-3.5 w-3.5 text-sky-600" />
            <span>
              字节级原始线缆帧 ({currentStage.frame.bytes.length} Bytes · 点击任意字节查看「谁加上」与「作用」)
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-cyan-800">L2 链路</span>
            <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-sky-800">L3 IPv4</span>
            <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-indigo-800">L4 传输</span>
            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-800">L7 载荷</span>
          </div>
        </div>

        {/* Clickable Hex Bytes Grid */}
        <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50/80 p-2 font-mono text-[11px]">
          {currentStage.frame.bytes.map((byte, idx) => {
            const owner = byteOwnerMap.get(idx);
            const isSelected = owner && activeProv && owner.id === activeProv.id;
            const colorCls = owner
              ? LAYER_HEX_LIGHT[owner.layer]
              : 'border-slate-200 bg-white text-slate-600';
            return (
              <button
                key={idx}
                type="button"
                title={owner ? `[${idx}] ${owner.name} (${owner.stampBadge})` : `Byte ${idx}`}
                onClick={() => owner && onSelectField(owner.id)}
                className={`rounded border px-1.5 py-0.5 transition-all ${colorCls} ${
                  isSelected ? 'ring-2 ring-slate-900 font-bold scale-105' : 'opacity-90 hover:opacity-100'
                }`}
              >
                {byteToHex(byte)}
              </button>
            );
          })}
        </div>

        {/* Selected Byte Field Provenance Spotlight */}
        {activeProv && (
          <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${LAYER_HEX_LIGHT[activeProv.layer]}`}>
                  {activeProv.layer}
                </span>
                <span className="text-xs font-bold text-slate-900">{activeProv.name}</span>
                <span className="font-mono text-[11px] text-slate-600">
                  Bytes [{activeProv.byteStart}..{activeProv.byteStart + activeProv.byteLength - 1}] ({activeProv.byteLength}B)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {activeProv.changedAtThisHop && (
                  <span className="rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                    ★ 本跳刚刚写入/改写
                  </span>
                )}
                <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${TONE_BADGE_LIGHT[activeProv.stampTone]}`}>
                  {activeProv.stampBadge}
                </span>
              </div>
            </div>
            <div className="mt-1.5 grid grid-cols-1 gap-1 text-[11px] sm:grid-cols-2">
              <div>
                <span className="font-semibold text-slate-500">当前字节值: </span>
                <span className="font-mono font-semibold text-slate-900">{activeProv.valueDisplay}</span>
                <span className="ml-1.5 font-mono text-[10px] text-slate-500">({activeProv.hexSnippet})</span>
              </div>
              <div>
                <span className="font-semibold text-slate-500">由谁加上/改写: </span>
                <span className="font-semibold text-indigo-800">{activeProv.stampedBy}</span>
              </div>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-700">
              <span className="font-semibold text-slate-900">字段作用: </span>
              {activeProv.purpose}
            </p>
          </div>
        )}

        {/* Compact Full Provenance Table */}
        <div className="max-h-[150px] space-y-1 overflow-y-auto pr-1">
          {byteProvenance.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectField(p.id)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2 py-1 text-left text-[11px] transition-colors ${
                activeProv?.id === p.id
                  ? 'border-sky-400 bg-sky-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span className={`shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] font-bold ${LAYER_HEX_LIGHT[p.layer]}`}>
                  {p.layer}
                </span>
                <span className="truncate font-semibold text-slate-800">{p.name}</span>
                <span className="truncate font-mono text-[10px] text-slate-500">{p.valueDisplay}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {p.changedAtThisHop && (
                  <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                    本跳改写
                  </span>
                )}
                <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${TONE_BADGE_LIGHT[p.stampTone]}`}>
                  {p.stampBadge}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Mid-Flight Packet Mutation / Intervention Controls */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 xl:col-span-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <Sliders className="h-3.5 w-3.5 text-amber-600" />
            <span>飞行中手工改包实验 (修改后实时重算全链路)</span>
          </div>
          {intervened && (
            <button
              type="button"
              onClick={onResetIntervention}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" />
              还原默认
            </button>
          )}
        </div>

        {/* TTL Slider */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">IPv4 TTL 生存跳数 (试试设为 1/2/3 观察哪一跳丢包!)</span>
            <span className="font-mono font-bold text-sky-700">TTL = {intervention.ttl}</span>
          </div>
          <input
            type="range"
            min={0}
            max={64}
            value={intervention.ttl}
            onChange={(e) => onUpdateIntervention({ ttl: Number(e.target.value) })}
            className="w-full accent-sky-600"
          />
          <div className="mt-1 flex flex-wrap gap-1">
            {[0, 1, 2, 3, 4, 64].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateIntervention({ ttl: v })}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  intervention.ttl === v
                    ? 'border-sky-500 bg-sky-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                TTL={v}
              </button>
            ))}
          </div>
        </div>

        {/* Checksum Corruption + L2 Strip + Dst IP */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onUpdateIntervention({ corruptChecksum: !intervention.corruptChecksum })}
            className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
              intervention.corruptChecksum
                ? 'border-rose-300 bg-rose-50 text-rose-800'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>RFC 1071 校验和</span>
            <span className="font-mono text-[11px]">
              {intervention.corruptChecksum ? '已篡改损坏!' : '正常'}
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
            className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
              intervention.hasEthernetOverride === 'force_raw_tun'
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>L2 以太网外壳</span>
            <span className="font-mono text-[11px]">
              {intervention.hasEthernetOverride === 'force_raw_tun' ? '强制裸 L3' : '自动'}
            </span>
          </button>
        </div>

        {/* Dst IP + TCP Flags */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">目的 IPv4 地址:</span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={intervention.dstIp}
                onChange={(e) => onUpdateIntervention({ dstIp: e.target.value })}
                className={`w-36 rounded border bg-white px-2 py-1 font-mono text-xs ${
                  isValidIpv4(intervention.dstIp)
                    ? 'border-slate-300 text-slate-900'
                    : 'border-rose-400 text-rose-700'
                }`}
              />
              {isValidIpv4(intervention.dstIp) ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <Wifi className="h-4 w-4 text-rose-500" />
              )}
            </div>
          </div>

          {intervention.protocol === 'TCP' && (
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-semibold text-slate-700">
                TCP 控制标志位 (0x{encodeTcpFlagsByte(intervention.tcpFlags).toString(16).padStart(2, '0')}):
              </span>
              <div className="flex flex-wrap gap-1">
                {(['syn', 'ack', 'psh', 'fin', 'rst'] as const).map((flag) => (
                  <button
                    key={flag}
                    type="button"
                    onClick={() => onToggleTcpFlag(flag)}
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      intervention.tcpFlags[flag]
                        ? flag === 'rst'
                          ? 'border-rose-400 bg-rose-600 text-white'
                          : 'border-indigo-400 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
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
    </div>
  );
}
