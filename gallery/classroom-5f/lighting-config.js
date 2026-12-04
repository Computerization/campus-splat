/**
 * Classroom 5F Tier-2 Physical-Baked Lighting Configuration
 *
 * Keeps all classroom-specific lighting bakes, material finish profiles, and
 * window glazing boundaries scoped inside `gallery/classroom-5f/` so
 * `src/engine/lighting/` remains 100% asset-free and reusable.
 */
import plan from './assets/lighting/rig.json';
import calibration from './assets/lighting/finish-calibration.json';
import seedURL from './assets/shell/room-light.jpg';

import wallComponents from './assets/walls/components.json';

import accessURL from './assets/lighting/shadow-v3/floor-return.png';
import placedReturn from './assets/lighting/shadow-v3/assembly-return.json';
import areaURL from './assets/lighting/visibility/floor-emitters.png';
import rampURL from './assets/lighting/visibility/access-ramp.png';
import reliefURL from './assets/lighting/visibility/floor-relief.png';
import visibilityBake from './assets/lighting/visibility/bake.json';
import furnitureAccess from './assets/lighting/visibility/furniture-access.json';

import wallContactMapURL from './assets/lighting/wall-contact/attachment-visibility.png';
import wallContactAtlas from './assets/lighting/wall-contact/survey.json';

import areaAtlas from './assets/lighting/area-atlas.json';
import areaDepthURL from './assets/lighting/area-depth.png';
import diffuseVolume from './assets/lighting/diffuse-volume.json';
import proximityField from './assets/lighting/proximity-field.json';

export const classroomLightingConfig = {
  tier: 'physical-baked',
  name: '教室光场 / 模拟，非照度实测',
  background: 0xd9dedb,
  plan,
  calibration,
  seedURL,
  windows: [
    {
      x: -3.76,
      z: -1.22,
      y: 1.91,
      w: 2.22,
      h: 1.89,
      colors: ['#c6d4d7', '#cae8ff'],
      name: '半卷帘窗外 / 中性散射边界',
      normalSign: 1,
      daylightGain: 1.52,
      ceilingGain: 0.008,
    },
    {
      x: -3.77,
      z: 1.95,
      y: 1.91,
      w: 2.21,
      h: 1.90,
      colors: ['#c9d8db', '#cbe4f7'],
      name: '全下卷帘背光',
      normalSign: 1,
      daylightGain: 1.22,
      ceilingGain: 0.008,
    },
    {
      x: 5.62,
      z: 1.93,
      y: 2.11,
      w: 5.9,
      h: 1.16,
      colors: ['#b6c0c0', '#e4e7dd'],
      name: '门外有限廊道 / 近窗漫射边界',
      normalSign: -1,
      daylightGain: 0.72,
      ceilingGain: 0.008,
    },
  ],
  materials: {
    // The source material-profile file was absent from the imported gallery.
    // Keep each original material until the missing profiles are available.
    library: { profiles: {} },
    survey: wallComponents,
  },
  visibility: {
    accessURL,
    placedReturn,
    areaURL,
    rampURL,
    reliefURL,
    bake: visibilityBake,
    furniture: furnitureAccess,
  },
  wallContact: {
    mapURL: wallContactMapURL,
    atlas: wallContactAtlas,
    bounds: { minX: -3.405, maxX: 3.43, minZ: -3.42, maxZ: 3.405 },
  },
  transport: {
    layout: plan,
    descriptor: areaAtlas,
    atlasURL: areaDepthURL,
    volume: diffuseVolume,
    proximity: proximityField,
    proximityBounds: {
      min: [-3.405, 0.005, -3.42],
      span: [6.835, 2.795, 6.825],
    },
  },
  reflectionOptions: {
    bounds: { min: [-3.405, 0, -3.42], max: [3.43, 2.805, 3.405] },
    probePosition: [0, 1.55, 0.025],
    probeGain: 1.0,
    probeSize: 128,
    planarWidth: 512,
  },
};
