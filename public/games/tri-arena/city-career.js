import { CITY_DEMOLITION } from './city-construction.js';

/** Browser-independent city jobs and permanent purchases. Only finished jobs award money. */
const MAX_BALANCE = 999999999;
const validCount = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_BALANCE;
const finitePoint = point => point && [point.x, point.y, point.z].every(Number.isFinite);
export const CITY_MINING_CONTRACT = Object.freeze({ requiredOre: 24, pay: 120 });
export const DEFAULT_CITY_CAR_COLOR = '#c96845';

export const CITY_SHOP_ITEMS = Object.freeze([
  { id: 'hammer', name: 'Sledgehammer', price: 30, kind: 'tool', description: 'Break nearby blocks with repeatable hammer swings.' },
  { id: 'charge', name: 'Demolition charges', price: 90, kind: 'tool', description: 'Place explosives, then detonate them together with G.' },
  { id: 'rocket', name: 'Rocket launcher', price: 140, kind: 'tool', description: 'Fire rockets with a smaller, focused blast.' },
  { id: 'sword', name: 'Laser sword', price: 220, kind: 'tool', description: 'Slice a narrow path through blocks and close enemies.' },
  { id: 'driving', name: 'Car keys', price: 80, kind: 'permit', description: 'Drive intact parked cars with E.' },
  { id: 'car', name: 'Personal car', price: 250, kind: 'permit', description: 'Buy, paint and spawn your car at the South Plaza Garage.' },
  { id: 'worm', name: 'Earthworm lure', price: 180, kind: 'permit', description: 'Spawn giant earthworms with B, up to two at once.' },
].map(item => Object.freeze(item)));

export const CITY_JOBS = Object.freeze([
  { id: 'courier', name: 'Parcel delivery', pay: 35,
    description: 'Collect a parcel at the arrival plaza, then deliver it across the street.',
    steps: [
      { point: { x: 0, y: 0, z: 23.2 }, label: 'Collect the parcel at the arrival plaza', kind: 'pickup' },
      { point: { x: 8, y: 0, z: 20 }, label: 'Deliver the parcel to the east collection box', kind: 'delivery' },
    ] },
  { id: 'cleanup', name: 'Street cleanup', pay: 50,
    description: 'Collect three piles of scrap around the park and nearby streets.',
    steps: [
      { point: { x: -7.6, y: 0, z: 18.4 }, label: 'Collect scrap beside the arrival plaza', kind: 'scrap' },
      { point: { x: -7.6, y: 0, z: 6.4 }, label: 'Collect scrap west of the park', kind: 'scrap' },
      { point: { x: 7.6, y: 0, z: -6.4 }, label: 'Collect scrap at the north park corner', kind: 'scrap' },
    ] },
  { id: 'survey', name: 'Cave inspection', pay: 65,
    description: 'Take the park stairs underground and inspect two connected cave chambers.',
    steps: [
      { point: { x: 4, y: -8, z: 0 }, label: 'Inspect the chamber at the bottom of the park stairs', kind: 'survey' },
      { point: { x: 24, y: -8, z: 0 }, label: 'Inspect the eastern cave chamber', kind: 'survey' },
    ] },
  { id: 'mining', name: 'Dangerous copper mining', pay: CITY_MINING_CONTRACT.pay,
    description: 'Borrow a pickaxe, mine 24 copper ore blocks, then bring them to the surface. Hide from the hungry earthworm.',
    steps: [
      { point: { x: 10, y: -8, z: -5.2 }, label: 'Mine copper ore with your borrowed pickaxe', kind: 'mine' },
      { point: { x: 0, y: 0, z: 20 }, label: 'Return the ore to the surface depot and press E', kind: 'delivery' },
    ] },
  { id: 'demolition', name: 'Workshop demolition', pay: CITY_DEMOLITION.pay,
    description: 'Clear the old workshop at the construction site on the north loop.',
    steps: [
      { point: CITY_DEMOLITION.site, label: 'Demolish the marked workshop', kind: 'demolition' },
      { point: CITY_DEMOLITION.office, label: 'Check in at the construction office', kind: 'delivery' },
    ] },
].map(job => Object.freeze({ ...job,
  steps: Object.freeze(job.steps.map(step => Object.freeze({ ...step, point: Object.freeze(step.point) }))) })));

const itemsById = new Map(CITY_SHOP_ITEMS.map(item => [item.id, item]));
const jobsById = new Map(CITY_JOBS.map(job => [job.id, job]));
const result = (ok, message, extra = {}) => ({ ok, message, ...extra });

function validSave(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || saved.version !== 1
    || !validCount(saved.money) || !validCount(saved.completed) || !Array.isArray(saved.owned)
    || saved.owned.length > CITY_SHOP_ITEMS.length || new Set(saved.owned).size !== saved.owned.length
    || saved.owned.some(id => !itemsById.has(id))) return false;
  if (saved.active === null) return true;
  const active = saved.active, job = jobsById.get(active?.jobId);
  return Boolean(job && Number.isInteger(active.step) && active.step >= 0 && active.step < job.steps.length
    && (job.id !== 'mining' || Number.isInteger(active.mined) && active.mined >= 0
      && active.mined <= CITY_MINING_CONTRACT.requiredOre
      && (active.step === 0 ? active.mined < CITY_MINING_CONTRACT.requiredOre : active.mined === CITY_MINING_CONTRACT.requiredOre)));
}

export class CityCareer {
  constructor(saved) {
    this.money = 0; this.owned = new Set(); this.completed = 0; this.active = null;
    this.carColor = DEFAULT_CITY_CAR_COLOR;
    if (validSave(saved)) {
      this.money = saved.money; this.owned = new Set(saved.owned); this.completed = saved.completed;
      if (this.has('car') && isPaintColor(saved.carColor)) this.carColor = saved.carColor.toLowerCase();
      this.active = saved.active ? { jobId: saved.active.jobId, step: saved.active.step,
        ...(saved.active.jobId === 'mining' ? { mined: saved.active.mined } : {}) } : null;
    }
  }

  has(id) { return this.owned.has(id); }

  paintCar(color) {
    if (!this.has('car') || !isPaintColor(color)) return false;
    this.carColor = color.toLowerCase();
    return true;
  }

  get target() {
    if (!this.active) return null;
    const job = jobsById.get(this.active.jobId), step = job?.steps[this.active.step];
    if (!step) return null;
    const label = job.id === 'mining' && this.active.step === 0
      ? `Mine copper ore · ${this.active.mined}/${CITY_MINING_CONTRACT.requiredOre} blocks` : step.label;
    return { point: { ...step.point }, label, kind: step.kind,
      index: this.active.step, total: job.steps.length, jobName: job.name };
  }

  acceptJob(id) {
    const job = jobsById.get(id);
    if (!job) return result(false, 'That job is not available.');
    if (this.active) return result(false, 'Finish or cancel your current job first.');
    this.active = { jobId: id, step: 0, ...(id === 'mining' ? { mined: 0 } : {}) };
    return result(true, id === 'mining' ? 'PICKAXE LENT. MINE 24 COPPER ORE BLOCKS, THEN RETURN TO THE SURFACE. HIDE FROM THE EARTHWORM.'
      : id === 'demolition' ? 'HEAD TO THE NORTH LOOP WORKSHOP. PLACE CHARGES ON THE OLD BUILDING, THEN PRESS G.'
      : `${job.name} accepted. Follow the marker and press E to work.`);
  }

  cancelJob() {
    if (!this.active) return result(false, 'There is no active job to cancel.');
    this.active = null;
    return result(true, 'Job cancelled. No payment was collected.');
  }

  canInteract(player) {
    if (this.active?.step === 0 && ['mining', 'demolition'].includes(this.active.jobId)) return false;
    const target = this.target;
    return Boolean(target && finitePoint(player) && !player.flying
      && Math.hypot(player.x - target.point.x, player.z - target.point.z) <= 2.2
      && Math.abs(player.y - target.point.y) <= 2);
  }

  interact(player) {
    if (!this.active) return result(false, 'Press J to choose a job first.', { completed: false, pay: 0 });
    if (this.active.jobId === 'mining' && this.active.step === 0) return result(false, 'Click stone and copper ore with the pickaxe; E cannot collect unmined ore.', { completed: false, pay: 0 });
    if (this.active.jobId === 'demolition' && this.active.step === 0) return result(false, 'Clear the workshop before checking in.', { completed: false, pay: 0 });
    if (!this.canInteract(player)) return result(false, 'Walk closer to the job marker.', { completed: false, pay: 0 });
    const job = jobsById.get(this.active.jobId);
    this.active.step++;
    if (this.active.step < job.steps.length) return result(true, `${job.steps[this.active.step - 1].label} done. Follow the next marker.`, { completed: false, pay: 0 });
    const pay = Math.min(job.pay, MAX_BALANCE - this.money);
    this.money += pay; this.completed = Math.min(MAX_BALANCE, this.completed + 1); this.active = null;
    return result(true, `${job.name} complete. Earned $${pay}.`, { completed: true, pay });
  }

  /** Called only with ore pixels physically broken by the borrowed pickaxe. */
  recordMining(count) {
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Mined ore must be a nonnegative safe integer.');
    if (!count || this.active?.jobId !== 'mining' || this.active.step !== 0) return result(false, 'No ore collected.');
    this.active.mined = Math.min(CITY_MINING_CONTRACT.requiredOre, this.active.mined + count);
    if (this.active.mined === CITY_MINING_CONTRACT.requiredOre) {
      this.active.step = 1;
      return result(true, 'ORE BAG FULL. RETURN TO THE SURFACE DEPOT AND PRESS E FOR $120.');
    }
    return result(true, `COPPER ORE ${this.active.mined}/${CITY_MINING_CONTRACT.requiredOre}. KEEP MINING AND WATCH FOR THE EARTHWORM.`);
  }

  recordDemolition(fractionRemoved) {
    if (this.active?.jobId !== 'demolition' || this.active.step !== 0 || fractionRemoved < CITY_DEMOLITION.fraction
      || !Number.isFinite(fractionRemoved)) return false;
    this.active.step = 1;
    return true;
  }

  buy(id) {
    const item = itemsById.get(id);
    if (!item) return result(false, 'That item is not available.');
    if (this.has(id)) return result(false, `${item.name} is already owned.`);
    if (this.money < item.price) return result(false, `Earn $${item.price - this.money} more to buy ${item.name}.`);
    this.money -= item.price; this.owned.add(id);
    return result(true, `${item.name} purchased.`, { item: id });
  }

  snapshot() {
    return { version: 1, money: this.money, owned: [...this.owned], completed: this.completed,
      active: this.active ? { ...this.active } : null, ...(this.has('car') ? { carColor: this.carColor } : {}) };
  }
}

function isPaintColor(color) { return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color); }
