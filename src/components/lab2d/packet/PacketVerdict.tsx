import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { ipToBinaryDotted, isValidIpv4 } from '../../../simulation/packetEngine';
import { HexWireViewer } from './HexWireViewer';
import type { PacketSandbox } from './usePacketSandbox';

function BinaryPrefixHighlight({
  binaryDotted,
  prefixLength,
  matched,
}: {
  binaryDotted: string;
  prefixLength: number;
  matched: boolean;
}) {
  if (binaryDotted === '无效 IPv4') {
    return <span className="font-mono text-[11px] text-rose-700">{binaryDotted}</span>;
  }

  let bitCount = 0;
  const parts = binaryDotted.split('');
  return (
    <span className="font-mono text-[11px] tracking-tight tabular-nums">
      {parts.map((ch, idx) => {
        if (ch === '.') {
          return (
            <span key={idx} className="text-slate-300">
              .
            </span>
          );
        }
        const inPrefix = bitCount < prefixLength;
        bitCount += 1;
        return (
          <span
            key={idx}
            className={
              inPrefix
                ? matched
                  ? 'font-semibold text-emerald-700'
                  : 'font-semibold text-amber-700'
                : 'text-slate-400'
            }
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
}

export function PacketVerdict({ sandbox }: { sandbox: PacketSandbox }) {
  const {
    sandboxDraft,
    sandboxFieldId,
    setSandboxFieldId,
    sandboxHoverFieldId,
    setSandboxHoverFieldId,
    sandboxByteIndex,
    setSandboxByteIndex,
    sandboxVerdict,
  } = sandbox;

  const verdictStyle =
    sandboxVerdict.severity === 'danger'
      ? {
          wrap: 'border-rose-200 bg-rose-50 text-rose-950',
          icon: <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />,
          label: '内核/安全拦截',
          labelClass: 'text-rose-700',
        }
      : sandboxVerdict.severity === 'warn'
        ? {
            wrap: 'border-amber-200 bg-amber-50 text-amber-950',
            icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />,
            label: '异常警告',
            labelClass: 'text-amber-800',
          }
        : sandboxVerdict.severity === 'proxy'
          ? {
              wrap: 'border-violet-200 bg-violet-50 text-violet-950',
              icon: <ShieldCheck className="h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />,
              label: 'Clash 代理接管',
              labelClass: 'text-violet-700',
            }
          : {
              wrap: 'border-emerald-200 bg-emerald-50 text-emerald-950',
              icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />,
              label: '路由放行正常',
              labelClass: 'text-emerald-700',
            };

  return (
    <div className="space-y-3.5 lg:col-span-7">
      {/* Live Kernel & Clash Verdict Card */}
      <div className={`rounded-lg border p-3.5 ${verdictStyle.wrap}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {verdictStyle.icon}
            <span className={`text-xs font-semibold ${verdictStyle.labelClass}`}>
              {verdictStyle.label}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="font-mono text-xs tabular-nums">
              RFC 1071 Checksum: {sandboxVerdict.frame.ipv4ChecksumHex}{' '}
              {sandboxVerdict.frame.ipv4ChecksumValid ? '✓ 校验通过' : '✗ 损坏'}
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums opacity-80">
            帧长 {sandboxVerdict.frame.bytes.length} Bytes
          </span>
        </div>
        <p className="mt-1.5 text-sm font-semibold">{sandboxVerdict.headline}</p>
        <p className="mt-1 text-xs leading-relaxed opacity-90">{sandboxVerdict.detail}</p>
      </div>

      {/* 32-Bit Binary Longest Prefix Match (LPM) Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
            <Cpu className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            内核 32 位二进制最长前缀匹配 (LPM) 实时演算
          </span>
          <span className="font-mono text-[11px] tabular-nums text-sky-700">
            Dst: {sandboxDraft.dstIp} = {isValidIpv4(sandboxDraft.dstIp) ? ipToBinaryDotted(sandboxDraft.dstIp) : '无效'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 text-[11px] text-slate-600">
                <th className="px-3 py-1.5 font-medium">路由前缀 / 接口</th>
                <th className="px-3 py-1.5 font-medium">32 位二进制掩码比对（彩色位=需匹配的掩码前缀）</th>
                <th className="px-3 py-1.5 font-medium">Metric</th>
                <th className="px-3 py-1.5 font-medium">判定结果</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sandboxVerdict.routeEvaluations.map((ev) => (
                <tr
                  key={ev.route.id}
                  className={
                    ev.isWinner
                      ? 'bg-emerald-50/70'
                      : ev.matched
                        ? 'bg-slate-50'
                        : 'opacity-70'
                  }
                >
                  <td className="px-3 py-2 align-top">
                    <div className="font-mono text-[11px] font-semibold tabular-nums text-slate-900">
                      {ev.route.destination}/{ev.route.prefixLength}
                    </div>
                    <div className="text-[11px] text-slate-500">{ev.route.interfaceLabel}</div>
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div>
                      <BinaryPrefixHighlight
                        binaryDotted={ev.routeBinary}
                        prefixLength={ev.route.prefixLength}
                        matched={ev.matched}
                      />
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{ev.reason}</div>
                  </td>
                  <td className="px-3 py-2 align-top font-mono text-[11px] tabular-nums text-slate-700">
                    {ev.route.metric}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 align-top text-[11px] font-semibold">
                    {ev.isWinner ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        LPM 胜出
                      </span>
                    ) : ev.matched ? (
                      <span className="text-slate-600">匹配但落败</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        不匹配/跳过
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Clash Rule Waterfall (Mode 2 when packet enters Clash) */}
      {sandboxVerdict.clashRuleOutcome && (
        <div className="rounded-lg border border-violet-200 bg-violet-50/45 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-violet-900">
              Clash 规则瀑布流实时逐行求值
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              最终命中 {sandboxVerdict.clashRuleOutcome.matchedRule} →{' '}
              <strong className="text-violet-700">{sandboxVerdict.clashRuleOutcome.policy}</strong>
            </span>
          </div>
          {sandboxVerdict.clashRuleOutcome.fakeIpRestoredDomain && (
            <p className="mt-1 text-[11px] font-medium text-emerald-700">
              Fake-IP 内存映射反查成功：{sandboxDraft.dstIp} → {sandboxVerdict.clashRuleOutcome.fakeIpRestoredDomain}
            </p>
          )}
          <div className="mt-2 space-y-1">
            {sandboxVerdict.clashRuleOutcome.steps.map((st, idx) => (
              <div
                key={`${st.rule}-${idx}`}
                className={`flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1 text-[11px] ${
                  st.status === 'matched'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : st.status === 'paused_dns'
                      ? 'border-rose-200 bg-rose-50 text-rose-900'
                      : 'border-slate-200 bg-white text-slate-500'
                }`}
              >
                <span className="font-mono font-semibold">{st.rule}</span>
                <span>{st.note}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Recalculated Hex + ASCII Wire Dump */}
      <HexWireViewer
        frame={sandboxVerdict.frame}
        activeFieldId={sandboxHoverFieldId ?? sandboxFieldId}
        selectedByteIndex={sandboxByteIndex}
        onHoverField={setSandboxHoverFieldId}
        onSelectByte={(idx, owningField) => {
          setSandboxByteIndex(idx);
          if (owningField) {
            setSandboxFieldId(owningField.id);
          }
        }}
        compact
      />
    </div>
  );
}
