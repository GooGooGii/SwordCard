import { expeditionActSeed, expeditionActThreeMap, expeditionActTwoMap } from "./expeditionMap";
import { expeditionActCount, trialAct, trialRelicCap, ACT_VIGOR_MAX_HP } from "./expeditionActs";
import { pickActThreeEncounter } from "./expeditionActThree";
import { z } from "zod";
import { stockTrialShop, type TrialState } from "./run";
import { VARIETY_RELIC_IDS,varietyRelicsFor,isVarietyRelic,discountedRemoval } from "./expeditionRelicVariety";
import { ALL_SUPPLY_RELIC_IDS, shopSupplySeed, shopSuppliesValid } from "./expeditionSupplyShop";
import type { CardDef, ContentDb, Trigger } from "../types";
import { ALL_TRIAL_POTION_IDS,isVarietyPotion } from "./expeditionPotions";
import { CLASS_PROFILES, CLASS_REWARDS, CLASS_CARD_IDS, CLASS_STARTER_RELIC_IDS, classCards, isExpeditionClassCard } from "./expeditionClasses";
import { isExpeditionV2CardId } from "./expeditionCardSet";
import { EXPEDITION_V2_RELIC_IDS, isExpeditionV2Relic } from "./expeditionRelics";
import { poolV4CardLegal, poolV4Offerable, poolV4SupplySeed, v4RemovePrice, V4_PITY_MAX } from "./expeditionPoolV4";
import { isPoolV4Token, poolV4Cards } from "./expeditionPoolV4Cards";
import {poolV5Cards} from "./expeditionPoolV5Cards";
import {martialCards} from "./expeditionMartial";
import {mechanistCards} from "./expeditionMechanist";
import {expansionCards,isExpansionCard} from "./expeditionExpansionCards";
import { V4_FIRE_BUDGET } from "../battle/effectsV4";
import { cardDef } from "../cards";
import { VARIETY_ENEMIES, MANTIS_RECOVER_MOVE, encounterVariety, isVarietyEnemy, validEnemyVariety, varietyEnemyAct } from "./expeditionEncounterVariety";

const LI_XIAOYAO = "li_xiaoyao" as const;
/** Upper bound for v3 edge/ink stacks in a save: far above anything a real fight builds, low enough to stop forged damage. */
export const V3_STACK_MAX = 999;
const PREFIX = /^(tr_|trial_|expedition_)/;

const uint = z.int().min(0);
const id = z.string().min(1);
// Only trial potions may exist here; formal potion ids are rejected on purpose.
const potionId = z.enum(ALL_TRIAL_POTION_IDS);
const card = z.object({ uid: uint, defId: id, upgraded: z.boolean() });
const status=z.object({strength:z.int(),weak:uint,vulnerable:uint,poison:uint,stun:uint.optional(),seal:uint.optional(),sleep:uint.optional(),confuse:uint.optional(),steady:uint.optional()});
const intent = z.object({ moveId: id, target: uint.nullable(), cancelled: z.boolean(), halved: z.boolean() });

const enemy = z.object({
  uid: uint, defId: id, hp: uint, maxHp: z.int().min(1), block: uint, status,
  breakStacks: uint, breakThreshold: uint, breakTriggeredThisTurn: z.boolean(),
  intent: intent.nullable(), moveCursor: uint, phase2: z.boolean(), stolen: uint, dead: z.boolean(),
  history: z.array(id).max(2).optional(),
  // Only the four reactive variety enemies carry this; validEnemyVariety (below) checks it against defId.
  variety: z.object({ rule: z.enum(["flight", "skillPunish", "reflect", "timeLimit"]), count: uint.max(6), spent: z.boolean(), recover: z.literal(true).optional() }).strict().optional(),
});

const member = z.object({
  charId: z.literal(LI_XIAOYAO), hp: uint, maxHp: z.int().min(1), block: uint, status, counter: uint, downed: z.boolean(),
});

const battle = z.object({
  rng: z.int(), turn: uint, qi: uint, maxQi: uint, handSize: uint,
  draw: z.array(card), hand: z.array(card), discard: z.array(card), exhaust: z.array(card),
  nextUid: uint, party: z.array(member).min(1), enemies: z.array(enemy).min(1),
  chain: z.object({ last: z.null(), count: uint }),
  comboGauge: uint, comboMax: uint, lastOwner: z.literal(LI_XIAOYAO).nullable(), gu: uint,
  flyingSwords: z.array(z.object({ amount: z.number().min(0), targetUid: uint.nullable() })),
  loot: z.array(id), coinsGained: z.int(), survive: z.int().nullable(),
  outcome: z.literal("ongoing"), enemyHpScale: z.number().positive(),
  // Legacy modes never carry powers (checked below); only v4 battles may, and each must equal its card's definition.
  powers: z.array(z.object({ id, name: z.string(), source: z.literal("card"), owner: z.literal(LI_XIAOYAO).nullable(), triggers: z.array(z.custom<Trigger>(() => true)), counters: z.array(uint) })).optional(),
  potions: z.array(potionId.nullable()).optional(),
  stacks: z.record(z.string(), z.number()).optional(),
  purse: z.int().optional(),
  v4: z.object({ tally: z.object({ cards: uint, attacks: uint, discards: uint }), fires: uint.max(V4_FIRE_BUDGET + 1), keepBlock: z.literal(true).optional() }).optional(),
  v5: z.object({retainOnce:z.array(uint).max(100),discounts:z.record(z.string().regex(/^\d+$/),uint.min(1).max(20))}).optional(),
  itemState:z.object({owned:z.array(z.enum(VARIETY_RELIC_IDS)).max(12),spent:z.array(z.enum(VARIETY_RELIC_IDS)).max(12),attacks:uint,skills:uint,turn:uint.min(1)}).optional(),
  v7:z.object({stance:z.enum(["neutral","calm","wrath","insight"]),insight:uint.max(17),enlightenmentTurn:uint.min(1).nullable(),starterUsed:z.boolean()}).optional(),
  v6:z.object({slots:z.array(z.object({uid:uint.min(1),kind:z.enum(["wood","lantern","wheel"]),ticks:uint.max(1)})).max(5),capacity:uint.min(3).max(5),tune:uint.max(3),nextUid:uint.min(1)}).optional(),
});

const node = z.object({
  id, row: uint, lane: uint,
  kind: z.enum(["start", "battle", "elite", "camp", "shop", "event", "boss"]),
  exits: z.array(id), encounter:z.enum(["marshal","monolith","twins"]).optional(),
});

const build = z.enum(["blade", "talisman","mechanist","martial"]);
const stateSchema = z.object({
  phase: z.enum(["battle", "loot", "reward", "route", "camp", "shop", "event", "relic", "act", "won", "lost"]),
  seed: z.int(), build, floor: uint, hp: uint, maxHp: z.int().min(1), gold: uint,
  deck: z.array(card), nextUid: uint,
  battle: battle.nullable().default(null),
  rewards: z.array(id),
  path: z.array(z.enum(["safe", "shop", "elite"])),
  relics: z.array(z.enum(["sword", "guard", "qi","edge","ink",...EXPEDITION_V2_RELIC_IDS,...CLASS_STARTER_RELIC_IDS,...VARIETY_RELIC_IDS])).max(12),
  carry:z.object({edge:uint.max(3),ink:uint.max(2)}).optional(),
  track: z.enum(["safe", "shop", "elite", "normal"]),
  note: z.string(),
  events: z.array(z.never()).length(0),
  loot: z.object({ coins: uint, relic: z.boolean(), potion: potionId.optional() }).nullable().default(null),
  potions: z.array(potionId.nullable()).length(3).optional(),
  // Absent = normal expedition. Only 1|2|3 are valid; 0 is never stored.
  challenge: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  shop: z.object({
    offers: z.array(z.object({ id, price: uint, sold: z.boolean() })),
    removePrice: uint, removed: z.boolean(),
    supplies:z.object({relics:z.array(z.object({id:z.enum(ALL_SUPPLY_RELIC_IDS),price:uint,sold:z.boolean()})).max(3),potions:z.array(z.object({id:potionId,price:uint,sold:z.boolean()})).length(3)}).optional(),
  }).nullable().default(null),
  expedition: z.object({
    map: z.object({ seed: z.int(), rows: z.array(z.array(node).min(1).max(3)).length(12),relicSet:z.literal("expanded").optional(),act:z.union([z.literal(2),z.literal(3)]).optional() }),
    path: z.array(id).max(11),
    // Absent = v1 card pool. Only "v2" is valid; "v1" is never stored.
    cardSet: z.literal("v2").optional(),
    // Absent = old relic pool and full-list offer. Only "v2" is valid; "v1" is never stored.
    relicSet: z.literal("v2").optional(),
    length: z.enum(["long","epic"]).optional(),
    classSet: z.literal("v3").optional(),
    poolSet: z.enum(["v4","v5","v6","v7"]).optional(),
    eventSet:z.literal("choice").optional(),
    eventBreadthSet:z.literal("breadth").optional(),
    itemSet:z.literal("variety").optional(),
    encounterSet:z.literal("variety").optional(),
    cardExpansionSet:z.literal("expanded").optional(),
    v4: z.object({ pity: uint.max(V4_PITY_MAX), removals: uint.max(40) }).optional(),
  }),
});

type Card = z.infer<typeof card>;
type State = z.infer<typeof stateSchema>;
type Battle = z.infer<typeof battle>;
type Expedition = State["expedition"];

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function find(tdb: unknown, key: string, key2: string): unknown {
  if (!isObj(tdb)) return undefined;
  const tbl = tdb[key];
  if (tbl instanceof Map) return tbl.get(key2);
  if (Array.isArray(tbl)) return tbl.find((x) => isObj(x) && x.id === key2);
  if (isObj(tbl) && Object.hasOwn(tbl, key2)) return tbl[key2];
  return undefined;
}

function legal(tdb: unknown, key: string, key2: string): boolean {
  return PREFIX.test(key2) && find(tdb, key, key2) !== undefined;
}

function moveIds(def: unknown): Set<string> {
  const out = new Set<string>();
  const moves = isObj(def) ? def.moves : undefined;
  if (Array.isArray(moves)) {
    for (const m of moves) {
      if (typeof m === "string") out.add(m);
      else if (isObj(m) && typeof m.id === "string") out.add(m.id);
    }
  } else if (isObj(moves)) {
    for (const k of Object.keys(moves)) out.add(k);
  }
  return out;
}

function uniqueUids(cards: Card[], limit: number): boolean {
  const seen = new Set<number>();
  for (const c of cards) {
    if (c.uid >= limit || seen.has(c.uid)) return false;
    seen.add(c.uid);
  }
  return true;
}

/** True when any card the save mentions belongs to the v2 set (deck, offers, shop, battle piles, battle loot). */
function mentionsV2Card(s: State): boolean {
  const ids = [
    ...s.deck.map((c) => c.defId), ...s.rewards, ...(s.shop?.offers.map((o) => o.id) ?? []),
    ...(s.battle ? [...s.battle.draw, ...s.battle.hand, ...s.battle.discard, ...s.battle.exhaust].map((c) => c.defId).concat(s.battle.loot) : []),
  ];
  return ids.some(isExpeditionV2CardId);
}

function validMap(e: Expedition, floor: number): boolean {
  const rows = e.map.rows;
  const byId = new Map<string, z.infer<typeof node>>();
  for (let r = 0; r < rows.length; r++) {
    const lanes = new Set<number>();
    for (const n of rows[r]!) {
      if (n.row !== r || n.lane>2 || n.id!==r+":"+n.lane || byId.has(n.id) || lanes.has(n.lane)) return false;
      if ((n.kind === "start") !== (r === 0) || (n.kind === "boss") !== (r === rows.length - 1)) return false;
      if (n.encounter === "marshal" && (e.map.act||r!==6||n.lane!==2||n.kind!=="elite")) return false;
      if ((n.encounter === "monolith" || n.encounter === "twins") && (e.map.act!==3||n.kind!=="boss")) return false;
      byId.set(n.id, n);
      lanes.add(n.lane);
    }
  }
  for (const n of byId.values()) {
    const last = n.row === rows.length - 1;
    if (last !== (n.exits.length === 0) || new Set(n.exits).size !== n.exits.length) return false;
    for (const x of n.exits) {
      const to = byId.get(x);
      if (!to || to.row !== n.row + 1 || Math.abs(to.lane - n.lane) > 1) return false;
    }
  }
  if(rows[0]!.length!==1||rows[11]!.length!==1||e.path.length!==floor)return false; const nodes=[rows[0]![0],...e.path.map(p=>byId.get(p))];
  if (nodes.some((n) => !n) || nodes[0]!.row !== 0) return false;
  for (let i = 1; i < nodes.length; i++) {
    if (!nodes[i - 1]!.exits.includes(nodes[i]!.id)) return false;
  }
  return nodes[nodes.length - 1]!.row === floor;
}

function validBattle(s: State, b: Battle, tdb: unknown): boolean {
  // With a run inventory the battle must carry exactly the same bottles; legacy saves may only hold empty slots.
  if (s.potions) {
    if (!b.potions || b.potions.length !== s.potions.length || b.potions.some((p, i) => p !== s.potions![i])) return false;
  } else if (b.potions?.some((p) => p !== null)) return false;
  const cards = [...b.draw, ...b.hand, ...b.exhaust, ...b.discard];
  if (!uniqueUids(cards, b.nextUid) || !cards.every((c) => legal(tdb, "cards", c.defId))) return false;
  if (!b.loot.every((c) => legal(tdb, "cards", c)&&!c.startsWith("tr_a2_")&&!c.startsWith("tr_a3_"))) return false;
  const act2=s.expedition.map.act===2,act3=s.expedition.map.act===3;
  if(cards.some(c=>c.defId.startsWith("tr_a2_")&&(!act2||c.upgraded)))return false;
  if(cards.some(c=>c.defId.startsWith("tr_a3_")&&(!act3||c.upgraded)))return false;
  if((act2||act3)&&b.enemies.length>3)return false;
  // Class mode (v3) only: edge/ink are the only stacks its cards and relics produce; bound them to a sane integer.
  if(!validPoolV4Battle(s,b,tdb))return false;
  if(s.expedition.classSet==="v3"&&b.stacks&&!Object.entries(b.stacks).every(([k,v])=>(k==="trial_edge"||k==="trial_ink")&&Number.isInteger(v)&&v>=0&&v<=V3_STACK_MAX))return false;

  const chars = new Set(b.party.map((p) => p.charId));
  const li = b.party.filter((p) => p.charId === LI_XIAOYAO);
  if (b.party.length!==1 || li.length !== 1) return false;
  if (li[0]!.hp !== s.hp || li[0]!.maxHp !== s.maxHp || s.hp < 1) return false;
  if (b.party.some((p) => p.hp > p.maxHp)) return false;
  if (b.lastOwner !== null && !chars.has(b.lastOwner)) return false;

  const uids = new Set<number>();
  for (const e of b.enemies) {
    if (uids.has(e.uid) || e.hp > e.maxHp || e.dead !== (e.hp === 0)) return false;
    uids.add(e.uid);
    const fresh = isVarietyEnemy(e.defId);
    // The six variety enemies live under expedition_x_ and only in an encounterSet run, in the act they were authored for.
    if (!legal(tdb, "enemies", e.defId)||(!fresh&&(e.defId.startsWith("expedition_a2_")!==act2||e.defId.startsWith("expedition_a3_")!==act3))) return false;
    if (fresh&&(s.expedition.encounterSet!=="variety"||varietyEnemyAct(e.defId)!==(act3?3:act2?2:1))) return false;
    if (!validEnemyVariety(e.defId, e.variety)) return false;
    if (e.variety?.recover&&!e.dead&&e.intent&&e.intent.moveId!==MANTIS_RECOVER_MOVE) return false;
    const moves = moveIds(find(tdb, "enemies", e.defId));
    if (e.intent && (!moves.has(e.intent.moveId) || (e.intent.target !== null && e.intent.target >= b.party.length))) return false;
    if (e.history && !e.history.every((m) => moves.has(m))) return false;
  }
  if (b.enemies.every((e) => e.dead)) return false;
  // Variety enemies may only stand where the seeded selector put them for the node being fought.
  if (b.enemies.some((e) => isVarietyEnemy(e.defId))) {
    const at = s.expedition.path.at(-1), node = s.expedition.map.rows.flat().find((n) => n.id === at), formation = node ? encounterVariety(node, s.expedition.map) : null;
    if (!formation || b.enemies.some((e) => isVarietyEnemy(e.defId) && !formation.includes(e.defId))) return false;
  }
  // The act-3 boss fight must be the variant stamped on the boss node (no summons there).
  const at = s.expedition.path.at(-1), boss = act3 && s.floor === 11 ? s.expedition.map.rows[11]?.find((n) => n.id === at) : undefined;
  if (boss && b.enemies.some((e) => !pickActThreeEncounter(boss).includes(e.defId))) return false;
  return b.flyingSwords.every((f) => f.targetUid === null || uids.has(f.targetUid));
}

/** v4 battle fields: absent in every other mode; in v4 the tally, purse and powers must be what the engine could have produced. */
function validPoolV4Battle(s: State, b: Battle, tdb: unknown): boolean {
  const v7=s.expedition.poolSet==="v7",v6=s.expedition.poolSet==="v6",v5=s.expedition.poolSet==="v5"||v6||v7,v4=s.expedition.poolSet==="v4"||v5;
  if(v6!==!!b.v6||v7!==!!b.v7||(s.expedition.itemSet==="variety")!==!!b.itemState)return false;
  if(b.itemState){const items=b.itemState,owned=s.relics.filter(isVarietyRelic);if(items.turn!==b.turn||JSON.stringify(items.owned)!==JSON.stringify(owned)||new Set(items.spent).size!==items.spent.length||items.spent.some(x=>!items.owned.includes(x)))return false;}
  if(b.v7&&(b.v7.enlightenmentTurn!==null&&b.v7.enlightenmentTurn>b.turn||b.v7.stance==="insight"&&b.v7.enlightenmentTurn!==b.turn))return false;
  if(b.v6&&(b.v6.slots.length>b.v6.capacity||new Set(b.v6.slots.map(c=>c.uid)).size!==b.v6.slots.length||b.v6.slots.some(c=>c.uid>=b.v6!.nextUid||(c.kind!=="wheel"&&c.ticks!==0))))return false;
  if(v5!==!!b.v5)return false;
  if(b.v5){const cards=[...b.hand,...b.draw,...b.discard,...b.exhaust],ids=new Set(cards.map(c=>c.uid));if(new Set(b.v5.retainOnce).size!==b.v5.retainOnce.length||!b.v5.retainOnce.every(uid=>ids.has(uid))||!Object.entries(b.v5.discounts).every(([uid,amount])=>{const c=cards.find(x=>x.uid===Number(uid));return !!c&&String(c.uid)===uid&&amount<=cardDef(tdb as ContentDb,c).cost;}))return false;}
  if (!v4) return !b.v4 && !b.powers?.length;
  if (!b.v4 || b.v4.tally.attacks > b.v4.tally.cards || b.purse !== s.gold + b.coinsGained) return false;
  for (const p of b.powers ?? []) {
    // Shape of each trigger is not parsed field by field: it must serialize identically to the card's own definition.
    const def = find(tdb, "cards", p.id) as CardDef | undefined;
    if (!def || def.type !== "power" || !poolV4CardLegal(s.build, p.id, false,s.expedition.poolSet,s.expedition.cardExpansionSet==="expanded") || p.counters.length !== p.triggers.length) return false;
    const db = { cards: { [p.id]: def } } as unknown as ContentDb;
    const same = [false, true].some((up) => { const d = cardDef(db, p.id, up); return d.name === p.name && JSON.stringify(d.power?.triggers ?? []) === JSON.stringify(p.triggers); });
    if (!same || p.owner !== def.owner) return false;
  }
  return !b.v4.keepBlock || !!b.powers?.some((p) => p.id === "tr_v4_b_mountain");
}

export function parseExpeditionSnapshot(value: unknown, db: ContentDb): TrialState | null {
  try {
    const raw = isObj(value) && value.version === 2 && "state" in value ? value.state : value;
    const parsed = stateSchema.safeParse(raw);
    if (!parsed.success) return null;
    const s = parsed.data;
    const newClass=s.expedition.classSet==="v3",v7=s.expedition.poolSet==="v7",v6=s.expedition.poolSet==="v6",v5=s.expedition.poolSet==="v5"||v6||v7,v4=s.expedition.poolSet==="v4"||v5;
    if(v6!==(s.build==="mechanist")||v7!==(s.build==="martial"))return null;
    if(s.expedition.eventSet&&(!newClass||!v5))return null;
    if(s.expedition.eventBreadthSet&&(!newClass||!v5))return null;
    if(s.expedition.itemSet&&(!newClass||!v5))return null;
    if(s.expedition.encounterSet&&(!newClass||!v5))return null;
    // 1.40 card expansion: class mode + pool v5/v6/v7 only; without the marker no expansion card can be legal anywhere below.
    if(s.expedition.cardExpansionSet&&(!newClass||!v5))return null;
    const expanded=s.expedition.cardExpansionSet==="expanded";
    if(s.expedition.itemSet!=="variety"&&[...(s.potions??[]),s.loot?.potion,...(s.battle?.potions??[])].some(id=>typeof id==="string"&&isVarietyPotion(id)))return null;
    if(s.relics.some(id=>isVarietyRelic(id)&&(s.expedition.itemSet!=="variety"||!varietyRelicsFor(s.build).includes(id))))return null;
    const cardDb=newClass?{...db,cards:{...db.cards,...classCards(),...(v4?poolV4Cards():{}),...(v5?poolV5Cards():{}),...(v6?mechanistCards():{}),...(v7?martialCards():{}),...(expanded?expansionCards():{})}}:db;
    // Callers pass the plain expedition db, so the opt-in enemies are added here and only for an encounterSet run.
    const tdb=s.expedition.encounterSet==="variety"?{...cardDb,enemies:{...cardDb.enemies,...VARIETY_ENEMIES}}:cardDb;
    // v4 pool: class mode only, and its pity/removal counters exist exactly when the pool does.
    if((v4&&!newClass)||v4!==(s.expedition.v4!==undefined))return null;
    const deckSide=[...s.deck.map(c=>c.defId),...s.rewards,...(s.shop?.offers.map(o=>o.id)??[])];
    if(deckSide.some(isPoolV4Token)||!deckSide.every(id=>poolV4CardLegal(s.build,id,false,s.expedition.poolSet,expanded)))return null;
    if(s.battle&&!s.battle.loot.every(id=>!isExpansionCard(id)||poolV4CardLegal(s.build,id,true,s.expedition.poolSet,expanded)))return null;
    if(s.battle&&![...s.battle.draw,...s.battle.hand,...s.battle.discard,...s.battle.exhaust].every(c=>poolV4CardLegal(s.build,c.defId,true,s.expedition.poolSet,expanded)))return null;

    const long=s.expedition.length==="long",epic=s.expedition.length==="epic",act2=s.expedition.map.act===2,act3=s.expedition.map.act===3;
    const act=trialAct(s),acts=expeditionActCount(s);
    if(s.hp>s.maxHp||s.seed<0||s.seed>0xffffffff||s.deck.length<1)return null;
    if(long&&(s.expedition.cardSet!=="v2"||s.expedition.relicSet!=="v2"||s.expedition.map.relicSet!=="expanded"))return null;
    if(epic&&(!newClass||s.expedition.cardSet!=="v2"||s.expedition.relicSet!=="v2"||s.expedition.map.relicSet!=="expanded"))return null;
    if(act2&&(!(long||epic)||s.expedition.map.seed!==expeditionActSeed(s.seed,2)))return null;
    if(act3&&(!epic||s.expedition.map.seed!==expeditionActSeed(s.seed,3)||JSON.stringify(s.expedition.map)!==JSON.stringify(expeditionActThreeMap(s.seed))))return null;
    if(!act2&&!act3&&s.expedition.map.seed!==s.seed)return null;
    if(act2&&JSON.stringify(s.expedition.map)!==JSON.stringify(expeditionActTwoMap(s.seed)))return null;
    if(s.relics.length>trialRelicCap(s))return null;
    // Class mode (v3): max HP only grows through the act-transition vigor boon (+6 per finished act).
    if(newClass){const k=(s.maxHp-CLASS_PROFILES[s.build].hp)/ACT_VIGOR_MAX_HP;if(!Number.isInteger(k)||k<0||k>act-1)return null;}
    if(newClass&&(s.expedition.cardSet!=="v2"||s.expedition.relicSet!=="v2"||!s.relics.includes(CLASS_PROFILES[s.build].relic)))return null;
    if(s.relics.some(id=>(CLASS_STARTER_RELIC_IDS as readonly string[]).includes(id)&&(!newClass||id!==CLASS_PROFILES[s.build].relic)))return null;
    const classLegal=(id:string)=>!isExpeditionClassCard(id)||(newClass&&CLASS_CARD_IDS[s.build].includes(id));
    const combatCards=s.battle?[...s.battle.draw,...s.battle.hand,...s.battle.discard,...s.battle.exhaust].map(c=>c.defId).concat(s.battle.loot):[];
    if(![...s.deck.map(c=>c.defId),...s.rewards,...(s.shop?.offers.map(o=>o.id)??[]),...combatCards].every(classLegal))return null;
    const offerable:readonly string[]=v4?poolV4Offerable(s.build,s.expedition.poolSet,expanded):CLASS_REWARDS[s.build];
    if(newClass&&![...s.rewards,...(s.shop?.offers.map(o=>o.id)??[])].every(id=>offerable.includes(id)))return null;
    // Battle-only status cards may never enter a permanent deck, reward or shop.
    if([...s.deck.map(c=>c.defId),...s.rewards,...(s.shop?.offers.map(o=>o.id)??[])].some(id=>id.startsWith("tr_a2_")||id.startsWith("tr_a3_")))return null;
    if(s.phase==="act"&&(act>=acts||s.floor!==11||s.expedition.path.length!==11||s.battle||s.loot||s.shop||s.rewards.length))return null;
    if(s.phase==="won"&&acts>1&&(act!==acts||s.floor!==11))return null;
    if (s.expedition.cardSet !== "v2" && mentionsV2Card(s)) return null;
    if (!uniqueUids(s.deck, s.nextUid) || !s.deck.every((c) => legal(tdb, "cards", c.defId))) return null;
    if(new Set(s.relics).size!==s.relics.length)return null;
    if(s.expedition.map.relicSet!=="expanded"&&(s.relics.includes("edge")||s.relics.includes("ink")||s.carry))return null;
    if(s.expedition.relicSet==="v2"&&s.expedition.map.relicSet!=="expanded")return null;
    if(s.expedition.relicSet!=="v2"&&s.relics.some(isExpeditionV2Relic))return null;
    if(s.carry&&(s.phase==="battle"||(s.carry.edge>0&&!s.relics.includes("edge"))||(s.carry.ink>0&&!s.relics.includes("ink"))))return null;
    if (!s.rewards.every((r) => legal(tdb, "cards", r))) return null;
    if (s.shop && !s.shop.offers.every((o) => legal(tdb, "cards", o.id))) return null;
    if(s.shop?.supplies&&!v4&&(!epic||!act3))return null;
    if(s.shop&&v4){
      // Every v4 shop: same seeded stock as stockTrialShop, supplies from the v4 stream, removal price from removals before this visit.
      const expected=stockTrialShop(s as TrialState),removals=s.expedition.v4!.removals-(s.shop.removed?1:0);
      const entryOwned=s.relics.filter(r=>!s.shop!.supplies?.relics.some(o=>o.id===r&&o.sold));const expectedPrice=s.expedition.itemSet==="variety"?discountedRemoval(v4RemovePrice(removals),entryOwned):v4RemovePrice(removals);
      if(removals<0||s.shop.removePrice!==expectedPrice||!s.shop.supplies||!shopSuppliesValid(poolV4SupplySeed(s as TrialState),act,s.relics,s.shop.supplies,s.expedition.itemSet==="variety"?s.build:undefined))return null;
      if(s.shop.offers.length!==expected.offers.length||!s.shop.offers.every((o,i)=>o.id===expected.offers[i]!.id&&o.price===expected.offers[i]!.price))return null;
    }else if(s.shop&&epic&&act3){
      if(!s.shop.supplies||!shopSuppliesValid(shopSupplySeed(s),3,s.relics,s.shop.supplies))return null;
      const expected=stockTrialShop(s as TrialState);
      if(s.shop.removePrice!==expected.removePrice||s.shop.offers.length!==expected.offers.length||!s.shop.offers.every((o,i)=>o.id===expected.offers[i]!.id&&o.price===expected.offers[i]!.price))return null;
    }
    if (!validMap(s.expedition, s.floor)) return null;

    if ((s.phase === "battle") !== (s.battle !== null) || (s.phase==="shop")!==(s.shop!==null)) return null; if (["loot","reward","relic"].includes(s.phase)!==(s.loot!==null)) return null;
    if (s.battle && !validBattle(s, s.battle, tdb)) return null;

    return s;
  } catch {
    return null;
  }
}
