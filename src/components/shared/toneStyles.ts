import type { TrafficTone } from '../../simulation/types';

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
    stroke: '#0284C7',
    glow: 'rgba(2, 132, 199, 0.25)',
    text: 'text-sky-700',
    border: 'border-sky-400',
    surface: 'bg-sky-50',
    label: '外网安全流量',
    flashClass: 'animate-route-flash',
  },
  lan: {
    stroke: '#059669',
    glow: 'rgba(5, 150, 105, 0.25)',
    text: 'text-emerald-700',
    border: 'border-emerald-400',
    surface: 'bg-emerald-50',
    label: '纯净内网 / 直连',
    flashClass: 'animate-route-flash-emerald',
  },
  proxy: {
    stroke: '#7C3AED',
    glow: 'rgba(124, 58, 237, 0.25)',
    text: 'text-violet-700',
    border: 'border-violet-400',
    surface: 'bg-violet-50',
    label: 'Clash 加密隧道',
    flashClass: 'animate-route-flash-violet',
  },
  danger: {
    stroke: '#E11D48',
    glow: 'rgba(225, 29, 72, 0.28)',
    text: 'text-rose-700',
    border: 'border-rose-400',
    surface: 'bg-rose-50',
    label: '泄漏 / 阻断警告',
    flashClass: 'animate-route-flash-danger',
  },
  warn: {
    stroke: '#D97706',
    glow: 'rgba(217, 119, 6, 0.25)',
    text: 'text-amber-700',
    border: 'border-amber-400',
    surface: 'bg-amber-50',
    label: '注意 / 隐患提示',
    flashClass: 'animate-route-flash-danger',
  },
};
