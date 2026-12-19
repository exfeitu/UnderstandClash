import { useCallback } from 'react';
import { type Device3DId } from '../../../simulation/packetLifecycle3d';
import {
  getDeviceSpaceId,
  getInteriorDeviceFocusCamera,
  GLOBE_SPACES,
  type GlobeSpaceId,
} from '../../../simulation/globeSpaces';
import {
  computeAxisSnapCameraPos,
  computeFreeTumbleOrbit,
  computeOrbitDeltaPos,
  computeScreenSpacePanDelta,
} from '../../../simulation/viewportGizmoMath';
import { OVERVIEW_CAM } from '../workbenchConfig';
import type { SceneRefs, SceneActions } from '../scene/useSceneRefs';

export function useViewportNavigation(refs: SceneRefs, actions: SceneActions) {
  const {
    mountRef,
    cameraRef,
    controlsRef,
    allDevicesRef,
    activeSpaceRef,
    focusedDeviceRef,
    hoveredDeviceRef,
    hoveredSpaceRef,
    cameraGoalPosRef,
    cameraGoalTargetRef,
    cameraGoalUpRef,
    cameraTransitioningRef,
    packetProgressRef,
    packetRigRef,
    manualFromPosRef,
    manualGlideTRef,
  } = refs;
  const {
    setStageIndex,
    setIsPlaying,
    setDockTab,
    setSelectedIsoLayer,
    setActiveSpaceId,
    setFocusedDeviceId,
    setSelectedFieldId,
  } = actions;

  const stepToStage = useCallback((nextIdx: number) => {
    setIsPlaying(false);
    packetProgressRef.current = 0;
    if (packetRigRef.current && packetRigRef.current.group.visible) {
      manualFromPosRef.current.copy(packetRigRef.current.group.position);
      manualGlideTRef.current = 0;
    } else {
      manualGlideTRef.current = 1;
    }
    setSelectedIsoLayer(null);
    setSelectedFieldId(null);
    setStageIndex(nextIdx);
  }, []);

  // --- Two-Level Camera & Space Navigation Helpers ---
  const flyToOverview = useCallback(() => {
    const wasInRoom = activeSpaceRef.current !== null;
    setActiveSpaceId(null);
    setFocusedDeviceId(null);
    setDockTab((prev) => (prev === 'device' ? 'overview' : prev));
    hoveredDeviceRef.current = null;
    manualGlideTRef.current = 1;
    if (wasInRoom && cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(
        OVERVIEW_CAM.pos[0] * 1.12,
        OVERVIEW_CAM.pos[1] * 1.12,
        OVERVIEW_CAM.pos[2] * 1.12
      );
      controlsRef.current.target.set(...OVERVIEW_CAM.target);
    }
    cameraGoalPosRef.current.set(...OVERVIEW_CAM.pos);
    cameraGoalTargetRef.current.set(...OVERVIEW_CAM.target);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  const enterSpace = useCallback((spaceId: GlobeSpaceId) => {
    const space = GLOBE_SPACES[spaceId];
    if (!space) return;
    const switchedContext = activeSpaceRef.current !== spaceId;
    setActiveSpaceId(spaceId);
    setFocusedDeviceId(null);
    setDockTab((prev) => (prev === 'device' ? 'overview' : prev));
    hoveredSpaceRef.current = null;
    manualGlideTRef.current = 1;

    if (switchedContext && cameraRef.current && controlsRef.current) {
      cameraRef.current.up.set(0, 1, 0);
      cameraRef.current.position.set(
        space.interiorCamPos[0] * 1.16,
        space.interiorCamPos[1] * 1.16,
        space.interiorCamPos[2] * 1.16
      );
      controlsRef.current.target.set(...space.interiorCamTarget);
    }
    cameraGoalPosRef.current.set(...space.interiorCamPos);
    cameraGoalTargetRef.current.set(...space.interiorCamTarget);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  const unfocusDevice = useCallback(() => {
    const spId = activeSpaceRef.current;
    setFocusedDeviceId(null);
    if (spId) {
      const space = GLOBE_SPACES[spId];
      cameraGoalPosRef.current.set(...space.interiorCamPos);
      cameraGoalTargetRef.current.set(...space.interiorCamTarget);
      cameraGoalUpRef.current.set(0, 1, 0);
      cameraTransitioningRef.current = true;
    } else {
      flyToOverview();
    }
  }, [flyToOverview]);

  const flyIntoDevice = useCallback((devId: Device3DId) => {
    const spec = allDevicesRef.current[devId];
    if (!spec) return;
    const targetSpaceId = getDeviceSpaceId(devId);
    const switchingSpace = activeSpaceRef.current !== targetSpaceId;

    setActiveSpaceId(targetSpaceId);
    setFocusedDeviceId(devId);
    hoveredSpaceRef.current = null;
    manualGlideTRef.current = 1;

    const focus = getInteriorDeviceFocusCamera(spec, allDevicesRef.current);
    if (switchingSpace && cameraRef.current && controlsRef.current) {
      const space = GLOBE_SPACES[targetSpaceId];
      cameraRef.current.up.set(0, 1, 0);
      cameraRef.current.position.set(...space.interiorCamPos);
      controlsRef.current.target.set(...space.interiorCamTarget);
    }
    cameraGoalPosRef.current.set(...focus.pos);
    cameraGoalTargetRef.current.set(...focus.target);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  // Blender-style Viewport Gizmo Handlers (XYZ axis snap, 360° free tumble on globe, hold-to-pan, hold-to-zoom, reset)
  const handleGizmoSnapAxis = useCallback((axisDir: [number, number, number]) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const nextPos = computeAxisSnapCameraPos(
      [ctrl.target.x, ctrl.target.y, ctrl.target.z],
      [cam.position.x, cam.position.y, cam.position.z],
      axisDir
    );
    cameraGoalPosRef.current.set(nextPos[0], nextPos[1], nextPos[2]);
    cameraGoalTargetRef.current.copy(ctrl.target);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  const handleGizmoOrbitDrag = useCallback((dx: number, dy: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cameraTransitioningRef.current = false;
    if (activeSpaceRef.current === null) {
      // Unconstrained 360° quaternion free tumble on Earth Globe (can spin past South/North pole forever!)
      const next = computeFreeTumbleOrbit(
        [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        [cam.position.x, cam.position.y, cam.position.z],
        [cam.up.x, cam.up.y, cam.up.z],
        dx,
        dy,
        0.01
      );
      cam.position.set(next.pos[0], next.pos[1], next.pos[2]);
      cam.up.set(next.up[0], next.up[1], next.up[2]);
      cam.lookAt(ctrl.target);
    } else {
      const nextPos = computeOrbitDeltaPos(
        [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        [cam.position.x, cam.position.y, cam.position.z],
        dx,
        dy,
        ctrl.minPolarAngle,
        ctrl.maxPolarAngle
      );
      cam.position.set(nextPos[0], nextPos[1], nextPos[2]);
      ctrl.update();
    }
  }, []);

  const handleGizmoPanDrag = useCallback((dx: number, dy: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const container = mountRef.current;
    if (!cam || !ctrl || !container) return;
    cameraTransitioningRef.current = false;
    cam.updateMatrixWorld();
    const m = cam.matrixWorld.elements;
    const right: [number, number, number] = [m[0], m[1], m[2]];
    const up: [number, number, number] = [m[4], m[5], m[6]];
    const dist = cam.position.distanceTo(ctrl.target);
    const delta = computeScreenSpacePanDelta(
      dx,
      dy,
      right,
      up,
      dist,
      cam.fov,
      Math.max(container.clientHeight, 1)
    );
    cam.position.x += delta[0];
    cam.position.y += delta[1];
    cam.position.z += delta[2];
    ctrl.target.x += delta[0];
    ctrl.target.y += delta[1];
    ctrl.target.z += delta[2];
    if (activeSpaceRef.current !== null) {
      ctrl.update();
    } else {
      cam.lookAt(ctrl.target);
    }
  }, []);

  const handleGizmoZoomDrag = useCallback((dy: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cameraTransitioningRef.current = false;
    const ox = cam.position.x - ctrl.target.x;
    const oy = cam.position.y - ctrl.target.y;
    const oz = cam.position.z - ctrl.target.z;
    const curDist = Math.max(1e-3, Math.hypot(ox, oy, oz));
    const scale = Math.exp(dy * 0.0085);
    const nextDist = Math.min(ctrl.maxDistance, Math.max(ctrl.minDistance, curDist * scale));
    const ratio = nextDist / curDist;
    cam.position.set(
      ctrl.target.x + ox * ratio,
      ctrl.target.y + oy * ratio,
      ctrl.target.z + oz * ratio
    );
    if (activeSpaceRef.current !== null) {
      ctrl.update();
    } else {
      cam.lookAt(ctrl.target);
    }
  }, []);

  const handleGizmoResetView = useCallback(() => {
    const spId = activeSpaceRef.current;
    const devId = focusedDeviceRef.current;
    cameraGoalUpRef.current.set(0, 1, 0);
    if (devId && allDevicesRef.current[devId]) {
      const focus = getInteriorDeviceFocusCamera(allDevicesRef.current[devId], allDevicesRef.current);
      cameraGoalPosRef.current.set(...focus.pos);
      cameraGoalTargetRef.current.set(...focus.target);
      cameraTransitioningRef.current = true;
    } else if (spId) {
      const space = GLOBE_SPACES[spId];
      cameraGoalPosRef.current.set(...space.interiorCamPos);
      cameraGoalTargetRef.current.set(...space.interiorCamTarget);
      cameraTransitioningRef.current = true;
    } else {
      cameraGoalPosRef.current.set(...OVERVIEW_CAM.pos);
      cameraGoalTargetRef.current.set(...OVERVIEW_CAM.target);
      cameraTransitioningRef.current = true;
    }
  }, []);

  return {
    stepToStage,
    flyToOverview,
    enterSpace,
    unfocusDevice,
    flyIntoDevice,
    handleGizmoSnapAxis,
    handleGizmoOrbitDrag,
    handleGizmoPanDrag,
    handleGizmoZoomDrag,
    handleGizmoResetView,
  };
}

export type ViewportNavigation = ReturnType<typeof useViewportNavigation>;
