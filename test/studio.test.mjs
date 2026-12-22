import test from 'node:test';
import assert from 'node:assert/strict';
import {accounts} from '../accounts.mjs';
import {sequence} from '../public/rest.mjs';
import {counts} from '../public/studio.mjs';

test('60 种开场都能形成完整不重复的曲序',()=>{
  for(let i=0;i<60;i++){
    const order=sequence(i);
    assert.equal(order.length,60);assert.equal(order[0],i);
    assert.equal(new Set(order).size,60);
    assert.ok(order.every(x=>x>=0&&x<60));
  }
});
test('梦境线索按篇去重，清醒梦单独统计',()=>{
  assert.equal(counts([{tags:'山、山，水',lucid:true},{tags:'山 海'}]),'2 篇 · 清醒梦 1 篇　反复出现 · 山 × 2');
});
test('账号密钥、授权、模型切换、任务、改密及注销',async t=>{
  const calls=[];
  const svc=accounts({database:':memory:',request:async(url,req)=>{
    const body=JSON.parse(req.body||'{}');calls.push({url,body});
    if(url.includes('tasks/'))return Response.json({status:'SUCCEEDED',output:['https://example.org/clip']});
    if(url.endsWith('text_to_video'))return Response.json({id:'job1'});
    if(body.messages?.[1].content==='故障')return new Response('',{status:429});
    return Response.json({choices:[{message:{content:'服务返回的内容'}}]});
  }});
  t.after(()=>svc.close());
  const run=(a,d={},token)=>svc.run(a,d,token,'local');
  const cred={name:'demo',password:'demopass-for-test'};
  const {token}=await run('signup',cred);
  const call=(a,b)=>run(a,b,token);
  await assert.rejects(run('login',{...cred,password:'wrong-password'}),/不正确/);
  const config={provider:'OpenAI',model:'example',textKey:'mock-secret-a',videoKey:'mock-secret-b'};
  const obj=await call('settings',config);
  assert.equal(JSON.stringify(obj).includes('mock-secret'),false);
  await assert.rejects(call('analysis',{text:'我的梦'}),/确认/);
  assert.equal(calls.length,0);
  await assert.rejects(call('novel',{text:'故障',consent:true}),/429/);
  for(const mode of ['analysis','film','essay','novel']){
    assert.equal((await call(mode,{text:'下雪',consent:true})).text,'服务返回的内容');
  }
  await assert.rejects(call('video',{text:'无授权'}),/确认/);
  await call('video',{text:'已编辑画面',consent:true});
  assert.equal(calls.at(-1).body.promptText,'已编辑画面');
  assert.equal((await call('status',{id:'job1'})).status,'SUCCEEDED');
  await call('settings',{provider:'DeepSeek',model:'deepseek-flash'});
  await assert.rejects(call('testText'),/密钥/);
  const next='new-demo-password';
  await call('password',{password:cred.password,next});
  await assert.rejects(call('me'),/登录/);
  const session=await run('login',{...cred,password:next});
  assert.equal(session.video,true);
  await run('delete',{password:next},session.token);
  await assert.rejects(run('login',{...cred,password:next}),/不正确/);
});
