import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { type Device3DId } from '../../../simulation/packetLifecycle3d';
import { type GlobeSpaceId } from '../../../simulation/globeSpaces';
import { computeFreeTumbleOrbit, computeScreenSpacePanDelta } from '../../../simulation/viewportGizmoMath';
import type { SceneRefs, SceneActions } from '../scene/useSceneRefs';
import type { ViewportNavigation } from './useViewportNavigation';

export function bindScenePointer(
  container: HTMLDivElement,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  refs: SceneRefs,
  actions: SceneActions,
  navigation: ViewportNavigation
) {
  const {
    buildingRigsRef,
    deviceRigsRef,
    activeSpaceRef,
    hoveredDeviceRef,
    hoveredSpaceRef,
    cameraTransitioningRef,
    packetRigRef,
  } = refs;
  const { setIsPlaying, setDockTab, setInspectorOpen, setSelectedIsoLayer } = actions;
  const { enterSpace, flyIntoDevice } = navigation;

  // Layer-1 Raycasting: Macro Globe clicks Buildings/Rooms -> enters Interior; Interior clicks Devices -> opens hardware
  const raycaster = new THREE.Raycaster();
  raycaster.layers.set(1);
  const pointer = new THREE.Vector2();
  let pointerDownX = 0;
  let pointerDownY = 0;

  const getHitProxyList = (): THREE.Object3D[] => {
    const list: THREE.Object3D[] =
      activeSpaceRef.current === null
        ? Object.values(buildingRigsRef.current).map((r) => r.hitProxy)
        : Object.values(deviceRigsRef.current).map((r) => r.hitProxy);
    if (packetRigRef.current && packetRigRef.current.group.visible) {
      list.push(packetRigRef.current.hitProxy);
    }
    return list;
  };

  let isPointerDragging = false;
  let globeDragMode: 'none' | 'pan' | 'tumble' = 'none';
  let lastGlobeX = 0;
  let lastGlobeY = 0;
  let activeGlobePointerId: number | null = null;

  const onPointerMove = (e: PointerEvent) => {
    // Unconstrained 360° Earth Globe dragging (Left = Pan, Middle/Right = Infinite Free-Tumble Orbit)
    if (activeSpaceRef.current === null && globeDragMode !== 'none') {
      if (activeGlobePointerId !== null && e.pointerId !== activeGlobePointerId) return;
      const dx = e.clientX - lastGlobeX;
      const dy = e.clientY - lastGlobeY;
      lastGlobeX = e.clientX;
      lastGlobeY = e.clientY;
      if (dx === 0 && dy === 0) return;

      if (globeDragMode === 'tumble') {
        const next = computeFreeTumbleOrbit(
          [controls.target.x, controls.target.y, controls.target.z],
          [camera.position.x, camera.position.y, camera.position.z],
          [camera.up.x, camera.up.y, camera.up.z],
          dx,
          dy,
          0.0075
        );
        camera.position.set(next.pos[0], next.pos[1], next.pos[2]);
        camera.up.set(next.up[0], next.up[1], next.up[2]);
        camera.lookAt(controls.target);
      } else if (globeDragMode === 'pan') {
        camera.updateMatrixWorld();
        const m = camera.matrixWorld.elements;
        const right: [number, number, number] = [m[0], m[1], m[2]];
        const up: [number, number, number] = [m[4], m[5], m[6]];
        const dist = camera.position.distanceTo(controls.target);
        const delta = computeScreenSpacePanDelta(
          dx,
          dy,
          right,
          up,
          dist,
          camera.fov,
          Math.max(container.clientHeight, 1)
        );
        camera.position.x += delta[0];
        camera.position.y += delta[1];
        camera.position.z += delta[2];
        controls.target.x += delta[0];
        controls.target.y += delta[1];
        controls.target.z += delta[2];
        camera.lookAt(controls.target);
      }
      return;
    }

    if (isPointerDragging) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getHitProxyList(), false);
    const first = hits[0]?.object;
    if (first?.userData?.spaceId) {
      hoveredSpaceRef.current = first.userData.spaceId as GlobeSpaceId;
      hoveredDeviceRef.current = null;
      renderer.domElement.style.cursor = 'pointer';
    } else if (first?.userData?.deviceId) {
      hoveredDeviceRef.current = first.userData.deviceId as Device3DId;
      hoveredSpaceRef.current = null;
      renderer.domElement.style.cursor = 'pointer';
    } else if (first?.userData?.isPacket) {
      hoveredDeviceRef.current = null;
      hoveredSpaceRef.current = null;
      renderer.domElement.style.cursor = 'pointer';
    } else {
      hoveredDeviceRef.current = null;
      hoveredSpaceRef.current = null;
      renderer.domElement.style.cursor = 'grab';
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    lastGlobeX = e.clientX;
    lastGlobeY = e.clientY;
    isPointerDragging = true;
    cameraTransitioningRef.current = false;
    if (e.button === 1) {
      e.preventDefault();
    }
    if (activeSpaceRef.current === null) {
      if (e.button === 1 || e.button === 2) {
        globeDragMode = 'tumble';
      } else if (e.button === 0) {
        globeDragMode = e.pointerType === 'touch' ? 'tumble' : 'pan';
      }
      activeGlobePointerId = e.pointerId;
      try {
        renderer.domElement.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore
      }
    }
    renderer.domElement.style.cursor = 'grabbing';
  };

  const onWheel = (e: WheelEvent) => {
    if (activeSpaceRef.current !== null) return;
    e.preventDefault();
    cameraTransitioningRef.current = false;
    const ox = camera.position.x - controls.target.x;
    const oy = camera.position.y - controls.target.y;
    const oz = camera.position.z - controls.target.z;
    const curDist = Math.max(1e-3, Math.hypot(ox, oy, oz));
    const scale = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0014);
    const nextDist = Math.min(controls.maxDistance, Math.max(controls.minDistance, curDist * scale));
    const ratio = nextDist / curDist;
    camera.position.set(
      controls.target.x + ox * ratio,
      controls.target.y + oy * ratio,
      controls.target.z + oz * ratio
    );
    camera.lookAt(controls.target);
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const onMouseDown = (e: MouseEvent) => {
    // Prevent browser native middle-click auto-scroll cursor so middle-drag rotates smoothly
    if (e.button === 1) {
      e.preventDefault();
    }
  };

  const onAuxClick = (e: MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault();
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    isPointerDragging = false;
    globeDragMode = 'none';
    if (activeGlobePointerId !== null) {
      try {
        if (renderer.domElement.hasPointerCapture?.(activeGlobePointerId)) {
          renderer.domElement.releasePointerCapture(activeGlobePointerId);
        }
      } catch {
        // Ignore
      }
      activeGlobePointerId = null;
    }
    renderer.domElement.style.cursor = 'grab';
    // Only primary left-click opens buildings/devices; middle/right drag never triggers selection
    if (e.button !== 0) return;
    if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getHitProxyList(), false);
    const first = hits[0]?.object;
    if (first?.userData?.isPacket) {
      setIsPlaying(false);
      setInspectorOpen(true);
      setSelectedIsoLayer(null);
      setDockTab('iso');
    } else if (first?.userData?.spaceId) {
      enterSpace(first.userData.spaceId as GlobeSpaceId);
    } else if (first?.userData?.deviceId) {
      const devId = first.userData.deviceId as Device3DId;
      flyIntoDevice(devId);
      setInspectorOpen(true);
      setDockTab('device');
    }
  };

  const onPointerCancel = () => {
    isPointerDragging = false;
    globeDragMode = 'none';
    activeGlobePointerId = null;
    renderer.domElement.style.cursor = 'grab';
  };

  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerCancel);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  renderer.domElement.addEventListener('contextmenu', onContextMenu);
  renderer.domElement.addEventListener('mousedown', onMouseDown);
  renderer.domElement.addEventListener('auxclick', onAuxClick);

  return () => {
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
    renderer.domElement.removeEventListener('wheel', onWheel);
    renderer.domElement.removeEventListener('contextmenu', onContextMenu);
    renderer.domElement.removeEventListener('mousedown', onMouseDown);
    renderer.domElement.removeEventListener('auxclick', onAuxClick);
  };
}
