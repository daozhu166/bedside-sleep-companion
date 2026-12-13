package cn.bedside.companion;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.media.*;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;

public final class Home extends Activity {
    static final int BG=0xff0d1526, PANEL=0xff192840, EDGE=0xff30435e, MINT=0xff99e3d1,
        INK=0xfff1f5ff, DIM=0xffb3c3d9, GOLD=0xffffd4a2;
    static volatile boolean listening;
    final Handler ui=new Handler(Looper.getMainLooper());
    final ExecutorService analyzer=Executors.newSingleThreadExecutor();
    SharedPreferences data;
    int tab=0;
    long selected, dream;
    LinearLayout page, group;
    TextView live;
    Runnable pending;
    MediaRecorder recorder;
    MediaPlayer player;
    long started;
    String lastState="";
    EditText note;
    boolean analyzing;
    final String[] tabs={"呼吸","复睡","小憩","梦记"};
    final String[] symptoms={"他人反复看到我睡着后呼吸停顿","反复喘醒或憋醒","白天经常明显嗜睡","经常大声打鼾","现在严重呼吸困难"};

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        data=getSharedPreferences("bedside",MODE_PRIVATE);
        tab=data.getInt("tab",0);
        selected=data.getLong("latest",0);
        dream=data.getLong("draft",0);
        if(state!=null){
            tab=state.getInt("tab");
            selected=state.getLong("selected");
            dream=state.getLong("dream");
        }
        draw();
    }
    @Override public void onSaveInstanceState(Bundle state){
        super.onSaveInstanceState(state);
        state.putInt("tab",tab);
        state.putLong("selected",selected);
        state.putLong("dream",dream);
    }
    int dp(int n){return Math.round(getResources().getDisplayMetrics().density*n);}
    GradientDrawable shape(int color,int radius){
        GradientDrawable d=new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }
    LinearLayout box(boolean vertical){
        LinearLayout result=new LinearLayout(this);
        result.setOrientation(vertical?LinearLayout.VERTICAL:LinearLayout.HORIZONTAL);
        return result;
    }
    <T extends View> T add(LinearLayout parent,T v,int margin){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
        if(parent.getOrientation()==LinearLayout.HORIZONTAL){
            lp.width=0; lp.weight=1;
            lp.setMarginStart(dp(2)); lp.setMarginEnd(dp(2));
        }
        lp.topMargin=dp(margin);
        parent.addView(v,lp);
        return v;
    }
    TextView label(String text,int size,int color){
        TextView v=new TextView(this);
        v.setText(text); v.setTextSize(size); v.setTextColor(color);
        v.setLineSpacing(dp(3),1);
        if(size>=19) v.setTypeface(Typeface.DEFAULT_BOLD);
        return add(group,v,6);
    }
    void hint(String s){label(s,14,DIM);}
    void card(String title){
        group=add(page,box(true),14);
        group.setBackground(shape(PANEL,22));
        group.setPadding(dp(17),dp(11),dp(17),dp(18));
        if(!title.isEmpty()) label(title,19,INK);
    }
    Button button(LinearLayout target,String text,boolean main,Runnable action){
        Button v=new Button(this);
        v.setText(text); v.setTextSize(15); v.setTextColor(main?BG:INK);
        v.setGravity(Gravity.CENTER);
        v.setPadding(dp(6),dp(10),dp(6),dp(10));
        v.setMinHeight(dp(48));
        v.setBackground(shape(main?MINT:EDGE,15));
        v.setOnClickListener(view->action.run());
        return add(target,v,10);
    }
    void primary(String s,Runnable r){button(group,s,true,r);}
    void action(String s,Runnable r){button(group,s,false,r);}
    Spinner select(String key,String... choices){
        Spinner v=add(group,new Spinner(this),8);
        v.setMinimumHeight(dp(48));
        ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,choices);
        v.setAdapter(adapter);
        v.setSelection(Math.min(choices.length-1,data.getInt(key,0)));
        v.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
            public void onItemSelected(AdapterView<?> p,View item,int index,long id){ data.edit().putInt(key,index).apply(); }
            public void onNothingSelected(AdapterView<?> p){}
        });
        return v;
    }
    EditText editor(String key,String placeholder,String fallback){
        EditText v=add(group,new EditText(this),6);
        v.setTextColor(INK); v.setHintTextColor(DIM); v.setHint(placeholder);
        v.setText(data.getString(key,fallback));
        v.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){data.edit().putString(key,s.toString()).apply();}
            public void afterTextChanged(android.text.Editable s){}
        });
        return v;
    }
    void toast(String text){Toast.makeText(this,text,Toast.LENGTH_LONG).show();}
    void confirm(String title,String body,Runnable yes){
        new AlertDialog.Builder(this).setTitle(title).setMessage(body).setNegativeButton("取消",null)
            .setPositiveButton("确认",(d,w)->yes.run()).show();
    }
    void authorize(boolean mic,boolean notify,Runnable action){
        ArrayList<String> permissions=new ArrayList<>();
        if(mic && checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)
            permissions.add(Manifest.permission.RECORD_AUDIO);
        if(notify && Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
            permissions.add(Manifest.permission.POST_NOTIFICATIONS);
        if(permissions.isEmpty()){action.run();return;}
        pending=action;
        requestPermissions(permissions.toArray(new String[0]),8);
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(request,permissions,grants);
        Runnable job=pending;
        pending=null;
        if(job==null || grants.length==0) return;
        for(int i=0;i<grants.length;i++){
            if(grants[i]!=PackageManager.PERMISSION_GRANTED && permissions[i].equals(Manifest.permission.RECORD_AUDIO)){
                toast("需要麦克风。可在系统设置 → 应用 → 床头睡眠伴侣 → 权限中允许。");return;
            }
        }
        ui.post(job);
    }
    String state(){
        return (Night.running==null?"idle":data.getString("status",""))+"-"+(Rest.running!=null)+"-"+listening;
    }
    final Runnable pulse=new Runnable(){
        public void run(){
            if(!lastState.equals(state()) && recorder==null && !analyzing) draw();
            if(live!=null && recorder!=null) live.setText("录制中  ·  "+((SystemClock.elapsedRealtime()-started)/1000)+" 秒");
            if(live!=null && Rest.running!=null && Rest.running.nap) {
                long left=Math.max(0,(Rest.running.end-SystemClock.elapsedRealtime())/1000);
                live.setText(String.format(Locale.CHINA,"还剩 %02d:%02d",left/60,left%60));
            }
            ui.postDelayed(this,600);
        }
    };
    @Override protected void onResume(){super.onResume();ui.post(pulse);}
    @Override protected void onPause(){ui.removeCallbacks(pulse);super.onPause();}
    @Override protected void onStop(){
        if(recorder!=null) stopDream();
        stopClip();
        super.onStop();
    }
    @Override protected void onDestroy(){analyzer.shutdown();super.onDestroy();}
    void draw(){
        lastState=state();
        live=null;
        LinearLayout root=box(true);
        root.setBackgroundColor(BG);
        root.setFitsSystemWindows(true);
        ScrollView scroll=new ScrollView(this);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        page=box(true);
        page.setPadding(dp(18),dp(14),dp(18),dp(24));
        scroll.addView(page);
        group=page;
        label("☾   床头睡眠伴侣     /     仅存本机",13,MINT);
        label(new String[]{"今晚的呼吸","陪我再睡一会儿","留一点时间休息","醒来，记住这个梦"}[tab],27,INK);
        if(Rest.running!=null){
            card(Rest.running.title);
            live=label(Rest.running.nap?"计时中":"低音量播放中",16,MINT);
            action("结束休息",()->stopService(new Intent(this,Rest.class)));
        }
        if(listening) primary("停止回放",this::stopClip);
        if(Night.running!=null){
            card(data.getString("status","准备录音"));
            hint("锁屏后请保留通知。系统省电可能延迟采集。");
            action("结束本次记录",()->startService(new Intent(this,Night.class).setAction("stop")));
        }
        if(symptom(4) && tab==0) label(advice(),17,GOLD);
        if(tab==0) breathing();
        if(tab==1 || tab==2) rest();
        if(tab==3) diary();
        group=page;
        String version="";
        try {version=getPackageManager().getPackageInfo(getPackageName(),0).versionName;}catch(Exception ignored){}
        TextView info=label("Android 个人测试版  ·  "+version+"    ›    关于与隐私",13,DIM);
        info.setOnClickListener(v->about());
        LinearLayout nav=box(false);
        nav.setPadding(dp(10),0,dp(10),dp(12));
        root.addView(nav);
        for(int i=0;i<tabs.length;i++){
            int target=i;
            button(nav,tabs[i],tab==i,()->{
                if(recorder!=null) stopDream();
                stopClip();
                tab=target;
                data.edit().putInt("tab",tab).apply();
                draw();
            });
        }
        setContentView(root);
    }
    void breathing(){
        if(selected>0 && Night.running==null) report();
        if(Night.running==null){
            hint("把手机放在床头硬面，露出麦克风。先试录一段，听听距离是否合适。");
            card("先听一段");
            hint("录制 20 秒后自动分析。请先征得同室者同意。");
            primary("立即试录 20 秒",()->startNight(new int[]{0},20,"试录"));
            card("今晚计划");
            hint("从按下开始起算，以分钟填写 1–5 个时段。默认在 1.5、3.5、5.5 小时后取样。");
            EditText times=editor("times","例如 90, 210, 330","90, 210, 330");
            times.setInputType(InputType.TYPE_CLASS_TEXT);
            LinearLayout presets=add(group,box(false),0);
            button(presets,"恢复推荐",false,()->times.setText("90, 210, 330"));
            button(presets,"锁屏试用",false,()->times.setText("1, 3"));
            Spinner duration=select("length","每段 20 秒","每段 40 秒","每段 60 秒");
            Spinner source=select("source","声源不确定 / 多人","独自睡眠");
            primary("开始今晚记录",()->{
                try {
                    int[] plan=Evidence.plan(times.getText().toString());
                    startNight(plan,(duration.getSelectedItemPosition()+1)*20,source.getSelectedItem().toString());
                } catch(IllegalArgumentException e){toast("每段填 1–600 分钟，按顺序用逗号隔开，间隔至少 2 分钟，最多 5 段。");}
            });
            hint("只在所选时段录音。时段基于计时，无法判定当时是否熟睡。");
        }
        if(selected>0 && Night.running!=null) report();
        ArrayList<Long> dates=dates("night.");
        if(dates.size()>1){
            card("过往记录");
            for(long date:dates) if(date!=selected) action(format(date)+"  ·  "+data.getString("night."+date,""),()->{selected=date;draw();});
        }
        card("我的呼吸情况");
        hint("按实际感受选择。即使没有录到声音，也可以查看建议。");
        TextView advice=label(advice(),15,GOLD);
        for(int i=0;i<symptoms.length;i++){
            String key="symptom"+i;
            CheckBox check=add(group,new CheckBox(this),2);
            check.setText(symptoms[i]);
            check.setChecked(data.getBoolean(key,false));
            check.setOnCheckedChangeListener((v,on)->{
                data.edit().putBoolean(key,on).apply();
                advice.setText(advice());
                if(on && Rest.running!=null) stopService(new Intent(this,Rest.class));
                if(on && key.equals("symptom4")) new AlertDialog.Builder(this).setMessage(advice()).setPositiveButton("知道了",null).show();
            });
        }
    }
    boolean symptom(int i){return data.getBoolean("symptom"+i,false);}
    String advice(){
        if(symptom(4)) return "当前严重呼吸困难，请立即联系当地急救服务，勿等待录音。";
        if(symptom(0)||symptom(1)||symptom(2)) return "建议尽快预约睡眠医学门诊或呼吸科。带上典型录音和目击情况，请医生判断是否需要睡眠检查。";
        if(symptom(3)) return "建议就经常大声打鼾咨询医生。可以记录睡姿，尝试舒适侧卧，减少睡前饮酒。";
        return "如反复憋醒、有人目击呼吸停顿或白天经常明显嗜睡，请预约就医评估。";
    }
    void startNight(int[] plan,int seconds,String source){
        if(Night.running!=null || analyzing) return;
        stopClip();
        if(plan[0]==0 && Rest.running!=null){toast("请先结束助眠播放");return;}
        StringBuilder clocks=new StringBuilder();
        for(int minute:plan) clocks.append(Companion.clock(System.currentTimeMillis()+minute*60000L)).append("  ");
        confirm("允许本次分段录音？",clocks+"\n每段 "+seconds+" 秒，音频与分析只存本机。请确认已征得同室者同意。可在通知或应用内结束。",()->
            authorize(true,true,()->{
                Intent intent=new Intent(this,Night.class).putExtra("plan",plan).putExtra("seconds",seconds).putExtra("source",source);
                try {
                    startForegroundService(intent);
                    ui.postDelayed(()->{selected=data.getLong("latest",0);draw();},500);
                } catch(RuntimeException e){toast("启动失败，请在屏幕亮起时重试并检查权限");}
            }));
    }
    String format(long date){return new SimpleDateFormat("MM月dd日 HH:mm",Locale.CHINA).format(new Date(date));}
    ArrayList<Long> dates(String prefix){
        ArrayList<Long> dates=new ArrayList<>();
        for(String key:data.getAll().keySet()) if(key.startsWith(prefix)) dates.add(Long.parseLong(key.substring(prefix.length())));
        dates.sort(Collections.reverseOrder());
        return dates;
    }
    File wav(String key){return new File(getFilesDir(),key+".wav");}
    void report(){
        int n=data.getInt(selected+".count",0), count=0, snore=0;
        boolean active=Night.running!=null && selected==data.getLong("latest",0);
        for(int i=0;i<n;i++){
            String key=selected+"."+i;
            if(wav(key).exists()){
                count++;
                if(data.getString(key,"").startsWith("疑似鼾声")) snore++;
            }
        }
        card(active?"本次进度":"声音晨报");
        hint(format(selected)+"  ·  "+data.getString("night."+selected,""));
        label(count+" / "+n+" 段已录    ·    "+snore+" 段疑似鼾声",18,MINT);
        hint("录音共 "+count*data.getInt(selected+".seconds",20)+" 秒。仅反映采样时段，无法确认声源、评估整晚睡眠质量或排除睡眠呼吸暂停。");
        if(snore>0) label("复听疑似片段，核对是否有人声或环境干扰。若经常大声打鼾，可带记录咨询医生。",15,GOLD);
        for(int i=0;i<n;i++){
            String key=selected+"."+i;
            long actual=data.getLong(key+".actual",0);
            String when=Companion.clock(data.getLong(key+".time",0));
            String text=data.getString(key,active?"等待本段完成":"记录中断，未获得结果");
            label("计划 "+when+(actual==0?"":"    实录 "+Companion.clock(actual)),14,MINT);
            hint(text);
            File file=wav(key);
            if(file.exists()){
                LinearLayout row=add(group,box(false),0);
                button(row,"听原录音",false,()->listen(file));
                button(row,"重新分析",false,()->reanalyze(key,file));
            }
        }
        if(!active && Night.running==null) {
            long id=selected;
            action("删除本次录音与结果",()->confirm("永久删除本次记录？","本机上的这些片段和分析将一起删除。",()->{
                if(analyzing){toast("请等分析完成");return;}
                stopClip();
                SharedPreferences.Editor e=data.edit().remove("night."+id);
                for(String key:data.getAll().keySet()) if(key.startsWith(id+".")) e.remove(key);
                for(int i=0;i<n;i++) {
                    wav(id+"."+i).delete();
                    new File(wav(id+"."+i)+".part").delete();
                }
                e.apply();
                ArrayList<Long> left=dates("night.");
                selected=left.isEmpty()?0:left.get(0);
                data.edit().putLong("latest",selected).apply();
                draw();
            }));
        }
    }
    void reanalyze(String key,File file){
        if(analyzing || Night.recording){toast("请稍后再试");return;}
        analyzing=true;
        toast("正在离线分析");
        analyzer.execute(()->{
            try{
                String result=Sound.analyze(this,file);
                if(file.exists()) data.edit().putString(key,result).apply();
            } catch(Exception | LinkageError e){ui.post(()->toast("分析未完成，已保留原录音和结果"));}
            ui.post(()->{analyzing=false;if(!isDestroyed()) draw();});
        });
    }
    void listen(File file){
        if(Night.recording || recorder!=null || Rest.running!=null){toast("请先结束其他录音或播放");return;}
        stopClip();
        player=new MediaPlayer();
        try{
            player.setDataSource(file.getPath());
            player.setOnCompletionListener(p->stopClip());
            player.setOnErrorListener((p,a,b)->{stopClip();toast("无法播放该片段");return true;});
            player.prepare();
            player.start();
            listening=true;
        } catch(Exception e){stopClip();toast("请检查录音文件");}
    }
    void stopClip(){
        if(player!=null){player.release();player=null;}
        listening=false;
    }
    void rest(){
        boolean nap=tab==2;
        if(symptom(4) || symptom(0) || symptom(1)){
            card("先留意呼吸状况");
            hint(advice());
            action("查看我的呼吸情况",()->{tab=0;draw();});
            return;
        }
        if(Rest.running!=null) return;
        if(data.contains("playError")){
            hint(data.getString("playError",""));
            data.edit().remove("playError").apply();
        }
        hint(nap?"挑一段声音，轻轻合眼。到点用提示音和振动提醒你。":"放松下巴和肩膀。按自己的节奏呼吸，困了就把屏幕放下。");
        card(nap?"小憩时长":"此刻的状态");
        Spinner mode=nap?select("napMinutes","10 分钟","15 分钟","20 分钟","30 分钟"):
            select("phase","半夜醒来","准备入睡","越躺越清醒");
        hint("陪伴方式");
        Spinner choice=nap?select("napChoice","轻柔声景","短课后接声景","轻音乐"):
            select("choice","轻声放松","轻轻数羊","静坐引导","轻音乐 · 5 分钟","自然声景 · 10 分钟","安静休息");
        hint("播放音量 · 相对手机设置");
        Spinner volume=select("volume","轻柔 25%","稍响 45%","清晰 65%");
        primary(nap?"开始小憩":"开始陪伴",()->{
            int type=choice.getSelectedItemPosition();
            int phase=mode.getSelectedItemPosition();
            if(!nap && (phase==2 || type==5)){
                String message=phase==2?"如果起身安全，可以在柔和灯光下做件安静的事，困了再回床。":"感受身体落在床上的重量，任念头慢慢过去。";
                new AlertDialog.Builder(this).setMessage(message).setPositiveButton("我知道了",null).show();
                return;
            }
            if(Night.recording || recorder!=null){toast("请等录音完成");return;}
            stopClip();
            String[] files=nap ? new String[]{"soundscape","nap-course","sleep-music"} :
                new String[]{phase==0?"sleep-wake":"sleep-onset","count-sheep","meditation","sleep-music","soundscape"};
            int minutes=nap?new int[]{10,15,20,30}[phase]:(type==4?10:5);
            Intent intent=new Intent(this,Rest.class).putExtra("nap",nap).putExtra("minutes",minutes)
                .putExtra("file",files[type]+".wav").putExtra("title",choice.getSelectedItem().toString())
                .putExtra("volume",.25f+.20f*volume.getSelectedItemPosition());
            authorize(false,true,()->{
                try{startForegroundService(intent);}catch(RuntimeException e){toast("播放启动失败");}
            });
        });
        hint(nap?"建议先检查闹钟和媒体音量。需要准时出行时，另设系统闹钟。":"语音单次播放，音乐和声景定时淡出。持续失眠影响白天生活，可咨询失眠认知行为治疗。");
    }
    File memo(long id){return new File(getFilesDir(),"dream-"+id+".m4a");}
    void diary(){
        if(dream==0){
            dream=System.currentTimeMillis();
            data.edit().putLong("draft",dream).apply();
        }
        long id=dream;
        card(format(id));
        if(recorder!=null){
            live=label("录制中",17,GOLD);
            primary("结束并保存",this::stopDream);
            hint("最多 3 分钟，离开页面时自动保存。");
            return;
        }
        if(memo(id).exists()) action("听我的原声",()->listen(memo(id)));
        else primary("说下刚才的梦",()->authorize(true,false,this::recordDream));
        hint("写下还记得的细节。文字自动保存在本机，语音单独留存。");
        note=editor("dream."+id,"地点、人物、一个画面……","");
        note.setMinLines(3);
        Spinner style=select("style","小说","散文","电影分镜");
        action("用文字生成写作起稿",()->{
            String original=note.getText().toString().trim();
            if(original.isEmpty()){toast("请先写下梦里的画面");return;}
            String[] drafts={"我记得故事开始时，四周分外安静。\n"+original+"\n正当我以为一切都要结束，身后又响起了脚步声。",
                "醒来的时候，还留着一点梦的颜色。\n"+original+"\n光落在枕边，那些来不及说的话慢慢散开。",
                "镜头一 · 远景，环境声渐起。\n"+original+"\n镜头二 · 特写，主人公停住脚步。\n镜头三 · 切回清晨，画面渐亮。"};
            Runnable generate=()->{data.edit().putString("story."+id,drafts[style.getSelectedItemPosition()]).apply();draw();};
            if(data.contains("story."+id)) confirm("替换当前起稿？","梦境原文会单独保留。",generate); else generate.run();
        });
        hint("离线模板起稿，可继续编辑。");
        if(data.contains("story."+id)) editor("story."+id,"编辑起稿","").setMinLines(4);
        action("另记一个梦",()->{stopClip();dream=0;draw();});
        if(data.contains("dream."+id) || memo(id).exists())
            action("删除这篇梦记",()->confirm("删除梦记？","将删除原声、原文和起稿。",()->{
                stopClip();memo(id).delete();
                data.edit().remove("dream."+id).remove("story."+id).apply();dream=0;draw();
            }));
        ArrayList<Long> history=dates("dream.");
        if(!history.isEmpty()){
            card("梦记簿");
            for(long previous:history) if(previous!=id) action(format(previous),()->{
                stopClip();dream=previous;data.edit().putLong("draft",dream).apply();draw();
            });
        }
    }
    void recordDream(){
        if(Night.recording || Rest.running!=null || recorder!=null){toast("请先结束其他声音任务");return;}
        stopClip();
        try{
            recorder=new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setOutputFile(memo(dream).getPath());
            recorder.setMaxDuration(180000);
            recorder.setOnInfoListener((r,what,extra)->{if(what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) stopDream();});
            recorder.prepare();
            recorder.start();
            Night.dreaming=true;
            started=SystemClock.elapsedRealtime();
            draw();
        }catch(Exception e){
            if(recorder!=null) recorder.release();
            recorder=null;
            memo(dream).delete();
            toast("无法录音，请检查麦克风权限");
        }
    }
    void stopDream(){
        if(recorder==null) return;
        try{
            recorder.stop();
            String key="dream."+dream;
            if(!data.contains(key)) data.edit().putString(key,"").apply();
        }catch(RuntimeException e){memo(dream).delete();toast("录音太短或被中断，请重试");}
        recorder.release();recorder=null;Night.dreaming=false;
        draw();
    }
    void about(){
        String license="";
        try(Scanner input=new Scanner(getAssets().open("LICENSE.txt"),"UTF-8")){
            license=input.useDelimiter("\\A").next();
        }catch(Exception ignored){}
        new AlertDialog.Builder(this).setTitle("个人测试版").setMessage("本机录音和分析，无联网权限。卸载会删除本机记录。\n\n声音分类使用 Google YAMNet 和 TensorFlow Lite。每个短窗约 0.975 秒，命中次数并非鼾声次数。尚未做临床验证，不能据此推断疾病。\n\nGoogle / TensorFlow Authors · Apache 2.0\n"+license).setPositiveButton("关闭",null).show();
    }
}
