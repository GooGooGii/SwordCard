import type { ExploreDef, StoryDef } from "../../core/run/types";
import { aunt, choice, drunk, flag, li, miaoLeader, n, reward, story, villager, when } from "../stories/lines";

/**
 * 序章的三個探索場景（2026-10-09 試玩版）：餘杭客棧（清晨）、餘杭鎮口（從島上回來後）、十里坡山神廟。
 * 主線劇情一句不少，只是拆成「自己去點」的幾段；主線出口要先看過必要的事才會亮。
 * 位置以 16:9 的劇情背景為準（public/assets/story/<bg>.jpg）。
 */
export const PROLOGUE_EXPLORES: ExploreDef[] = [
  {
    id: "x_inn_morning",
    title: "餘杭客棧・清晨",
    bg: "yuhang_inn_hall",
    music: "yuhang",
    intro: "p_morning",
    spots: [
      { id: "guests", label: "二樓的黑衣客", kind: "person", who: "miao_leader", pos: [0.6, 0.3], story: "px_guests" },
      { id: "taoist", label: "門口的邋遢道士", kind: "person", who: "drunk", pos: [0.13, 0.5], story: "px_taoist" },
      { id: "jars", label: "牆邊的酒甕", kind: "object", pos: [0.29, 0.6], story: "px_jars" },
      { id: "counter", label: "櫃台", kind: "object", pos: [0.48, 0.56], story: "px_counter" },
      { id: "window", label: "窗外的海", kind: "object", pos: [0.85, 0.47], story: "px_window" },
      {
        id: "night", label: "打烊（入夜）", kind: "main", who: "aunt", pos: [0.5, 0.78], story: "p_night",
        requires: ["p_met_guests", "p_met_taoist"], hint: "店裡還有客人要招呼",
      },
    ],
  },
  {
    id: "x_town",
    title: "餘杭鎮口",
    bg: "yuhang_inn_front",
    music: "yuhang",
    intro: "p_back",
    spots: [
      { id: "aunt", label: "門口的嬸嬸", kind: "person", who: "aunt", pos: [0.52, 0.7], story: "px_aunt_door" },
      { id: "fisher", label: "碼頭的漁夫", kind: "person", who: "villager", pos: [0.12, 0.6], story: "px_fisher" },
      { id: "bench", label: "長凳底下", kind: "object", pos: [0.35, 0.83], story: "px_bench" },
      { id: "passer", label: "街角的貨郎", kind: "person", who: "villager", pos: [0.86, 0.72], story: "px_passer" },
      {
        id: "road", label: "往十里坡", kind: "main", pos: [0.9, 0.6], story: "p_to_shilipo",
        requires: ["p_told_aunt"], hint: "先跟嬸嬸說一聲",
      },
    ],
  },
  {
    id: "x_temple",
    title: "十里坡・山神廟",
    bg: "mountain_temple",
    music: "yuhang",
    intro: "p_temple_enter",
    spots: [
      { id: "altar", label: "供桌", kind: "object", pos: [0.5, 0.76], story: "px_altar" },
      { id: "statue", label: "山神像", kind: "object", pos: [0.5, 0.45], story: "px_statue" },
      { id: "plaque", label: "落地的破匾", kind: "object", pos: [0.24, 0.62], story: "px_plaque" },
      { id: "sleeper", label: "供桌底下打鼾的人", kind: "main", who: "drunk", pos: [0.66, 0.8], story: "p_temple" },
    ],
  },
];

export const PROLOGUE_EXPLORE_STORIES: StoryDef[] = [
  // ── 餘杭客棧・清晨 ──
  story("px_guests", "yuhang_inn_hall", [
    n("二樓那桌黑衣客，從進門就沒摘過斗笠。說話帶著南方口音，桌上的茶一口沒動。"),
    miaoLeader("小二，向你打聽一件事。這附近的海上，是不是有座終年起霧、船靠不過去的島？"),
    li("客官說的是仙靈島吧？聽說島上住著神仙，還有仙藥。可霧裡有迷陣，船划進去就會轉回原地，從來沒人上去過。"),
    miaoLeader("……多謝。"),
    n("那人放下一塊碎銀，眼神卻冷得像海底的石頭。"),
    li("（打聽仙島做什麼？難不成也有人生病？）"),
    flag("p_met_guests"),
  ]),
  story("px_taoist", "yuhang_inn_hall", [
    n("門檻上坐著一個邋遢道士。腰間掛著個朱漆葫蘆，鼻子一抽一抽的，比狗還靈。"),
    drunk("好香——這是埋了十八年的女兒紅吧？小兄弟，賞一口？"),
    li("那是嬸嬸壓箱底的寶貝。被她發現，我就不用活了。"),
    drunk("就一口。喝完了，我教你一樣你這輩子在餘杭都學不到的本事。"),
    choice(
      ["偷偷倒一壺給他", [
        li("……就這一壺！你可千萬別說是我給的。"),
        drunk("哈哈！小兄弟夠義氣。改天到十里坡的山神廟來找我，我說話算話。", "smile"),
        flag("p_gave_wine"),
      ]],
      ["搖頭拒絕", [
        li("不行不行，嬸嬸真的會剝了我的皮。"),
        drunk("無妨無妨，酒香已經聞過癮了。有緣的話，十里坡山神廟見。"),
      ]],
    ),
    flag("p_met_taoist"),
  ]),
  story("px_jars", "yuhang_inn_hall", [
    n("牆邊一排酒甕，紅布封口。最裡面那甕用麻繩綁了三圈，上頭貼著嬸嬸的字：「動者斷手」。"),
    when("p_gave_wine", [
      li("……繩子好像鬆了一圈。嬸嬸應該不會發現吧。", "surprise"),
    ], [
      li("十八年的女兒紅。等哪天我當上大俠，就用它擺慶功酒。", "smile"),
    ]),
  ]),
  story("px_counter", "yuhang_inn_hall", [
    n("櫃台底下有個竹筒，是客人隨手丟的賞錢。嬸嬸說過，這是給你娶媳婦存的。"),
    li("娶媳婦還早得很，先拿幾文去買包子。", "smile"),
    reward({ coins: 15 }),
    n("帳本上歪歪扭扭記著：「逍遙，打破碗一個，扣錢。」「逍遙，偷睡，扣錢。」"),
    li("……照這樣算，我得白做到四十歲。"),
  ]),
  story("px_window", "yuhang_inn_hall", [
    n("窗外是一望無際的海。天氣這麼好，遠方卻有一團霧，像是被誰定在海面上，一動也不動。"),
    li("那就是仙靈島嗎……霧裡真的有神仙？"),
    n("一隻白鷺從霧裡飛出來，繞著客棧轉了一圈，又飛了回去。"),
    flag("p_saw_island"),
  ]),
  // ── 餘杭鎮口 ──
  story("px_aunt_door", "yuhang_inn_front", [
    aunt("站好，讓我看看。手腳都在，臉也沒瘦——你這兩天到底跑哪去了？", "angry"),
    li("我去……找藥。找到了，然後就迷迷糊糊回來了。"),
    aunt("哼。藥是好藥，人是笨人。", "smile"),
    aunt("拿著。止血草，出門在外，跌了碰了自己敷上。"),
    reward({ cards: ["item_herb"] }),
    aunt("要去哪就去吧。天黑前回來，晚飯有雞腿。"),
    flag("p_told_aunt"),
  ]),
  story("px_fisher", "yuhang_inn_front", [
    villager("逍遙？聽說你划船進了那片霧？乖乖，那可是會吃人的霧啊。"),
    li("我也記不太清了。阿伯，最近海上有什麼怪事嗎？"),
    villager("怪事？前天夜裡有艘黑船從霧那邊開出來，船上的人都穿黑衣，連漁火都不點。"),
    villager("我打魚四十年，從沒見過有船能從霧裡出來。"),
    when("p_met_guests", [
      li("（黑衣……是客棧二樓那些人？）"),
    ]),
  ]),
  story("px_bench", "yuhang_inn_front", [
    n("客棧門口的長凳底下，卡著一個小布包。"),
    n("打開一看，是幾枚銅錢，還有一張寫著「欠李大娘酒錢三百文」的紙條。"),
    li("這是哪個酒鬼掉的……錢我先替嬸嬸收著。", "smile"),
    reward({ coins: 10 }),
  ]),
  story("px_passer", "yuhang_inn_front", [
    villager("小哥，要往十里坡去？那邊這陣子野蜂鬧得凶，還有人說看到會走路的酒甕。"),
    li("會走路的酒甕？那不就是天上掉下來的酒？"),
    villager("你笑！聽說山神廟裡住了個怪道士，天天喝得爛醉，那些妖怪就是聞著酒味來的。"),
    when("p_met_taoist", [
      li("（怪道士……該不會就是那個討酒的？）"),
    ]),
  ]),
  // ── 十里坡・山神廟 ──
  story("px_altar", "mountain_temple", [
    n("供桌上積了厚厚一層灰，只有正中央被擦得發亮——那是放酒葫蘆的位置。"),
    n("香爐裡插著一支沒燒完的香，旁邊壓著幾枚銅錢，像是誰隨手付的香火錢。"),
    li("山神爺，借我幾文，等我發達了加倍還你。"),
    reward({ coins: 10 }),
  ]),
  story("px_statue", "mountain_temple", [
    n("山神像斑駁剝落，半張臉被蜘蛛網蓋住。光從屋頂的破洞落下，正好打在神像的手上。"),
    n("仔細看，神像手裡握的不是法器，而是一柄劍的劍柄。劍身早就不見了。"),
    li("連山神都要練劍？那我更不能偷懶了。"),
  ]),
  story("px_plaque", "mountain_temple", [
    n("門邊倒著一塊破匾，字被雨水沖掉了大半，只認得出一個「劍」字。"),
    n("匾的背面有人用炭寫了一行字：「酒在劍在，劍在人在。」字跡歪歪扭扭，倒像是喝醉了寫的。"),
  ]),
];

/** 序章主線拆出來的段落（原本 p_morning、p_island、p_temple 的後半） */
export const PROLOGUE_SPLIT_STORIES: StoryDef[] = [
  story("p_night", "yuhang_inn_kitchen", [
    n("客人散了，門板一塊一塊上好。那天夜裡，李大娘忽然昏倒在灶房。"),
    li("嬸嬸！嬸嬸你怎麼了？", "surprise"),
    aunt("咳……沒事，老毛病……睡一覺就好……", "sad"),
    n("郎中把了半天脈，最後只是搖頭：這病，尋常藥石治不好。"),
    when("p_saw_island", [
      n("逍遙想起白天窗外那團不散的霧，和黑衣人問起的島。"),
    ], [
      n("逍遙想起白天那個黑衣人問起的島。"),
    ]),
    li("仙靈島……島上有仙藥。", "resolve"),
    li("嬸嬸，你等我。天一亮，我就划船出海。"),
  ]),
  story("p_back", "yuhang_inn_front", [
    n("李大娘服了藥，隔天就能下床罵人了。"),
    aunt("這藥是哪來的？", "surprise"),
    li("我也記不清了……好像是一場很長的夢。"),
    n("李大娘看了他很久，什麼也沒問。"),
    n("鎮口的風還是那樣鹹。逍遙站在客棧門口，總覺得忘了一件很重要的事。"),
  ]),
  story("p_to_shilipo", "shilipo_path", [
    when("p_gave_wine", [
      n("逍遙想起那個討酒的道士。他提了一小壺酒，往十里坡走去。"),
    ], [
      n("逍遙想起那個說要教他本事的道士。反正閒著，他往十里坡走去。"),
    ]),
  ]),
  story("p_temple_enter", "mountain_temple", [
    n("十里坡山神廟，破瓦漏著天光。供桌底下，有人在打鼾。"),
    li("……先別吵醒他。這破廟裡，說不定藏著什麼好東西。"),
  ]),
];

