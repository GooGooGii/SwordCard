import type { ExploreDef, StoryDef } from "../../core/run/types";
import { bond, flag, li, ling, n, reward, story, villager, yue, zhixiu } from "../stories/lines";

/**
 * 第一～三章的探索場景（EXPLORE-002）：
 * - 第一章：蘇州城街（x_suzhou）
 * - 第二章：白河村（x_baihe）
 * - 第三章：玉佛寺（x_yufo）
 */
export const EARLY_CHAPTER_EXPLORES: ExploreDef[] = [
  {
    id: "x_suzhou",
    title: "蘇州城・長街",
    bg: "suzhou_street",
    music: "suzhou",
    intro: "c1x_suzhou_enter",
    spots: [
      { id: "fortune", label: "街邊算命攤", kind: "person", who: "villager", pos: [0.18, 0.66], story: "c1x_fortune" },
      { id: "candy", label: "糖葫蘆擔子", kind: "object", pos: [0.38, 0.72], story: "c1x_candy" },
      { id: "notice", label: "擂台紅榜", kind: "object", pos: [0.64, 0.54], story: "c1x_notice" },
      {
        id: "arena_crowd",
        label: "擠往比武擂台",
        kind: "main",
        who: "lin_yueru",
        pos: [0.82, 0.62],
        story: "c1x_to_arena",
        requires: ["c1_read_notice"],
        hint: "先看看街口紅榜上寫些什麼",
      },
    ],
  },
  {
    id: "x_baihe",
    title: "白河村",
    bg: "baihe_village",
    music: "cave",
    intro: "c2x_baihe_enter",
    spots: [
      { id: "elder", label: "村長家門前", kind: "person", who: "villager", pos: [0.28, 0.62], story: "c2x_elder" },
      { id: "stove", label: "煎藥的砂鍋", kind: "object", pos: [0.52, 0.74], story: "c2x_stove" },
      { id: "bridge", label: "白河木橋", kind: "object", pos: [0.76, 0.58], story: "c2x_bridge" },
      {
        id: "heal_linger",
        label: "進屋救治靈兒",
        kind: "main",
        who: "zhao_linger",
        pos: [0.46, 0.48],
        story: "c2_baihe",
        requires: ["c2_got_liushen"],
        hint: "得先向村長求取祖傳的六神丹",
      },
    ],
  },
  {
    id: "x_yufo",
    title: "玉佛寺・山門",
    bg: "yufo_temple",
    music: "ghost",
    intro: "c3x_yufo_enter",
    spots: [
      { id: "buddha", label: "大殿白玉佛", kind: "object", pos: [0.5, 0.44], story: "c3x_buddha" },
      { id: "censer", label: "積灰的香爐", kind: "object", pos: [0.3, 0.72], story: "c3x_censer" },
      { id: "novice", label: "廊下掃地僧", kind: "person", who: "villager", pos: [0.74, 0.66], story: "c3x_novice" },
      {
        id: "meet_zhixiu",
        label: "拜見智修大師",
        kind: "main",
        who: "zhixiu",
        pos: [0.52, 0.68],
        story: "c3_yufo",
        requires: ["c3_saw_buddha"],
        hint: "先去殿裡看看那尊白玉佛像",
      },
    ],
  },
];

export const EARLY_CHAPTER_EXPLORE_STORIES: StoryDef[] = [
  // ── 第一章：蘇州城・長街 ──
  story("c1x_suzhou_enter", "suzhou_street", [
    n("剛出客棧，蘇州城的主街已是鑼鼓喧天，行人紛紛往街心湧去。"),
    ling("逍遙哥哥，街上好熱鬧，到處都掛著紅綢。"),
    li("走，我們先在街上逛逛，看看大家都在湊什麼熱鬧。"),
  ]),
  story("c1x_fortune", "suzhou_street", [
    n("竹幡下坐著一個搖折扇的老算命先生，笑吟吟地打量著逍遙。"),
    villager("少俠請留步。老夫看你眉宇間紫氣隱現，卻又夾著一縷桃花劫數。"),
    li("桃花劫？老先生，我連媳婦都在身邊了，哪來的劫？"),
    villager("命裡有時終須有。少俠這一生，怕是不只一位紅顏知己生死相隨——此卦分文不取，權當結個善緣。"),
    ling("逍遙哥哥，他在說什麼呀？"),
    li("江湖術士隨口胡謅的，別聽他亂講！", "surprise"),
    flag("c1_fortune"),
  ]),
  story("c1x_candy", "suzhou_street", [
    n("街邊稻草靶上插滿了裹著麥芽糖衣的山楂糖葫蘆，在太陽底下紅通通地發亮。"),
    li("老闆，來兩串糖葫蘆。靈兒，給妳一串。", "smile"),
    ling("好甜！以前在島上，姥姥從不讓我吃這些。謝謝逍遙哥哥！", "smile"),
    bond("zhao_linger", 1),
    flag("c1_candy"),
  ]),
  story("c1x_notice", "suzhou_street", [
    n("街口貼著一張燙金紅榜，前面圍滿了指指點點的百姓。"),
    n("榜上寫著：「南武林盟主林家堡，為獨女林月如設擂比武招親。凡年少未婚、勝得大小姐手中長劍者，即入贅林家。」"),
    li("比武招親……這不就是剛才城外那個潑辣紅衣姑娘的家嗎？"),
    ling("逍遙哥哥，我們還是離那座擂台遠一點吧……"),
    flag("c1_read_notice"),
  ]),
  story("c1x_to_arena", "suzhou_street", [
    n("擂台四周人潮越聚越多，喝采聲與銅鑼聲震耳欲聾。"),
    li("既然路過，在台下看兩眼熱鬧總不犯法吧？走！"),
  ]),

  // ── 第二章：白河村 ──
  story("c2x_baihe_enter", "baihe_village", [
    n("逍遙背著昏迷不醒的靈兒衝進白河村。先把靈兒安置在醫館榻上，兩人急忙出來打聽解毒之法。"),
    yue("她臉色越來越白了……我們分頭問問村裡的人！", "resolve"),
  ]),
  story("c2x_elder", "baihe_village", [
    n("村長得知隱龍窟的蛇妖與狐妖已被除掉，激動得老淚縱橫。"),
    villager("兩位少俠救了全村的姑娘！那顆祖傳的『六神丹』就在祠堂匣子裡，老朽這就去取來！"),
    yue("太好了！快拿去醫館化水給她服下！", "smile"),
    flag("c2_got_liushen"),
  ]),
  story("c2x_stove", "baihe_village", [
    n("醫館簷下的砂鍋正咕嘟咕嘟熬著草藥，旁邊竹篩裡曬著幾味安神活血的藥材與碎銀。"),
    li("大夫說這些行軍散和碎銀可以拿去路上備用。"),
    reward({ coins: 12 }),
  ]),
  story("c2x_bridge", "baihe_village", [
    n("白河上的木橋籠罩著薄霧。月如蹲在河邊，默默洗去長鞭上的血跡。"),
    li("月如，這一路多虧有妳幫忙。"),
    yue("少說客套話。等你家靈兒醒了，我還要跟她堂堂正正比試呢。", "smile"),
    bond("lin_yueru", 1),
  ]),

  // ── 第三章：玉佛寺 ──
  story("c3x_yufo_enter", "yufo_temple", [
    n("暮色四合，三人走到黑水鎮外的山腰。一座古寺掩映在枯木之間，牌匾上寫著「玉佛寺」。"),
    ling("寺裡好安靜，卻有一股說不出的寒意……"),
  ]),
  story("c3x_buddha", "yufo_temple", [
    n("大雄寶殿中央供奉著一尊一人高的白玉佛像，玉質溫潤，眼神低垂，彷彿在悲憫世人。"),
    ling("這尊玉佛雕得好美，看著它，心裡就平靜下來了。"),
    yue("奇怪，這麼靈驗的古寺，怎麼連一個香客也沒有？"),
    flag("c3_saw_buddha"),
  ]),
  story("c3x_censer", "yufo_temple", [
    n("青銅香爐裡積滿了冷灰，旁邊的功德盤上散落著幾枚香客匆忙逃離時遺落的銅錢。"),
    li("借幾文香油錢買藥，改日除完殭屍再雙倍奉還佛祖。"),
    reward({ coins: 15 }),
  ]),
  story("c3x_novice", "yufo_temple", [
    n("廊下掃地的小沙彌一聽說三人要往黑水鎮去，嚇得連掃帚都掉了。"),
    villager("施主萬萬不可夜裡下山！鎮外的亂葬崗和將軍塚每逢入夜就陰風慘慘，死人全爬出來了！"),
    zhixiu("莫要驚慌，且請三位施主入內奉茶。"),
  ]),
];
