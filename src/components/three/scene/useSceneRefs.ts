import { useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { type Device3DId, type Device3DSpec } from '../../../simulation/packetLifecycle3d';
import { type CustomTopologyState } from '../../../simulation/networkSandbox';
import { type GlobeSpaceId } from '../../../simulation/globeSpaces';
import { type ExpandableDeviceRig, type MatryoshkaPacketRig } from './sceneBuilders';
import { type GlobeBuildingRig, type RoomExternalPortalInfo } from './globeSpacesBuilder';
import { type ViewportGizmoHandle } from '../viewport/ViewportGizmo';
import { OVERVIEW_CAM, type DockTab } from '../workbenchConfig';
import { type IsoLayerCode } from '../../../simulation/lifecycle3d/inspection/isoLayerView';
import type { Lifecycle3DPlan } from '../../../simulation/packetLifecycle3d';
import type { IsoPacketSnapshot } from '../../../simulation/lifecycle3d/inspection/isoLayerView';
import type { Dispatch, SetStateAction } from 'react';

export interface SceneView {
  plan: Lifecycle3DPlan;
  allDevices: Record<string, Device3DSpec>;
  clampedStageIndex: number;
  isPlaying: boolean;
  speed: number;
  activeSpaceId: GlobeSpaceId | null;
  focusedDeviceId: Device3DId | null;
  isoSnapshot: IsoPacketSnapshot;
  topology: CustomTopologyState;
}

export interface SceneActions {
  setStageIndex: Dispatch<SetStateAction<number>>;
  setIsPlaying: Dispatch<SetStateAction<boolean>>;
  setDockTab: Dispatch<SetStateAction<DockTab>>;
  setInspectorOpen: Dispatch<SetStateAction<boolean>>;
  setSelectedIsoLayer: Dispatch<SetStateAction<IsoLayerCode | null>>;
  setWebglError: Dispatch<SetStateAction<string | null>>;
  setActiveSpaceId: Dispatch<SetStateAction<GlobeSpaceId | null>>;
  setFocusedDeviceId: Dispatch<SetStateAction<Device3DId | null>>;
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>;
}

export function useSceneRefs(view: SceneView) {
  const {
    plan,
    allDevices,
    clampedStageIndex,
    isPlaying,
    speed,
    activeSpaceId,
    focusedDeviceId,
    isoSnapshot,
  } = view;

  // Refs synced to animation loop
  const locationRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const gizmoRef = useRef<ViewportGizmoHandle | null>(null);

  // Level 1 (Macro Earth Globe) scene containers
  const globeRootRef = useRef<THREE.Group | null>(null);
  const buildingsGroupRef = useRef<THREE.Group | null>(null);
  const globeCablesGroupRef = useRef<THREE.Group | null>(null);
  const buildingRigsRef = useRef<Record<string, GlobeBuildingRig>>({});

  // Level 2 (Micro Interior Room / Corridor) scene containers
  const interiorRootRef = useRef<THREE.Group | null>(null);
  const interiorRoomHolderRef = useRef<THREE.Group | null>(null);
  const interiorDevicesGroupRef = useRef<THREE.Group | null>(null);
  const interiorCablesGroupRef = useRef<THREE.Group | null>(null);
  const interiorRoomDisposeRef = useRef<(() => void) | null>(null);
  const externalPortalsRef = useRef<Map<GlobeSpaceId, RoomExternalPortalInfo>>(new Map());
  const deviceRigsRef = useRef<Record<string, ExpandableDeviceRig>>({});
  const expandAmountRef = useRef<Record<string, number>>({});

  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);
  const maxAnisotropyRef = useRef<number>(4);
  const isSoftGlRef = useRef<boolean>(false);

  const planRef = useRef(plan);
  planRef.current = plan;
  const allDevicesRef = useRef(allDevices);
  allDevicesRef.current = allDevices;
  const stageIndexRef = useRef(clampedStageIndex);
  stageIndexRef.current = clampedStageIndex;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const activeSpaceRef = useRef<GlobeSpaceId | null>(activeSpaceId);
  activeSpaceRef.current = activeSpaceId;
  const focusedDeviceRef = useRef<Device3DId | null>(focusedDeviceId);
  focusedDeviceRef.current = focusedDeviceId;
  const hoveredDeviceRef = useRef<Device3DId | null>(null);
  const hoveredSpaceRef = useRef<GlobeSpaceId | null>(null);
  const intervenedRef = useRef(plan.intervened);
  intervenedRef.current = plan.intervened;
  const isoSnapshotRef = useRef(isoSnapshot);
  isoSnapshotRef.current = isoSnapshot;

  const cameraGoalPosRef = useRef<THREE.Vector3>(new THREE.Vector3(...OVERVIEW_CAM.pos));
  const cameraGoalTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(...OVERVIEW_CAM.target));
  const cameraGoalUpRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 1, 0));
  const cameraTransitioningRef = useRef<boolean>(false);
  const packetProgressRef = useRef<number>(0);
  const packetRigRef = useRef<MatryoshkaPacketRig | null>(null);
  const manualFromPosRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const manualGlideTRef = useRef<number>(1);

  return {
    locationRef,
    mountRef,
    sceneRef,
    cameraRef,
    controlsRef,
    gizmoRef,
    globeRootRef,
    buildingsGroupRef,
    globeCablesGroupRef,
    buildingRigsRef,
    interiorRootRef,
    interiorRoomHolderRef,
    interiorDevicesGroupRef,
    interiorCablesGroupRef,
    interiorRoomDisposeRef,
    externalPortalsRef,
    deviceRigsRef,
    expandAmountRef,
    shadowTexRef,
    maxAnisotropyRef,
    isSoftGlRef,
    planRef,
    allDevicesRef,
    stageIndexRef,
    isPlayingRef,
    speedRef,
    activeSpaceRef,
    focusedDeviceRef,
    hoveredDeviceRef,
    hoveredSpaceRef,
    intervenedRef,
    isoSnapshotRef,
    cameraGoalPosRef,
    cameraGoalTargetRef,
    cameraGoalUpRef,
    cameraTransitioningRef,
    packetProgressRef,
    packetRigRef,
    manualFromPosRef,
    manualGlideTRef,
  };
}

export type SceneRefs = ReturnType<typeof useSceneRefs>;
