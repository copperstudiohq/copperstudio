import {sampleWeather} from './weather-cycle.js';

export const ARCTIC_WEATHER_STORAGE_KEY='croba.arctic-weather.v1';
export const normalizeArcticWeather=value=>value==='clear'?'clear':'changing';
export function loadArcticWeather(storage){
  try{return normalizeArcticWeather((storage===undefined?globalThis.localStorage:storage)?.getItem(ARCTIC_WEATHER_STORAGE_KEY));}catch{return 'changing';}
}
export function saveArcticWeather(value,storage){
  const mode=normalizeArcticWeather(value);
  try{(storage===undefined?globalThis.localStorage:storage)?.setItem(ARCTIC_WEATHER_STORAGE_KEY,mode);}catch{}
  return mode;
}
/** The changing schedule follows expedition time. Clear skies remain a
 * saved Arctic setting and also supply the storm-free geothermal profile. */
export function sampleArcticWeather(elapsed,mode='changing',out={}){
  sampleWeather(elapsed,out);
  if(normalizeArcticWeather(mode)==='clear')Object.assign(out,{storm:0,cloudiness:.035,wind:.06,phase:'clear'});
  return out;
}
