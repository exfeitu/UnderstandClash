import type { TrafficTone } from '../simulation/types';

export interface ToneStyleSet {
  stroke: string;
  glow: string;
  text: string;
  border: string;
  surface: string;
  label: string;
  flashClass: string;
}

export const TONE_STYLES: Record<TrafficTone, ToneStyleSet> = {
  wan: {
    stroke: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.45)',
    text: 'text-sky-300',
    border: 'border-sky-400/75',
    surface: 'bg-[#0E1E34]',
    label: '外网安全流量',
    flashClass: 'animate-route-flash',
  },
  lan: {
    stroke: '#34D399',
    glow: 'rgba(52, 211, 153, 0.45)',
    text: 'text-emerald-300',
    border: 'border-emerald-400/75',
    surface: 'bg-[#0C211C]',
    label: '纯净内网 / 直连',
    flashClass: 'animate-route-flash-emerald',
  },
  proxy: {
    stroke: '#A78BFA',
    glow: 'rgba(167, 139, 250, 0.45)',
    text: 'text-violet-300',
    border: 'border-violet-400/75',
    surface: 'bg-[#191431]',
    label: 'Clash 加密隧道',
    flashClass: 'animate-route-flash-violet',
  },
  danger: {
    stroke: '#F87171',
    glow: 'rgba(248, 113, 113, 0.55)',
    text: 'text-rose-300',
    border: 'border-rose-400/80',
    surface: 'bg-[#28111B]',
    label: '泄漏 / 阻断警告',
    flashClass: 'animate-route-flash-danger',
  },
  warn: {
    stroke: '#FBBF24',
    glow: 'rgba(251, 191, 36, 0.45)',
    text: 'text-amber-300',
    border: 'border-amber-400/75',
    surface: 'bg-[#261B0D]',
    label: '注意 / 隐患提示',
    flashClass: 'animate-route-flash-danger',
  },
};
