/** Extending only the buried sulfur wall base keeps the new flat ground
 * sealed to the existing cliff. Footprints, crowns and carved gates stay fixed. */
export function groundSulfuricBorders(borders){
  for(const border of borders)if(border.region==='sulfur')border.baseZ=Math.min(border.baseZ??-85,-85);
  return borders;
}
