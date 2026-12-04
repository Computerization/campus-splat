import plates from './assets/references/frames.json';
import c3f004 from './assets/references/c3f004.webp';
import c3f035 from './assets/references/c3f035.webp';
import c3f017 from './assets/references/c3f017.webp';
import c3f081 from './assets/references/c3f081.webp';
import c3f096 from './assets/references/c3f096.webp';
import c1f067 from './assets/references/c1f067.webp';
import c1f093 from './assets/references/c1f093.webp';
import c1f063 from './assets/references/c1f063.webp';
import c1f054 from './assets/references/c1f054.webp';
import c1f010 from './assets/references/c1f010.webp';
import c1f020 from './assets/references/c1f020.webp';
import c1f026 from './assets/references/c1f026.webp';
import c1f033 from './assets/references/c1f033.webp';
import c2f000 from './assets/references/c2f000.webp';
import c2f008 from './assets/references/c2f008.webp';
import c2f021 from './assets/references/c2f021.webp';
import c2f038 from './assets/references/c2f038.webp';
import c2f047 from './assets/references/c2f047.webp';
import c5f007 from './assets/references/c5f007.webp';
import c5f020 from './assets/references/c5f020.webp';
import c5f028 from './assets/references/c5f028.webp';
import c4f005 from './assets/references/c4f005.webp';
import c4f014 from './assets/references/c4f014.webp';
import c4f024 from './assets/references/c4f024.webp';
import c4f032 from './assets/references/c4f032.webp';
import c3f037 from './assets/references/c3f037.webp';
import c3f043 from './assets/references/c3f043.webp';
import c3f047 from './assets/references/c3f047.webp';
import c3f104 from './assets/references/c3f104.webp';
import c3f144 from './assets/references/c3f144.webp';
import c1f078 from './assets/references/c1f078.webp';
import c1f081 from './assets/references/c1f081.webp';
import c2f044 from './assets/references/c2f044.webp';
import c4f025 from './assets/references/c4f025.webp';
import c5f003 from './assets/references/c5f003.webp';

const images = { c3f004, c3f035, c3f017, c3f081, c3f096, c1f067, c1f093, c1f063, c1f054, c1f010, c1f020, c1f026, c1f033, c2f000, c2f008, c2f021, c2f038, c2f047, c5f007, c5f020, c5f028, c4f005, c4f014, c4f024, c4f032, c3f037, c3f043, c3f047, c3f104, c3f144, c1f078, c1f081, c2f044, c4f025, c5f003 };

const order = ['a503','threshold','teaching-wall','desk-detail','main-gallery','photo-display','lift','window-room','landing','stairs','return-gallery','drinking-station'];
export const references = plates.frames.map(f => ({
  title: f.label, detail: f.note, group: f.group, viewId: f.id, image: images[f.image],
  credit: 'Clip ' + f.clip + ' · ' + Math.floor(f.seconds / 60) + ':' + String(f.seconds % 60).padStart(2,'0') + ' · ' + plates.clips[f.clip - 1],
}));
const matched = plates.frames.map(({id,label,group,position,target,menu,note}) =>
  ({id,label,group,position,target,menu,note,mode:'walk',near:.028,far:140,fov:68}));
export const views = [
  ...order.map(id => matched.find(v => v.id === id)),
  { id:'cutaway', label:'Whole floor · cutaway',group:'Floor plan',mode:'orbit',section:true,
    position:[-29,36,21], target:[-7,.35,-7],fitBounds:[[-23.32,-1.59,-27.05],[7.06,3.96,13.06]],fov:40,near:.12,far:190,menu:true },
  { ...matched.find(v => v.id === 'a503'),id:'splat',label:'A503 · Gaussian scan',group:'Scan comparison',menu:true,
    note:'Registered capture of A503. Select the A503 preset to compare the same camera in the reconstruction.' },
  ...matched.filter(v => !v.menu),
];
