export type GizmoAxisId = '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';

export interface GizmoAxisSpec {
  id: GizmoAxisId;
  label: string;
  shortLabel: string;
  axisDir: [number, number, number];
  color: string;
  isPositive: boolean;
}

export interface ProjectedGizmoAxis extends GizmoAxisSpec {
  screenX: number;
  screenY: number;
  depth: number;
}

export const GIZMO_AXES: GizmoAxisSpec[] = [
  { id: '+X', label: 'X', shortLabel: 'X', axisDir: [1, 0, 0], color: '#ef4444', isPositive: true },
  { id: '-X', label: '-X', shortLabel: '-X', axisDir: [-1, 0, 0], color: '#ef4444', isPositive: false },
  { id: '+Y', label: 'Y', shortLabel: 'Y', axisDir: [0, 1, 0], color: '#22c55e', isPositive: true },
  { id: '-Y', label: '-Y', shortLabel: '-Y', axisDir: [0, -1, 0], color: '#22c55e', isPositive: false },
  { id: '+Z', label: 'Z', shortLabel: 'Z', axisDir: [0, 0, 1], color: '#3b82f6', isPositive: true },
  { id: '-Z', label: '-Z', shortLabel: '-Z', axisDir: [0, 0, -1], color: '#3b82f6', isPositive: false },
];

/**
 * Rotates a 3D vector `v` by the inverse (conjugate) of a unit quaternion `q = [qx, qy, qz, qw]`.
 * Equivalent to transforming a world-space direction into camera view space.
 */
export function rotateVecByInverseQuat(
  v: [number, number, number],
  q: [number, number, number, number]
): [number, number, number] {
  // Conjugate of unit quaternion: (-qx, -qy, -qz, qw)
  const qx = -q[0];
  const qy = -q[1];
  const qz = -q[2];
  const qw = q[3];

  const vx = v[0];
  const vy = v[1];
  const vz = v[2];

  // t = 2 * cross(q.xyz, v)
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);

  // v' = v + qw * t + cross(q.xyz, t)
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

/**
 * Projects all 6 canonical world axes (+X/-X/+Y/-Y/+Z/-Z) onto a 2D Blender-style
 * orientation gizmo disc, sorted back-to-front by camera-space depth so nearer handles paint on top.
 */
export function projectAxesToGizmo2D(
  cameraQuat: [number, number, number, number],
  radius: number,
  center: number
): ProjectedGizmoAxis[] {
  const projected: ProjectedGizmoAxis[] = GIZMO_AXES.map((axis) => {
    const [cx, cy, cz] = rotateVecByInverseQuat(axis.axisDir, cameraQuat);
    return {
      ...axis,
      screenX: center + cx * radius,
      screenY: center - cy * radius,
      depth: cz,
    };
  });

  // Painter's algorithm: smallest depth (furthest away) first, largest depth (closest to viewer) last
  projected.sort((a, b) => a.depth - b.depth);
  return projected;
}

/**
 * Computes a smooth snap target camera position along a clicked axis handle,
 * preserving the current orbit radius. Clicking an axis the camera is already aligned with
 * toggles to the opposite axis (just like Blender's Viewport Gizmo).
 */
export function computeAxisSnapCameraPos(
  target: [number, number, number],
  currentPos: [number, number, number],
  axisDir: [number, number, number]
): [number, number, number] {
  const dx = currentPos[0] - target[0];
  const dy = currentPos[1] - target[1];
  const dz = currentPos[2] - target[2];
  const dist = Math.max(1e-3, Math.hypot(dx, dy, dz));

  const curDirX = dx / dist;
  const curDirY = dy / dist;
  const curDirZ = dz / dist;

  const dot = curDirX * axisDir[0] + curDirY * axisDir[1] + curDirZ * axisDir[2];
  const sign = dot > 0.985 ? -1 : 1;

  let nx = axisDir[0] * sign;
  let ny = axisDir[1] * sign;
  let nz = axisDir[2] * sign;

  // Prevent OrbitControls polar gimbal lock at exact poles (+Y / -Y)
  if (Math.abs(ny) > 0.999) {
    nz = 0.002;
    const len = Math.hypot(nx, ny, nz);
    nx /= len;
    ny /= len;
    nz /= len;
  }

  return [target[0] + nx * dist, target[1] + ny * dist, target[2] + nz * dist];
}

/**
 * Computes exact 1:1 screen-space pan offset for Blender-style hold-and-drag canvas panning.
 * Dragging right (+dx) moves the scene right (camera & target shift along -cameraRight).
 * Dragging down (+dy) moves the scene down (camera & target shift along +cameraUp).
 */
export function computeScreenSpacePanDelta(
  dxPixels: number,
  dyPixels: number,
  cameraRight: [number, number, number],
  cameraUp: [number, number, number],
  distance: number,
  fovDeg: number,
  viewportHeight: number
): [number, number, number] {
  const halfHeightWorld = distance * Math.tan(((fovDeg * 0.5) * Math.PI) / 180);
  const worldPerPixel = (2 * halfHeightWorld) / Math.max(viewportHeight, 1);

  const shiftRight = -dxPixels * worldPerPixel;
  const shiftUp = dyPixels * worldPerPixel;

  return [
    cameraRight[0] * shiftRight + cameraUp[0] * shiftUp,
    cameraRight[1] * shiftRight + cameraUp[1] * shiftUp,
    cameraRight[2] * shiftRight + cameraUp[2] * shiftUp,
  ];
}

/**
 * Computes the next spherical orbit camera position when dragging directly on the XYZ gizmo sphere.
 */
export function computeOrbitDeltaPos(
  target: [number, number, number],
  currentPos: [number, number, number],
  dxPixels: number,
  dyPixels: number,
  minPolar = 0.12,
  maxPolar = Math.PI - 0.12,
  sensitivity = 0.011
): [number, number, number] {
  const ox = currentPos[0] - target[0];
  const oy = currentPos[1] - target[1];
  const oz = currentPos[2] - target[2];

  const radius = Math.max(1e-3, Math.hypot(ox, oy, oz));
  let theta = Math.atan2(ox, oz);
  let phi = Math.acos(Math.min(1, Math.max(-1, oy / radius)));

  theta -= dxPixels * sensitivity;
  phi = Math.min(maxPolar, Math.max(minPolar, phi - dyPixels * sensitivity));

  const sinPhi = Math.sin(phi);
  return [
    target[0] + radius * sinPhi * Math.sin(theta),
    target[1] + radius * Math.cos(phi),
    target[2] + radius * sinPhi * Math.cos(theta),
  ];
}

/**
 * Clamps single-frame raw Pointer Lock movement deltas so browser lock-entry spikes
 * never cause abrupt camera jumps.
 */
export function clampPointerDelta(delta: number, maxAbs = 180): number {
  if (!Number.isFinite(delta)) return 0;
  return Math.max(-maxAbs, Math.min(maxAbs, delta));
}

/**
 * Wraps a virtual continuous-grab cursor toroidally across viewport edges
 * (right -> left, left -> right, bottom -> top, top -> bottom), matching Blender's
 * "Continuous Grab" viewport navigation feel.
 */
export function wrapCursorPosition(
  x: number,
  y: number,
  dx: number,
  dy: number,
  width: number,
  height: number
): { x: number; y: number; wrappedX: boolean; wrappedY: boolean } {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const rawX = x + dx;
  const rawY = y + dy;
  const wrappedX = rawX < 0 || rawX >= safeW;
  const wrappedY = rawY < 0 || rawY >= safeH;

  return {
    x: ((rawX % safeW) + safeW) % safeW,
    y: ((rawY % safeH) + safeH) % safeH,
    wrappedX,
    wrappedY,
  };
}

function rotateAroundAxis(
  v: [number, number, number],
  axis: [number, number, number],
  angle: number
): [number, number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const oneMinusC = 1 - c;
  const [ax, ay, az] = axis;
  const [vx, vy, vz] = v;
  const dot = ax * vx + ay * vy + az * vz;
  const cx = ay * vz - az * vy;
  const cy = az * vx - ax * vz;
  const cz = ax * vy - ay * vx;
  return [
    vx * c + cx * s + ax * dot * oneMinusC,
    vy * c + cy * s + ay * dot * oneMinusC,
    vz * c + cz * s + az * dot * oneMinusC,
  ];
}

/**
 * Unconstrained 360° quaternion trackball orbit around `target`.
 * Unlike spherical OrbitControls (which clamps at North/South poles), this rotates both
 * the camera offset AND `camera.up` continuously around camera-local up/right axes so the
 * user can tumble straight under the South Pole and keep spinning indefinitely with zero gimbal lock.
 */
export function computeFreeTumbleOrbit(
  target: [number, number, number],
  currentPos: [number, number, number],
  currentUp: [number, number, number],
  dxPixels: number,
  dyPixels: number,
  sensitivity = 0.0085
): { pos: [number, number, number]; up: [number, number, number] } {
  const ox = currentPos[0] - target[0];
  const oy = currentPos[1] - target[1];
  const oz = currentPos[2] - target[2];
  const radius = Math.max(1e-3, Math.hypot(ox, oy, oz));

  // Camera local +Z (from target to camera)
  const zx = ox / radius;
  const zy = oy / radius;
  const zz = oz / radius;

  // Orthonormalize camera local +Y against +Z via Gram-Schmidt so drift never accumulates
  let ux = currentUp[0];
  let uy = currentUp[1];
  let uz = currentUp[2];
  const dotUZ = ux * zx + uy * zy + uz * zz;
  ux -= zx * dotUZ;
  uy -= zy * dotUZ;
  uz -= zz * dotUZ;
  let uLen = Math.hypot(ux, uy, uz);
  if (uLen < 1e-5) {
    // Fallback orthogonal up if degenerate
    ux = Math.abs(zy) < 0.9 ? 0 : 1;
    uy = Math.abs(zy) < 0.9 ? 1 : 0;
    uz = 0;
    const d2 = ux * zx + uy * zy + uz * zz;
    ux -= zx * d2;
    uy -= zy * d2;
    uz -= zz * d2;
    uLen = Math.max(1e-5, Math.hypot(ux, uy, uz));
  }
  const yAxis: [number, number, number] = [ux / uLen, uy / uLen, uz / uLen];

  // Camera local +X = normalize(yAxis x zAxis)
  const rxRaw = yAxis[1] * zz - yAxis[2] * zy;
  const ryRaw = yAxis[2] * zx - yAxis[0] * zz;
  const rzRaw = yAxis[0] * zy - yAxis[1] * zx;
  const rLen = Math.max(1e-5, Math.hypot(rxRaw, ryRaw, rzRaw));
  const xAxis: [number, number, number] = [rxRaw / rLen, ryRaw / rLen, rzRaw / rLen];

  // Apply pitch around camera local right axis, then yaw around camera local up axis
  const pitchAngle = -dyPixels * sensitivity;
  const yawAngle = -dxPixels * sensitivity;

  let nextOffset: [number, number, number] = [ox, oy, oz];
  let nextUp: [number, number, number] = yAxis;

  if (Math.abs(pitchAngle) > 1e-7) {
    nextOffset = rotateAroundAxis(nextOffset, xAxis, pitchAngle);
    nextUp = rotateAroundAxis(nextUp, xAxis, pitchAngle);
  }
  if (Math.abs(yawAngle) > 1e-7) {
    nextOffset = rotateAroundAxis(nextOffset, nextUp, yawAngle);
  }

  // Re-normalize radius & up strictly to prevent floating-point drift over infinite spins
  const nextOffLen = Math.max(1e-5, Math.hypot(nextOffset[0], nextOffset[1], nextOffset[2]));
  const scale = radius / nextOffLen;
  const nextUpLen = Math.max(1e-5, Math.hypot(nextUp[0], nextUp[1], nextUp[2]));

  return {
    pos: [
      target[0] + nextOffset[0] * scale,
      target[1] + nextOffset[1] * scale,
      target[2] + nextOffset[2] * scale,
    ],
    up: [nextUp[0] / nextUpLen, nextUp[1] / nextUpLen, nextUp[2] / nextUpLen],
  };
}

/**
 * Returns true ONLY when the pointer reaches within `edgeMargin` pixels of a viewport edge
 * while actively pushing outward, so normal mid-screen drags never trigger browser Pointer Lock banners.
 */
export function shouldTriggerEdgePointerLock(
  x: number,
  y: number,
  dx: number,
  dy: number,
  width: number,
  height: number,
  edgeMargin = 14
): boolean {
  if (width <= 0 || height <= 0) return false;
  if (x <= edgeMargin && dx < 0) return true;
  if (x >= width - edgeMargin && dx > 0) return true;
  if (y <= edgeMargin && dy < 0) return true;
  if (y >= height - edgeMargin && dy > 0) return true;
  return false;
}


