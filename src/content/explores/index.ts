import type { ExploreDef, StoryDef } from "../../core/run/types";
import { EARLY_CHAPTER_EXPLORE_STORIES, EARLY_CHAPTER_EXPLORES } from "./early_chapters";
import { PROLOGUE_EXPLORE_STORIES, PROLOGUE_EXPLORES, PROLOGUE_SPLIT_STORIES } from "./prologue";

const ALL_EXPLORES: ExploreDef[] = [...PROLOGUE_EXPLORES, ...EARLY_CHAPTER_EXPLORES];

/** 可探索的場景（序章～第三章） */
export const EXPLORES: Record<string, ExploreDef> = Object.fromEntries(ALL_EXPLORES.map((e) => [e.id, e]));

/** 探索點的小劇本，以及為了探索而從主線拆出來的段落；併進 STORIES */
export const EXPLORE_STORIES: StoryDef[] = [
  ...PROLOGUE_EXPLORE_STORIES,
  ...PROLOGUE_SPLIT_STORIES,
  ...EARLY_CHAPTER_EXPLORE_STORIES,
];
