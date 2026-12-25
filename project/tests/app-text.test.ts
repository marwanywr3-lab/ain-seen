import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutCodes } from "../src/app-text.ts";
import { NO_CODE, NO_GAMES, SIGN_IN } from "../worker/access-codes.ts";

test("the Android app never tells a player to activate a code", () => {
  assert.equal(withoutCodes(NO_CODE), "اشترِ باقة من «الباقات» لتبدأ اللعب.");
  assert.equal(withoutCodes(NO_GAMES), "انتهت ألعابك. اشترِ باقة لتكمل.");
  assert.equal(withoutCodes(SIGN_IN), "سجّل الدخول واشترِ باقة لتبدأ اللعب.");
  assert.equal(withoutCodes("الغرفة ممتلئة"), "الغرفة ممتلئة");
});
