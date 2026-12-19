import { Globe, HardDrive, Send, Server, ShieldAlert } from 'lucide-react';
import type { KnowledgeTopicId } from '../../../knowledge/networkKnowledge';
import type { DualNicConfig, DualNicScenarioId } from '../../../simulation/types';
import { ToggleSwitch } from '../../shared/ToggleSwitch';

interface DualNicControlsProps {
  config: DualNicConfig;
  onChangeConfig: (next: DualNicConfig) => void;
  activeScenario: DualNicScenarioId | null;
  onLaunchPacket: (scenarioId: DualNicScenarioId) => void;
  onInspectTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
}

const PRESET_PACKETS: Array<{
  id: DualNicScenarioId;
  title: string;
  target: string;
  hint: string;
  icon: 'globe' | 'nas' | 'subnet' | 'reverse';
}> = [
  {
    id: 'baidu',
    title: '浏览器访问 baidu.com (外网)',
    target: '110.242.68.66',
    hint: '测试外网正常出站，以及断网时的内网泄漏风险',
    icon: 'globe',
  },
  {
    id: 'nas',
    title: '访问家庭 NAS (192.168.50.10)',
    target: '192.168.50.10',
    hint: '验证 /24 同网段直连，Wi-Fi 断开也不受影响',
    icon: 'nas',
  },
  {
    id: 'subnet',
    title: '访问子网服务器 (10.0.0.5)',
    target: '10.0.0.5',
    hint: '验证未加静态路由错走 Wi-Fi，加后精准转发',
    icon: 'subnet',
  },
  {
    id: 'nas_to_internet',
    title: '从 NAS 尝试访问互联网',
    target: 'NAS → 110.242.68.66',
    hint: '验证双网卡默认隔离，以及开启 ICS 后的安全风险',
    icon: 'reverse',
  },
];

export function DualNicControls({
  config,
  onChangeConfig,
  activeScenario,
  onLaunchPacket,
  onInspectTopic,
}: DualNicControlsProps) {
  return (
    <aside aria-label="双网卡实验控制台" className="space-y-4">
      {/* Network Parameter Switches */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900">网络状态与路由开关</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            点任意开关旁的“原理”可查看大白话讲解与内核代码
          </p>
        </div>

        <div className="space-y-2.5">
          <ToggleSwitch
            id="toggle-wifi"
            label="Wi-Fi 连接状态"
            description="关闭以模拟外网突然断开，测试是否发生流量泄漏"
            checked={config.wifiEnabled}
            onText="已连接"
            offText="已断开"
            onChange={(wifiEnabled) => onChangeConfig({ ...config, wifiEnabled })}
            onExplain={() => onInspectTopic('wifi-failover')}
          />

          <ToggleSwitch
            id="toggle-eth-gw"
            label="有线网卡默认网关 (192.168.50.1)"
            description="推荐留空保持纯净内网；开启将生成危险 0.0.0.0/0 兜底路由"
            checked={config.ethGatewayEnabled}
            onText="已设置 (危险)"
            offText="已留空 (推荐)"
            dangerWhenChecked
            onChange={(ethGatewayEnabled) =>
              onChangeConfig({ ...config, ethGatewayEnabled })
            }
            onExplain={() => onInspectTopic('eth-gateway-danger')}
          />

          <ToggleSwitch
            id="toggle-static-route"
            label="永久静态路由 (10.0.0.0/24)"
            description="执行 route -p add 10.0.0.0 mask 255.255.255.0 192.168.50.1"
            checked={config.staticRouteEnabled}
            onText="已添加"
            offText="未添加"
            onChange={(staticRouteEnabled) =>
              onChangeConfig({ ...config, staticRouteEnabled })
            }
            onExplain={() => onInspectTopic('static-route-cmd')}
          />

          <ToggleSwitch
            id="toggle-ics"
            label="网桥 / Internet 连接共享 (ICS)"
            description="默认关闭以隔离内外网；开启后允许内网设备穿透笔记本上网"
            checked={config.icsEnabled}
            onText="已打通 (高风险)"
            offText="已隔离 (默认)"
            dangerWhenChecked
            onChange={(icsEnabled) => onChangeConfig({ ...config, icsEnabled })}
            onExplain={() => onInspectTopic('ics-isolation')}
          />
        </div>
      </div>

      {/* Preset Test Packets */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900">发射测试数据包</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            点击触发拓扑流量动画与路由表最长前缀匹配追踪
          </p>
        </div>

        <div className="space-y-2">
          {PRESET_PACKETS.map((pkt) => {
            const isActive = activeScenario === pkt.id;
            return (
              <button
                key={pkt.id}
                type="button"
                onClick={() => onLaunchPacket(pkt.id)}
                className={`group flex w-full items-start justify-between gap-2.5 rounded-lg border px-3.5 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${
                  isActive
                    ? 'border-sky-400 bg-sky-50/80 text-slate-900'
                    : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-0.5 shrink-0 ${
                      isActive ? 'text-sky-600' : 'text-slate-400 group-hover:text-sky-600'
                    }`}
                    aria-hidden="true"
                  >
                    {pkt.icon === 'globe' && <Globe className="h-4 w-4" />}
                    {pkt.icon === 'nas' && <HardDrive className="h-4 w-4" />}
                    {pkt.icon === 'subnet' && <Server className="h-4 w-4" />}
                    {pkt.icon === 'reverse' && <ShieldAlert className="h-4 w-4" />}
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
                    isActive ? 'text-sky-600' : 'text-slate-400 group-hover:text-slate-700'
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
