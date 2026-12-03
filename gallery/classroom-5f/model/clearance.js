/** A conservative body footprint for the walk tool, NOT a modification to the scan. */
import layout from '../assets/furniture/layout.json';
import props from '../assets/props/fit.json';
const rect=(x,z,hx,hz,yaw=0)=>({x,z,hx,hz,c:Math.cos(yaw),s:Math.sin(yaw)});
const furniture=[];
for(const p of layout.desks)furniture.push(rect(p.x,p.z,p.width/2,p.depth/2,p.yaw));
for(const p of layout.chairs){const c=Math.cos(p.yaw),s=Math.sin(p.yaw);furniture.push(rect(p.backX-.213*s,p.backZ-.213*c,.207,.215,p.yaw));}
furniture.push(rect(.26,-1.95,.36,.25)); // lectern
furniture.push(rect(-3.14,.96,.28,2.49)); // low cubby wall
// The source shows an open leaf extending diagonally INTO the room, not a door straight across the opening.
furniture.push(rect(2.86,-2.49,.59,.036,-.552));
for(const [name,b] of Object.entries(props.bags||{})){if(name==='backpack-desk')continue;const pts=b.ring.flat(),xs=pts.map(a=>a[0]),zs=pts.map(a=>a[1]);const l=Math.min(...xs),r=Math.max(...xs),n=Math.min(...zs),s=Math.max(...zs);furniture.push(rect((l+r)/2,(n+s)/2,(r-l)/2,(s-n)/2));}
const radius=.145;
export function canWalkAt(x,z){if(x<-2.99||x>2.98||z<-2.95||z>3.00)return false;return furniture.every(b=>{const dx=x-b.x,dz=z-b.z,u=Math.abs(b.c*dx-b.s*dz)-b.hx,v=Math.abs(b.s*dx+b.c*dz)-b.hz;return Math.hypot(Math.max(0,u),Math.max(0,v))>=radius;});}
export function nearestWalkPoint(x,z){if(canWalkAt(x,z))return[x,z];let best=null,dmin=Infinity;for(let iz=-2.9;iz<=2.98;iz+=.10)for(let ix=-2.95;ix<=2.95;ix+=.10){const ds=(x-ix)**2+(z-iz)**2;if(ds<dmin&&canWalkAt(ix,iz)){dmin=ds;best=[ix,iz];}}return best||[-.76,-.32];}
