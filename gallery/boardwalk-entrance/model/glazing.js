/** Transparent, zero-optical-thickness sheet, mounted on each real sash plane.
 * The corridor geometry supplies the transmitted image; the single world-space
 * environment supplies the reflection. There is no baked window view, depth
 * reprojection, parallax box, camera-position lookup or animated texture UV.
 * KHR_materials_transmission + KHR_materials_ior carry the same model to GLB.
 */
export async function makeGalleryGlass(T, renderer) {
  const glass=new T.MeshPhysicalMaterial({
    name:'廊窗玻璃 · 微青色薄层透射',color:0xc4e8f7,metalness:0,
    roughness:.032,ior:1.52,transmission:1,thickness:0,
    opacity:1,transparent:false,depthWrite:false,side:T.DoubleSide,
    // Do not count the back side of a zero-thickness sheet as a second pane.
    forceSinglePass:true,specularIntensity:1,envMapIntensity:1,
  });
  glass.userData.glazing=true;
  // At zero thickness Three samples the actual geometry at the same screen
  // point, not a displaced screen UV. Keep trim and rails sharp at grazing angles.
  if(renderer && 'transmissionResolutionScale' in renderer)renderer.transmissionResolutionScale=.75;
  return glass;
}
