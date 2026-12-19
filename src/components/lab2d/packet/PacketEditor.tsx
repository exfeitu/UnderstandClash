import {
  byteToHex,
  encodeTcpFlagsByte,
  formatTcpFlags,
  isValidIpv4,
  type PacketDraft,
} from '../../../simulation/packetEngine';
import type { PacketSandbox } from './usePacketSandbox';

export function PacketEditor({ sandbox }: { sandbox: PacketSandbox }) {
  const {
    mode,
    sandboxDraft,
    setSandboxFieldId,
    highlightedControl,
    updateDraft,
    toggleTcpFlag,
  } = sandbox;

  const tcpFlagsByte = encodeTcpFlagsByte(sandboxDraft.tcpFlags);

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 lg:col-span-5">
      {/* L2 Encapsulation Toggle */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-teal-700">L2 链路层封装</span>
          <span className="font-mono text-[11px] text-slate-500">
            {sandboxDraft.hasEthernet
              ? '首字节为 Dst MAC (14B)'
              : sandboxDraft.dstIp === '127.0.0.1' || sandboxDraft.srcIp === '127.0.0.1'
                ? '首字节 0x45 (lo0 回环无 L2)'
                : '首字节 0x45 (纯 L3 无 L2 帧头)'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              updateDraft({ hasEthernet: true });
              setSandboxFieldId('l2.dstMac');
            }}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              sandboxDraft.hasEthernet
                ? 'border-teal-300 bg-teal-50 text-teal-800'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            Ethernet II (+14B)
          </button>
          <button
            type="button"
            onClick={() => {
              updateDraft({ hasEthernet: false });
              setSandboxFieldId('l3.verIhl');
            }}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              !sandboxDraft.hasEthernet
                ? 'border-sky-300 bg-sky-50 text-sky-800'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            Raw TUN L3 (0B L2)
          </button>
        </div>
      </div>

      {/* L3 Src IP & Dst IP */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-sky-700">L3 源 IP (Src IP)</span>
          <input
            type="text"
            value={sandboxDraft.srcIp}
            onFocus={() => setSandboxFieldId('l3.srcIp')}
            onChange={(e) => updateDraft({ srcIp: e.target.value })}
            className={`w-full rounded-md border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:outline-none ${
              isValidIpv4(sandboxDraft.srcIp)
                ? 'border-slate-200 focus:border-sky-500'
                : 'border-rose-400 text-rose-700'
            }`}
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-sky-700">L3 目的 IP (Dst IP · LPM 依据)</span>
          <input
            type="text"
            value={sandboxDraft.dstIp}
            onFocus={() => setSandboxFieldId('l3.dstIp')}
            onChange={(e) => updateDraft({ dstIp: e.target.value })}
            className={`w-full rounded-md border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:outline-none ${
              highlightedControl === 'dstIp'
                ? 'border-amber-400 ring-1 ring-amber-400/50'
                : isValidIpv4(sandboxDraft.dstIp)
                  ? 'border-slate-200 focus:border-sky-500'
                  : 'border-rose-400 text-rose-700'
            }`}
          />
        </label>
      </div>

      {/* Quick Dst IP Selector */}
      <div className="flex flex-wrap items-center gap-1 text-[11px]">
        <span className="text-slate-500">常用目的 IP：</span>
        {['110.242.68.66', '192.168.50.10', '10.0.0.5', '198.18.0.11', '8.8.8.8', '127.0.0.1'].map(
          (ip) => (
            <button
              key={ip}
              type="button"
              onClick={() => {
                updateDraft({ dstIp: ip });
                setSandboxFieldId('l3.dstIp');
              }}
              className={`rounded border px-1.5 py-0.5 font-mono transition-colors ${
                sandboxDraft.dstIp === ip
                  ? 'border-sky-300 bg-sky-50 text-sky-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {ip}
            </button>
          )
        )}
      </div>

      {/* L3 TTL Slider with live numeric + unit label */}
      <div
        className={`space-y-1.5 rounded-md border p-2.5 ${
          highlightedControl === 'ttl'
            ? 'border-amber-400 bg-amber-50/70'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="sandbox-ttl-slider" className="font-medium text-sky-700">
            IPv4 生存时间 (TTL)
          </label>
          <div className="flex items-center gap-2">
            <span
              className={`font-mono font-semibold tabular-nums ${
                sandboxDraft.ttl === 0
                  ? 'text-rose-700'
                  : sandboxDraft.ttl === 1
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              TTL: {sandboxDraft.ttl} hops
            </span>
            <button
              type="button"
              onClick={() => {
                updateDraft({ ttl: 0 });
                setSandboxFieldId('l3.ttl');
              }}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:border-rose-300 hover:text-rose-700"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => {
                updateDraft({ ttl: 1 });
                setSandboxFieldId('l3.ttl');
              }}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:border-amber-300 hover:text-amber-800"
            >
              1
            </button>
            <button
              type="button"
              onClick={() => {
                updateDraft({ ttl: 64 });
                setSandboxFieldId('l3.ttl');
              }}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
            >
              64
            </button>
          </div>
        </div>
        <input
          id="sandbox-ttl-slider"
          type="range"
          min={0}
          max={128}
          step={1}
          value={sandboxDraft.ttl}
          onChange={(e) => {
            updateDraft({ ttl: Number(e.target.value) });
            setSandboxFieldId('l3.ttl');
          }}
          className="h-1.5 w-full cursor-pointer accent-sky-600"
        />
      </div>

      {/* L4 Protocol & Ports */}
      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-1">
          <span className="text-xs font-medium text-violet-700">L4 协议</span>
          <div className="grid grid-cols-2 gap-1">
            {(['TCP', 'UDP'] as const).map((proto) => (
              <button
                key={proto}
                type="button"
                onClick={() => {
                  updateDraft({ protocol: proto });
                  setSandboxFieldId('l3.protocol');
                }}
                className={`rounded-md border py-1.5 font-mono text-xs font-medium transition-colors ${
                  sandboxDraft.protocol === proto
                    ? 'border-violet-300 bg-violet-50 text-violet-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                {proto}
              </button>
            ))}
          </div>
        </div>

        <label className="space-y-1">
          <span className="text-xs font-medium text-violet-700">源端口</span>
          <input
            type="number"
            min={1}
            max={65535}
            value={sandboxDraft.srcPort}
            onFocus={() => setSandboxFieldId('l4.srcPort')}
            onChange={(e) => updateDraft({ srcPort: Number(e.target.value) || 1 })}
            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-violet-500 focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-violet-700">目的端口</span>
          <input
            type="number"
            min={1}
            max={65535}
            value={sandboxDraft.dstPort}
            onFocus={() => setSandboxFieldId('l4.dstPort')}
            onChange={(e) => updateDraft({ dstPort: Number(e.target.value) || 1 })}
            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-violet-500 focus:outline-none"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1 text-[11px]">
        <span className="text-slate-500">常用目的端口：</span>
        {[
          { port: 443, label: '443 HTTPS' },
          { port: 7890, label: '7890 Clash' },
          { port: 53, label: '53 DNS' },
          { port: 22, label: '22 SSH' },
        ].map((item) => (
          <button
            key={item.port}
            type="button"
            onClick={() => {
              updateDraft({ dstPort: item.port });
              setSandboxFieldId('l4.dstPort');
            }}
            className={`rounded border px-1.5 py-0.5 font-mono transition-colors ${
              sandboxDraft.dstPort === item.port
                ? 'border-violet-300 bg-violet-50 text-violet-700'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TCP Flag Bit Toggles */}
      {sandboxDraft.protocol === 'TCP' && (
        <div className="space-y-1.5 rounded-md border border-slate-200 bg-white p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <span className="font-medium text-violet-700">TCP 控制标志位寄存器 (Offset +13)</span>
            <span className="font-mono text-[11px] tabular-nums text-emerald-700">
              0b{tcpFlagsByte.toString(2).padStart(8, '0')} = 0x{byteToHex(tcpFlagsByte)}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                { key: 'syn', label: 'SYN', bit: '0x02' },
                { key: 'ack', label: 'ACK', bit: '0x10' },
                { key: 'psh', label: 'PSH', bit: '0x08' },
                { key: 'fin', label: 'FIN', bit: '0x01' },
                { key: 'rst', label: 'RST', bit: '0x04' },
              ] as const
            ).map((f) => {
              const active = sandboxDraft.tcpFlags[f.key];
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => toggleTcpFlag(f.key)}
                  className={`rounded border py-1 text-center font-mono text-[11px] font-semibold transition-colors ${
                    active
                      ? f.key === 'rst'
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-violet-300 bg-violet-50 text-violet-700'
                      : 'border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
          <p className="font-mono text-[10px] text-slate-500">
            当前组合：{formatTcpFlags(sandboxDraft.tcpFlags)}
          </p>
        </div>
      )}

      {/* L7 Payload Type & Domain / SNI */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs font-medium text-emerald-700">L7 载荷类型</span>
          <select
            value={sandboxDraft.l7Type}
            onChange={(e) => {
              updateDraft({ l7Type: e.target.value as PacketDraft['l7Type'] });
              setSandboxFieldId('l7.domain');
            }}
            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
          >
            <option value="TLS_CLIENT_HELLO">TLS ClientHello (明文 SNI)</option>
            <option value="HTTP_CONNECT">HTTP CONNECT (:7890)</option>
            <option value="DNS_QUERY">DNS 明文查询 (UDP/53)</option>
            <option value="DNS_FAKEIP_REPLY">DNS Fake-IP 响应</option>
            <option value="PROXY_ENCRYPTED">AEAD 加密代理隧道</option>
            <option value="RAW_GAME_DATA">游戏二进制裸包 (无域名)</option>
            <option value="TCP_CONTROL_ONLY">无载荷（纯 TCP 控制帧）</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-emerald-700">域名 / SNI / QNAME</span>
          <input
            type="text"
            value={sandboxDraft.domain}
            onFocus={() => setSandboxFieldId('l7.domain')}
            onChange={(e) => updateDraft({ domain: e.target.value })}
            placeholder="google.com"
            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
          />
        </label>
      </div>

      {/* Fault Injection & Anti-Loop Flags */}
      <div className="space-y-2 border-t border-slate-200 pt-2.5 text-xs">
        <label className="flex cursor-pointer items-start gap-2 text-slate-700">
          <input
            type="checkbox"
            checked={Boolean(sandboxDraft.corruptChecksum)}
            onChange={(e) => {
              updateDraft({ corruptChecksum: e.target.checked });
              setSandboxFieldId('l3.checksum');
            }}
            className="mt-0.5 h-3.5 w-3.5 accent-rose-600"
          />
          <span>
            故意破坏 IPv4 首部校验和（异或翻转低 8 位，验证 RFC 1071 硬件静默丢包）
          </span>
        </label>

        {mode === 'clash' && (
          <label className="flex cursor-pointer items-start gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(sandboxDraft.socketBoundToPhysNic)}
              onChange={(e) => updateDraft({ socketBoundToPhysNic: e.target.checked })}
              className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
            />
            <span>
              Socket 绑定物理网卡（<code className="font-mono text-emerald-700">SO_BINDTODEVICE</code> 防环路跳过 TUN 路由）
            </span>
          </label>
        )}
      </div>
    </div>
  );
}
