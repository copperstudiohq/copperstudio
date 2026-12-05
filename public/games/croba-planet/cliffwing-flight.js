const TAU=Math.PI*2;
const clamp=(value,low=0,high=1)=>Math.max(low,Math.min(high,value));
const smooth=value=>{const t=clamp(value);return t*t*(3-2*t);};

/** A fast, extended power stroke and a slower, partially folded recovery.
 * Both joins have zero angular velocity, including the phase wrap. */
export function cliffwingStroke(phase){
 const cycle=((phase/TAU)%1+1)%1;
 return cycle<.42?.64-1.18*smooth(cycle/.42):-.54+1.18*smooth((cycle-.42)/.58);
}

/** Power builds before a flap burst and fades into the glide. The simulation
 * clock and existing saved pose are authoritative; render time is never used.
 * @param {object} actor
 */
export function cliffwingFlightWeights(actor,out={}){
 const perched=actor.mode==='perched',landing=clamp(actor.perchBlend??0);
 let power=actor.mode==='glide'?0:1;
 if(Number.isFinite(actor.flightTime)){
  const cycle=((actor.flightTime-1.5)%12+18)%12-6;
  power=1-smooth((Math.abs(cycle)-1.0)/1.25);
 }
 if(actor.mode==='carry')power=Math.max(power,.90);
 if(actor.mode==='swoop')power=Math.max(power,.30+clamp(actor.pitch??0,0,.5));
 const fold=perched?1:smooth((landing-.45)/.55)*(1-smooth((actor.speed??0)/180))*.96;
 out.power=perched?0:power;out.fold=fold;out.flare=landing*(1-fold);return out;
}

/** Joint angles for one of the four wings. The outer joint follows the
 * shoulder with a phase lag, and sweeps back on the unloaded recovery.
 * A reusable output object keeps the renderer allocation-free.
 */
export function sampleCliffwingWingPose(actor,pair,side,reducedMotion=false,out={}){
 const weights=cliffwingFlightWeights(actor,out),phase=reducedMotion?0:(actor.flapPhase??0)-pair*.66;
 const power=weights.power,fold=weights.fold,flare=weights.flare;
 const stroke=cliffwingStroke(phase),lag=cliffwingStroke(phase-.38);
 const recovery=smooth(Math.max(0,Math.sin(phase-Math.PI*.84)));
 const correction=reducedMotion?0:clamp(actor.bank??0,-.5,.5)*side*.075;
 const flutter=reducedMotion?0:Math.sin(phase*.37+pair*.7)*.018;
 const glide=.09+flutter+correction;
 const flyingFlap=reducedMotion?.09:glide+(stroke*(pair?.42:.50)-glide)*power;
 const flyingFlex=reducedMotion?.015:((lag-stroke)*.40-.15*recovery)*power+.025*(1-power);
 const flyingSweep=(reducedMotion?.02:.18*recovery*power)+flare*.26;
 out.flap=flyingFlap+( .86-flyingFlap)*fold+flare*.12*(1-fold);
 out.flex=flyingFlex+(-.60-flyingFlex)*fold;
 out.sweep=flyingSweep+(1.10-flyingSweep)*fold;
 out.twist=reducedMotion?0:(-.06*recovery+.035*Math.sin(phase-.3))*power*(1-fold);
 return out;
}
