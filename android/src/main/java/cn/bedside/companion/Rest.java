package cn.bedside.companion;

import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.*;
import android.os.*;

public final class Rest extends Companion {
    static Rest running;
    private MediaPlayer player, voice, next;
    private int current, upcoming;
    private final boolean[] used=new boolean[60];
    private static final int[] KEYS={45,48,46,50,47,49,50,47,48,46,45,51,44,48,47,45,49,46,49,45,48,46,50,47,45,48,46,50,47,49,46,50,47,49,45,48,47,49,45,48,46,50,45,48,46,50,47,49,46,50,47,49,45,48,47,49,45,48,46,50};
    private static final int[] RANK={0,10,6,3,3,2,8,2,3,3,6,10};
    int chooseNext(){
        int choice=-1;
        double best=100;
        used[current]=true;
        for(int i=0;i<KEYS.length;i++) if(!used[i]){
            double score=RANK[Math.abs(KEYS[i]-KEYS[current])]+Math.random()*1.8;
            if(score<best){best=score;choice=i;}
        }
        if(choice>=0) return choice;
        java.util.Arrays.fill(used,false);
        return chooseNext();
    }
    private void blend(float gain,long remaining){
        int left=player.getDuration()-player.getCurrentPosition();
        if(next==null && !demo && left<=9000 && remaining>left+500){
            upcoming=chooseNext();
            next=open(String.format(java.util.Locale.US,"nap/music-%02d.mp3",upcoming+1),false,false,0);
        }
        if(next==null){player.setVolume(gain,gain);return;}
        double angle=Math.max(0,Math.min(1,(9000-left)/9000.0))*Math.PI/2;
        float v=gain*(float)Math.cos(angle), w=gain*(float)Math.sin(angle);
        player.setVolume(v,v);
        next.setVolume(w,w);
        if(left<=160){
            player.release();player=next;next=null;
            current=upcoming;
            title=Home.MUSIC[current];
        }
    }
    private AudioFocusRequest focus;
    private AudioManager audio;
    boolean nap, ringing, fixed, demo, muted, sample;
    private boolean vibrateOnly, vibrated, spoke, playerSelected;
    long end, start;
    private long wakeStart;
    private float volume, narration;
    String title;
    private String alarm, wakeVoice;

    @Override public int onStartCommand(Intent intent,int flags,int id) {
        if(intent==null || "stop".equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        if(running!=null) return START_NOT_STICKY;
        nap=intent.getBooleanExtra("nap",false);
        sample=intent.getBooleanExtra("sample",false);
        demo=intent.getBooleanExtra("demo",false) || sample;
        fixed=intent.hasExtra("deadline");
        vibrateOnly=intent.getBooleanExtra("vibrateOnly",false);
        title=intent.getStringExtra("title");
        alarm=intent.getStringExtra("alarm");
        wakeVoice=intent.getStringExtra("wakeVoice");
        long duration=intent.getIntExtra("minutes",10)*60000L;
        if(fixed) duration=intent.getLongExtra("deadline",0)-System.currentTimeMillis();
        if(demo) duration=sample?40000:10000;
        start=SystemClock.elapsedRealtime();
        end=start+duration;
        volume=intent.getFloatExtra("volume",.3f);
        narration=intent.getFloatExtra("narration",.5f);
        try {
            if(duration<=0 || duration>10800000L || Night.recording || Night.dreaming || Home.listening)
                throw new IllegalStateException();
            running=this;
            announce();
            awake(duration+45000);
            audio=getSystemService(AudioManager.class);
            focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setOnAudioFocusChangeListener(change->{
                    if(change>=0 || running!=this || ringing) return;
                    if(nap) mute(); else stopSelf();
                }).build();
            String music=intent.getStringExtra("file");
            String guide=intent.getStringExtra("guide");
            current=intent.getIntExtra("track",0);
            playerSelected=!"quiet".equals(music);
            if(!"quiet".equals(music) || guide!=null){
                if(audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED){
                    if(!"quiet".equals(music)) player=open(music,music.equals("soundscape.wav") || music.equals("sleep-music.wav"),false,nap?0:volume);
                    if(guide!=null && duration>=20000) voice=open(guide,false,false,narration);
                } else if(nap) mute(); else stopSelf();
            }
            handler.post(tick);
        } catch(Exception e) {
            data.edit().putString("playError","启动失败，请检查其他声音任务与叫醒时间").apply();
            stopSelf();
        }
        return START_NOT_STICKY;
    }
    String wakeTime(){ return clock(System.currentTimeMillis()+end-SystemClock.elapsedRealtime()); }
    private void announce(){
        show(12,title,nap ? wakeTime()+" 叫醒 · "+(vibrateOnly?"仅振动":"渐强旋律") : "结束前逐渐淡出");
    }
    private MediaPlayer open(String name,boolean loop,boolean alert,float level){
        MediaPlayer p=new MediaPlayer();
        try(AssetFileDescriptor fd=getAssets().openFd(name)){
            p.setAudioAttributes(new AudioAttributes.Builder().setUsage(alert?AudioAttributes.USAGE_ALARM:AudioAttributes.USAGE_MEDIA).build());
            p.setDataSource(fd);
            p.setOnErrorListener((failed,a,b)->{
                if(failed==next){next.release();next=null;}
                else if(failed==voice) clearVoice();
                else if(failed==player){
                    clearPlayer();
                    if(ringing) vibrate();
                    else if(!nap) stopSelf();
                }
                return true;
            });
            p.setLooping(loop);
            p.setVolume(level,level);
            p.setOnCompletionListener(track->{
                if(track==voice) clearVoice();
                else if(track==player && !nap) stopSelf();
            });
            p.prepare();
            p.start();
            return p;
        } catch(Exception e){
            p.release();
            if(ringing) vibrate();
            else data.edit().putString("playError","部分声音未能播放，请重新试听").apply();
            if(!nap) stopSelf();
            return null;
        }
    }
    boolean hasVoice(){return voice!=null && !ringing;}
    void clearVoice(){
        if(voice!=null){voice.release();voice=null;}
    }
    private void clearPlayer(){
        if(next!=null){next.release();next=null;}
        if(player!=null){player.release();player=null;}
    }
    void mix(int music,int speech){
        volume=music/100f;
        narration=speech/100f;
    }
    void mute(){
        clearPlayer();
        clearVoice();
        muted=true;
        if(focus!=null) audio.abandonAudioFocusRequest(focus);
    }
    void skipToWake(){ if(sample && !ringing) end=SystemClock.elapsedRealtime(); }
    void extend(){
        if(fixed || demo || end-SystemClock.elapsedRealtime()>10500000L) return;
        if(ringing){
            mute();
            getSystemService(Vibrator.class).cancel();
            end=SystemClock.elapsedRealtime();
            ringing=vibrated=spoke=false;
        }
        end+=300000;
        awake(end-SystemClock.elapsedRealtime()+45000);
        announce();
    }
    private void vibrate(){
        if(vibrated) return;
        vibrated=true;
        getSystemService(Vibrator.class).vibrate(VibrationEffect.createWaveform(new long[]{0,280,500,400,1800,450},0));
    }
    private void wake(long now){
        ringing=true;
        wakeStart=now;
        clearPlayer();
        clearVoice();
        show(12,"小憩结束","请确认已醒来");
        if(vibrateOnly) vibrate();
        else player=open(alarm==null?"nap/wake-1.mp3":alarm,false,true,.7f);
    }
    String phase(){
        if(ringing) return "轻柔唤醒";
        if(player!=null && end-SystemClock.elapsedRealtime()<(demo?5000:18000)) return "音乐渐弱";
        if(hasVoice()) return "放松引导";
        return "安静休息";
    }
    private final Runnable tick=new Runnable(){
        @Override public void run(){
            long now=SystemClock.elapsedRealtime();
            long left=end-now;
            if(left<=0 && !nap){stopSelf();return;}
            if(!ringing && left<=0) wake(now);
            if(ringing){
                long elapsed=now-wakeStart;
                if(elapsed>=(sample?20000:30000)){stopSelf();return;}
                if(!vibrateOnly && elapsed>=6000 && !spoke && wakeVoice!=null && narration>0){
                    spoke=true;
                    voice=open(wakeVoice,false,true,narration);
                }
                if(player!=null){
                    float level=.7f*Math.min(1,((sample?20000:30000)-elapsed)/1300f);
                    player.setVolume(level,level);
                }
                if(elapsed>=11000) vibrate();
            }else if(nap){
                float fade=Math.min(1,left/(demo?5000f:18000f));
                float intro=Math.min(1,(now-start)/2800f);
                float lift=Math.min(1,Math.max(0,(now-start-(sample?31000:77000))/4500f));
                if(player!=null){
                    float gain=volume*intro*fade*(voice==null?1:.58f+.42f*lift);
                    blend(gain,left);
                }
                if(voice!=null){
                    float gain=narration*Math.min(1,left/3000f);
                    voice.setVolume(gain,gain);
                }
            }else if(player!=null && left<10000){
                float v=volume*left/10000f;
                player.setVolume(v,v);
            }
            handler.postDelayed(this,nap?100:250);
        }
    };
    @Override public void onDestroy(){
        clearPlayer(); clearVoice();
        if(nap && running==this && !demo && data.getBoolean("napRotate",false)){
            int i=data.getInt("napTrack",data.getInt("napChoice",-1)==0?18:0);
            if(i<60 && playerSelected) data.edit().putInt("napTrack",i-i%6+(i+1)%6).apply();
        }
        if(vibrated) getSystemService(Vibrator.class).cancel();
        if(focus!=null) audio.abandonAudioFocusRequest(focus);
        running=null;
        super.onDestroy();
    }
}
