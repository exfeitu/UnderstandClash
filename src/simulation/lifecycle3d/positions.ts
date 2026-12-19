import { deviceLocalToGlobeWorld, getDeviceGeoCoord } from '../globeMath';
import type {
  BuiltinDevice3DId,
  Device3DId,
  Device3DSpec,
  Layer3DId,
  LifecycleStage3D,
} from './types';
import { DEVICES_3D, PC_SOFTWARE_MODULES } from './devices';

/**
 * Returns the device-local vertical Y height (in unscaled chassis units) of a specific protocol
 * layer inside a device, used by 3D device rigs when expanding internal OSI decks & PC motherboard.
 */
export function getDeviceLayerLocalY(
  deviceId: Device3DId,
  layer: Layer3DId,
  deviceExpandAmount: number,
  deviceMap?: Record<string, Device3DSpec>
): number {
  const dev = deviceMap?.[deviceId] ?? DEVICES_3D[deviceId as BuiltinDevice3DId];
  if (!dev) return 0.5;
  const idx = dev.supportedLayers.findIndex((l) => l.layer === layer);
  const safeIdx = idx >= 0 ? idx : dev.supportedLayers.length - 1;
  const count = dev.supportedLayers.length;

  const closedStep = Math.max(0.28, (dev.closedHeight - 0.32) / Math.max(count, 1));
  const expandedStep = 1.08;
  const step = closedStep + (expandedStep - closedStep) * deviceExpandAmount;
  return 0.28 + safeIdx * step;
}

/**
 * Returns the exact 3D world position on the Earth Globe surface of a specific protocol
 * layer inside a device, accounting for whether that specific device is currently expanded!
 */
export function getDeviceLayerWorldPos(
  deviceId: Device3DId,
  layer: Layer3DId,
  deviceExpandAmount: number,
  deviceMap?: Record<string, Device3DSpec>
): [number, number, number] {
  const dev = deviceMap?.[deviceId] ?? DEVICES_3D[deviceId as BuiltinDevice3DId];
  if (!dev) return [0, 0.5, 0];
  const baseY = getDeviceLayerLocalY(deviceId, layer, deviceExpandAmount, deviceMap);
  const geo = getDeviceGeoCoord(deviceId, dev);
  return deviceLocalToGlobeWorld(geo.lat, geo.lon, 0, baseY, 0);
}

export function getDevicePortWorldPos(
  deviceId: Device3DId,
  deviceMap?: Record<string, Device3DSpec>
): [number, number, number] {
  const dev = deviceMap?.[deviceId] ?? DEVICES_3D[deviceId as BuiltinDevice3DId];
  if (!dev) return [0, 0.42, 0];
  const geo = getDeviceGeoCoord(deviceId, dev);
  return deviceLocalToGlobeWorld(geo.lat, geo.lon, 0, 0.42, 0);
}

/**
 * Returns the exact 3D globe world position for a stage — snapping directly onto the specific
 * running software module (Antigravity / Chrome / Clash / Clash TUN) when any PC host is expanded,
 * or sitting cleanly right above the closed chassis roof when collapsed!
 */
export function getStageWorldPos(
  stage: Pick<LifecycleStage3D, 'deviceId' | 'activeLayer' | 'activeSoftware'>,
  deviceExpandAmount: number,
  deviceMap?: Record<string, Device3DSpec>
): [number, number, number] {
  const dev = deviceMap?.[stage.deviceId] ?? DEVICES_3D[stage.deviceId as BuiltinDevice3DId];
  if (!dev) return [0, 0.5, 0];
  const geo = getDeviceGeoCoord(stage.deviceId, dev);

  const idx = dev.supportedLayers.findIndex((l) => l.layer === stage.activeLayer);
  const safeIdx = idx >= 0 ? idx : dev.supportedLayers.length - 1;
  const count = dev.supportedLayers.length;
  const closedStep = Math.max(0.28, (dev.closedHeight - 0.32) / Math.max(count, 1));
  const expandedStep = 1.08;
  const step = closedStep + (expandedStep - closedStep) * deviceExpandAmount;

  let localX = 0;
  let localY = deviceExpandAmount < 0.15 ? dev.closedHeight + 0.62 : 0.28 + safeIdx * step;
  let localZ = 0;

  if (dev.category === 'host' && stage.activeSoftware && deviceExpandAmount > 0.15) {
    const mod = PC_SOFTWARE_MODULES[stage.activeSoftware];
    if (mod && mod.layer === stage.activeLayer) {
      localX = mod.localX * deviceExpandAmount;
      localY += 0.22 * deviceExpandAmount;
      localZ = mod.localZ * deviceExpandAmount;
    }
  }
  return deviceLocalToGlobeWorld(geo.lat, geo.lon, localX, localY, localZ);
}
