import * as THREE from 'three';
import { OWNER_CABIN, WORLD, ZONES } from './constants.ts';
import type { CameraMode, GamePhase } from './types.ts';

interface CameraAabb {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CameraFrameInput {
  dt: number;
  phase: GamePhase;
  mode: CameraMode;
  elapsed: number;
  playerPos: THREE.Vector3;
  playerFloor: 1 | 2;
  yaw: number;
  pitch: number;
  zoom: number;
  isRunning: boolean;
  isCarryingTray: boolean;
  isCarryingBox: boolean;
  nearStation: boolean;
  nearDeliverySpot: boolean;
  /** Step 18A: framed workstation camera while seated at the Owner or Cashier desk. */
  seatMode?: 'none' | 'owner' | 'cashier';
}

const WALL_PADDING = 0.4;
const MIN_COLLIDE_DIST = 1.45;
const BASE_FOLLOW_DIST = 6.0;
const BASE_FOV = 52;

/**
 * Pure slab ray-segment vs AABB intersection test.
 * Returns normalized hit distance t in [0, 1], or 1 if there is no hit.
 * Skips boxes that already contain the ray origin to prevent self-locking.
 */
function intersectSegmentAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: CameraAabb,
): number {
  if (
    ox >= box.minX &&
    ox <= box.maxX &&
    oy >= box.minY &&
    oy <= box.maxY &&
    oz >= box.minZ &&
    oz <= box.maxZ
  ) {
    return 1;
  }

  let tMin = 0;
  let tMax = 1;

  // X slab
  if (Math.abs(dx) < 1e-6) {
    if (ox < box.minX || ox > box.maxX) return 1;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - ox) * inv;
    let t2 = (box.maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return 1;
  }

  // Y slab
  if (Math.abs(dy) < 1e-6) {
    if (oy < box.minY || oy > box.maxY) return 1;
  } else {
    const inv = 1 / dy;
    let t1 = (box.minY - oy) * inv;
    let t2 = (box.maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return 1;
  }

  // Z slab
  if (Math.abs(dz) < 1e-6) {
    if (oz < box.minZ || oz > box.maxZ) return 1;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - oz) * inv;
    let t2 = (box.maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return 1;
  }

  return tMin >= 0 && tMin <= 1 ? tMin : 1;
}

/**
 * Collision-safe, context-aware camera controller for the two-floor café.
 * Reuses all scratch vectors internally so update() performs zero heap allocations.
 */
export class ProCameraController {
  private readonly occluders: CameraAabb[] = [];
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly safePos = new THREE.Vector3();
  private readonly smoothPos = new THREE.Vector3(0, 5.5, 19.5);
  private readonly smoothLook = new THREE.Vector3(0, 2.8, 4.0);

  private smoothDist = BASE_FOLLOW_DIST;
  private smoothHeight = 1.65;
  private smoothShoulder = 0.55;
  private smoothFov = BASE_FOV;
  private smoothPitchOffset = 0;
  private lastCollideDist = BASE_FOLLOW_DIST;

  constructor() {
    const H = WORLD.wallHeight + 0.35;
    // Outer shell walls (front doorway x: -2.1..2.1 left open for clean entrance sightline)
    this.occluders.push(
      { minX: -10.6, maxX: 10.6, minY: 0, maxY: H, minZ: -9.6, maxZ: WORLD.minZ + 0.12 }, // back wall
      { minX: -10.6, maxX: WORLD.minX + 0.12, minY: 0, maxY: H, minZ: -9.6, maxZ: 9.4 }, // west wall
      { minX: WORLD.maxX - 0.12, maxX: 10.6, minY: 0, maxY: H, minZ: -9.6, maxZ: 9.4 }, // east wall
      { minX: -10.6, maxX: WORLD.doorMinX + 0.08, minY: 0, maxY: H, minZ: WORLD.doorZ - 0.18, maxZ: WORLD.doorZ + 0.24 }, // front left wall
      { minX: WORLD.doorMaxX - 0.08, maxX: 10.6, minY: 0, maxY: H, minZ: WORLD.doorZ - 0.18, maxZ: WORLD.doorZ + 0.24 }, // front right wall
      // Front upper beam & storefront awning edge so camera won't bury inside facade
      { minX: -10.4, maxX: 10.4, minY: 3.85, maxY: 5.05, minZ: WORLD.doorZ - 0.15, maxZ: WORLD.doorZ + 2.15 },
      // Tall interior storage divider wall
      { minX: 4.22, maxX: 4.58, minY: 0, maxY: 3.9, minZ: -8.95, maxZ: -4.25 },
      // Floor 2 mezzanine underside / slab (prevents camera rising through floor from below)
      { minX: -6.7, maxX: 10.05, minY: WORLD.floor2Y - 0.36, maxY: WORLD.floor2Y + 0.08, minZ: -9.0, maxZ: WORLD.mezzanineEdgeZ + 0.08 },
      // West stair landing slab
      { minX: -10.05, maxX: -6.55, minY: WORLD.floor2Y - 0.36, maxY: WORLD.floor2Y + 0.08, minZ: -9.0, maxZ: -4.3 },
    );
    // Step 18A: structural support columns + front counter + menu board.
    for (const cx of [-6.5, 2.35, 9.5]) {
      this.occluders.push({
        minX: cx - 0.16,
        maxX: cx + 0.16,
        minY: 0,
        maxY: WORLD.floor2Y - 0.2,
        minZ: WORLD.mezzanineEdgeZ - 0.16,
        maxZ: WORLD.mezzanineEdgeZ + 0.16,
      });
    }
    this.occluders.push(
      // Front service counter block
      { minX: -4.3, maxX: 2.3, minY: 0, maxY: 1.65, minZ: -2.4, maxZ: -1.0 },
      // Hanging menu board above the counter
      { minX: -3.2, maxX: 1.2, minY: 2.1, maxY: 4.0, minZ: -0.68, maxZ: -0.48 },
    );
    // Step 18A: Owner glass cabin walls (keeps camera from clipping through glass/frame).
    {
      const cab = OWNER_CABIN;
      const t = cab.wallThickness;
      const y0 = WORLD.floor2Y;
      const y1 = WORLD.floor2Y + cab.height;
      this.occluders.push(
        { minX: cab.minX, maxX: cab.minX + t, minY: y0, maxY: y1, minZ: cab.minZ, maxZ: cab.maxZ },
        { minX: cab.maxX - t, maxX: cab.maxX, minY: y0, maxY: y1, minZ: cab.minZ, maxZ: cab.maxZ },
        { minX: cab.minX, maxX: cab.maxX, minY: y0, maxY: y1, minZ: cab.minZ, maxZ: cab.minZ + t },
        { minX: cab.minX, maxX: cab.doorMinX, minY: y0, maxY: y1, minZ: cab.maxZ - t, maxZ: cab.maxZ },
        { minX: cab.doorMaxX, maxX: cab.maxX, minY: y0, maxY: y1, minZ: cab.maxZ - t, maxZ: cab.maxZ },
      );
    }
  }

  public update(camera: THREE.PerspectiveCamera, input: CameraFrameInput): void {
    const dt = Math.max(0.001, Math.min(input.dt, 0.05));

    if (input.phase === 'start') {
      const sway = Math.sin(input.elapsed * 0.26) * 3.6;
      this.desiredPos.set(sway, 6.1, 21.8);
      this.desiredLook.set(0, 3.3, 4.0);
      const blend = 1 - Math.exp(-5.0 * dt);
      this.smoothPos.lerp(this.desiredPos, blend);
      this.smoothLook.lerp(this.desiredLook, blend);
      this.smoothFov += (BASE_FOV - this.smoothFov) * (1 - Math.exp(-4.5 * dt));
    } else if (input.mode === 'overview') {
      this.desiredPos.set(input.playerPos.x * 0.28 + 1.2, 19.6, 24.4);
      this.desiredLook.set(input.playerPos.x * 0.24, 1.8, 0.2);
      const blend = 1 - Math.exp(-6.5 * dt);
      this.smoothPos.lerp(this.desiredPos, blend);
      this.smoothLook.lerp(this.desiredLook, blend);
      this.smoothFov += (BASE_FOV - this.smoothFov) * (1 - Math.exp(-5.0 * dt));
    } else if (input.seatMode === 'owner' || input.seatMode === 'cashier') {
      // Step 18A: fixed over-the-shoulder workstation framing so the seated
      // character, desk and monitors/POS stay clearly visible inside the room.
      if (input.seatMode === 'owner') {
        this.desiredPos.set(
          ZONES.ownerSeat.x - 1.72,
          ZONES.ownerSeat.y + 2.32,
          ZONES.ownerSeat.z - 1.07,
        );
        this.desiredLook.set(
          ZONES.ownerSeat.x + 0.04,
          ZONES.ownerSeat.y + 1.16,
          ZONES.ownerSeat.z + 0.78,
        );
      } else {
        this.desiredPos.set(
          ZONES.cashierSeat.x - 1.88,
          ZONES.cashierSeat.y + 2.5,
          ZONES.cashierSeat.z - 1.48,
        );
        this.desiredLook.set(
          ZONES.cashierSeat.x + 0.14,
          ZONES.cashierSeat.y + 1.14,
          ZONES.cashierSeat.z + 0.24,
        );
      }
      const targetFov = 54;
      this.smoothFov += (targetFov - this.smoothFov) * (1 - Math.exp(-5.0 * dt));
      this.smoothPos.lerp(this.desiredPos, 1 - Math.exp(-6.0 * dt));
      this.smoothLook.lerp(this.desiredLook, 1 - Math.exp(-7.5 * dt));
      this.lastCollideDist = BASE_FOLLOW_DIST;
    } else {
      const isOutdoors = input.nearDeliverySpot || input.playerPos.z > WORLD.doorZ - 0.3;
      const isCarrying = input.isCarryingTray || input.isCarryingBox;

      let targetDist = BASE_FOLLOW_DIST * input.zoom;
      let targetHeight = 1.65;
      let targetShoulder = 0.52;
      let targetPitchOffset = 0;
      let targetFov = BASE_FOV;

      if (input.isRunning) {
        targetDist += 0.72;
        targetFov += 3.5;
      }
      if (input.nearStation) {
        targetDist *= 0.88;
        targetHeight += 0.42;
        targetPitchOffset += 0.08;
      }
      if (isOutdoors) {
        targetDist *= 1.1;
        targetHeight += 0.38;
        targetFov += 1.5;
      }
      if (isCarrying) {
        targetShoulder *= 0.68;
        targetHeight += 0.26;
      }

      targetFov = Math.max(48, Math.min(58, targetFov));
      const ctxBlend = 1 - Math.exp(-6.0 * dt);
      this.smoothDist += (targetDist - this.smoothDist) * ctxBlend;
      this.smoothHeight += (targetHeight - this.smoothHeight) * ctxBlend;
      this.smoothShoulder += (targetShoulder - this.smoothShoulder) * ctxBlend;
      this.smoothPitchOffset += (targetPitchOffset - this.smoothPitchOffset) * ctxBlend;
      this.smoothFov += (targetFov - this.smoothFov) * (1 - Math.exp(-5.5 * dt));

      const effectivePitch = Math.max(0.16, Math.min(0.84, input.pitch + this.smoothPitchOffset));
      const cosPitch = Math.cos(effectivePitch);
      const sinPitch = Math.sin(effectivePitch);
      const sinYaw = Math.sin(input.yaw);
      const cosYaw = Math.cos(input.yaw);
      const rightX = cosYaw;
      const rightZ = -sinYaw;

      this.desiredLook.set(
        input.playerPos.x + rightX * (this.smoothShoulder * 0.52),
        input.playerPos.y + (isCarrying ? 1.52 : 1.46),
        input.playerPos.z + rightZ * (this.smoothShoulder * 0.52),
      );
      if (input.isRunning) {
        // Subtle forward look bias while sprinting so turns feel anticipatory.
        this.desiredLook.x -= sinYaw * 0.38;
        this.desiredLook.z -= cosYaw * 0.38;
      }

      this.desiredPos.set(
        input.playerPos.x + sinYaw * cosPitch * this.smoothDist + rightX * this.smoothShoulder,
        input.playerPos.y + this.smoothHeight + sinPitch * this.smoothDist,
        input.playerPos.z + cosYaw * cosPitch * this.smoothDist + rightZ * this.smoothShoulder,
      );

      // Clamp height cleanly above floor and below interior ceiling planes
      const minFloorY = input.playerPos.y + 0.95;
      this.desiredPos.y = Math.max(minFloorY, this.desiredPos.y);

      const underMezzanine =
        input.playerFloor === 1 &&
        input.playerPos.z < WORLD.mezzanineEdgeZ + 0.8 &&
        input.playerPos.x > WORLD.stairMaxX - 0.1;
      if (underMezzanine) {
        const ceilY = WORLD.floor2Y - 0.58;
        this.desiredPos.y = Math.min(this.desiredPos.y, ceilY);
      } else if (input.playerFloor === 2) {
        const roofCeilY = WORLD.wallHeight - 0.45;
        this.desiredPos.y = Math.min(this.desiredPos.y, roofCeilY);
      }

      // Raycast from lookTarget -> desiredPos against wall/ceiling/divider occluders
      this.safePos.copy(this.desiredPos);
      const rx = this.desiredPos.x - this.desiredLook.x;
      const ry = this.desiredPos.y - this.desiredLook.y;
      const rz = this.desiredPos.z - this.desiredLook.z;
      const rayLen = Math.hypot(rx, ry, rz);

      let tHit = 1;
      if (rayLen > 0.01) {
        for (const box of this.occluders) {
          const hit = intersectSegmentAabb(
            this.desiredLook.x,
            this.desiredLook.y,
            this.desiredLook.z,
            rx,
            ry,
            rz,
            box,
          );
          if (hit < tHit) tHit = hit;
        }
      }

      let resolvedDist = rayLen;
      if (tHit < 1 && rayLen > 0.01) {
        const hitDist = rayLen * tHit;
        // Step 18A: never push past a thin occluder (e.g. structural columns) just to
        // satisfy a minimum distance — pull in toward the player instead so the
        // camera always stays on the player's side of the blocked sightline.
        const pad = Math.min(WALL_PADDING, Math.max(0.06, hitDist * 0.3));
        resolvedDist = Math.max(0.08, Math.min(MIN_COLLIDE_DIST, hitDist - pad));
        const scale = resolvedDist / rayLen;
        this.safePos.set(
          this.desiredLook.x + rx * scale,
          Math.max(minFloorY, this.desiredLook.y + ry * scale),
          this.desiredLook.z + rz * scale,
        );
      }

      // Extra indoor margin clamp so the camera stays smoothly inside the room when close to outer walls
      if (input.playerPos.z < WORLD.doorZ - 0.35) {
        this.safePos.x = Math.max(WORLD.minX + WALL_PADDING, Math.min(WORLD.maxX - WALL_PADDING, this.safePos.x));
        this.safePos.z = Math.max(WORLD.minZ + WALL_PADDING, this.safePos.z);
        if (underMezzanine) {
          this.safePos.y = Math.min(this.safePos.y, WORLD.floor2Y - 0.56);
        }
      } else {
        // Outdoors: keep camera above sidewalk/ground
        this.safePos.y = Math.max(1.25, this.safePos.y);
      }

      // Pull inward quickly when blocked to eliminate wall-clipping frames; glide back smoothly when clear
      const pullingIn = resolvedDist < this.lastCollideDist - 0.05;
      this.lastCollideDist = resolvedDist;
      const posLambda = pullingIn ? 18.0 : 8.5;
      const posBlend = 1 - Math.exp(-posLambda * dt);
      const lookBlend = 1 - Math.exp(-10.5 * dt);

      this.smoothPos.lerp(this.safePos, posBlend);
      this.smoothLook.lerp(this.desiredLook, lookBlend);
    }

    if (Math.abs(camera.fov - this.smoothFov) > 0.02) {
      camera.fov = this.smoothFov;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.smoothPos);
    camera.lookAt(this.smoothLook);
  }
}
