import { Chrome, Code2, Gamepad2, Globe, HelpCircle, Send, Smartphone } from 'lucide-react';
import type { KnowledgeTopicId } from '../../../knowledge/networkKnowledge';
import type { ClashConfig, ClashScenarioId } from '../../../simulation/types';
import { ToggleSwitch } from '../../shared/ToggleSwitch';

interface ClashControlsProps {
  config: ClashConfig;
  onChangeConfig: (next: ClashConfig) => void;
  activeScenario: ClashScenarioId | null;
  onLaunchPacket: (scenarioId: ClashScenarioId) => void;
  onInspectTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
}

const CLASH_PACKETS: Array<{
  id: ClashScenarioId;
  title: string;
  target: string;
  hint: string;
  icon: 'google' | 'bilibili' | 'game' | 'lan';
}> = [
  {
    id: 'chrome_google',
    title: 'Chrome 访问 google.com',
    target: 'PROXY 加密隧道 + 防环路出站',
    hint: '对比 Fake-IP / Real-IP 与 GEOIP no-resolve 陷阱',
    icon: 'google',
  },
  {
    id: 'chrome_bilibili',
    title: 'Chrome 访问 bilibili.com',
    target: 'DIRECT 物理网卡高速直连',
    hint: '演示国内流量命中直连规则不绕路海外节点',
    icon: 'bilibili',
  },
  {
    id: 'game_8888',
    title: 'Game.exe 访问 8.8.8.8',
    target: '不支持系统代理的游戏/终端',
    hint: '对比系统代理绕过 vs TUN 虚拟网卡强制接管',
    icon: 'game',
  },
  {
    id: 'lan_device',
    title: '内网其他设备通过笔记本端口访问外网',
    target: '192.168.50.25 → :7890',
    hint: '演示 Allow LAN 关闭拒绝 vs 开启作局域网网关',
    icon: 'lan',
  },
];

export function ClashControls({
  config,
  onChangeConfig,
  activeScenario,
  onLaunchPacket,
  onInspectTopic,
}: ClashControlsProps) {
  return (
    <aside aria-label="Clash 核心实验控制台" className="space-y-4">
      {/* Clash Architecture Switches */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900">Clash (Mihomo) 核心参数</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            每个开关均可点“原理 / 源码”查看小白类比与 Go 代码实现
          </p>
        </div>

        <div className="space-y-3">
          {/* Inbound Mode Segmented Control */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-900">入站接管模式</span>
                <button
                  type="button"
                  onClick={() => onInspectTopic('system-proxy-vs-tun', 'beginner')}
                  aria-label="查看入站接管模式原理"
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-sky-600 hover:text-sky-800"
                >
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                  原理
                </button>
                <button
                  type="button"
                  onClick={() => onInspectTopic('tun-nic', 'code')}
                  aria-label="查看 TUN Go 源码实现"
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-violet-600 hover:text-violet-800"
                >
                  <Code2 className="h-3 w-3" aria-hidden="true" />
                  源码
                </button>
              </div>
              <span className="font-mono text-[11px] font-medium text-violet-700">
                {config.inboundMode === 'tun' ? 'L3 虚拟网卡' : 'L4/L7 :7890'}
              </span>
            </div>
            <div
              role="group"
              aria-label="入站模式"
              className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100/90 p-1"
            >
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, inboundMode: 'system_proxy' })}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  config.inboundMode === 'system_proxy'
                    ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                系统代理 (:7890)
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, inboundMode: 'tun' })}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  config.inboundMode === 'tun'
                    ? 'bg-white text-violet-700 shadow-xs ring-1 ring-violet-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                TUN 虚拟网卡
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
              {config.inboundMode === 'tun'
                ? '已向系统路由表动态注入 0.0.0.0/1 与 128.0.0.0/1 劫持全局流量'
                : '仅依赖应用主动读取 :7890 代理设置，游戏与终端会绕过'}
            </p>
          </div>

          {/* DNS Mode Segmented Control */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-900">DNS 解析模式</span>
                <button
                  type="button"
                  onClick={() => onInspectTopic('fakeip-principle', 'beginner')}
                  aria-label="查看 Fake-IP 原理"
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-sky-600 hover:text-sky-800"
                >
                  <HelpCircle className="h-3 w-3" aria-hidden="true" />
                  原理
                </button>
                <button
                  type="button"
                  onClick={() => onInspectTopic('clash-dns', 'code')}
                  aria-label="查看 Fake-IP Go 源码实现"
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-violet-600 hover:text-violet-800"
                >
                  <Code2 className="h-3 w-3" aria-hidden="true" />
                  源码
                </button>
              </div>
              <span className="font-mono text-[11px] font-medium text-sky-700">
                {config.dnsMode === 'fake_ip' ? '198.18.0.0/16' : '上游真实 IP'}
              </span>
            </div>
            <div
              role="group"
              aria-label="DNS 模式"
              className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100/90 p-1"
            >
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, dnsMode: 'real_ip' })}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  config.dnsMode === 'real_ip'
                    ? 'bg-white text-amber-800 shadow-xs ring-1 ring-amber-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Real-IP (传统)
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, dnsMode: 'fake_ip' })}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  config.dnsMode === 'fake_ip'
                    ? 'bg-white text-violet-700 shadow-xs ring-1 ring-violet-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fake-IP (秒回)
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
              {config.dnsMode === 'fake_ip'
                ? '0ms 返回 198.18.0.x 假 IP 并记入小本本，出站还原为真实域名'
                : '需先等待本地上游 DNS 返回真实 IP，易受污染且延迟更高'}
            </p>
          </div>

          {/* GEOIP Trap Switches */}
          <ToggleSwitch
            id="toggle-geoip-top"
            label="将 GEOIP,CN 放在域名规则之前"
            description="演示规则顺序陷阱：让 IP 归属地规则排在 google.com 域名规则之前"
            checked={config.geoipBeforeDomain}
            onText="已置顶"
            offText="位于末尾"
            dangerWhenChecked={!config.geoipNoResolve}
            onChange={(geoipBeforeDomain) =>
              onChangeConfig({ ...config, geoipBeforeDomain })
            }
            onExplain={() => onInspectTopic('geoip-no-resolve-trap', 'beginner')}
          />

          <ToggleSwitch
            id="toggle-no-resolve"
            label="为 GEOIP,CN 添加 no-resolve"
            description="关闭时遇域名将迫使 Clash 暂停并向上游 DNS 泄露查询真实 IP"
            checked={config.geoipNoResolve}
            onText="已加 no-resolve"
            offText="未加 (易泄露)"
            onChange={(geoipNoResolve) =>
              onChangeConfig({ ...config, geoipNoResolve })
            }
            onExplain={() => onInspectTopic('geoip-no-resolve-trap', 'code')}
          />

          <ToggleSwitch
            id="toggle-allow-lan"
            label="Allow LAN (允许局域网连接)"
            description="开启后监听 0.0.0.0:7890，允许局域网内其他设备共享代理"
            checked={config.allowLan}
            onText="0.0.0.0:7890"
            offText="仅 127.0.0.1"
            onChange={(allowLan) => onChangeConfig({ ...config, allowLan })}
            onExplain={() => onInspectTopic('allow-lan-principle', 'beginner')}
          />
        </div>
      </div>

      {/* Preset Test Packets */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900">发射测试流量</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            点击触发全链路动画，配合“单步调试”观察 DNS 与规则瀑布流
          </p>
        </div>

        <div className="space-y-2">
          {CLASH_PACKETS.map((pkt) => {
            const isActive = activeScenario === pkt.id;
            return (
              <button
                key={pkt.id}
                type="button"
                onClick={() => onLaunchPacket(pkt.id)}
                className={`group flex w-full items-start justify-between gap-2.5 rounded-lg border px-3.5 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${
                  isActive
                    ? 'border-violet-400 bg-violet-50/80 text-slate-900'
                    : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-0.5 shrink-0 ${
                      isActive ? 'text-violet-600' : 'text-slate-400 group-hover:text-violet-600'
                    }`}
                    aria-hidden="true"
                  >
                    {pkt.icon === 'google' && <Chrome className="h-4 w-4" />}
                    {pkt.icon === 'bilibili' && <Globe className="h-4 w-4" />}
                    {pkt.icon === 'game' && <Gamepad2 className="h-4 w-4" />}
                    {pkt.icon === 'lan' && <Smartphone className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium leading-snug text-slate-900">
                      {pkt.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                      {pkt.target}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-slate-500">
                      {pkt.hint}
                    </div>
                  </div>
                </div>
                <Send
                  className={`mt-1 h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                    isActive ? 'text-violet-600' : 'text-slate-400 group-hover:text-slate-700'
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
