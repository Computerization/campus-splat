export function contains([left,right,near,far],x,z,margin=0) {
  return x>=left-margin && x<=right+margin && z>=near-margin && z<=far+margin;
}

export function navigation({floors,obstacles,flights}, instances) {
  const furniture=instances.map(({prefab,mount})=>{
    const w=prefab==='student-desk'?.337:.19, d=prefab==='student-desk'?.224:.16;
    return [mount.x-w,mount.x+w,mount.z-d,mount.z+d];
  });
  function canWalkAt(x,z) {
    return floors.some(r=>contains(r,x,z,.001)) &&
      !obstacles.some(r=>contains(r,x,z,.041)) && !furniture.some(r=>contains(r,x,z,.021));
  }
  function height(x,z) {
    for(const s of flights) {
      const dx=x-s.x0, dz=z-s.z0, along=dx*s.dx+dz*s.dz, across=dx*s.dz-dz*s.dx;
      if(Math.abs(across)>s.width/2 || along<0 || along>s.length+s.landing) continue;
      return Math.min(s.length/s.run,Math.floor(along/s.run)+(s.up?1:0))*s.rise*(s.up?1:-1);
    }
    return 0;
  }
  return {canWalkAt,walkFloorAt:height};
}
