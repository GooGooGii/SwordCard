# SwordCard motion refinement — offline work checkpoint

Source art recovered from Sean's delivered 1.16 trial APK (verified SHA-256
86486a0fe01a3b81145e943bca2daaf0a0228e9349dfbdd2d49b166d66df0842).
This folder is a staging area, not the live Windows checkout. Keep the 1.17
APK unchanged and deliver it first on reconnect. Do not substitute the 1.16
web bundle for 1.17 source.

## Motion acceptance
- 1.17 uses original local mesh idle/impact/reaction animation, and remains fallback.
- An attack clip needs anticipation, visible striking pose, follow-through and recovery.
  A sword must remain rigid and its hand grip coherent. The stone boss's direction,
  high fist, low impact and recovery should be legible on a 667×375 game screen.
- Keep planted feet/ground line, consistent scale, recognizable costume, independent
  body-part motion, fixed UI/background and correct impact timing. No screen shaking
  or whole-actor zoom as a substitute.
- Keep animation driven by the existing 1.17 TrialCue and preserve the exact engine
  combat result, input lock, reduced-motion preference, existing saved-game format,
  and no-delay interaction. If image decode fails, fall back to the original 1.17 atlas.
- Attack-only overlay may exceed the old sprite's horizontal width while retaining
  the stable wrapper aspect ratio. Use a transparent fixed-size strip; place its
  center anchor at the actor's established floor contact. Do not change UnitBar or
  action targeting geometry.
- Test visible attack poses in actual battle at 667×375 and 844×390; check hit/boss
  timing and reduced-motion on both. Android package is only assembled from live
  Windows source, not this staging folder. Physical phone still unverified.

## 1.25 remaining authored-motion plan (2026-12-21)
The 1.23 fallback correction proved both enemies retain attack poses at contact, rather than reverting to idle. It is NOT a substitute for authored sprites. Actual legal battle 667×375 kiln shield→charge→20 damage, and 844×390 crimson mark→16 damage showed the correct cue and stable floor/HP; kiln's original head faces to the right although hero is on left. Compare the actual official Slay the Spire 96-second Steam video (16–19 and 24–27 seconds for anticipation/contact/recovery; 70–73 for defeated posture). User requests visible natural movement, less generic AI style, not entire sprite scaling.

- Kiln warden source `public/assets/trial-v1/kiln-warden-v2.webp`. Keep ochre cloth, matte bronze/wood mask, rope belt, shoulder wraps, single heavy hook/polearm, muted ink/watercolor. Correct head & eyes to face screen-left against hero while maintaining body and weapon handedness; full body with visible toes and heels. Corrected idle upright with both feet anchored; anticipate raises heavy hook back with physically coherent grip; impact drives downward and left toward hero with torso and robe follow-through, no glow, no FX, no cropped hook, no duplicate limbs. Avoid mirror flipping source as it would swap handedness. The original kiln takes its time, so charge anticipation should be distinct from the actual mechanical hit.
- Crimson duelist source `public/assets/trial-v1/crimson-duelist-v2.webp`. Preserve recognizable man, topknot, dark hemp robe and muted reddish scarf, one rigid sword gripped consistently. Ready/anticipation pulls blade back across chest, strike clearly extends body/arm/saber toward screen-left, recovery follows through; no generic magical slash effects, no extra sword, no text, no shadow pedestal. Motion should feel quicker than the kiln.
- Each generated frame independent on transparent background, full body/weapon, adequate blank margin. If a sheet is generated, reserve three separated nonoverlapping cells. Compare with current original art; reject anatomy, incorrect direction, excessive glossy AI detail, inconsistent scale/feet, missing hand/weapon, or overlapping silhouettes. Technical crop/alpha pack only after inspecting artwork. Keep held floor contact and parent UI geometry, align blade grip/feet manually to base, 4x2 action atlas 8 discrete cells with correct windup and contact appearance. Use existing `TrialActionPose` priority and old fallback if assets fail decode. Test actual route combat, not only the gallery, same HP delta and cue frames at 667/844; verify reduce motion, no input double spend, no save change, and native Android if possible. New trial APK only after tests, formal story untouched.