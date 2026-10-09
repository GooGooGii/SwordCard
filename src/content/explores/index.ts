import type { ExploreDef, StoryDef } from "../../core/run/types";
import { PROLOGUE_EXPLORE_STORIES, PROLOGUE_EXPLORES, PROLOGUE_SPLIT_STORIES } from "./prologue";

/** 可探索的場景（目前只有序章試玩版） */
export const EXPLORES: Record<string, ExploreDef> = Object.fromEntries(PROLOGUE_EXPLORES.map((e) => [e.id, e]));

/** 探索點的小劇本，以及為了探索而從主線拆出來的段落；併進 STORIES */
export const EXPLORE_STORIES: StoryDef[] = [...PROLOGUE_EXPLORE_STORIES, ...PROLOGUE_SPLIT_STORIES];
