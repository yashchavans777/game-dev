import { WORLD } from './constants.ts';
import type { AabbCollider } from './types.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class CollisionSystem {
  private readonly colliders: AabbCollider[] = [];

  public clear(): void {
    this.colliders.length = 0;
  }

  public addBox(
    id: string,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    minY = 0,
    maxY = 3.2,
  ): void {
    this.colliders.push({ id, minX, maxX, minZ, maxZ, minY, maxY });
  }

  /**
   * Computes ground elevation for any (x, z) taking into account Floor 1,
   * the west-side staircase ramp, and the Floor 2 rear mezzanine.
   */
  public getGroundHeight(x: number, z: number, currentY: number): number {
    // On the staircase footprint: linear ramp from z=stairStartZ (y=0) to z=stairEndZ (y=floor2Y)
    if (
      x >= WORLD.stairMinX - 0.15 &&
      x <= WORLD.stairMaxX + 0.15 &&
      z <= WORLD.stairStartZ + 0.35 &&
      z >= WORLD.stairEndZ - 0.35
    ) {
      const span = WORLD.stairStartZ - WORLD.stairEndZ;
      const t = clamp((WORLD.stairStartZ - z) / span, 0, 1);
      return t * WORLD.floor2Y;
    }

    // West stair landing at Floor 2 height (north of stair top)
    if (x >= WORLD.minX && x <= WORLD.stairMaxX + 0.25 && z >= WORLD.minZ && z < WORLD.stairEndZ + 0.2) {
      if (currentY >= WORLD.floor2Y - 1.35) {
        return WORLD.floor2Y;
      }
      return WORLD.floor1Y;
    }

    // Floor 2 main mezzanine (east of stairwell, north of mezzanine railing)
    if (x > WORLD.stairMaxX && x <= WORLD.maxX && z >= WORLD.minZ && z <= WORLD.mezzanineEdgeZ) {
      if (currentY >= WORLD.floor2Y - 1.45) {
        return WORLD.floor2Y;
      }
    }

    return WORLD.floor1Y;
  }

  /**
   * Resolves horizontal circle vs AABB collisions only against boxes overlapping
   * the character's vertical span [y, y + height].
   */
  public resolve(
    x: number,
    z: number,
    y: number,
    radius: number,
    height = 1.75,
  ): { x: number; z: number } {
    let rx = x;
    let rz = z;
    const minY = y + 0.25;
    const maxY = y + height;

    // Two iterations keep corners solid and jitter-free
    for (let iter = 0; iter < 2; iter += 1) {
      for (const box of this.colliders) {
        if (maxY < box.minY || minY > box.maxY) continue;

        const nearestX = clamp(rx, box.minX, box.maxX);
        const nearestZ = clamp(rz, box.minZ, box.maxZ);
        const dx = rx - nearestX;
        const dz = rz - nearestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq >= radius * radius) continue;

        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Center fell inside box: eject out the nearest face
          const left = Math.abs(rx - box.minX);
          const right = Math.abs(box.maxX - rx);
          const top = Math.abs(rz - box.minZ);
          const bottom = Math.abs(box.maxZ - rz);
          const minFace = Math.min(left, right, top, bottom);
          if (minFace === left) rx = box.minX - radius;
          else if (minFace === right) rx = box.maxX + radius;
          else if (minFace === top) rz = box.minZ - radius;
          else rz = box.maxZ + radius;
        }
      }
    }

    // Soft outer sidewalk boundary so player never wanders off into the void
    rx = clamp(rx, WORLD.minX + radius, WORLD.maxX - radius);
    rz = clamp(rz, WORLD.minZ + radius, 13.4);

    return { x: rx, z: rz };
  }
}
