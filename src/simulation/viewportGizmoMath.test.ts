import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPointerDelta,
  computeAxisSnapCameraPos,
  computeFreeTumbleOrbit,
  computeOrbitDeltaPos,
  computeScreenSpacePanDelta,
  projectAxesToGizmo2D,
  shouldTriggerEdgePointerLock,
  wrapCursorPosition,
} from './viewportGizmoMath';

test('projectAxesToGizmo2D projects all 6 world axes and sorts back-to-front by depth', () => {
  // Identity camera quaternion: looking down -Z, +X right, +Y up, +Z toward viewer
  const projected = projectAxesToGizmo2D([0, 0, 0, 1], 30, 46);
  assert.equal(projected.length, 6);

  // Sorted back-to-front: -Z (depth -1) first, +Z (depth +1) last
  assert.equal(projected[0].id, '-Z');
  assert.equal(projected[projected.length - 1].id, '+Z');

  const posX = projected.find((a) => a.id === '+X')!;
  const posY = projected.find((a) => a.id === '+Y')!;
  assert.ok(Math.abs(posX.screenX - 76) < 1e-6, '+X should project to right of center');
  assert.ok(Math.abs(posX.screenY - 46) < 1e-6);
  assert.ok(Math.abs(posY.screenX - 46) < 1e-6);
  assert.ok(Math.abs(posY.screenY - 16) < 1e-6, '+Y should project above center in 2D screen coords');
});

test('computeAxisSnapCameraPos preserves orbit radius, toggles opposite axis when aligned, and avoids pole gimbal lock', () => {
  const target: [number, number, number] = [0, 2, 0];
  const current: [number, number, number] = [0, 2, 40];

  // Snap to +X: should sit at (40, 2, 0)
  const snapX = computeAxisSnapCameraPos(target, current, [1, 0, 0]);
  assert.ok(Math.abs(snapX[0] - 40) < 1e-4);
  assert.ok(Math.abs(snapX[1] - 2) < 1e-4);
  assert.ok(Math.abs(snapX[2] - 0) < 1e-4);

  // Clicking +Z while already at +Z toggles cleanly to -Z (Blender behavior)
  const toggleZ = computeAxisSnapCameraPos(target, current, [0, 0, 1]);
  assert.ok(Math.abs(toggleZ[2] - -40) < 1e-4, 'Re-clicking active +Z axis must flip to -Z');

  // Top view (+Y) adds tiny Z offset to prevent OrbitControls gimbal lock while keeping radius=40
  const topY = computeAxisSnapCameraPos(target, current, [0, 1, 0]);
  const distTop = Math.hypot(topY[0] - target[0], topY[1] - target[1], topY[2] - target[2]);
  assert.ok(Math.abs(distTop - 40) < 1e-4);
  assert.ok(Math.abs(topY[2]) > 0.01, 'Top view must keep tiny non-zero Z offset for gimbal safety');
});

test('computeScreenSpacePanDelta moves camera opposite to drag X and along drag Y in world space', () => {
  const delta = computeScreenSpacePanDelta(
    100,
    50,
    [1, 0, 0],
    [0, 1, 0],
    30,
    40,
    600
  );
  // Dragging mouse right (+100px) shifts scene right -> camera moves -X
  assert.ok(delta[0] < 0, 'Dragging right must move camera along -cameraRight');
  // Dragging mouse down (+50px) shifts scene down -> camera moves +Y
  assert.ok(delta[1] > 0, 'Dragging down must move camera along +cameraUp');
  assert.equal(delta[2], 0);
});

test('computeOrbitDeltaPos orbits smoothly around target while clamping polar angle', () => {
  const target: [number, number, number] = [0, 0, 0];
  const start: [number, number, number] = [0, 0, 30];

  const rotated = computeOrbitDeltaPos(target, start, 80, -40, 0.12, Math.PI - 0.12);
  const newDist = Math.hypot(rotated[0], rotated[1], rotated[2]);
  assert.ok(Math.abs(newDist - 30) < 1e-4, 'Orbit drag must preserve camera distance to target');
  assert.ok(rotated[0] < 0, 'Dragging right on gizmo should sweep azimuth negatively');

  // Extreme vertical drag must remain safely clamped inside [0.12, PI - 0.12]
  const clampedPole = computeOrbitDeltaPos(target, start, 0, 5000, 0.12, Math.PI - 0.12);
  const phi = Math.acos(clampedPole[1] / 30);
  assert.ok(phi >= 0.119 && phi <= Math.PI - 0.119);
});

test('computeFreeTumbleOrbit tumbles continuously past the South Pole and full 360 degrees without clamping', () => {
  const target: [number, number, number] = [0, 0, 0];
  let pos: [number, number, number] = [0, 0, 40];
  let up: [number, number, number] = [0, 1, 0];

  // Rotate vertically 180 degrees (past the South Pole to the exact opposite side of the Earth!)
  const steps = 18;
  const dyPerStep = -(Math.PI / steps) / 0.01;
  for (let i = 0; i < steps; i++) {
    const res = computeFreeTumbleOrbit(target, pos, up, 0, dyPerStep, 0.01);
    pos = res.pos;
    up = res.up;
  }

  // Should have smoothly crossed South Pole to (0, 0, -40) with up=(0, -1, 0)
  assert.ok(Math.abs(pos[2] - -40) < 1e-3, 'Must pass South Pole cleanly to opposite hemisphere');
  assert.ok(Math.abs(up[1] - -1) < 1e-3, 'Camera up vector must invert smoothly across pole');

  // Continue another 180 degrees over the North Pole back to start (full 360° loop!)
  for (let i = 0; i < steps; i++) {
    const res = computeFreeTumbleOrbit(target, pos, up, 0, dyPerStep, 0.01);
    pos = res.pos;
    up = res.up;
  }
  assert.ok(Math.abs(pos[2] - 40) < 1e-3, 'Full 360° vertical loop must return smoothly to start');
  assert.ok(Math.abs(up[1] - 1) < 1e-3);
});

test('shouldTriggerEdgePointerLock activates ONLY when pushing into a screen edge', () => {
  // Mid-screen drag never triggers pointer lock banner
  assert.equal(shouldTriggerEdgePointerLock(700, 450, 20, -15, 1440, 900), false);
  // Near right edge but moving INWARD (left) does NOT trigger pointer lock
  assert.equal(shouldTriggerEdgePointerLock(1432, 300, -10, 0, 1440, 900), false);
  // Near right edge and pushing OUTWARD (right) triggers pointer lock
  assert.equal(shouldTriggerEdgePointerLock(1432, 300, 5, 0, 1440, 900), true);
  // Near left/top/bottom edges pushing outward
  assert.equal(shouldTriggerEdgePointerLock(8, 300, -4, 0, 1440, 900), true);
  assert.equal(shouldTriggerEdgePointerLock(600, 6, 0, -3, 1440, 900), true);
  assert.equal(shouldTriggerEdgePointerLock(600, 892, 0, 4, 1440, 900), true);
});

test('wrapCursorPosition wraps toroidally across all 4 screen edges like Blender Continuous Grab', () => {
  // Right edge -> emerges from left edge
  const rightWrap = wrapCursorPosition(1435, 300, 20, 0, 1440, 900);
  assert.equal(rightWrap.x, 15);
  assert.equal(rightWrap.y, 300);
  assert.equal(rightWrap.wrappedX, true);
  assert.equal(rightWrap.wrappedY, false);

  // Left edge -> emerges from right edge
  const leftWrap = wrapCursorPosition(5, 300, -15, 0, 1440, 900);
  assert.equal(leftWrap.x, 1430);
  assert.equal(leftWrap.wrappedX, true);

  // Top & bottom edge wrap simultaneously
  const topWrap = wrapCursorPosition(700, 4, 0, -14, 1440, 900);
  assert.equal(topWrap.y, 890);
  assert.equal(topWrap.wrappedY, true);

  const bottomWrap = wrapCursorPosition(700, 895, 0, 15, 1440, 900);
  assert.equal(bottomWrap.y, 10);
  assert.equal(bottomWrap.wrappedY, true);
});

test('clampPointerDelta guards against NaN and sudden pointer-lock spikes', () => {
  assert.equal(clampPointerDelta(NaN), 0);
  assert.equal(clampPointerDelta(999, 180), 180);
  assert.equal(clampPointerDelta(-800, 180), -180);
  assert.equal(clampPointerDelta(14.5, 180), 14.5);
});


