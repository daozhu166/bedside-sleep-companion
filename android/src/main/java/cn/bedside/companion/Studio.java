package cn.bedside.companion;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

final class Studio {
    final Home h;
    final SharedPreferences d;
    final ExecutorService io=Executors.newSingleThreadExecutor();
    boolean unlocked,busy;
    long background;
    int focus=0;
    boolean protectedMode(){return d.contains("owner")&&!unlocked;}
    Studio(Home home){h=home;d=h.data;}
    interface Work {String get() throws Exception;}
    void job(Work work,Consumer<String> done){
        if(busy){h.toast("正在处理上一次请求");return;}
        busy=true;
        h.toast("处理中，请稍候…");
        io.execute(()->{
            try{
                String result=work.get();
                h.ui.post(()->{
                    busy=false;
                    if(!h.isDestroyed()) done.accept(result);
                });
            }catch(Exception e){
                h.ui.post(()->{
                    busy=false;
                    if(!h.isDestroyed()) h.toast(e instanceof DreamAPI.Notice?e.getMessage():"操作未完成。请检查网络与设置，视频请先核对任务，避免重复计费。");
                });
            }
        });
    }
    EditText field(String title,String value,boolean password){
        h.hint(title);
        EditText x=h.add(h.group,new EditText(h),2);
        x.setSingleLine();
        x.setTextColor(Home.INK);
        x.setInputType(InputType.TYPE_CLASS_TEXT|(password?InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS));
        x.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        x.setSaveEnabled(false);
        x.setText(value);
        return x;
    }
    String read(EditText x){return x.getText().toString().trim();}
    void go(){
        h.tab=4;h.draw();
    }
    void gate(boolean register){
        h.card(register?"创建本机个人账号":"解锁梦记与个人设置");
        h.hint(register?"保护这台手机的梦记入口与模型配置。不会同步到云端，请妥善保存密码，忘记后无法在线找回。":"使用创建账号时的密码。退出后或离开应用 5 分钟后重新验证。");
        EditText name=field("账号",d.getString("owner",""),false);
        if(!register)name.setEnabled(false);
        EditText pass=field(register?"密码 · 12–128 位":"密码","",true);
        EditText confirm=register?field("再次输入密码","",true):null;
        h.primary(register?"创建并登录":"登录",()->{
            String user=read(name),secret=pass.getText().toString();
            if(user.isEmpty()||user.length()>36){h.toast("请输入 1–36 字的账号");return;}
            if(register && (secret.length()<12 || secret.length()>128 || !secret.equals(confirm.getText().toString()))){
                h.toast("请检查长度和两次密码是否一致");return;
            }
            if(d.getLong("blocked",0)>System.currentTimeMillis()){h.toast("请稍后再试");return;}
            job(()->{
                if(register)DreamAPI.setPassword(d,user,secret);
                else checkPassword(secret);
                return "";
            },r->{unlocked=true;h.draw();});
        });
        if(register)h.hint("不创建账号也能在本机记录梦境。AI 服务需要自行提供 API 密钥。");
    }
    void checkPassword(String password)throws Exception{
        if(d.getLong("blocked",0)>System.currentTimeMillis())throw new DreamAPI.Notice("请稍后再试");
        if(!DreamAPI.verify(d,password)){
            int n=d.getInt("wrong",0)+1;
            d.edit().putInt("wrong",n).putLong("blocked",n>=5?System.currentTimeMillis()+60000:0).apply();
            throw new DreamAPI.Notice(n>=5?"密码错误，等待一分钟后重试":"密码错误");
        }
        d.edit().remove("blocked").remove("wrong").apply();
    }
    void profile(){
        if(!d.contains("owner")||!unlocked){gate(!d.contains("owner"));return;}
        h.card("个人资料   ·   "+d.getString("owner",""));
        EditText nick=field("昵称",d.getString("nick",d.getString("owner","")),false);
        EditText goal=field("我的休息目标（选填，仅本机）",d.getString("goal",""),false);
        h.action("保存个人资料",()->{
            d.edit().putString("nick",read(nick)).putString("goal",read(goal)).apply();h.toast("已保存");
        });
        h.action("退出登录并锁定梦记",()->{unlocked=false;h.draw();});
        DreamAPI api=new DreamAPI(d);
        h.card("文字模型");
        h.hint("解析和创作只发送本篇文字、情绪和标签。录音、账号和其他梦境留在本机。");
        EditText model=field("模型 ID",api.model,false);
        String[] provider={api.provider};
        Button choose=h.button(h.group,api.provider+"  ▾",false,()->{});
        choose.setOnClickListener(v->new AlertDialog.Builder(h).setTitle("模型服务")
            .setItems(new String[]{"DeepSeek","OpenAI"},(dialog,i)->{
                provider[0]=i==0?"DeepSeek":"OpenAI";choose.setText(provider[0]+"  ▾");
                model.setText(i==0?"deepseek-flash":"gpt-4.1-mini");
            }).show());
        EditText text=field(api.apiKey.isEmpty()?"文字 API Key":"文字密钥已保存 · 留空保持","",true);
        h.hint("切换服务后需重新输入该服务的密钥。测试将发送“连接测试”，可能产生少量费用。");
        h.primary("保存并测试文字模型",()->{
            String p=provider[0],m=read(model),k=read(text);
            if(!m.matches("[a-zA-Z0-9_./:-]{1,90}")||(k.isEmpty()&&(!p.equals(api.provider)||api.apiKey.isEmpty()))){
                h.toast("请填写模型 ID 和对应密钥");return;
            }
            text.setText("");
            job(()->{
                if(!k.isEmpty()&&!k.matches("[!-~]{8,512}"))throw new DreamAPI.Notice("请检查密钥");
                d.edit().putString("provider",p).putString("model",m).putString("textKey",k.isEmpty()?api.apiKey:DreamAPI.encrypt(p,k)).commit();
                new DreamAPI(d).text("只回答连接成功。","连接测试");return "文字模型已连接";
            },this::success);
        });
        h.card("文字生成视频   ·   Runway");
        h.hint("Gen-4.5 · 横屏 720p · 每次 5 秒。测试只查询账户，生成需单独确认，可能收费。");
        EditText video=field(api.videoKey.isEmpty()?"Runway API Key":"视频密钥已保存 · 留空保持","",true);
        h.action("保存并测试视频服务",()->{
            String k=read(video);
            video.setText("");
            job(()->{
                if(!k.isEmpty()){
                    if(!k.matches("[!-~]{8,512}"))throw new DreamAPI.Notice("请检查密钥");
                    d.edit().putString("videoKey",DreamAPI.encrypt("Runway",k)).commit();
                }
                new DreamAPI(d).send("organization",null,true);return "视频服务已连接";
            },this::success);
        });
        h.card("隐私与安全");
        h.hint("密钥使用 Android Keystore 加密保存。梦记保存在应用私有目录，账号锁保护应用内入口。");
        h.action("清除所有模型密钥",()->h.confirm("清除密钥？","不删除梦记，已提交任务仍可能计费。",()->{
            if(busy){h.toast("请等待本次操作结束");return;}
            d.edit().remove("textKey").remove("videoKey").apply();h.draw();
        }));
        EditText old=field("原密码","",true),next=field("新密码 · 至少 12 位","",true),again=field("确认新密码","",true);
        h.action("修改密码",()->{
            String before=old.getText().toString(),after=next.getText().toString();
            if(after.length()<12||after.length()>128||!after.equals(again.getText().toString())){h.toast("检查新密码长度与确认密码");return;}
            job(()->{checkPassword(before);DreamAPI.setPassword(d,d.getString("owner",""),after);return "";},
                r->{unlocked=false;h.draw();h.toast("请使用新密码登录");});
        });
        h.action("移除本机账号",()->{
            String before=old.getText().toString();
            h.confirm("移除本机账号？","将验证原密码，清除个人资料与密钥。梦记和录音会保留，且不再需要密码访问。",()->
                job(()->{checkPassword(before);return "";},r->{
                    SharedPreferences.Editor e=d.edit();
                    for(String field:new String[]{"owner","salt","verifier","nick","goal","textKey","videoKey","model","provider"})e.remove(field);
                    e.apply();unlocked=false;h.draw();
                }));
        });
    }
    void success(String msg){
        h.toast(msg);if(h.tab==4)h.draw();
    }
    String meta(long id){
        return (d.getBoolean("star."+id,false)?"★ 收藏  ":"")+(d.getBoolean("lucid."+id,false)?"清醒梦  ":"")
            +d.getString("tags."+id,"")+"  "+d.getString("title."+id,"");
    }
    String stats(){
        Map<String,Integer> counts=new TreeMap<>();
        int lucid=0,n=0;
        for(long id:h.dates("dream.")){
            if(d.getString("dream."+id,"").trim().isEmpty()&&h.recordings(id).isEmpty())continue;
            n++;
            if(d.getBoolean("lucid."+id,false))lucid++;
            for(String tag:new HashSet<>(Arrays.asList(d.getString("tags."+id,"").split("[,，、\\s#]+"))))
                if(!tag.isEmpty())counts.put(tag,counts.getOrDefault(tag,0)+1);
        }
        List<String> items=new ArrayList<>(counts.keySet());
        items.sort((a,b)->counts.get(b)-counts.get(a));
        StringBuilder s=new StringBuilder(n+" 篇  ·  清醒梦 "+lucid+" 篇");
        int shown=0;
        for(String key:items)if(counts.get(key)>1 && shown++<4)s.append("\n").append(key).append("   ·   ").append(counts.get(key)).append(" 篇");
        return s.toString();
    }
    void details(long id){
        h.editor("title."+id,"给梦起个名字（可选）","");
        h.editor("tags."+id,"梦中线索 · 如 海边、车站、飞行","");
        LinearLayout row=h.add(h.group,h.box(false),4);
        for(String k:new String[]{"lucid.","star."}){
            CheckBox v=h.add(row,new CheckBox(h),0);
            v.setText(k.startsWith("lucid")?"清醒梦":"收藏");
            v.setChecked(d.getBoolean(k+id,false));
            v.setOnCheckedChangeListener((b,on)->d.edit().putBoolean(k+id,on).apply());
        }
        h.action("查看反复出现的线索",()->new AlertDialog.Builder(h).setTitle("我的梦境足迹")
            .setMessage(stats()+"\n\n同一标签出现两篇以上才计入。清醒梦指在梦中意识到自己正在做梦。")
            .setPositiveButton("知道了",null).show());
        h.card("读懂这场梦");
        h.hint("从梦里的情绪和具体画面探索多种可能，不作诊断或预言。");
        h.action("AI 解析这场梦",()->generate(id,-1));
        String insight=d.getString("insight."+id,"");
        if(!insight.isEmpty()){
            h.label(insight,16,Home.INK).setTextIsSelectable(true);
            h.editor("reflect."+id,"哪些部分与你有关？记下自己的理解。","");
        }
    }
    String material(long id){
        return d.getString("dream."+id,"")+"\n心情："+d.getString("mood."+id,"")+"\n标签："+d.getString("tags."+id,"")
            +(d.getBoolean("lucid."+id,false)?"\n清醒梦":"");
    }
    void generate(long id,int kind){
        DreamAPI api=new DreamAPI(d);
        if(api.apiKey.isEmpty()){go();h.toast("请先在「我的」设置文字模型");return;}
        if(d.getString("dream."+id,"").trim().isEmpty()){h.toast("请先写下或听写几个梦境片段");return;}
        String input=material(id),key=kind<0?"insight."+id:"story"+kind+"."+id,previous=d.getString(key,"");
        if(input.length()>9000){h.toast("请将文字缩短至 9000 字内");return;}
        String prompt=kind<0?"你是温和的梦境反思伙伴。用简洁中文依次给出具体画面与情绪的变化、两种不同的可能联想和各自依据、一个值得自问的问题。尊重个人经历，区分事实和推测，不作诊断、预言或确定象征。":
            "用中文写"+new String[]{"一篇有起承转合与感官细节的短篇小说","一篇有留白的第一人称抒情散文","一份可拍摄的电影分镜，逐镜写场景动作、景别、运镜与声音"}[kind]+"。保留原梦的独特细节，文末附注哪些情节属于创作补写。";
        h.confirm(kind<0?"解析本篇梦境？":"用 AI 创作这一稿？","仅发送本篇文字、情绪、标签和清醒梦标记到 "+api.provider+" · "+api.model+"。可能收费。"+(previous.isEmpty()?"":"生成成功后将替换当前结果。"),()->
            job(()->api.text(prompt,input),result->{
                if(!input.equals(material(id))||!previous.equals(d.getString(key,""))){h.toast("原文或草稿已修改，未覆盖，请重新生成。");return;}
                d.edit().putString(key,result).apply();
                if(!protectedMode()&&h.tab==3&&h.dream==id&&h.recorder==null){
                    if(kind>=0)h.style=kind;
                    focus=kind<0?1:2;h.draw();
                }
                h.toast("已保存 AI 结果");
            }));
    }
    void movie(long id,int kind){
        String key="video"+kind+"."+id;
        h.action("把编辑稿制作成视频",()->{
            DreamAPI api=new DreamAPI(d);
            if(api.videoKey.isEmpty()){go();h.toast("请先在「我的」配置 Runway");return;}
            String draft=d.getString("story"+kind+"."+id,"").trim();
            if(draft.isEmpty()){h.toast("请先编辑文字");return;}
            EditText field=new EditText(h);field.setMinLines(4);field.setMaxLines(9);
            field.setText(draft.substring(0,Math.min(draft.length(),900)));
            AlertDialog dialog=new AlertDialog.Builder(h).setTitle("确认视频画面")
                .setMessage("可改写为一个连续镜头。"+(draft.length()>900?"已取前 900 字。":"")+"仅将下方文字发给 Runway。5 秒横屏视频可能收费。"+(d.contains(key)?"新任务将替换本稿的任务记录，请先保存旧片。":""))
                .setView(field).setNegativeButton("取消",null).setPositiveButton("确认生成",null).create();
            dialog.show();
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
                String text=read(field);
                if(text.isEmpty()||text.length()>950){h.toast("请输入 1–950 字");return;}
                if(busy){h.toast("请等待上次操作结束");return;}
                dialog.dismiss();
                job(()->api.make(text),jobId->{
                    if(!d.contains("story"+kind+"."+id))return;
                    d.edit().putString(key,jobId).apply();h.toast("任务已保存，稍后查看进度");
                    if(h.tab==3&&h.dream==id&&h.recorder==null){focus=2;h.draw();}
                });
            });
        });
        if(d.contains(key)){
            h.hint("Runway · 任务 "+d.getString(key,""));
            h.action("查进度 / 打开视频",()->{
                DreamAPI api=new DreamAPI(d);
                String token=d.getString(key,"");
                job(()->api.status(token),r->{
                    if(protectedMode()||!token.equals(d.getString(key,"")))return;
                    if(!r.startsWith("https://")){h.toast(r);return;}
                    h.confirm("视频已生成","在浏览器打开并及时保存，视频链接会过期。",()->{
                        try{h.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(r)));}
                        catch(Exception e){h.toast("找不到可打开视频的浏览器");}
                    });
                });
            });
        }
    }
}
