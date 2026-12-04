import * as THREE from 'three';
import { buildPlayground } from './playground.js';
import { buildCourtyard } from './courtyard.js';
import { createGateContext } from './gate-context.js';
import { buildGroundRoads } from './ground-roads.js';
import { buildBuildingA } from './building-a.js';
import { buildBuildingDGate } from './building-d-gate.js';
import { buildVegetationDetails } from './vegetation-details.js';

export { buildPlayground } from './playground.js';
export { buildCourtyard } from './courtyard.js';
export { createGateContext } from './gate-context.js';
export { buildGroundRoads } from './ground-roads.js';
export { buildBuildingA } from './building-a.js';
export { buildBuildingDGate } from './building-d-gate.js';
export { buildVegetationDetails } from './vegetation-details.js';

/**
 * Builds the complete Front Gate & Forecourt zone group in the exact PRNG sequence
 * required for 100% geometric parity with monolithic campus.html.
 */
export function buildGate(scene, { textures, raisedType, onAssetLoaded = () => {}, seed = 29117 } = {}) {
  const ctx = createGateContext(scene, { textures, raisedType, onAssetLoaded, seed });
  buildGroundRoads(ctx);
  buildBuildingA(ctx);
  buildBuildingDGate(ctx);
  buildVegetationDetails(ctx);
  return { finalSeed: ctx.rng.state() };
}

/**
 * Assembles the full integrated WFLA Campus 3D world (Playground + Courtyard + Gate + Connecting Earth).
 */
export function buildCampusWorld(world, renderer, {
  sportsSurfaces,
  courtyardTextures,
  gateTextures,
  raisedType,
  integrated = true,
  onAssetLoaded = () => {},
} = {}) {
  const sports = new THREE.Group();
  const garden = new THREE.Group();
  sports.name = 'Playground';
  garden.name = 'Courtyard';

  const sx = integrated ? -79 : 0;
  const sz = integrated ? -15 : 0;
  sports.position.set(sx, 0, sz);
  garden.position.set(sx + 49.05, 0, sz - 25);
  garden.rotation.y = Math.PI / 2;
  world.add(sports, garden);

  const playgroundStats = buildPlayground(sports, { textures: sportsSurfaces, onAssetLoaded });
  const courtyardStats = buildCourtyard(garden, renderer, { textures: courtyardTextures, onAssetLoaded });

  let gate = null;
  let street = null;
  let gateStats = null;
  if (integrated) {
    gate = new THREE.Group();
    gate.name = 'Gate and forecourt';
    world.add(gate);
    gateStats = buildGate(gate, { textures: gateTextures, raisedType, onAssetLoaded });
    street = gate.getObjectByName('Street context');
  }

  const earth = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    new THREE.MeshStandardMaterial({ color: '#c1c3af', roughness: 1 })
  );
  earth.rotation.x = -Math.PI / 2;
  earth.position.y = -0.25;
  earth.receiveShadow = true;
  world.add(earth);

  if (integrated) {
    const approach = new THREE.Mesh(
      new THREE.BoxGeometry(19, 0.095, 3.4),
      new THREE.MeshStandardMaterial({ color: '#b6b2a7' })
    );
    approach.position.set(-56.7, -0.024, 23.5);
    approach.receiveShadow = true;
    world.add(approach);

    const turn = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.095, 7.8), approach.material);
    turn.position.set(-65, -0.024, 21.3);
    turn.receiveShadow = true;
    world.add(turn);
  }

  return {
    sports,
    garden,
    gate,
    street,
    sx,
    sz,
    finalSeeds: {
      playground: playgroundStats.finalSeed,
      courtyard: courtyardStats.finalSeed,
      gate: gateStats?.finalSeed ?? null,
    },
  };
}
