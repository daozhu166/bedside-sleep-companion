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
    final String[] tabs={"呼吸","复睡","小憩","梦记","我的"};
    final String[] symptoms={"他人反复看到我睡着后呼吸停顿","反复喘醒或憋醒","白天经常明显嗜睡","经常大声打鼾","现在严重呼吸困难"};

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        data=getSharedPreferences("bedside",MODE_PRIVATE);
        if(!data.getBoolean("music14",false)){
            SharedPreferences.Editor upgrade=data.edit().putBoolean("music14",true);
            if(data.getInt("napTrack",-1)==24)upgrade.putInt("napTrack",60);
            if(data.getInt("napGuide",-1)==4)upgrade.putInt("napGuide",12);
            upgrade.apply();
        }
        studio=new Studio(this);
        tab=data.getInt("tab",0);
        selected=data.getLong("latest",0);
        dream=data.getLong("draft",0);
        if(state!=null){
            wakeAt=state.getLong("wake");
            tab=state.getInt("tab");
            selected=state.getLong("selected");
            dream=state.getLong("dream");
        }
        draw();
    }
    @Override public void onSaveInstanceState(Bundle state){
        super.onSaveInstanceState(state);
        state.putLong("wake",wakeAt);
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
        return (Night.running==null?"idle":data.getString("status",""))+"-"+(Rest.running==null?"idle":Rest.running.title+Rest.running.ringing+Rest.running.muted)+"-"+listening;
    }
    final Runnable pulse=new Runnable(){
        public void run(){
            refreshNapButton();
            if(stage!=null && Rest.running!=null) stage.setText(Rest.running.phase());
            if(!lastState.equals(state()) && audition==null && recorder==null && !analyzing) draw();
            if(live!=null && recorder!=null) live.setText("录制中  ·  "+((SystemClock.elapsedRealtime()-started)/1000)+" 秒");
            if(live!=null && Rest.running!=null && Rest.running.nap) {
                long left=Math.max(0,(Rest.running.end-SystemClock.elapsedRealtime()+999)/1000);
                live.setText(String.format(Locale.CHINA,"还剩 %02d:%02d",left/60,left%60));
            }
            ui.postDelayed(this,600);
        }
    };
    @Override protected void onResume(){
        super.onResume();
        if(studio.background>0 && SystemClock.elapsedRealtime()-studio.background>=300000 && studio.unlocked){
            studio.unlocked=false;draw();
        }
        studio.background=0;
        ui.post(pulse);
    }
    @Override protected void onPause(){ui.removeCallbacks(pulse);super.onPause();}
    @Override protected void onStop(){
        if(recorder!=null) stopDream();
        cancelSpeech();
        stopAudition();
        stopClip();
        studio.background=SystemClock.elapsedRealtime();
        super.onStop();
    }
    @Override protected void onDestroy(){analyzer.shutdown();studio.io.shutdown();super.onDestroy();}
    void draw(){
        lastState=state();
        live=null;
        napStart=null;
        stage=null;
        LinearLayout root=box(true);
        root.setBackgroundColor(BG);
        root.setFitsSystemWindows(true);
        ScrollView scroll=new ScrollView(this);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        page=box(true);
        page.setPadding(dp(18),dp(14),dp(18),dp(24));
        scroll.addView(page);
        group=page;
        label("☾   床头睡眠伴侣     /     本机优先",13,MINT);
        label(new String[]{"今晚的呼吸","陪我再睡一会儿","小憩","梦记","我的"}[tab],27,INK);
        if(Rest.running!=null) activeRest(Rest.running);
        if(listening && audition==null) primary("停止回放",this::stopClip);
        if(Night.running!=null){
            card(data.getString("status","准备录音"));
            hint("锁屏后请保留通知。系统省电可能延迟采集。");
            action("结束本次记录",()->startService(new Intent(this,Night.class).setAction("stop")));
        }
        if(symptom(4) && tab==0) label(advice(),17,GOLD);
        if(tab==0) breathing();
        if(tab==1 || tab==2) rest();
        if(tab==3 || tab==4)getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if(tab==3){
            if(studio.protectedMode())studio.gate(false);
            else diary();
        }
        if(tab==4)studio.profile();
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
                studio.focus=0;
                if(recorder!=null) stopDream();
                cancelSpeech();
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
    private long wakeAt;
    private static final int[] MINUTES={10,15,20,30};
    static final String[] MUSIC={"湖边来信","午后微光","玻璃雨滴","窗台月影","庭院深处","白色琴房","松间小径","纸船慢行","木屋灯火","山谷回音","旧时庭院","弦上星光","夜航云海","远山薄雾","极光漫步","星河浮岛","蓝色时刻","月面漂流","浅湾潮汐","微雨落叶","竹林听风","溪流过石","雪夜炉边","雨后海岸","晨雾码头","南岸白帆","星光搁浅","沙滩足迹","灯塔以北","日落之前","风吹麦田","山谷里的家","木窗小调","叶间碎光","斜阳小径","长椅与猫","冰湖回声","雪融时分","蓝色玻璃","极夜微光","透明海湾","远方的雪","云端车站","月台灯影","山间慢车","夜行列车","车窗的雨","归途晚霞","空山回响","青苔石阶","西窗晚风","竹影深深","溪畔停舟","静夜远钟","午睡时分","风里的信","空白画纸","旧书页","第七朵云","回到花园","无音乐"};
    private static final String[] ALARMS={"晨光琴键","晴日木铃","远岸竖琴","春晓风铃"};
    private static final String[] GUIDES={"松开身体","放下工作","自在呼吸","湖边漫游","旅途暂歇","放松双眼","放下对话","檐下听雨","聆听留白","松林散步","午后光影","掌心温度","无人声"};
    private static final String[] VOICES={"柔和女声","低沉男声"};
    private static final String[] GENRES={"轻柔琴键","温暖木弦","云海长音","自然声景","海岸微风","原野木琴","水晶泛音","旅途低鸣","山间笛韵","静谧琴房"};
    private int musicIndex(){
        int old=data.getInt("napChoice",-1);
        return data.getInt("napTrack",old==3?60:old==0?18:0);
    }
    private int guideIndex(){
        int old=data.getInt("napChoice",-1);
        return data.getInt("napGuide",old<0 || old==1 ? 0:12);
    }
    private String trackPath(int n){return String.format(Locale.US,"nap/music-%02d.mp3",n+1);}
    private String voiceCode(){return data.getInt("napSpeaker",0)==0?"f":"m";}
    private int musicLevel(){return data.getInt("napMusicLevel",25+20*data.getInt("napVolume",0));}
    private int speechLevel(){return data.getInt("napSpeechLevel",46);}
    private String mixName(){return MUSIC[musicIndex()]+"  ·  "+GUIDES[guideIndex()];}
    private void slider(String key,String text,int value,Rest session){
        TextView level=label(text+"   "+value+"%",14,DIM);
        SeekBar bar=add(group,new SeekBar(this),0);
        bar.setContentDescription(text);
        bar.setMinimumHeight(dp(42));
        bar.setProgress(value);
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onProgressChanged(SeekBar v,int n,boolean user){
                if(!user) return;
                level.setText(text+"   "+n+"%");
                data.edit().putInt(key,n).apply();
                if(session!=null && session==Rest.running) session.mix(musicLevel(),speechLevel());
            }
            public void onStartTrackingTouch(SeekBar v){}
            public void onStopTrackingTouch(SeekBar v){}
        });
    }
    private void mixControls(Rest session){
        if(musicIndex()!=60) slider("napMusicLevel","音乐",musicLevel(),session);
        if(guideIndex()!=12) slider("napSpeechLevel","人声",speechLevel(),session);
    }
    private MediaPlayer audition;
    private final Runnable stopSample=this::stopAudition;
    private void stopAudition(){
        ui.removeCallbacks(stopSample);
        if(audition!=null){audition.release();audition=null;listening=false;}
    }
    private void audition(String file,float volume){
        if(Night.recording || Night.dreaming || Rest.running!=null){toast("请先结束当前声音任务");return;}
        stopClip();
        stopAudition();
        if(file==null) return;
        try(android.content.res.AssetFileDescriptor fd=getAssets().openFd(file)){
            audition=new MediaPlayer();
            audition.setDataSource(fd);
            audition.setVolume(volume,volume);
            audition.prepare();
            audition.start();
            listening=true;
            ui.postDelayed(stopSample,12000);
        }catch(Exception e){stopAudition();toast("试听未能开始");}
    }
    private void picker(String key,String title,String[] labels,int current){
        int[] chosen={current};
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle(title)
            .setSingleChoiceItems(labels,current,(d,i)->{
                chosen[0]=i;
                if(key.equals("napTrack")) audition(i==60 ? null:trackPath(i),musicLevel()/100f);
                if(key.equals("napGuide")) audition(i==12 ? null:"nap/guide-"+voiceCode()+i+".mp3",speechLevel()/100f);
                if(key.equals("napSpeaker")) audition("nap/guide-"+(i==0?"f":"m")+Math.min(guideIndex(),11)+".mp3",speechLevel()/100f);
                if(key.equals("napWake")) audition("nap/wake-"+(i+1)+".mp3",.55f);
            }).setPositiveButton("使用",(d,w)->{
                data.edit().putInt(key,chosen[0]).apply();
                stopAudition();draw();
            }).setNegativeButton("取消",null).create();
        dialog.setOnDismissListener(d->stopAudition());
        dialog.show();
    }
    private void chooseMusic(){
        String[] titles=MUSIC.clone();
        for(int i=0;i<60;i++) titles[i]=GENRES[i/6]+"  ·  "+MUSIC[i];
        picker("napTrack","60 首音乐 · 点选试听",titles,musicIndex());
    }
    private TextView stage;
    private void activeRest(Rest session){
        if(!session.nap){
            card(session.title);
            hint("低音量播放中");
            action("结束休息",()->stopService(new Intent(this,Rest.class)));
            return;
        }
        card(session.ringing ? "该醒来啦" : session.wakeTime()+" 叫醒");
        if(!session.ringing){
            live=label("",38,MINT);
            live.setGravity(Gravity.CENTER);
            stage=label(session.phase(),17,GOLD);
            hint(session.muted ? "已静音，计时继续" : session.title);
            if(session.sample) action("跳到唤醒",session::skipToWake);
            if(!session.muted){
                mixControls(session);
                action("关闭背景声，保留提醒",()->{ session.mute(); draw(); });
            }
        }
        primary(session.ringing?"我醒了，停止提醒":"结束小憩",()->stopService(new Intent(this,Rest.class)));
        if(!session.fixed && !session.demo && session.end-SystemClock.elapsedRealtime()<=10500000L)
            action("再休息 5 分钟",()->{session.extend();draw();});
    }
    private int napIndex(){return data.getInt("napMinutes",2);}
    private void napSetup(){
        int minutes=MINUTES[napIndex()];
        if(wakeAt<=System.currentTimeMillis()) wakeAt=0;
        card(wakeAt==0?"休息多久":"按时叫醒");
        LinearLayout times=add(group,box(false),0);
        for(int i=0;i<MINUTES.length;i++){
            int index=i;
            button(times,MINUTES[i]+" 分",wakeAt==0 && i==napIndex(),()->{
                wakeAt=0;
                data.edit().putInt("napMinutes",index).apply();
                draw();
            });
        }
        action(wakeAt==0?"旅途中 · 选叫醒时刻":"修改叫醒时间 · "+Companion.clock(wakeAt),()->{
            Calendar now=Calendar.getInstance();
            now.add(Calendar.MINUTE,minutes);
            new TimePickerDialog(this,(view,h,m)->{
                Calendar target=Calendar.getInstance();
                target.set(Calendar.HOUR_OF_DAY,h);
                target.set(Calendar.MINUTE,m);
                target.set(Calendar.SECOND,0);
                target.set(Calendar.MILLISECOND,0);
                if(target.getTimeInMillis()<=System.currentTimeMillis()) target.add(Calendar.DATE,1);
                if(target.getTimeInMillis()-System.currentTimeMillis()>10800000L){toast("请选择未来 3 小时内的时间");return;}
                wakeAt=target.getTimeInMillis();
                draw();
            },now.get(Calendar.HOUR_OF_DAY),now.get(Calendar.MINUTE),true).show();
        });
        boolean vibrate=data.getBoolean("buzzOnly",false);
        napStart=button(group,"",true,()->beginNap(false));
        refreshNapButton();
        hint(mixName()+"    ·    "+(vibrate?"仅振动":ALARMS[data.getInt("napWake",0)]));
        action("60 秒体验 · 放松到唤醒",()->startNap(true,false));
        card("选择声音");
        hint("从选中的音乐开始，按调性自动衔接。每首只播放一次，听完一轮再重排。");
        action("音乐  ·  "+MUSIC[musicIndex()]+"    /    60 首",this::chooseMusic);
        if(musicIndex()!=60){
            CheckBox rotate=add(group,new CheckBox(this),4);
            rotate.setText("每次小憩后换一首同风格音乐");
            rotate.setChecked(data.getBoolean("napRotate",false));
            rotate.setOnCheckedChangeListener((v,on)->data.edit().putBoolean("napRotate",on).apply());
        }
        action("引导  ·  "+GUIDES[guideIndex()]+"   /   12 套",()->picker("napGuide","放松引导 · 点选试听",GUIDES,guideIndex()));
        if(guideIndex()!=12){
            int speaker=data.getInt("napSpeaker",0);
            action(VOICES[speaker],()->picker("napSpeaker","选择音色",VOICES,speaker));
        }
        mixControls(null);
        card("怎样醒来");
        if(!vibrate){
            int alarm=data.getInt("napWake",0);
            action("渐强旋律  ·  "+ALARMS[alarm],()->picker("napWake","唤醒旋律 · 点选试听",ALARMS,alarm));
            if(guideIndex()!=12){
                CheckBox cue=add(group,new CheckBox(this),4);
                cue.setText("旋律响起后，轻声提醒一次");
                cue.setChecked(data.getBoolean("napRise",true));
                cue.setOnCheckedChangeListener((v,on)->data.edit().putBoolean("napRise",on).apply());
            }
        }
        CheckBox buzz=add(group,new CheckBox(this),8);
        buzz.setText("到点只振动");
        buzz.setChecked(vibrate);
        buzz.setOnCheckedChangeListener((v,on)->{
            if(on && !getSystemService(Vibrator.class).hasVibrator()){
                toast("本机无振动器，请使用铃声");buzz.setChecked(false);return;
            }
            data.edit().putBoolean("buzzOnly",on).apply();
            draw();
        });
        action("10 秒试用提醒",()->beginNap(true));
        hint("唤醒使用闹钟音量，可能外放。请先调低音量，重要行程另设系统闹钟。");
    }
    private Button napStart;
    private void refreshNapButton(){
        if(napStart==null) return;
        int minutes=MINUTES[napIndex()];
        String time=Companion.clock(wakeAt>0?wakeAt:System.currentTimeMillis()+minutes*60000L);
        napStart.setText(wakeAt>0 && wakeAt<=System.currentTimeMillis()?"时刻已过，请重新选择":"开始小憩   ·   "+time+" 叫醒");
    }
    void beginNap(boolean demo){ startNap(false,demo); }
    void startNap(boolean sample,boolean demo){
        if(Rest.running!=null || Night.recording || recorder!=null){toast("请等当前声音任务完成");return;}
        if(!sample && !demo && wakeAt>0 && wakeAt<=System.currentTimeMillis()){toast("请重新选择叫醒时间");return;}
        int music=musicIndex(), guide=guideIndex();
        String speaker=voiceCode();
        Intent intent=new Intent(this,Rest.class).putExtra("nap",true).putExtra("demo",demo||sample).putExtra("sample",sample)
            .putExtra("vibrateOnly",data.getBoolean("buzzOnly",false)).putExtra("title",mixName()).putExtra("track",music)
            .putExtra("minutes",MINUTES[napIndex()]).putExtra("file",music==60?"quiet":trackPath(music))
            .putExtra("volume",musicLevel()/100f).putExtra("narration",speechLevel()/100f)
            .putExtra("alarm","nap/wake-"+(data.getInt("napWake",0)+1)+".mp3");
        if(guide!=12){
            if(!demo) intent.putExtra("guide","nap/guide-"+speaker+guide+".mp3");
            if(data.getBoolean("napRise",true)) intent.putExtra("wakeVoice","nap/rise-"+speaker+".mp3");
        }
        if(!demo && !sample && wakeAt>0) intent.putExtra("deadline",wakeAt);
        launch(intent);
    }
    private void launch(Intent intent){
        stopClip();
        authorize(false,true,()->{
            try{
                startForegroundService(intent);
                if(!intent.getBooleanExtra("demo",false)) wakeAt=0;
            }catch(RuntimeException e){toast("启动失败，请重新尝试");}
        });
    }
    void rest(){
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
        if(tab==2){napSetup();return;}
        hint("放松下巴和肩膀。按自己的节奏呼吸，困了就把屏幕放下。");
        card("此刻的状态");
        Spinner mode=select("phase","半夜醒来","准备入睡","越躺越清醒");
        hint("陪伴方式");
        Spinner choice=select("choice","轻声放松","轻轻数羊","静坐引导","轻音乐 · 5 分钟","自然声景 · 10 分钟","安静休息");
        hint("播放音量 · 相对手机设置");
        Spinner volume=select("volume","轻柔 25%","稍响 45%","清晰 65%");
        primary("开始陪伴",()->{
            int type=choice.getSelectedItemPosition();
            int phase=mode.getSelectedItemPosition();
            if(phase==2 || type==5){
                String message=phase==2?"如果起身安全，可以在柔和灯光下做件安静的事，困了再回床。":"感受身体落在床上的重量，任念头慢慢过去。";
                new AlertDialog.Builder(this).setMessage(message).setPositiveButton("我知道了",null).show();
                return;
            }
            if(Night.recording || recorder!=null){toast("请等录音完成");return;}
            String[] files={phase==0?"sleep-wake":"sleep-onset","count-sheep","meditation","sleep-music","soundscape"};
            launch(new Intent(this,Rest.class).putExtra("minutes",type==4?10:5)
                .putExtra("file",files[type]+".wav").putExtra("title",choice.getSelectedItem().toString())
                .putExtra("volume",.25f+.20f*volume.getSelectedItemPosition()));
        });
        hint("语音单次播放，音乐和声景定时淡出。持续失眠影响白天生活，可咨询失眠认知行为治疗。");
    }
    private File segment;
    private final String[] styles={"小说","散文","电影分镜"};
    int style;
    Studio studio;
    private android.speech.SpeechRecognizer speech;

    ArrayList<File> recordings(long id){
        ArrayList<File> result=new ArrayList<>();
        String name="dream-"+id;
        File[] files=getFilesDir().listFiles((dir,f)->f.equals(name+".m4a") || (f.startsWith(name+"_") && f.endsWith(".m4a")));
        if(files!=null) Collections.addAll(result,files);
        Collections.sort(result);
        return result;
    }
    private void switchDream(long id){
        stopClip();
        dream=id;
        style=0;
        data.edit().putLong("draft",id).apply();
        draw();
    }
    private void library(){
        LinearLayout panel=box(true);
        panel.setPadding(dp(16),0,dp(16),dp(10));
        EditText search=add(panel,new EditText(this),8);
        search.setHint("搜索标题、标签、心情、收藏或清醒梦");
        ScrollView scroll=add(panel,new ScrollView(this),0);
        LinearLayout list=box(true);
        scroll.addView(list);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("梦记簿").setView(panel).setNegativeButton("返回",null).create();
        Runnable update=()->{
            list.removeAllViews();
            String query=search.getText().toString().trim().toLowerCase(Locale.ROOT);
            for(long id:dates("dream.")){
                String original=data.getString("dream."+id,"").trim();
                String mood=data.getString("mood."+id,"");
                String title=format(id)+"  "+mood+"  "+studio.meta(id);
                if(!(title+original).toLowerCase(Locale.ROOT).contains(query)) continue;
                String brief=original.isEmpty()?"语音梦记":original.replace('\n',' ');
                button(list,title+"\n"+brief.substring(0,Math.min(26,brief.length())),id==dream,()->{
                    dialog.dismiss();switchDream(id);
                });
            }
            if(list.getChildCount()==0){
                TextView blank=add(list,new TextView(this),12);
                blank.setText("还没有匹配的梦记");
            }
        };
        search.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){update.run();}
            public void afterTextChanged(android.text.Editable s){}
        });
        update.run();dialog.show();
    }
    private void diary(){
        if(dream==0){
            dream=System.currentTimeMillis();
            data.edit().putLong("draft",dream).apply();
        }
        long id=dream;
        if(recorder!=null){
            card("正在听，慢慢说");
            live=label("录制中",26,MINT);
            primary("停止并保存原声",this::stopDream);
            hint("每段最多 3 分钟，离开页面自动保存，稍后可以继续补录。");
            return;
        }
        if(speech!=null){
            card("正在听写中文");
            hint("停顿后自动追加到原文。听写只保留文字。");
            action("取消听写",this::cancelSpeech);
            return;
        }
        ArrayList<File> voices=recordings(id);
        LinearLayout tools=add(group,box(false),0);
        button(tools,"＋ 新的梦",false,()->switchDream(0));
        button(tools,"梦记簿 · "+dates("dream.").size(),false,this::library);
        card(format(id));
        primary(voices.isEmpty()?"●   说下刚才的梦":"●   补录一段",()->authorize(true,false,this::recordDream));
        int index=0;
        for(File clip:voices){
            action("▶   原声 "+(++index)+"    ·    "+Companion.clock(clip.lastModified()),()->listen(clip));
        }
        hint("每段独立保存。想起新画面，随时补充。");
        note=editor("dream."+id,"我在什么地方？当时谁在身边？","");
        note.setMinLines(3);
        if(Build.VERSION.SDK_INT>=31 && android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(this))
            action("离线听写 · 追加文字",()->authorize(true,false,this::dictate));
        String moodKey="mood."+id;
        LinearLayout moods=add(group,box(false),0);
        for(String mood:new String[]{"平静","开心","惊奇","紧张"}){
            boolean selected=mood.equals(data.getString(moodKey,""));
            button(moods,mood,selected,()->{
                data.edit().putString(moodKey,selected?"":mood).apply();
                draw();
            });
        }
        hint("文字自动保存 · 心情可选");
        studio.details(id);
        LinearLayout insightPanel=group;
        card("把梦写下来");
        String legacy="story."+id;
        if(data.contains(legacy)){
            data.edit().putString("story"+data.getInt("style",0)+"."+id,data.getString(legacy,"")).remove(legacy).apply();
        }
        LinearLayout choices=add(group,box(false),0);
        LinearLayout content=add(group,box(true),0);
        for(int i=0;i<styles.length;i++){
            int kind=i;
            button(choices,styles[i],style==i,()->{
                style=kind;
                for(int n=0;n<styles.length;n++){
                    Button item=(Button)choices.getChildAt(n);
                    item.setBackground(shape(n==style?MINT:EDGE,15));
                    item.setTextColor(n==style?BG:INK);
                }
                story(content,id);
            });
        }
        story(content,id);
        if(studio.focus!=0){
            View target=studio.focus==1?insightPanel:content;
            studio.focus=0;
            target.post(()->target.requestRectangleOnScreen(new Rect(0,0,target.getWidth(),dp(220)),true));
        }
        group=page;
        if(!voices.isEmpty() || data.contains("dream."+id)) action("删除这篇梦记",()->confirm("删除梦记？","将删除本篇全部原声、原文和创作稿。",()->{
            stopClip();
            for(File f:voices) if(!f.delete()){toast("部分原声未能删除，请重试");draw();return;}
            SharedPreferences.Editor edit=data.edit().remove("dream."+id).remove(moodKey);
            for(String prefix:new String[]{"title.","tags.","lucid.","star.","insight.","reflect."}) edit.remove(prefix+id);
            for(int kind=0;kind<styles.length;kind++) edit.remove("story"+kind+"."+id).remove("video"+kind+"."+id);
            edit.apply();switchDream(0);
        }));
    }
    private void story(LinearLayout content,long id){
        group=content;content.removeAllViews();
        String key="story"+style+"."+id;
        hint("AI 从本篇原文即时创作 · 三种风格独立保存");
        int kind=style;
        primary("AI 创作 · "+styles[kind],()->studio.generate(id,kind));
        if(!data.contains(key))action("自己写一稿",()->{data.edit().putString(key,"").apply();story(content,id);});
        if(data.contains(key)){
            EditText draft=editor(key,"继续创作","");
            draft.setMinLines(4);
            action("复制这一稿",()->{
                getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("梦记",draft.getText().toString()));
                toast("已复制");
            });
            studio.movie(id,kind);
        }
    }
    private void cancelSpeech(){
        if(speech==null) return;
        android.speech.SpeechRecognizer old=speech;
        speech=null;Night.dreaming=false;
        old.destroy();draw();
    }
    private void dictate(){
        if(Build.VERSION.SDK_INT<31 || Night.recording || Rest.running!=null || recorder!=null){toast("请稍后再听写");return;}
        stopClip();
        try{
            android.speech.SpeechRecognizer engine=android.speech.SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
            speech=engine;
            Night.dreaming=true;
            String key="dream."+dream;
            engine.setRecognitionListener(new android.speech.RecognitionListener(){
                public void onReadyForSpeech(Bundle b){}
                public void onBeginningOfSpeech(){}
                public void onRmsChanged(float value){}
                public void onBufferReceived(byte[] b){}
                public void onEndOfSpeech(){}
                public void onPartialResults(Bundle b){}
                public void onEvent(int event,Bundle b){}
                public void onError(int code){
                    if(engine!=speech) return;
                    cancelSpeech();toast("未完成听写，请检查离线中文语音包或改用录音");
                }
                public void onResults(Bundle b){
                    if(engine!=speech) return;
                    ArrayList<String> words=b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
                    if(words!=null && !words.isEmpty())
                        data.edit().putString(key,(data.getString(key,"")+"\n"+words.get(0)).trim()).apply();
                    cancelSpeech();
                }
            });
            draw();
            engine.startListening(new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE,"zh-CN")
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM));
        }catch(RuntimeException e){cancelSpeech();toast("此设备暂时无法离线听写");}
    }
    void recordDream(){
        if(Night.recording || Rest.running!=null || recorder!=null){toast("请先结束其他声音任务");return;}
        stopClip();
        try{
            segment=new File(getFilesDir(),"dream-"+dream+"_"+System.currentTimeMillis()+".m4a");
            recorder=new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setOutputFile(segment.getPath());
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
            segment.delete();
            toast("无法录音，请检查麦克风权限");
        }
    }
    void stopDream(){
        if(recorder==null) return;
        try{
            recorder.stop();
            String key="dream."+dream;
            if(!data.contains(key)) data.edit().putString(key,"").apply();
        }catch(RuntimeException e){segment.delete();toast("录音太短或被中断，请重试");}
        recorder.release();recorder=null;Night.dreaming=false;
        draw();
    }
    void about(){
        String license="";
        try(Scanner input=new Scanner(getAssets().open("LICENSE.txt"),"UTF-8")){
            license=input.useDelimiter("\\A").next();
        }catch(Exception ignored){}
        new AlertDialog.Builder(this).setTitle("个人测试版").setMessage("录音和呼吸分析留在本机。使用 AI 时，确认的文字及相关标签会交给所选服务商，视频任务由 Runway 处理。卸载会删除本机记录。\n\n声音分类使用 Google YAMNet 和 TensorFlow Lite。每个短窗约 0.975 秒，命中次数并非鼾声次数。尚未做临床验证，不能据此推断疾病。\n\nGoogle / TensorFlow Authors · Apache 2.0\n"+license).setPositiveButton("关闭",null).show();
    }
}
