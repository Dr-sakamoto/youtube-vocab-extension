import { test } from "node:test";
import assert from "node:assert/strict";
import { pickEnglishTrack, shouldAutoEnable } from "../src/lib/captionTracks.ts";

test("人が付けた英語字幕を自動生成より優先する", () => {
  const tracks = [
    { languageCode: "en", kind: "asr" },
    { languageCode: "ja" },
    { languageCode: "en-GB" },
  ];
  assert.deepEqual(pickEnglishTrack(tracks), { languageCode: "en-GB" });
});

test("同じ種類なら en を en-XX より優先する", () => {
  assert.deepEqual(pickEnglishTrack([{ languageCode: "en-US" }, { languageCode: "en", kind: "" }]), {
    languageCode: "en",
    kind: "",
  });
});

test("自動生成しか無ければ自動生成を選ぶ", () => {
  assert.deepEqual(pickEnglishTrack([{ languageCode: "ja" }, { languageCode: "en", kind: "asr" }]), {
    languageCode: "en",
    kind: "asr",
  });
});

test("英語字幕が無ければ null（何もしない）", () => {
  assert.equal(pickEnglishTrack([{ languageCode: "ja" }, { languageCode: "eng" }, {}]), null);
  assert.equal(pickEnglishTrack([]), null);
});

test("自動オンは1動画1回、字幕がすでにオンなら触らない", () => {
  const handled = new Set(["done"]);
  assert.equal(shouldAutoEnable({ videoId: "new", handledVideoIds: handled, captionsAlreadyOn: false }), true);
  assert.equal(shouldAutoEnable({ videoId: "done", handledVideoIds: handled, captionsAlreadyOn: false }), false);
  assert.equal(shouldAutoEnable({ videoId: "new", handledVideoIds: handled, captionsAlreadyOn: true }), false);
  assert.equal(shouldAutoEnable({ videoId: null, handledVideoIds: handled, captionsAlreadyOn: false }), false);
});
