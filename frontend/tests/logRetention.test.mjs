import test from 'node:test';
import assert from 'node:assert/strict';
import { createScoreEngine } from '../src/features/hesitation/scoreEngine.js';
import { createExperiment } from '../src/features/experiment/experimentSession.js';
import { shouldRetainLog } from '../src/features/hesitation/logRetention.js';

test('raw behavior is transient; positive judgments and task totals survive', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const engine = createScoreEngine({ experiment: createExperiment('adaptive', 'kiosk', 'study') });
  engine.enterScreen('A', {ready:true, enabledRules:['repeatedClick']});
  for (let i=0;i<1000;i++) engine.record({type:'pointer_move',x:i,y:0});
  for (let i=0;i<3;i++) engine.record({type:'click',targetId:'next'});
  engine.recordError('field','required','attempt-1');
  engine.tick();
  assert.equal(engine.getSnapshot().score,2);
  const judgment = engine.getLogs().find(l=>l.type==='judgment');
  assert.equal(judgment.metrics.targetMetrics.next.clickCount,3);
  now=31000; engine.tick();
  engine.record({type:'click',targetId:'next'}); engine.tick();
  assert.equal(engine.getSnapshot().score,2); // expired clicks cannot combine with a new click
  assert.equal(judgment.metrics.targetMetrics.next.clickCount,3); // immutable evidence summary
  engine.finishAttempt();
  const logs=engine.getLogs();
  assert.ok(logs.every(shouldRetainLog));
  assert.ok(logs.length<10);
  const result=logs.at(-1).event.attempt;
  assert.equal(result.clicks,4); assert.equal(result.errors,1); assert.equal(result.status,'completed');
  assert.equal(new Set(logs.map(l=>l.logId)).size,logs.length);
});

test('old pending raw logs are purged; retained logs survive upload failure and retry', async () => {
  const raw={type:'behavior',event:{type:'pointer_move'},logId:'raw'};
  const judgment={type:'judgment',signals:[{ruleId:'repeatedClick'}],logId:'judgment'};
  const storage=new Map([['adapti:hesitation:pending:v1:http://localhost:8080',JSON.stringify([raw,judgment])]]);
  globalThis.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  try {
    const {createLogUploader}=await import('../src/features/hesitation/hesitationApi.js');
    let fail=true; const batches=[];
    const uploader=createLogUploader(()=>[raw],async batch=>{batches.push([...batch]);if(fail)throw new Error('offline');});
    await assert.rejects(uploader.flush(),/offline/);
    assert.deepEqual(JSON.parse([...storage.values()][0]),[judgment]);
    fail=false; await uploader.retry();
    assert.deepEqual(batches,[[judgment],[judgment]]); assert.equal(storage.size,0);
  } finally {delete globalThis.sessionStorage;}
});
