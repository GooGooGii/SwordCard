import type {ContentDb} from "../../core/types";
import type {TrialBuild} from "../../core/trial/run";

/** Presentation-only starter illustrations. Simulation and checkpoints still use the same card IDs and effects. */
export function trialStarterPresentation(db:ContentDb,build:TrialBuild|undefined,classMode:boolean):ContentDb {
  if(!classMode||!build||!["blade","talisman","mechanist","martial"].includes(build))return db;
  const strike=db.cards.tr_strike,guard=db.cards.tr_guard;
  if(!strike||!guard)return db;
  const base="/assets/trial-v1/basic-v2/"+build+"-";
  return {...db,cards:{...db.cards,tr_strike:{...strike,art:base+"strike.webp"},tr_guard:{...guard,art:base+"guard.webp"}}};
}
