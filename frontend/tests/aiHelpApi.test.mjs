import test from "node:test";
import assert from "node:assert/strict";
import { requestAiHelp } from "../src/features/hesitation/aiHelpApi.js";

const context = { sessionId: crypto.randomUUID(), screenVisitId: crypto.randomUUID(), screenId: "KIOSK_SIDE",
  targetId: "side-next", selectionComplete: true, isEditing: true, recentSignals: [
    {ruleId: "targetDwell", targetId: "private"}, {ruleId: "targetDwell"}, {ruleId: "unknown"},
  ] };

test("sends registered guides for public and finance pages without form values", async t => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const req = JSON.parse(options.body);
    sent.push(req);
    return Response.json({...req, source:"ai", message:"안내", steps:[{actionId:"step-1",text:"확인해 주세요."}]});
  });
  for (const [screenId, guideKey] of [["public:moving:2","public-moving-phone"],["finance:manual","finance-manual:number"]]) {
    await requestAiHelp({...context,screenId,guideKey,input:"PRIVATE"});
    assert.equal(sent.at(-1).guideKey,guideKey);
    assert.ok(!JSON.stringify(sent.at(-1)).includes("PRIVATE"));
  }
});

test("sends current editing state and rule IDs and accepts a correlated server fallback", async t => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.endsWith("/api/ai/help"));
    assert.equal(options.method, "POST");
    assert.equal(options.signal, signal);
    const {requestId, sessionId, screenVisitId, screenId, targetId, ...facts} = JSON.parse(options.body);
    assert.ok(requestId);
    assert.deepEqual(facts, {context: {selectionComplete:true,isEditing:true}, recentSignals:["targetDwell"]});
    return Response.json({requestId,sessionId,screenVisitId,screenId,targetId,source:"fallback",
      message:"선택한 사이드를 확인해 주세요.",steps:[{actionId:"confirm-edit",text:"수정하기를 눌러 주세요."}]});
  });
  assert.equal((await requestAiHelp(context, signal)).steps[0].actionId, "confirm-edit");
});

test("rejects responses from another visit and network errors", async t => {
  const fetchMock = t.mock.method(globalThis, "fetch", async (_, options) => Response.json({
    ...JSON.parse(options.body), screenVisitId: crypto.randomUUID(), source:"ai", message:"안내",
    steps:[{actionId:"next",text:"다음을 눌러 주세요."}],
  }));
  await assert.rejects(requestAiHelp(context), /Invalid AI help response/);
  fetchMock.mock.mockImplementation(async () => new Response(null,{status:503}));
  await assert.rejects(requestAiHelp(context), /503/);
});
