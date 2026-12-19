import * as THREE from 'three';
import {
  BUILDING_GLOBE_SCALE,
  getRoomWallPortalPos,
  getSpaceSurfaceFrame,
  GLOBE_SPACES,
  type GlobeSpaceId,
  type GlobeSpaceSpec,
} from '../../../simulation/globeSpaces';
import { createLabelSprite } from './sceneBuilders';

export interface GlobeBuildingRig {
  spaceId: GlobeSpaceId;
  spec: GlobeSpaceSpec;
  group: THREE.Group;
  hitProxy: THREE.Mesh;
  updateVisualState: (isPacketHere: boolean, isHovered: boolean, zoomedIn: boolean) => void;
}

const _bEast = new THREE.Vector3();
const _bUp = new THREE.Vector3();
const _bSouth = new THREE.Vector3();
const _bMat = new THREE.Matrix4();

/**
 * Builds a composite multi-part (6–12 parts) procedural 3D architectural building/room/corridor
 * mounted flush on the 3D Earth Globe surface at `spec.geo`.
 * On the macro Earth Globe, ONLY these buildings/rooms appear — hosts & switches live inside!
 */
export function buildGlobeBuildingRig(
  spec: GlobeSpaceSpec,
  deviceCount: number,
  isSoftwareGl: boolean
): GlobeBuildingRig {
  const group = new THREE.Group();

  // Orient upright and flush on the globe surface using exact right-handed (east, up, south) frame
  const frame = getSpaceSurfaceFrame(spec.id);
  group.position.set(frame.position[0], frame.position[1], frame.position[2]);
  _bEast.set(frame.east[0], frame.east[1], frame.east[2]);
  _bUp.set(frame.up[0], frame.up[1], frame.up[2]);
  _bSouth.set(frame.south[0], frame.south[1], frame.south[2]);
  _bMat.makeBasis(_bEast, _bUp, _bSouth);
  group.quaternion.setFromRotationMatrix(_bMat);

  // Calibrated PBR architectural materials (high contrast against luminous Earth Globe)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.08,
  });
  const warmWallMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.7,
    metalness: 0.12,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: spec.kind === 'residential' ? 0x334155 : 0x475569,
    roughness: 0.5,
    metalness: 0.36,
  });
  const metalTrimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.26,
    metalness: 0.74,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.32,
    roughness: 0.14,
    metalness: 0.3,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentNum,
    emissive: spec.accentNum,
    emissiveIntensity: 0.65,
    roughness: 0.22,
    metalness: 0.45,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.62,
    metalness: 0.22,
  });

  // Scaled architectural miniature container so plinth & facade fit cleanly ON LAND without spilling into ocean
  const modelGroup = new THREE.Group();
  modelGroup.scale.setScalar(BUILDING_GLOBE_SCALE);
  group.add(modelGroup);

  // 1. Grounded Circular/Octagonal Site Plinth + Luminous Selection Ring flush on globe
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.56, 0.2, 24), plinthMat);
  plinth.position.y = 0.1;
  plinth.receiveShadow = true;
  modelGroup.add(plinth);

  const ringMat = new THREE.MeshStandardMaterial({
    color: spec.accentNum,
    emissive: spec.accentNum,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.55,
    transparent: true,
    opacity: 0.72,
  });
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.065, 10, 36), ringMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.06;
  modelGroup.add(baseRing);

  let buildingTopY = 1.9;

  if (spec.kind === 'residential') {
    // TOKYO APARTMENT / HOME ROOMS: 2-story modern Japanese residence + pitched roof + glowing study window + balcony + fiber box
    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.18, 1.42), wallMat);
    mainBody.position.set(-0.1, 0.79, 0);
    mainBody.castShadow = !isSoftwareGl;
    modelGroup.add(mainBody);

    const sideWing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 1.12), warmWallMat);
    sideWing.position.set(0.84, 0.63, 0.1);
    modelGroup.add(sideWing);

    // Architectural pitched roof prism via 4-sided cylinder rotated 45 deg
    const roofPeak = new THREE.Mesh(new THREE.ConeGeometry(1.32, 0.58, 4), roofMat);
    roofPeak.rotation.y = Math.PI / 4;
    roofPeak.scale.set(1.08, 1.0, 0.88);
    roofPeak.position.set(-0.1, 1.66, 0);
    modelGroup.add(roofPeak);

    // Side wing flat terrace parapet + accent bar
    const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 1.2), roofMat);
    wingRoof.position.set(0.84, 1.1, 0.1);
    modelGroup.add(wingRoof);

    // Glowing front study & living-room windows (multi-pane)
    for (const [wx, wy] of [
      [-0.5, 0.96],
      [0.24, 0.96],
      [-0.5, 0.52],
    ]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.05), glassMat);
      win.position.set(wx, wy, 0.72);
      modelGroup.add(win);
    }

    // Recessed front doorway with trim frame
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.06), metalTrimMat);
    door.position.set(0.24, 0.44, 0.72);
    modelGroup.add(door);

    // Balcony railing + tiny rooftop FTTH fiber/Wi-Fi beacon
    const balcony = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.24), metalTrimMat);
    balcony.position.set(-0.12, 0.76, 0.8);
    modelGroup.add(balcony);

    const accentTrim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.06, 1.48), accentMat);
    accentTrim.position.set(-0.1, 1.38, 0);
    modelGroup.add(accentTrim);

    buildingTopY = 2.08;
  } else if (spec.kind === 'corridor') {
    // TOKYO NTT TELECOM HALLWAY & METRO EXCHANGE: Stepped telecom corridor block + entrance canopy + microwave mast
    const hallBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.02, 1.24), wallMat);
    hallBase.position.set(0, 0.71, 0);
    hallBase.castShadow = !isSoftwareGl;
    modelGroup.add(hallBase);

    const upperFloor = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.58, 1.04), warmWallMat);
    upperFloor.position.set(-0.14, 1.5, 0);
    modelGroup.add(upperFloor);

    // Continuous hallway glass window band
    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.24, 1.28), glassMat);
    glassBand.position.set(0, 0.82, 0);
    modelGroup.add(glassBand);

    // Corridor entrance vestibule & accent stripe
    const entrance = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.34), metalTrimMat);
    entrance.position.set(0.35, 0.46, 0.72);
    modelGroup.add(entrance);

    const accentRoof = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.07, 1.12), accentMat);
    accentRoof.position.set(-0.14, 1.82, 0);
    modelGroup.add(accentRoof);

    // Telecom microwave relay tower mast on roof
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.86, 10), metalTrimMat);
    mast.position.set(0.62, 1.62, -0.15);
    modelGroup.add(mast);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.06, 0.14, 14), roofMat);
    dish.rotation.z = Math.PI / 2.6;
    dish.position.set(0.72, 1.88, -0.15);
    modelGroup.add(dish);

    buildingTopY = 2.24;
  } else if (spec.kind === 'landing') {
    // CHIBA CABLE LANDING STATION: Coastal industrial hall + ribbed roof + ocean conduit pipe + beacon tower
    const hall = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.96, 1.32), wallMat);
    hall.position.set(-0.08, 0.68, 0);
    hall.castShadow = !isSoftwareGl;
    modelGroup.add(hall);

    // Vaulted roof ribs
    for (const rx of [-0.66, -0.22, 0.22, 0.66]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 1.38), roofMat);
      rib.position.set(rx - 0.08, 1.24, 0);
      modelGroup.add(rib);
    }
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.1, 1.38), accentMat);
    roofDeck.position.set(-0.08, 1.18, 0);
    modelGroup.add(roofDeck);

    // Coastal control window strip
    const ctrlWin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.28, 0.06), glassMat);
    ctrlWin.position.set(-0.18, 0.72, 0.68);
    modelGroup.add(ctrlWin);

    // Submarine fiber beach-manhole conduit heading East into Pacific
    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.72, 12), metalTrimMat);
    conduit.rotation.z = Math.PI / 2;
    conduit.position.set(1.06, 0.36, 0);
    modelGroup.add(conduit);

    // Optical landing beacon spire
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.85, 10), metalTrimMat);
    spire.position.set(-0.68, 1.62, -0.32);
    modelGroup.add(spire);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), accentMat);
    beacon.position.set(-0.68, 2.08, -0.32);
    modelGroup.add(beacon);

    buildingTopY = 2.3;
  } else if (spec.kind === 'ixp') {
    // LOS ANGELES ONE WILSHIRE IXP CORRIDOR TOWER: Stepped carrier hotel + glowing facade mullions + rooftop penthouse
    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.68, 1.48), warmWallMat);
    podium.position.set(0, 0.54, 0);
    modelGroup.add(podium);

    const midTower = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.15, 1.14), wallMat);
    midTower.position.set(0, 1.45, 0);
    midTower.castShadow = !isSoftwareGl;
    modelGroup.add(midTower);

    // Illuminated horizontal floor glass bands
    for (const fy of [1.12, 1.44, 1.76]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 1.18), glassMat);
      band.position.set(0, fy, 0);
      modelGroup.add(band);
    }

    // Rooftop Meet-Me-Room crown & twin fiber masts
    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.32, 0.82), roofMat);
    crown.position.set(0, 2.18, 0);
    modelGroup.add(crown);

    const crownLed = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.07, 1.2), accentMat);
    crownLed.position.set(0, 2.03, 0);
    modelGroup.add(crownLed);

    for (const mx of [-0.26, 0.26]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.55, 8), metalTrimMat);
      mast.position.set(mx, 2.58, 0);
      modelGroup.add(mast);
    }

    buildingTopY = 2.86;
  } else if (spec.kind === 'datacenter') {
    // US-WEST PROXY VPS DATA CENTER HALL: Wide Tier-3 server building + 3 rooftop HVAC chillers + security portal
    const hall = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.12, 1.44), wallMat);
    hall.position.set(0, 0.76, 0);
    hall.castShadow = !isSoftwareGl;
    modelGroup.add(hall);

    const accentBand = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.12, 1.48), accentMat);
    accentBand.position.set(0, 1.24, 0);
    modelGroup.add(accentBand);

    // 3 Rooftop HVAC Cooling Units (signature data center silhouette)
    for (const cx of [-0.62, 0, 0.62]) {
      const chiller = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.64), roofMat);
      chiller.position.set(cx, 1.49, -0.14);
      modelGroup.add(chiller);
      const fanRing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 12), metalTrimMat);
      fanRing.position.set(cx, 1.68, -0.14);
      modelGroup.add(fanRing);
    }

    // Security foyer canopy & front glass slit
    const lobby = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.58, 0.34), glassMat);
    lobby.position.set(0, 0.49, 0.8);
    modelGroup.add(lobby);

    buildingTopY = 2.04;
  } else {
    // SILICON VALLEY CLOUD & CDN CAMPUS: Twin modern wings + skybridge + cantilevered roof canopy
    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.18, 1.34), wallMat);
    leftWing.position.set(-0.62, 0.79, 0);
    leftWing.castShadow = !isSoftwareGl;
    modelGroup.add(leftWing);

    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.36, 1.34), wallMat);
    rightWing.position.set(0.62, 0.88, 0);
    rightWing.castShadow = !isSoftwareGl;
    modelGroup.add(rightWing);

    // Elevated glass skybridge connecting CDN wing to Origin cluster wing
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 0.66), glassMat);
    bridge.position.set(0, 0.96, 0);
    modelGroup.add(bridge);

    // Glass curtain walls on both wings
    for (const wx of [-0.62, 0.62]) {
      const facade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 1.38), glassMat);
      facade.position.set(wx, 0.84, 0);
      modelGroup.add(facade);
    }

    // Cantilevered architectural roof canopy & emerald accent fins
    const canopyL = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.09, 1.48), roofMat);
    canopyL.position.set(-0.62, 1.42, 0);
    modelGroup.add(canopyL);
    const canopyR = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.09, 1.48), accentMat);
    canopyR.position.set(0.62, 1.6, 0);
    modelGroup.add(canopyR);

    buildingTopY = 2.1;
  }

  const scaledTopY = buildingTopY * BUILDING_GLOBE_SCALE;
  const labelOffsets: Record<GlobeSpaceId, [number, number, number]> = {
    'tokyo-apartment': [-0.95, 0.34, 0.9],
    'tokyo-telecom-corridor': [0.15, 0.62, -0.55],
    'chiba-cable-station': [1.3, 0.86, 0.2],
    'us-proxy-datacenter': [0.15, 0.58, -0.45],
    'us-cloud-campus': [-0.85, 0.54, -0.18],
    'la-ixp-hall': [0.8, 0.46, 0.92],
  };
  const [lx, ly, lz] = labelOffsets[spec.id];

  // Crisp Compact Floating Architectural Nameplate (fanned out cleanly so zero labels overlap on Japan / US West Coast)
  const labelSprite = createLabelSprite(
    spec.shortLabel,
    `${spec.spaceTypeLabel} · ${deviceCount}台设备 · 点击进入`,
    spec.accentHex,
    2.65
  );
  labelSprite.position.set(lx, scaledTopY + ly, lz);
  labelSprite.renderOrder = 14;
  group.add(labelSprite);

  // Layer-1 Hit Proxy covering the compact miniature footprint generously for effortless clicking
  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.88, scaledTopY + 0.75, 14),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = (scaledTopY + 0.75) / 2;
  hitProxy.userData = { spaceId: spec.id };
  hitProxy.layers.enable(1);
  group.add(hitProxy);

  const updateVisualState = (isPacketHere: boolean, isHovered: boolean, zoomedIn: boolean) => {
    labelSprite.visible = !isPacketHere && (isHovered || zoomedIn);
    ringMat.emissiveIntensity = isPacketHere ? 1.55 : isHovered ? 1.1 : 0.35;
    ringMat.opacity = isPacketHere ? 0.98 : isHovered ? 0.88 : 0.62;
    accentMat.emissiveIntensity = isPacketHere ? 1.45 : isHovered ? 1.05 : 0.5;
    glassMat.emissiveIntensity = isPacketHere ? 0.65 : isHovered ? 0.45 : 0.2;
  };

  updateVisualState(false, false, false);

  return {
    spaceId: spec.id,
    spec,
    group,
    hitProxy,
    updateVisualState,
  };
}

function createInteriorFloorTexture(
  kind: GlobeSpaceSpec['kind'],
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'residential') {
    // Warm light-oak architectural hardwood planks for Tokyo Home Room
    ctx.fillStyle = '#f6efe4';
    ctx.fillRect(0, 0, size, size);
    const plankH = 64;
    for (let y = 0; y < size; y += plankH) {
      ctx.fillStyle = (y / plankH) % 2 === 0 ? 'rgba(217, 185, 145, 0.14)' : 'rgba(255, 252, 245, 0.25)';
      ctx.fillRect(0, y, size, plankH);
      ctx.strokeStyle = 'rgba(180, 145, 105, 0.26)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();

      // Staggered plank joints
      const offset = ((y / plankH) % 3) * 190 + 120;
      for (let x = offset; x < size; x += 380) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + plankH);
        ctx.stroke();
      }
    }
  } else {
    // Luminous anti-static raised access floor tiles for corridors & data centers
    ctx.fillStyle = '#f3f7fc';
    ctx.fillRect(0, 0, size, size);

    const tile = 128;
    for (let x = 0; x < size; x += tile) {
      for (let y = 0; y < size; y += tile) {
        if (((x + y) / tile) % 2 === 0) {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.26)';
          ctx.fillRect(x, y, tile, tile);
        }
      }
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += tile) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Precision corridor cable lane guideline
    ctx.strokeStyle =
      kind === 'corridor' || kind === 'ixp'
        ? 'rgba(2, 132, 199, 0.26)'
        : 'rgba(99, 102, 241, 0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(32, 32, size - 64, size - 64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface RoomExternalPortalInfo {
  neighborSpaceId: GlobeSpaceId;
  pos: [number, number, number];
  wallSide: 'left' | 'right' | 'back';
}

export interface InteriorRoomRig {
  group: THREE.Group;
  externalPortals: Map<GlobeSpaceId, RoomExternalPortalInfo>;
  dispose: () => void;
}

/**
 * Builds the bright, sunlit architectural cutaway 3D Room / Corridor / Data Center Hall
 * shown when the user clicks INTO a building on the Earth Globe.
 */
export function buildInteriorRoomRig(
  space: GlobeSpaceSpec,
  neighborSpaces: GlobeSpaceId[],
  isSoftwareGl: boolean,
  maxAnisotropy: number
): InteriorRoomRig {
  const group = new THREE.Group();
  const { roomWidth: W, roomDepth: D, wallHeight: H, kind, accentNum, accentHex } = space;

  const floorTex = createInteriorFloorTexture(kind, maxAnisotropy);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    color: 0xffffff,
    roughness: kind === 'residential' ? 0.68 : 0.42,
    metalness: kind === 'residential' ? 0.04 : 0.14,
  });

  // 1. Thick Architectural Floor Slab + Crisp Edge Trim (grounded cleanly at y = 0 top face)
  const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(W, 0.36, D), floorMat);
  floorSlab.position.set(0, -0.18, 0);
  floorSlab.receiveShadow = true;
  group.add(floorSlab);

  const slabSkirtMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.55,
    metalness: 0.28,
  });
  const slabBorder = new THREE.Mesh(new THREE.BoxGeometry(W + 0.14, 0.12, D + 0.14), slabSkirtMat);
  slabBorder.position.set(0, -0.34, 0);
  group.add(slabBorder);

  // 2. Cutaway Architectural Walls (Back wall + Left wall + Right low parapet wall so camera never gets blocked!)
  const wallColor = kind === 'residential' ? 0xfaf8f5 : 0xf1f5f9;
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallColor,
    roughness: 0.78,
    metalness: 0.06,
  });
  const baseboardMat = new THREE.MeshStandardMaterial({
    color: kind === 'residential' ? 0xd6c7b2 : 0x94a3b8,
    roughness: 0.5,
    metalness: 0.25,
  });
  const trimMetalMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.3,
    metalness: 0.68,
  });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.28,
    roughness: 0.14,
    metalness: 0.2,
  });
  const accentStripMat = new THREE.MeshStandardMaterial({
    color: accentNum,
    emissive: accentNum,
    emissiveIntensity: 0.45,
    roughness: 0.24,
    metalness: 0.4,
  });

  const wallThick = 0.22;

  // Back Wall
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(W + wallThick * 2, H, wallThick), wallMat);
  backWall.position.set(0, H / 2, -D / 2 - wallThick / 2);
  backWall.receiveShadow = true;
  backWall.castShadow = !isSoftwareGl;
  group.add(backWall);

  const backBaseboard = new THREE.Mesh(new THREE.BoxGeometry(W, 0.22, 0.06), baseboardMat);
  backBaseboard.position.set(0, 0.11, -D / 2 + 0.03);
  group.add(backBaseboard);

  const backTopTrim = new THREE.Mesh(new THREE.BoxGeometry(W + wallThick * 2, 0.08, wallThick + 0.08), accentStripMat);
  backTopTrim.position.set(0, H + 0.04, -D / 2 - wallThick / 2);
  group.add(backTopTrim);

  // Left Wall (Full height back half, stepped down near front for clear cutaway vista)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, H, D), wallMat);
  leftWall.position.set(-W / 2 - wallThick / 2, H / 2, 0);
  leftWall.receiveShadow = true;
  group.add(leftWall);

  const leftBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, D), baseboardMat);
  leftBaseboard.position.set(-W / 2 + 0.03, 0.11, 0);
  group.add(leftBaseboard);

  // Right Wall (Architectural low cutaway wall = 2.05m so camera & uplink portals sit clearly visible!)
  const rightWallH = kind === 'corridor' || kind === 'ixp' ? 2.45 : 2.15;
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, rightWallH, D), wallMat);
  rightWall.position.set(W / 2 + wallThick / 2, rightWallH / 2, 0);
  rightWall.receiveShadow = true;
  group.add(rightWall);

  const rightBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, D), baseboardMat);
  rightBaseboard.position.set(W / 2 - 0.03, 0.11, 0);
  group.add(rightBaseboard);

  // 3. Space-Specific Architectural Props & Fixtures (makes each room/corridor unmistakably authentic!)
  if (kind === 'residential') {
    // Tokyo Home Room: Framed Panoramic Window on Back Wall + Partition Divider + Entry Doorway Frame + Study Rug
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.0, 0.12), trimMetalMat);
    winFrame.position.set(-3.2, 2.55, -D / 2 + 0.04);
    group.add(winFrame);
    const winPane = new THREE.Mesh(new THREE.BoxGeometry(3.96, 1.78, 0.14), windowGlassMat);
    winPane.position.set(-3.2, 2.55, -D / 2 + 0.05);
    group.add(winPane);
    const winMullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.82, 0.16), trimMetalMat);
    winMullion.position.set(-3.2, 2.55, -D / 2 + 0.06);
    group.add(winMullion);

    // Weak-Current Box (弱电箱) wall cabinet recessed on back-right wall
    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.35, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.45 })
    );
    cabinet.position.set(2.8, 2.0, -D / 2 + 0.09);
    group.add(cabinet);
    const cabinetLabel = createLabelSprite('室内弱电配线箱', '书房 / 客厅 / 入户光纤汇聚', '#0284c7', 2.4);
    cabinetLabel.position.set(2.8, 3.1, -D / 2 + 0.22);
    group.add(cabinetLabel);

    // Room Doorway Frame on Back-Right (with solid jambs!) leading out to building hallway
    const doorJambL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.65, 0.28), baseboardMat);
    doorJambL.position.set(5.35, 1.325, -D / 2 + 0.04);
    group.add(doorJambL);
    const doorJambR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.65, 0.28), baseboardMat);
    doorJambR.position.set(6.95, 1.325, -D / 2 + 0.04);
    group.add(doorJambR);
    const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.16, 0.28), baseboardMat);
    doorHeader.position.set(6.15, 2.68, -D / 2 + 0.04);
    group.add(doorHeader);
    const doorLeaf = new THREE.Mesh(
      new THREE.BoxGeometry(1.46, 2.56, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe7dfd5, roughness: 0.65, metalness: 0.08 })
    );
    doorLeaf.position.set(6.15, 1.3, -D / 2 + 0.02);
    group.add(doorLeaf);

    // Subtle study-zone area rug under PC desk (offset +0.015 on Y so zero Z-fighting!)
    const studyRug = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.03, 3.8),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.92, metalness: 0.0 })
    );
    studyRug.position.set(-5.2, 0.015, 1.4);
    studyRug.receiveShadow = true;
    group.add(studyRug);
  } else {
    // Telecom Corridor / IXP Meet-Me-Room / Cable Station / Data Center Hall:
    // Overhead yellow/blue Fiber Cable Ladder Tray (走廊桥架) + Architectural Wall Rack Bays + Corridor Doors
    const trayMat = new THREE.MeshStandardMaterial({
      color: kind === 'corridor' || kind === 'ixp' ? 0xf59e0b : 0x0284c7,
      roughness: 0.35,
      metalness: 0.6,
    });
    const trayY = H - 0.55;
    for (const tz of [-0.55, 0.55]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(W - 0.6, 0.08, 0.08), trayMat);
      rail.position.set(0, trayY, tz);
      group.add(rail);
    }
    for (let rx = -W / 2 + 1.0; rx <= W / 2 - 1.0; rx += 1.2) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 1.1), trayMat);
      rung.position.set(rx, trayY, 0);
      group.add(rung);
    }

    // Wall-mounted telecom corridor bays / fiber ODF cabinets along back wall
    const rackMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.38,
      metalness: 0.45,
    });
    const bayCount = Math.max(2, Math.floor(W / 3.4));
    for (let i = 0; i < bayCount; i++) {
      const bx = -((bayCount - 1) * 2.8) / 2 + i * 2.8;
      const odf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.7, 0.46), rackMat);
      odf.position.set(bx, 1.35, -D / 2 + 0.25);
      group.add(odf);
      const odfLed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.05), accentStripMat);
      odfLed.position.set(bx, 2.52, -D / 2 + 0.49);
      group.add(odfLed);
    }
  }

  // Room Title Architectural Wall Sign on Back Wall
  const roomSign = createLabelSprite(space.shortLabel, `${space.regionLabel} · ${space.spaceTypeLabel}`, accentHex, 3.6);
  roomSign.position.set(0, H - 0.52, -D / 2 + 0.35);
  group.add(roomSign);

  // 4. External Wall Fiber / Uplink Portal Units (shows where cables enter/exit to other buildings on Earth!)
  const externalPortals = new Map<GlobeSpaceId, RoomExternalPortalInfo>();
  const leftNeighbors: GlobeSpaceId[] = [];
  const rightNeighbors: GlobeSpaceId[] = [];
  const order: GlobeSpaceId[] = [
    'tokyo-apartment',
    'tokyo-telecom-corridor',
    'chiba-cable-station',
    'la-ixp-hall',
    'us-proxy-datacenter',
    'us-cloud-campus',
  ];
  const myIdx = order.indexOf(space.id);
  for (const nb of neighborSpaces) {
    if (order.indexOf(nb) < myIdx) leftNeighbors.push(nb);
    else rightNeighbors.push(nb);
  }

  const mountPortal = (nbId: GlobeSpaceId, slotIdx: number) => {
    const { pos, wallSide } = getRoomWallPortalPos(space.id, nbId, slotIdx);
    externalPortals.set(nbId, { neighborSpaceId: nbId, pos, wallSide });

    const nbSpec = GLOBE_SPACES[nbId];
    const portalGroup = new THREE.Group();
    portalGroup.position.set(pos[0], pos[1], pos[2]);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.72, 0.62),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.34,
        metalness: 0.45,
      })
    );
    portalGroup.add(box);

    const glowPort = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.24, 0.34),
      new THREE.MeshStandardMaterial({
        color: nbSpec.accentNum,
        emissive: nbSpec.accentNum,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    portalGroup.add(glowPort);

    const arrow = wallSide === 'left' ? '←' : '→';
    const tag = createLabelSprite(
      `${arrow} ${nbSpec.shortLabel}`,
      '室外上行光纤接口',
      nbSpec.accentHex,
      2.35
    );
    tag.position.set(0, 0.82, 0);
    portalGroup.add(tag);

    group.add(portalGroup);
  };

  leftNeighbors.forEach((nb, idx) => mountPortal(nb, idx));
  rightNeighbors.forEach((nb, idx) => mountPortal(nb, idx));

  const dispose = () => {
    floorTex.dispose();
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, externalPortals, dispose };
}
