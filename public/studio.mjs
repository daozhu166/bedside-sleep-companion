const el=id=>document.getElementById(id);
const val=id=>el(id).value.trim();
const online=globalThis.document?.documentElement.dataset.preview==='online';
let base='', session='', user;
export async function api(action,body={}){
  if(!session && !['login','signup'].includes(action))throw Error('请前往「我的」登录并配置模型。');
  let res;
  try{
    res=await fetch(base+'/api/member/'+action,{method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(100000),
      headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:JSON.stringify(body)});
  }catch{
    throw Error('连接未完成，请检查网络和后台地址。视频请先核对已有任务，避免重复计费。');
  }
  const data=await res.json();
  if(!res.ok)throw Error(data.reason||'请求未完成，请稍后再试。');
  return data;
}
function display(a){
  user=a;
  el('login-panel').hidden=!!a;
  el('profile-panel').hidden=!a;
  el('model-fields').disabled=!a;
  el('member-title').textContent=a?'个人资料 · '+a.name:'个人账号';
  el('member-state').textContent=a?
    a.provider+' · '+a.model+(a.text?' 已存密钥':' 待配置')+' / Runway '+(a.video?'已存密钥':'待配置'):
    '请先登录，密钥只发往你配置的个人后台。';
  for(const id of ['text','video','password','old','next'])el('member-'+id).value='';
  for(const id of ['nick','goal','model','provider']) el('member-'+id).value=a?.[id]??'';
  el('remove-text').checked=el('remove-video').checked=false;
}
export function initStudio(switchSpace,ready){
  const leave=(erase=false)=>{session='';display(null);switchSpace('',erase);};
  el('backend-panel').hidden=!online;
  const enter=(id,fn,model=false)=>{
    const button=el(id), msg=el(model?'model-msg':'member-msg');
    button.onclick=async()=>{
      button.disabled=true;
      msg.textContent='处理中…';
      try{msg.textContent=await fn();}
      catch(e){msg.textContent=e.message;}
      finally{button.disabled=false;}
    };
  };
  for(const action of ['login','signup'])enter('member-'+action,async()=>{
    if(online){
      if(!val('member-host')) throw Error('请输入自己的 HTTPS 后台，或打开本地后台版。');
      const url=new URL(val('member-host'));
      if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/')throw Error('仅支持 HTTPS 后台域名。');
      base=url.origin;
    }
    if(!ready())throw Error('请等待录音保存。');
    const password=el('member-password').value;
    if(action==='signup'&&!confirm('在 '+(base||location.origin)+' 创建个人账号？请妥善保管密码，本版不支持邮件找回。'))return '未注册';
    const a=await api(action,{name:val('member-name'),password});
    if(!ready())throw Error('请等待录音保存后再登录。');
    session=a.token;
    display(a);switchSpace(a.space);
    return '已登录 · 会话最长 8 小时，刷新需重新登录。';
  });
  enter('member-logout',async()=>{
    if(!ready())throw Error('请等待录音保存。');
    try{await api('logout');}finally{leave();}
    return '已退出';
  });
  el('member-provider').onchange=()=>{el('member-model').value=val('member-provider')==='OpenAI'?'gpt-4.1-mini':'deepseek-flash';el('member-text').value='';};
  enter('member-save',async()=>{
    const result=await api('settings',{nick:val('member-nick'),goal:val('member-goal'),provider:val('member-provider'),
      model:val('member-model'),textKey:val('member-text'),videoKey:val('member-video'),
      removeText:el('remove-text').checked,removeVideo:el('remove-video').checked});
    display(result);
    if(!el('nap-options').disabled)el('nap-minutes').querySelector('button[value="'+result.goal+'"]')?.click();
    return '已保存，可以测试连接。';
  },true);
  for(const [name,action] of [['text','testText'],['video','testVideo']])enter('test-'+name,async()=>{
    await api(action);return name==='text'?'文字模型已连接':'视频服务已连接，未创建视频。';
  },true);
  for(const [name,action] of [['change','password'],['delete','delete']])enter('member-'+name,async()=>{
    if(!ready())throw Error('请等待录音保存。');
    if(action==='delete'&&!confirm('删除后台账号、密钥和此账号在本浏览器的梦记与原声？'))return '已取消';
    await api(action,{password:el('member-old').value,next:el('member-next').value});
    leave(action==='delete');return action==='delete'?'账号已删除':'密码已更新，请重新登录。';
  });
}
export function counts(items){
  const tags=new Map();
  for(const item of items)for(const tag of new Set((item.tags||'').split(/[,，、\s#]+/).filter(Boolean)))tags.set(tag,(tags.get(tag)||0)+1);
  const repeated=[...tags].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,4);
  return items.length+' 篇 · 清醒梦 '+items.filter(x=>x.lucid).length+' 篇'+(repeated.length?'　反复出现 · '+repeated.map(([t,n])=>t+' × '+n).join('，'):'');
}
