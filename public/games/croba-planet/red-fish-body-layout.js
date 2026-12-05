/** Shared authored anatomy: render X is side, Y is up, front is -Z.
 * One nominal fish length includes the crescent head, torso and rear siphon. */
export const RED_FISH_MODEL_FRONT=-.4;
export const RED_FISH_MODEL_BACK=1.13;
export const RED_FISH_MODEL_LENGTH=RED_FISH_MODEL_BACK-RED_FISH_MODEL_FRONT;
export const RED_FISH_MODEL_CENTER=(RED_FISH_MODEL_BACK+RED_FISH_MODEL_FRONT)/2;
export const redFishLocalPoint=([x,y,z])=>[x/RED_FISH_MODEL_LENGTH,y/RED_FISH_MODEL_LENGTH,
 (z-RED_FISH_MODEL_CENTER)/RED_FISH_MODEL_LENGTH];

export const RED_FISH_FIN_LAYOUT=Object.freeze([-1,1].flatMap(side=>[
 {side,root:[side*.105,.02,.08],tip:[side*.35,.02,.35]},
 {side,root:[side*.125,.005,.38],tip:[side*.36,.005,.65]},
 {side,root:[side*.10,-.01,.65],tip:[side*.315,-.01,.92]},
]).map(fin=>Object.freeze({...fin,root:Object.freeze(fin.root),tip:Object.freeze(fin.tip)})));
export const RED_FISH_FILAMENT_ROOTS=Object.freeze([0,2,3,5].map(index=>
 Object.freeze(redFishLocalPoint(RED_FISH_FIN_LAYOUT[index].tip))));
export const RED_FISH_FILAMENT_LENGTH=.16/RED_FISH_MODEL_LENGTH;
