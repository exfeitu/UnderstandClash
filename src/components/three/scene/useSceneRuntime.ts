import { useEffect } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLOBE_RADIUS, sampleGlobeArcPoint } from '../../../simulation/globeMath';
import {
  getDeviceSpaceId,
  getInteriorStageWorldPos,
  getSpaceGlobeWorldPos,
  GLOBE_SPACES,
} from '../../../simulation/globeSpaces';
import {
  buildMatryoshkaPacket,
  createContactShadowTexture,
  detectSoftwareWebGL,
  toneToHex,
} from './sceneBuilders';
import { buildEarthGlobeRig } from './earthGlobeBuilder';
import { OVERVIEW_CAM } from '../workbenchConfig';
import type { SceneRefs, SceneActions } from './useSceneRefs';
import type { ViewportNavigation } from '../viewport/useViewportNavigation';
import { disposeObject3D } from './disposeObject3D';
import { bindScenePointer } from '../viewport/bindScenePointer';

export function useSceneRuntime(
  refs: SceneRefs,
  actions: SceneActions,
  navigation: ViewportNavigation
) {
  const {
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
  } = refs;
  const { setStageIndex, setWebglError } = actions;
  const { enterSpace, flyIntoDevice } = navigation;

  // --- THREE.JS SCENE BOOTSTRAP ---
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftGl = detectSoftwareWebGL();
    isSoftGlRef.current = isSoftGl;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftGl,
        powerPreference: isSoftGl ? 'default' : 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('当前浏览器环境未启用 WebGL 3D 渲染，请切换到 2D 抓包台体验。');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftGl ? 1.5 : 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(container.clientHeight, 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D 渲染上下文已暂停，正在等待恢复或请切换 2D 抓包台。');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    maxAnisotropyRef.current = maxAnisotropy;

    // Bright Luminous Optical Lab Globe Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f6fc);
    scene.fog = new THREE.FogExp2(0xf2f6fc, 0.0012);
    sceneRef.current = scene;

    // Studio Reflection Environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, container.clientWidth) / Math.max(container.clientHeight, 1),
      0.1,
      240
    );
    camera.position.set(...OVERVIEW_CAM.pos);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.rotateSpeed = 0.85;
    controls.panSpeed = 1.05;
    controls.zoomSpeed = 1.08;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controls.target.set(...OVERVIEW_CAM.target);
    if (activeSpaceRef.current) {
      camera.position.copy(cameraGoalPosRef.current);
      controls.target.copy(cameraGoalTargetRef.current);
    }
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI - 0.12;
    controls.minDistance = 22;
    controls.maxDistance = 88;
    // Disabled on Macro Earth Globe so unconstrained 360° quaternion tumbling never clamps at poles;
    // re-enabled automatically when entering any Interior Room!
    controls.enabled = activeSpaceRef.current !== null;
    controlsRef.current = controls;
    camera.lookAt(controls.target);

    const onControlStart = () => {
      cameraTransitioningRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // Bright High-Key Studio Lighting Rig tuned for BOTH 3D Earth Globe & Interior Rooms
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xbae6fd, 1.45);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.68);
    keyLight.position.set(-28, 34, 24);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.left = -26;
      keyLight.shadow.camera.right = 26;
      keyLight.shadow.camera.top = 26;
      keyLight.shadow.camera.bottom = -26;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.82);
    rimLight.position.set(28, 18, -22);
    scene.add(rimLight);

    // LEVEL 1: Macro Earth Globe Root (Earth Sphere + 6 Architectural Buildings/Rooms + Inter-Building Arcs)
    const globeRoot = new THREE.Group();
    globeRootRef.current = globeRoot;
    scene.add(globeRoot);

    const globeRig = buildEarthGlobeRig(maxAnisotropy);
    globeRoot.add(globeRig.group);

    const buildingsGroup = new THREE.Group();
    buildingsGroupRef.current = buildingsGroup;
    globeRoot.add(buildingsGroup);

    const globeCablesGroup = new THREE.Group();
    globeCablesGroupRef.current = globeCablesGroup;
    globeRoot.add(globeCablesGroup);

    // LEVEL 2: Micro Interior Room / Corridor Root (Cutaway Room Architecture + Full-Scale Devices + Room Cables)
    const interiorRoot = new THREE.Group();
    interiorRoot.visible = false;
    interiorRootRef.current = interiorRoot;
    scene.add(interiorRoot);

    const interiorRoomHolder = new THREE.Group();
    interiorRoomHolderRef.current = interiorRoomHolder;
    interiorRoot.add(interiorRoomHolder);

    const interiorDevicesGroup = new THREE.Group();
    interiorDevicesGroupRef.current = interiorDevicesGroup;
    interiorRoot.add(interiorDevicesGroup);

    const interiorCablesGroup = new THREE.Group();
    interiorCablesGroupRef.current = interiorCablesGroup;
    interiorRoot.add(interiorCablesGroup);

    const shadowTex = createContactShadowTexture();
    shadowTexRef.current = shadowTex;

    // Build Hero Matryoshka 3D Packet
    const packetRig = buildMatryoshkaPacket();
    packetRig.group.scale.setScalar(0.54);
    packetRigRef.current = packetRig;
    scene.add(packetRig.group);

    const unbindPointer = bindScenePointer(container, renderer, camera, controls, refs, actions, navigation);

    let suspended = false;
    const syncRendererSize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      if (w < 10 || h < 10) return;
      if (suspended) {
        suspended = false;
        prevTime = performance.now();
        rafId = requestAnimationFrame(animate);
      }
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };

    const resizeObserver = new ResizeObserver(syncRendererSize);
    resizeObserver.observe(container);
    window.addEventListener('resize', syncRendererSize);

    // High-Precision `performance.now()` Animation Loop (paced with afterDraw on software WebGL)
    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let prevTime = performance.now();
    const marker = new THREE.Vector3();
    const tmpPos = new THREE.Vector3();
    const tmpNormal = new THREE.Vector3();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 75);
        }
      };
      timerId = window.setTimeout(poll, 6);
    };

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftGl) {
        afterDraw(() => {
          if (!disposed) animate(performance.now());
        });
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };

    const animate = (now: number) => {
      if (disposed) return;
      // ResizeObserver restarts this loop when the exploration pane is visible again.
      if (!container.clientWidth) {
        suspended = true;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const curPlan = planRef.current;
      const devMap = allDevicesRef.current;
      const curIdx = Math.min(stageIndexRef.current, Math.max(0, curPlan.stages.length - 1));
      const curStage = curPlan.stages[curIdx];
      const nextStage = curPlan.stages[Math.min(curIdx + 1, curPlan.stages.length - 1)];
      const curSpaceId = activeSpaceRef.current;
      // Fit the globe in the narrower dimension without changing room navigation.
      const fov = curSpaceId ? 38 : THREE.MathUtils.radToDeg(
        2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) / Math.min(1, camera.aspect))
      );
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      const packetSpaceId = curStage ? getDeviceSpaceId(curStage.deviceId) : 'tokyo-apartment';

      // Update Macro Globe Buildings highlight state
      if (curSpaceId === null) {
        for (const [spId, bRig] of Object.entries(buildingRigsRef.current)) {
          const hovered = hoveredSpaceRef.current === spId;
          bRig.updateVisualState(packetSpaceId === spId, hovered, camera.position.length() < 32);
        }
      } else {
        // Update Micro Interior Room Devices expand/highlight state
        for (const [id, rig] of Object.entries(deviceRigsRef.current)) {
          const targetExpand = focusedDeviceRef.current === id ? 1.0 : 0.0;
          const curr = expandAmountRef.current[id] ?? 0;
          const nextVal = THREE.MathUtils.lerp(curr, targetExpand, Math.min(1, dt * 6.5));
          expandAmountRef.current[id] =
            Math.abs(nextVal - targetExpand) < 0.003 ? targetExpand : nextVal;

          const isPacketHere = curStage?.deviceId === id;
          const suppressLabel = Boolean(focusedDeviceRef.current);
          rig.updateVisualState(
            expandAmountRef.current[id],
            isPacketHere ? curStage.activeLayer : null,
            isPacketHere,
            focusedDeviceRef.current === id,
            hoveredDeviceRef.current === id,
            isPacketHere ? curStage.activeSoftware : undefined,
            suppressLabel
          );
        }
      }

      // Advance autoplay ONLY when user explicitly starts Auto-Demo
      if (isPlayingRef.current && curPlan.stages.length > 1) {
        const isLast = curIdx >= curPlan.stages.length - 1;
        packetProgressRef.current += dt * (isLast ? 0.42 : 0.68) * speedRef.current;
        if (packetProgressRef.current >= 1) {
          packetProgressRef.current = 0;
          if (isLast) {
            setStageIndex(0);
          } else {
            setStageIndex((idx) => Math.min(idx + 1, curPlan.stages.length - 1));
          }
        }
      } else {
        packetProgressRef.current = 0;
      }

      // Update 3D Matryoshka Packet position for either Macro Globe OR Active Interior Room
      if (curStage && packetRigRef.current) {
        const pRig = packetRigRef.current;
        const snap = isoSnapshotRef.current;

        if (curSpaceId === null) {
          // LEVEL 1: Packet hovers over buildings & arcs across Earth Globe
          pRig.group.visible = true;
          pRig.group.scale.setScalar(0.54);
          pRig.calloutSprite.visible = false;

          const spA = getDeviceSpaceId(curStage.deviceId);
          const spB = getDeviceSpaceId(nextStage.deviceId);
          const posA = getSpaceGlobeWorldPos(spA, GLOBE_SPACES[spA].globePacketHeight);
          const posB = getSpaceGlobeWorldPos(spB, GLOBE_SPACES[spB].globePacketHeight);

          if (isPlayingRef.current) {
            const t =
              curIdx < curPlan.stages.length - 1
                ? THREE.MathUtils.smoothstep(packetProgressRef.current, 0.14, 0.92)
                : 0;
            if (spA !== spB && t > 0) {
              const dist = Math.hypot(posB[0] - posA[0], posB[1] - posA[1], posB[2] - posA[2]);
              const arcLift = Math.min(3.3, Math.max(1.1, dist * 0.22));
              const arcPt = sampleGlobeArcPoint(posA, posB, t, arcLift);
              tmpPos.set(arcPt[0], arcPt[1], arcPt[2]);
            } else {
              tmpPos.set(posA[0], posA[1], posA[2]);
            }
          } else if (manualGlideTRef.current < 1) {
            manualGlideTRef.current = Math.min(1, manualGlideTRef.current + dt * 2.5);
            const gt = THREE.MathUtils.smoothstep(manualGlideTRef.current, 0, 1);
            const fromTuple: [number, number, number] = [
              manualFromPosRef.current.x,
              manualFromPosRef.current.y,
              manualFromPosRef.current.z,
            ];
            const dist = Math.hypot(
              posA[0] - fromTuple[0],
              posA[1] - fromTuple[1],
              posA[2] - fromTuple[2]
            );
            if (dist > 2.2) {
              const arcPt = sampleGlobeArcPoint(fromTuple, posA, gt, Math.min(3.0, dist * 0.2));
              tmpPos.set(arcPt[0], arcPt[1], arcPt[2]);
            } else {
              tmpPos.set(
                fromTuple[0] + (posA[0] - fromTuple[0]) * gt,
                fromTuple[1] + (posA[1] - fromTuple[1]) * gt,
                fromTuple[2] + (posA[2] - fromTuple[2]) * gt
              );
            }
          } else {
            tmpPos.set(posA[0], posA[1], posA[2]);
          }

          tmpNormal.copy(tmpPos).normalize();
          const bob = 0.2 + Math.sin(now * 0.0036) * 0.06;
          pRig.group.position.copy(tmpPos).addScaledVector(tmpNormal, bob);
        } else {
          // LEVEL 2: Inside an architectural room/corridor
          const isPacketInThisRoom = packetSpaceId === curSpaceId;
          pRig.group.visible = isPacketInThisRoom;
          // Keep expanded device interior clean (active layer & bytes live in the bottom dock & inspector)
          pRig.calloutSprite.visible = false;
          if (isPacketInThisRoom) {
            pRig.group.scale.setScalar(1.02);
            const expA = expandAmountRef.current[curStage.deviceId] ?? 0;
            const posA = getInteriorStageWorldPos(curStage, expA, devMap);
            const nextSp = getDeviceSpaceId(nextStage.deviceId);
            const posB =
              nextSp === curSpaceId
                ? getInteriorStageWorldPos(
                    nextStage,
                    expandAmountRef.current[nextStage.deviceId] ?? 0,
                    devMap
                  )
                : externalPortalsRef.current.get(nextSp)?.pos ?? posA;

            if (isPlayingRef.current) {
              const t =
                curIdx < curPlan.stages.length - 1
                  ? THREE.MathUtils.smoothstep(packetProgressRef.current, 0.14, 0.92)
                  : 0;
              const arch = curStage.deviceId !== nextStage.deviceId ? 0.65 * 4 * t * (1 - t) : 0;
              tmpPos.set(
                posA[0] + (posB[0] - posA[0]) * t,
                posA[1] + (posB[1] - posA[1]) * t + arch,
                posA[2] + (posB[2] - posA[2]) * t
              );
            } else if (manualGlideTRef.current < 1) {
              manualGlideTRef.current = Math.min(1, manualGlideTRef.current + dt * 2.8);
              const gt = THREE.MathUtils.smoothstep(manualGlideTRef.current, 0, 1);
              const arch = 0.45 * 4 * gt * (1 - gt);
              tmpPos.set(
                manualFromPosRef.current.x + (posA[0] - manualFromPosRef.current.x) * gt,
                manualFromPosRef.current.y + (posA[1] - manualFromPosRef.current.y) * gt + arch,
                manualFromPosRef.current.z + (posA[2] - manualFromPosRef.current.z) * gt
              );
            } else {
              tmpPos.set(posA[0], posA[1], posA[2]);
            }

            const bob = 0.14 + Math.sin(now * 0.0036) * 0.045;
            pRig.group.position.set(tmpPos.x, tmpPos.y + bob, tmpPos.z);
          }
        }

        if (pRig.group.visible) {
          const l1Layer = snap.layers[6];
          pRig.coreL7.visible = curStage.shells.l7;
          pRig.shellL4.visible = curStage.shells.l4;
          pRig.shellL3.visible = curStage.shells.l3;
          pRig.shellL2.visible = curStage.shells.l2;
          pRig.shellL1.visible = Boolean(l1Layer?.present);
          pRig.interceptRing.visible =
            !isPlayingRef.current || intervenedRef.current || Boolean(curStage.dropped);

          // Active ISO layer subtle 3D breathing pulse so users immediately see which shell is being processed
          const pulse = 1 + 0.08 * Math.sin(now * 0.0075);
          pRig.coreL7.scale.setScalar(curStage.activeLayer === 'L7' ? pulse * 1.12 : 1);
          pRig.shellL4.scale.setScalar(curStage.activeLayer === 'L4' ? pulse * 1.08 : 1);
          pRig.shellL3.scale.setScalar(curStage.activeLayer === 'L3' ? pulse * 1.07 : 1);
          pRig.shellL2.scale.setScalar(curStage.activeLayer === 'L2' ? pulse * 1.06 : 1);
          pRig.shellL1.scale.setScalar(curStage.activeLayer === 'L1' ? pulse * 1.07 : 1);

          const toneHex = toneToHex(curStage.tone);
          pRig.shellL3Mat.color.setHex(curStage.dropped ? 0xe11d48 : 0x0284c7);
          pRig.shellL3Mat.emissive.setHex(curStage.dropped ? 0xe11d48 : 0x0066ff);
          pRig.coreL7.rotation.y += dt * 1.1;
          pRig.shellL4.rotation.y -= dt * 0.7;
          pRig.shellL2.rotation.y += dt * 0.35;
          pRig.shellL1.rotation.y -= dt * 1.25;
          pRig.interceptRing.rotation.z += dt * 0.9;

          if (pRig.calloutSprite.visible) {
            const hexStr = `#${toneHex.toString(16).padStart(6, '0')}`;
            const topDiff = snap.diffsFromPrev[0];
            const subDetail = topDiff
              ? `${snap.totalWireBytes}B · ${topDiff.layer} ${topDiff.fieldLabel}: ${topDiff.before}→${topDiff.after}`
              : `${snap.totalWireBytes}B (${snap.totalWireBits}b) · ${snap.flowDirectionLabel}`;
            const badges = snap.wireSegments
              .filter((seg) => seg.id !== 'FCS')
              .map((seg) => ({
                shortLabel: seg.shortLabel,
                state: (seg.isDropped
                  ? 'dropped'
                  : seg.isActive
                    ? 'active'
                    : seg.isChanged
                      ? 'changed'
                      : seg.isTunSkip
                        ? 'tunSkip'
                        : !seg.present
                          ? 'absent'
                          : seg.isSealed
                            ? 'sealed'
                            : 'present') as
                  | 'active'
                  | 'changed'
                  | 'present'
                  | 'sealed'
                  | 'absent'
                  | 'dropped'
                  | 'tunSkip',
                accentHex: seg.accentHex,
              }));
            pRig.updateCallout(snap.activePduHeadline, subDetail, badges, hexStr);
          }
        }
      }

      if (cameraTransitioningRef.current) {
        const lerpAlpha = Math.min(1, dt * 5.2);
        camera.position.lerp(cameraGoalPosRef.current, lerpAlpha);
        controls.target.lerp(cameraGoalTargetRef.current, lerpAlpha);
        camera.up.lerp(cameraGoalUpRef.current, lerpAlpha);
        if (camera.up.lengthSq() < 1e-4) {
          camera.up.set(0, 1, 0);
        } else {
          camera.up.normalize();
        }
        if (
          camera.position.distanceTo(cameraGoalPosRef.current) < 0.08 &&
          controls.target.distanceTo(cameraGoalTargetRef.current) < 0.08 &&
          camera.up.distanceTo(cameraGoalUpRef.current) < 0.02
        ) {
          camera.up.copy(cameraGoalUpRef.current);
          cameraTransitioningRef.current = false;
        }
      }

      if (curSpaceId !== null) {
        controls.update();
      } else {
        camera.lookAt(controls.target);
      }
      gizmoRef.current?.syncCameraQuaternion(
        camera.quaternion.x,
        camera.quaternion.y,
        camera.quaternion.z,
        camera.quaternion.w
      );
      renderer.render(scene, camera);

      // Anchor the readable label to the current site, even while the packet is in flight.
      const label = locationRef.current;
      if (label && !curSpaceId) {
        marker.set(...getSpaceGlobeWorldPos(packetSpaceId, GLOBE_SPACES[packetSpaceId].globePacketHeight));
        const facing = marker.dot(camera.position) > GLOBE_RADIUS ** 2;
        marker.project(camera);
        label.hidden = !facing || Math.abs(marker.x) > 1 || Math.abs(marker.y) > 1 || Math.abs(marker.z) > 1;
        if (!label.hidden) {
          label.style.left = (marker.x + 1) * 50 + '%';
          label.style.top = (1 - marker.y) * 50 + '%';
          label.style.setProperty('--offset', marker.x > 0.35 ? '-100%' : marker.x < -0.35 ? '0%' : '-50%');
        }
      }
      scheduleNext();
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', syncRendererSize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      unbindPointer();
      if (interiorRoomDisposeRef.current) {
        interiorRoomDisposeRef.current();
        interiorRoomDisposeRef.current = null;
      }
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      globeRig.dispose();
      shadowTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [enterSpace, flyIntoDevice]);
}
