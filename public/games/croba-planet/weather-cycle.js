/** Weather uses the same persisted, pausable expedition time as the day cycle.
 * A prepared seed makes new worlds and restored saves agree without a reroll. */
export const WEATHER_CHECK_SECONDS=120;
export const WEATHER_STORM_SECONDS=90;
export const WEATHER_FADE_SECONDS=12;
export const WEATHER_STORM_CHANCE=.20;
export const WEATHER_CLOUDY_CHANCE=.25;

const PREPARED_WEATHER_SEED=0xc20ba227;
const CLOUDY_THRESHOLD=WEATHER_STORM_CHANCE+WEATHER_CLOUDY_CHANCE;
const CLEAR_CLOUD=.12,CLOUDY_CLOUD=.62,STORM_CLOUD=.95;
const CLEAR_WIND=.12,CLOUDY_WIND=.28;
const smooth=value=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};
const cloudy=roll=>roll>=WEATHER_STORM_CHANCE&&roll<CLOUDY_THRESHOLD;

/** Stateless uniform roll in [0,1), useful for finding prepared preview events.
 * Sampling a roll never advances a generator or changes future weather.
 * @param {number} checkIndex Nonnegative integer; slot zero is not rolled by the model.
 * @returns {number}
 */
export function weatherRoll(checkIndex){
 if(!Number.isInteger(checkIndex)||checkIndex<0)throw new RangeError('Weather rolls need a nonnegative integer check index.');
 let hash=(checkIndex^PREPARED_WEATHER_SEED)>>>0;
 hash=Math.imul(hash^(hash>>>16),0x7feb352d);
 hash=Math.imul(hash^(hash>>>15),0x846ca68b);
 return((hash^(hash>>>16))>>>0)/4294967296;
}

/** @typedef {{storm:number,cloudiness:number,wind:number,
 * phase:'clear'|'cloudy'|'snowstorm',checkIndex:number,nextCheckIn:number}} WeatherSample */

/** The first 120 seconds are clear. Later checks choose 20% snowstorm,
 * 25% cloudy and 55% clear. A storm has twelve-second smooth entrance/exit
 * fades inside its ninety seconds, followed by thirty clear seconds.
 * Only the current and preceding slot are sampled: the preceding endpoint
 * keeps cloudiness/wind continuous across checks, including consecutive clouds.
 * The phase names the scheduled event, even at its zero-strength first instant.
 * Reuse `out` for allocation-free sampling in the render loop.
 * @param {number} elapsedSeconds
 * @param {Partial<WeatherSample>} [out]
 * @returns {WeatherSample}
 */
export function sampleWeather(elapsedSeconds,out={}){
 if(!out||typeof out!=='object')throw new TypeError('Weather output must be a reusable object.');
 const elapsed=Number.isFinite(elapsedSeconds)&&elapsedSeconds>0?elapsedSeconds:0;
 const checkIndex=Math.floor(elapsed/WEATHER_CHECK_SECONDS),local=elapsed%WEATHER_CHECK_SECONDS;
 const roll=checkIndex>0?weatherRoll(checkIndex):1;
 const previousRoll=checkIndex>1?weatherRoll(checkIndex-1):1;
 const isCloudy=cloudy(roll),wasCloudy=cloudy(previousRoll),isStorm=roll<WEATHER_STORM_CHANCE;
 const fade=smooth(local/WEATHER_FADE_SECONDS);
 const storm=isStorm?fade*(1-smooth((local-WEATHER_STORM_SECONDS+WEATHER_FADE_SECONDS)/WEATHER_FADE_SECONDS)):0;
 const fromCloud=wasCloudy?CLOUDY_CLOUD:CLEAR_CLOUD,toCloud=isCloudy?CLOUDY_CLOUD:CLEAR_CLOUD;
 const fromWind=wasCloudy?CLOUDY_WIND:CLEAR_WIND,toWind=isCloudy?CLOUDY_WIND:CLEAR_WIND;
 out.storm=storm;
 out.cloudiness=fromCloud+(toCloud-fromCloud)*fade+(STORM_CLOUD-CLEAR_CLOUD)*storm;
 out.wind=fromWind+(toWind-fromWind)*fade+(1-CLEAR_WIND)*storm;
 out.phase=isStorm&&local<WEATHER_STORM_SECONDS?'snowstorm':isCloudy?'cloudy':'clear';
 out.checkIndex=checkIndex;
 out.nextCheckIn=WEATHER_CHECK_SECONDS-local;
 return out;
}
