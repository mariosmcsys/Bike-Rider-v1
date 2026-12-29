// Traffic simulation: pooled traffic vehicles, continuous spawning, lane speeds,
// swept collision detection, overtake + close-ride detection.

import {
  LANES,
  ONCOMING_LANES,
  LANE_TYPE_WEIGHTS,
  LANE_SPEED_OFFSET,
  VEHICLE_SPECS,
  BIKE_HALF_WIDTH,
  BIKE_HALF_LENGTH,
  MIN_TRAFFIC_SPEED,
} from '../data/traffic.js';
import { createVehicleMesh, getVariantCount, getVehicleDims } from './VehicleFactory.js';
import { rand, randInt, clamp } from '../core/Utils.js';

const KMH = 1 / 3.6;
const DESPAWN_Z = 36;
const SPAWN_Z = -405;
const POOL_LIMIT = 14;

function weightedPick(table) {
  let total = 0;
  for (const [, w] of table) total += w;
  let r = Math.random() * total;
  for (const [key, w] of table) {
    r -= w;
    if (r <= 0) return key;
  }
  return table[table.length - 1][0];
}

export class Traffic {
  constructor(scene) {
    this.scene = scene;
    /** @type {Array<object>} */
    this.active = [];
    this.pools = new Map();
    this.ownCount = 0;
    this.oncomingCount = 0;

    this.targetOwn = 14;
    this.targetOncoming = 8;
    this.spawnTimer = 0.2;
    this.spawnBudget = 0;

    /** Callbacks wired by the game. */
    this.onPass = null; // (vehicle, lateralGap)
    this.onCloseRide = null; // (vehicle, lateralGap)
  }

  // ------------------------------------------------------------------ pooling

  _acquire(type, variant) {
    const key = `${type}:${variant}`;
    let pool = this.pools.get(key);
    if (!pool) {
      pool = [];
      this.pools.set(key, pool);
    }
    let group = pool.pop();
    if (!group) group = createVehicleMesh(type, variant);
    this.scene.add(group);
    return group;
  }

  _release(v) {
    this.scene.remove(v.group);
    const key = `${v.type}:${v.variant}`;
    let pool = this.pools.get(key);
    if (!pool) {
      pool = [];
      this.pools.set(key, pool);
    }
    if (pool.length < POOL_LIMIT) pool.push(v.group);
  }

  _spawn(dir, lane, z, type, speedKmh) {
    const variant = randInt(0, Math.max(0, getVariantCount(type) - 1));
    const group = this._acquire(type, variant);
    const dims = getVehicleDims(type, variant);
    const x = (dir === 1 ? LANES : ONCOMING_LANES)[lane];
    group.position.set(x, 0, z);
    group.rotation.y = dir === -1 ? Math.PI : 0;
    const v = {
      id: ++Traffic._nextId,
      type,
      variant,
      group,
      dir,
      lane,
      x,
      z,
      prevZ: z,
      speed: speedKmh * KMH,
      speedKmh,
      halfW: dims.width / 2 + 0.02,
      halfL: dims.length / 2,
      length: dims.length,
      width: dims.width,
      height: dims.height,
      passed: false,
      closeTime: 0,
      closeAwarded: false,
    };
    this.active.push(v);
    if (dir === 1) this.ownCount++;
    else this.oncomingCount++;
    return v;
  }

  _removeAt(index) {
    const v = this.active[index];
    this.active[index] = this.active[this.active.length - 1];
    this.active.pop();
    if (v.dir === 1) this.ownCount--;
    else this.oncomingCount--;
    this._release(v);
  }

  clear() {
    for (let i = this.active.length - 1; i >= 0; i--) this._removeAt(i);
    this.ownCount = 0;
    this.oncomingCount = 0;
  }

  // ------------------------------------------------------------------ spawning

  _laneBlockedCount(sampleZ, window) {
    const blockedLanes = new Set();
    for (const v of this.active) {
      if (v.dir !== 1) continue;
      if (Math.abs(v.z - sampleZ) < window) blockedLanes.add(v.lane);
    }
    return blockedLanes.size;
  }

  _trySpawnOwn(z = SPAWN_Z, safeLane = -1, safeZ = -9999) {
    // Keep at least one lane open in any longitudinal window.
    if (this._laneBlockedCount(z, 20) >= 3) return false;

    // Prefer lanes with less traffic nearby for smoother distribution
    const lanes = [0, 1, 2, 3];
    const lane = lanes[randInt(0, 3)];
    const spawnZ = z + rand(-10, 10);
    // Never drop a vehicle right on top of the rider at the start of a run.
    if (lane === safeLane && spawnZ > safeZ) return false;
    const type = weightedPick(LANE_TYPE_WEIGHTS[lane]);
    const spec = VEHICLE_SPECS[type];
    const speedKmh = clamp(rand(spec.speed[0], spec.speed[1]) + LANE_SPEED_OFFSET[lane], MIN_TRAFFIC_SPEED, 122);

    for (const v of this.active) {
      if (v.dir !== 1 || v.lane !== lane) continue;
      const dz = v.z - spawnZ;
      if (Math.abs(dz) < 22) return false;
      // If the new vehicle is faster than one ahead of it, make sure it won't pile in immediately.
      if (dz > 0) {
        const closing = (speedKmh - v.speedKmh) * KMH;
        if (closing > 0 && dz < 24 + closing * 7) return false;
      }
    }
    this._spawn(1, lane, spawnZ, type, speedKmh);
    return true;
  }

  _trySpawnOncoming(z = SPAWN_Z - 25) {
    const lane = randInt(0, 3);
    const spawnZ = z + rand(-14, 14);
    for (const v of this.active) {
      if (v.dir !== -1 || v.lane !== lane) continue;
      if (Math.abs(v.z - spawnZ) < 32) return false;
    }
    const type = weightedPick(LANE_TYPE_WEIGHTS[lane]);
    const spec = VEHICLE_SPECS[type];
    const speedKmh = clamp(rand(spec.speed[0], spec.speed[1]) + LANE_SPEED_OFFSET[lane] + 4, 48, 118);
    this._spawn(-1, lane, spawnZ, type, speedKmh);
    return true;
  }

  /**
   * Fill the highway ahead with an initial set of vehicles.
   * `safeLane` / `safeZ` keep one lane (the rider's) clear closer than safeZ (player Z units).
   */
  seed({ own = 10, oncoming = 6, zMin = -440, zMax = -85, safeLane = -1, safeZ = -9999 } = {}) {
    let spawned = 0;
    let attempts = 0;
    while (spawned < own && attempts < own * 18) {
      attempts++;
      if (this._trySpawnOwn(zMin + Math.random() * (zMax - zMin), safeLane, safeZ)) spawned++;
    }
    spawned = 0;
    attempts = 0;
    while (spawned < oncoming && attempts < oncoming * 12) {
      attempts++;
      if (this._trySpawnOncoming(zMin - 30 + Math.random() * (zMax - zMin))) spawned++;
    }
  }

  // ------------------------------------------------------------------ per-frame

  /**
   * @param {number} dt
   * @param {number} playerSpeed m/s
   * @param {{bikeX?: number, collide?: boolean, spawn?: boolean, bikeSpeedKmh?: number}} opts
   * @returns {object|null} colliding vehicle (when collide=true)
   */
  update(dt, playerSpeed, opts = {}) {
    const { bikeX = 0, collide = false, spawn = true } = opts;
    let collision = null;

    for (let i = this.active.length - 1; i >= 0; i--) {
      const v = this.active[i];
      v.prevZ = v.z;
      if (v.dir === 1) {
        v.z += (playerSpeed - v.speed) * dt;
      } else {
        v.z += (playerSpeed + v.speed) * dt;
      }
      v.group.position.z = v.z;

      if (v.z > DESPAWN_Z) {
        this._removeAt(i);
        continue;
      }

      if (v.dir === 1) {
        if (collide) {
          // Swept AABB along Z so fast relative speeds can never tunnel through the bike.
          const zOverlap = v.z + v.halfL + BIKE_HALF_LENGTH >= 0 && v.prevZ - v.halfL - BIKE_HALF_LENGTH <= 0;
          const xOverlap = Math.abs(v.x - bikeX) < v.halfW + BIKE_HALF_WIDTH - 0.06;
          if (zOverlap && xOverlap) {
            collision = v;
            // Move it visually just in front of the camera and stop processing.
            return collision;
          }
        }

        // Overtake: vehicle centre crosses from ahead of the rider to behind.
        if (v.prevZ < 0 && v.z >= 0) {
          v.passed = true;
          const gap = Math.abs(v.x - bikeX) - (v.halfW + BIKE_HALF_WIDTH);
          if (this.onPass) this.onPass(v, gap);
        }

        // Close-riding bonus: stay alongside a vehicle for a moment with a small lateral gap.
        // Needs a similar speed too, so merely blasting past in the next lane (a near miss or
        // close call) doesn't auto-award it — you have to actually ride alongside.
        if (collide && !v.closeAwarded) {
          const beside = Math.abs(v.z) < v.halfL + 1.15;
          const gap = Math.abs(v.x - bikeX) - (v.halfW + BIKE_HALF_WIDTH);
          const matched = Math.abs(playerSpeed - v.speed) < 5.0;
          if (beside && matched && gap > 0 && gap < 1.15) {
            v.closeTime += dt;
            if (v.closeTime >= 0.45) {
              v.closeAwarded = true;
              if (this.onCloseRide) this.onCloseRide(v, gap);
            }
          } else if (!beside) {
            v.closeTime = Math.max(0, v.closeTime - dt * 0.5);
          }
        }
      }
    }

    // Endless spawning: top up toward targets every tick.
    if (spawn) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0.14;
        if (this.ownCount < this.targetOwn) this._trySpawnOwn();
        if (this.oncomingCount < this.targetOncoming) this._trySpawnOncoming();
      }
    }

    return collision;
  }
}

Traffic._nextId = 0;
