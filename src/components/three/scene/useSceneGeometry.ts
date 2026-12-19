import { useEffect } from 'react';
import * as THREE from 'three';
import { sampleGlobeArcPoint } from '../../../simulation/globeMath';
import {
  getDeviceInteriorPos,
  getDeviceSpaceId,
  getDevicesInSpace,
  getInteriorStageWorldPos,
  getInterSpaceLinks,
  getSpaceGlobeWorldPos,
  GLOBE_SPACE_LIST,
  GLOBE_SPACES,
  type GlobeSpaceId,
} from '../../../simulation/globeSpaces';
import { buildExpandableDeviceRig, toneToHex } from './sceneBuilders';
import { buildGlobeBuildingRig, buildInteriorRoomRig } from './globeSpacesBuilder';
import { MEDIUM_COLORS } from '../workbenchConfig';
import type { SceneRefs, SceneView } from './useSceneRefs';
import { disposeObject3D } from './disposeObject3D';

export function useSceneGeometry(refs: SceneRefs, view: SceneView) {
  const {
    cameraRef,
    controlsRef,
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
    focusedDeviceRef,
  } = refs;
  const {
    plan,
    allDevices,
    clampedStageIndex,
    activeSpaceId,
    focusedDeviceId,
    topology,
  } = view;

  // --- RECONCILE LEVEL 1: ARCHITECTURAL BUILDINGS / ROOMS ON EARTH GLOBE ---
  useEffect(() => {
    const buildingsGroup = buildingsGroupRef.current;
    if (!buildingsGroup) return;

    while (buildingsGroup.children.length > 0) {
      const child = buildingsGroup.children[0];
      buildingsGroup.remove(child);
      disposeObject3D(child);
    }
    buildingRigsRef.current = {};

    for (const space of GLOBE_SPACE_LIST) {
      const count = getDevicesInSpace(space.id, allDevices).length;
      const bRig = buildGlobeBuildingRig(space, count, isSoftGlRef.current);
      buildingRigsRef.current[space.id] = bRig;
      buildingsGroup.add(bRig.group);
    }
  }, [allDevices]);

  // --- RECONCILE LEVEL 1: GREAT-CIRCLE INTER-BUILDING CABLES ON EARTH GLOBE ---
  useEffect(() => {
    const globeCablesGroup = globeCablesGroupRef.current;
    if (!globeCablesGroup) return;

    while (globeCablesGroup.children.length > 0) {
      const child = globeCablesGroup.children[0];
      globeCablesGroup.remove(child);
      disposeObject3D(child);
    }

    const spaceLinks = getInterSpaceLinks(topology.cables, plan.activeLinks);
    for (const link of spaceLinks) {
      const pA = getSpaceGlobeWorldPos(link.fromSpace, 0.24);
      const pB = getSpaceGlobeWorldPos(link.toSpace, 0.24);
      const arcLift = link.medium === 'submarine' ? 2.45 : 0.72;
      const samples = link.medium === 'submarine' ? 36 : 22;

      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= samples; i++) {
        const pt = sampleGlobeArcPoint(pA, pB, i / samples, arcLift);
        pts.push(new THREE.Vector3(pt[0], pt[1], pt[2]));
      }
      const curve = new THREE.CatmullRomCurve3(pts);

      const isActive = link.activeTone !== undefined;
      const baseColor = link.activeTone ? toneToHex(link.activeTone) : MEDIUM_COLORS[link.medium];
      const radius = isActive
        ? link.medium === 'submarine'
          ? 0.078
          : 0.056
        : link.medium === 'submarine'
          ? 0.044
          : 0.034;

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, samples, radius, 8, false),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: isActive ? 0.95 : 0.22,
          roughness: 0.25,
          metalness: 0.45,
          transparent: false,
          opacity: 0.96,
        })
      );
      globeCablesGroup.add(tube);
    }
  }, [topology.cables, plan.activeLinks]);

  // --- RECONCILE LEVEL 2A: ACTIVE ARCHITECTURAL ROOM INTERIOR + FULL-SCALE DEVICES ---
  useEffect(() => {
    const globeRoot = globeRootRef.current;
    const interiorRoot = interiorRootRef.current;
    const roomHolder = interiorRoomHolderRef.current;
    const devicesGroup = interiorDevicesGroupRef.current;
    const controls = controlsRef.current;
    const shadowTex = shadowTexRef.current;

    if (!globeRoot || !interiorRoot || !roomHolder || !devicesGroup || !shadowTex) {
      return;
    }

    const inRoom = activeSpaceId !== null;
    globeRoot.visible = !inRoom;
    interiorRoot.visible = inRoom;

    if (controls) {
      controls.enabled = inRoom;
      if (inRoom) {
        if (cameraRef.current) cameraRef.current.up.set(0, 1, 0);
        controls.minPolarAngle = 0.14;
        controls.maxPolarAngle = Math.PI * 0.46;
        controls.minDistance = 4.2;
        controls.maxDistance = 30;
      } else {
        controls.minPolarAngle = 0.12;
        controls.maxPolarAngle = Math.PI - 0.12;
        controls.minDistance = 22;
        controls.maxDistance = 88;
      }
    }

    if (interiorRoomDisposeRef.current) {
      interiorRoomDisposeRef.current();
      interiorRoomDisposeRef.current = null;
    }
    while (roomHolder.children.length > 0) {
      roomHolder.remove(roomHolder.children[0]);
    }
    while (devicesGroup.children.length > 0) {
      const child = devicesGroup.children[0];
      devicesGroup.remove(child);
      disposeObject3D(child);
    }
    deviceRigsRef.current = {};
    expandAmountRef.current = {};
    externalPortalsRef.current = new Map();

    if (!activeSpaceId) return;

    const spaceSpec = GLOBE_SPACES[activeSpaceId];
    const roomDevices = getDevicesInSpace(activeSpaceId, allDevices);

    const neighborSet = new Set<GlobeSpaceId>();
    for (const c of topology.cables) {
      const sA = getDeviceSpaceId(c.from);
      const sB = getDeviceSpaceId(c.to);
      if (sA === activeSpaceId && sB !== activeSpaceId) neighborSet.add(sB);
      if (sB === activeSpaceId && sA !== activeSpaceId) neighborSet.add(sA);
    }

    const roomRig = buildInteriorRoomRig(
      spaceSpec,
      Array.from(neighborSet),
      isSoftGlRef.current,
      maxAnisotropyRef.current
    );
    roomHolder.add(roomRig.group);
    interiorRoomDisposeRef.current = roomRig.dispose;
    externalPortalsRef.current = roomRig.externalPortals;

    for (const spec of roomDevices) {
      const rig = buildExpandableDeviceRig(
        spec,
        isSoftGlRef.current,
        maxAnisotropyRef.current,
        shadowTex
      );
      const [ix, iz] = getDeviceInteriorPos(spec.id, allDevices);
      rig.group.position.set(ix, 0, iz);
      rig.group.quaternion.identity();
      rig.group.scale.setScalar(1.0);
      deviceRigsRef.current[spec.id] = rig;
      expandAmountRef.current[spec.id] = focusedDeviceRef.current === spec.id ? 1.0 : 0.0;
      devicesGroup.add(rig.group);
    }
  }, [activeSpaceId, allDevices, topology.cables]);

  // --- RECONCILE LEVEL 2B: INTRA-ROOM & WALL-PORTAL CABLES (no room/device rebuild on link highlight) ---
  useEffect(() => {
    const cablesGroup = interiorCablesGroupRef.current;
    if (!cablesGroup) return;

    while (cablesGroup.children.length > 0) {
      const child = cablesGroup.children[0];
      cablesGroup.remove(child);
      disposeObject3D(child);
    }

    if (!activeSpaceId) return;

    const activePairTone = new Map<string, number>();
    for (const link of plan.activeLinks) {
      const hex = toneToHex(link.tone);
      activePairTone.set(`${link.from}->${link.to}`, hex);
      activePairTone.set(`${link.to}->${link.from}`, hex);
    }

    for (const cable of topology.cables) {
      if (!allDevices[cable.from] || !allDevices[cable.to]) continue;
      const sA = getDeviceSpaceId(cable.from);
      const sB = getDeviceSpaceId(cable.to);
      if (sA !== activeSpaceId && sB !== activeSpaceId) continue;

      let pA: [number, number, number];
      let pB: [number, number, number];

      if (sA === activeSpaceId && sB === activeSpaceId) {
        const [xA, zA] = getDeviceInteriorPos(cable.from, allDevices);
        const [xB, zB] = getDeviceInteriorPos(cable.to, allDevices);
        pA = [xA, 0.36, zA];
        pB = [xB, 0.36, zB];
      } else {
        const localDev = sA === activeSpaceId ? cable.from : cable.to;
        const neighborSpace = sA === activeSpaceId ? sB : sA;
        const [lx, lz] = getDeviceInteriorPos(localDev, allDevices);
        const portal = externalPortalsRef.current.get(neighborSpace);
        if (!portal) continue;
        pA = [lx, 0.36, lz];
        pB = portal.pos;
      }

      const midY = cable.medium === 'wifi' ? 1.35 : Math.max(pA[1], pB[1]) + 0.14;
      const mid = new THREE.Vector3((pA[0] + pB[0]) / 2, midY, (pA[2] + pB[2]) / 2);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...pA),
        mid,
        new THREE.Vector3(...pB)
      );

      const activeHex = activePairTone.get(`${cable.from}->${cable.to}`);
      const isActive = activeHex !== undefined;
      const baseColor = activeHex ?? MEDIUM_COLORS[cable.medium];
      const radius = isActive ? 0.062 : cable.medium === 'wifi' ? 0.03 : 0.04;

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, radius, 8, false),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: isActive ? 0.92 : 0.16,
          roughness: 0.28,
          metalness: 0.42,
          transparent: cable.medium === 'wifi' && !isActive,
          opacity: cable.medium === 'wifi' && !isActive ? 0.58 : 0.96,
        })
      );
      cablesGroup.add(tube);
    }

    // Draw 3D glowing intra-host trajectory ribbon + directional arrows when zoomed into a host PC
    // so users directly see Connection 1 descending to lo0/TUN, turning UP to Clash, and Connection 2 descending to NIC!
    if (
      focusedDeviceId &&
      allDevices[focusedDeviceId]?.category === 'host' &&
      getDeviceSpaceId(focusedDeviceId) === activeSpaceId
    ) {
      const hostStages = plan.stages.filter((s) => s.deviceId === focusedDeviceId);
      if (hostStages.length >= 2) {
        const upVec = new THREE.Vector3(0, 1, 0);
        // Project the W-curve ribbon slightly proud of the front glass (+Z) so it never hides behind shelf plates
        const getTrailPoint = (st: (typeof hostStages)[number]) => {
          const [wx, wy, wz] = getInteriorStageWorldPos(st, 1.0, allDevices);
          const xSpread =
            st.hostRelaySide === 'inbound_down'
              ? -0.35
              : st.hostRelaySide === 'inbound_up'
                ? 0.08
                : st.hostRelaySide === 'outbound_down'
                  ? 0.42
                  : 0;
          return new THREE.Vector3(wx + xSpread, wy, wz + 0.86);
        };

        for (let i = 0; i < hostStages.length; i++) {
          const stA = hostStages[i];
          const pA = getTrailPoint(stA);
          const isReached = stA.index <= clampedStageIndex;
          const isCurrent = stA.index === clampedStageIndex;
          const isUTurnStart = stA.id === 'pc-l3-route' && hostStages[i + 1]?.id === 'pc-clash-inbound-l4';
          const dotColor = isUTurnStart
            ? 0xf59e0b
            : stA.connectionLeg === 2
              ? 0x7c3aed
              : stA.connectionLeg === 1
                ? 0x0284c7
                : 0x059669;

          const nodeDot = new THREE.Mesh(
            new THREE.SphereGeometry(isCurrent ? 0.165 : 0.105, 14, 14),
            new THREE.MeshStandardMaterial({
              color: dotColor,
              emissive: dotColor,
              emissiveIntensity: isCurrent ? 2.1 : isReached ? 1.05 : 0.4,
              roughness: 0.25,
              transparent: !isReached,
              opacity: isReached ? 0.98 : 0.62,
            })
          );
          nodeDot.position.copy(pA);
          nodeDot.renderOrder = 26;
          cablesGroup.add(nodeDot);

          if (isCurrent) {
            const haloRing = new THREE.Mesh(
              new THREE.TorusGeometry(0.24, 0.032, 10, 24),
              new THREE.MeshBasicMaterial({
                color: dotColor,
                transparent: true,
                opacity: 0.9,
              })
            );
            haloRing.position.copy(pA);
            haloRing.renderOrder = 27;
            cablesGroup.add(haloRing);
          }

          if (i < hostStages.length - 1) {
            const stB = hostStages[i + 1];
            const pB = getTrailPoint(stB);
            const dist = pA.distanceTo(pB);
            if (dist < 0.04) continue;

            const isUTurnSeg = stA.id === 'pc-l3-route' && stB.id === 'pc-clash-inbound-l4';
            const isHandoff = stA.connectionLeg === 1 && stB.connectionLeg === 2;
            const segColor = isUTurnSeg
              ? 0xf59e0b
              : isHandoff
                ? 0x059669
                : stB.connectionLeg === 2
                  ? 0x7c3aed
                  : 0x0284c7;
            const segCompleted = stB.index <= clampedStageIndex;

            // Pronounced front-outward U-turn arc from L3 -> L4 so the upward bounce reads unmistakably in 3D
            const mid = pA.clone().lerp(pB, 0.5);
            if (isUTurnSeg) {
              mid.z += 0.55;
              mid.y -= 0.42;
            } else if (isHandoff) {
              mid.y += 0.28;
              mid.z += 0.16;
            }
            const segCurve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
            const segTube = new THREE.Mesh(
              new THREE.TubeGeometry(
                segCurve,
                22,
                isUTurnSeg ? 0.068 : segCompleted ? 0.056 : 0.038,
                10,
                false
              ),
              new THREE.MeshStandardMaterial({
                color: segColor,
                emissive: segColor,
                emissiveIntensity: isUTurnSeg ? 1.55 : segCompleted ? 1.25 : 0.42,
                roughness: 0.26,
                transparent: !segCompleted && !isUTurnSeg,
                opacity: segCompleted || isUTurnSeg ? 0.98 : 0.6,
              })
            );
            segTube.renderOrder = 25;
            cablesGroup.add(segTube);

            // Bold directional arrowhead cone along the midpoint tangent
            const arrowT = isUTurnSeg ? 0.62 : 0.54;
            const arrowPos = segCurve.getPoint(arrowT);
            const tangent = segCurve.getTangent(arrowT).normalize();
            const cone = new THREE.Mesh(
              new THREE.ConeGeometry(isUTurnSeg ? 0.16 : 0.13, isUTurnSeg ? 0.36 : 0.29, 12),
              new THREE.MeshStandardMaterial({
                color: segColor,
                emissive: segColor,
                emissiveIntensity: isUTurnSeg ? 1.7 : segCompleted ? 1.4 : 0.5,
                transparent: !segCompleted && !isUTurnSeg,
                opacity: segCompleted || isUTurnSeg ? 1.0 : 0.68,
              })
            );
            cone.position.copy(arrowPos);
            cone.quaternion.setFromUnitVectors(upVec, tangent);
            cone.renderOrder = 26;
            cablesGroup.add(cone);
          }
        }
      }
    }
  }, [activeSpaceId, allDevices, topology.cables, plan.activeLinks, plan.stages, focusedDeviceId, clampedStageIndex]);
}
