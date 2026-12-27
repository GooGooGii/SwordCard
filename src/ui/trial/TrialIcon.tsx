import { TRIAL_ICON_PATHS } from "./trialIconPaths";

export type TrialIconName=keyof typeof TRIAL_ICON_PATHS;

/** Hand-shaped original pictograms; adjacent labels communicate meaning even
 * when the mark is too small to inspect or colour is unavailable. */
export function TrialIcon({name}:{name:TrialIconName}) {
  return <svg className="trial-glyph" data-trial-icon={name} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={TRIAL_ICON_PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
