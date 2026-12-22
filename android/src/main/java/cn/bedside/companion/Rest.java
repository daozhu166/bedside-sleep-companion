package cn.bedside.companion;

import android.content.*;
import android.content.res.AssetFileDescriptor;
import android.media.*;
import android.os.*;

public final class Rest extends Companion {
    static Rest running;
    private MediaPlayer player;
    private AudioFocusRequest focus;
    private AudioManager audio;
    boolean nap, ringing, fixed, demo, muted;
    private boolean vibrateOnly;
    long end;
    private float volume;
    String title;

    @Override public int onStartCommand(Intent intent,int flags,int id) {
        if(intent==null || "stop".equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        if(running!=null) return START_NOT_STICKY;
        nap=intent.getBooleanExtra("nap",false);
        demo=intent.getBooleanExtra("demo",false);
        fixed=intent.hasExtra("deadline");
        vibrateOnly=intent.getBooleanExtra("vibrateOnly",false);
        title=intent.getStringExtra("title");
        long duration=fixed ? intent.getLongExtra("deadline",0)-System.currentTimeMillis()
            : demo ? 10000 : intent.getIntExtra("minutes",10)*60000L;
        end=SystemClock.elapsedRealtime()+duration;
        volume=intent.getFloatExtra("volume",.3f);
        try {
            if(duration<=0 || duration>10800000L || Night.recording || Night.dreaming || Home.listening)
                throw new IllegalStateException();
            running=this;
            announce();
            awake(duration+30000);
            audio=getSystemService(AudioManager.class);
            focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setOnAudioFocusChangeListener(change->{
                    if(change>=0 || running!=this || ringing) return;
                    if(nap) mute(); else stopSelf();
                }).build();
            String name=intent.getStringExtra("file");
            if(!"quiet".equals(name)){
                if(audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED) play(name,false);
                else failed();
            }
            handler.postDelayed(tick,250);
        } catch(Exception e) {
            data.edit().putString("playError","启动失败，请检查其他声音任务与叫醒时间").apply();
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    String wakeTime(){
        return clock(System.currentTimeMillis()+end-SystemClock.elapsedRealtime());
    }
    private void announce(){
        show(12,title,nap ? wakeTime()+" 叫醒 · "+(vibrateOnly?"仅振动":"铃声和振动") : "结束前逐渐淡出");
    }
    private void clearPlayer(){
        if(player!=null) { player.release(); player=null; }
    }
    void mute(){
        clearPlayer();
        muted=true;
        if(focus!=null) audio.abandonAudioFocusRequest(focus);
    }
    void extend(){
        if(fixed || demo || end-SystemClock.elapsedRealtime()>10500000L) return;
        handler.removeCallbacksAndMessages(null);
        if(ringing){
            mute();
            getSystemService(Vibrator.class).cancel();
            end=SystemClock.elapsedRealtime();
            ringing=false;
        }
        end+=300000;
        if(player!=null) player.setVolume(volume,volume);
        awake(end-SystemClock.elapsedRealtime()+30000);
        announce();
        handler.post(tick);
    }
    private void play(String name,boolean alert){
        clearPlayer();
        player=new MediaPlayer();
        try(AssetFileDescriptor fd=getAssets().openFd(name)){
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(alert?AudioAttributes.USAGE_ALARM:AudioAttributes.USAGE_MEDIA).build());
            player.setDataSource(fd);
            player.setOnErrorListener((p,a,b)->{ if(player==p) failed(); return true; });
            player.setLooping(alert || name.equals("soundscape.wav") || name.equals("sleep-music.wav"));
            float level=alert?.65f:volume;
            player.setVolume(level,level);
            player.setOnCompletionListener(p->{
                if(player!=p) return;
                if(!nap) stopSelf(); else play("soundscape.wav",false);
            });
            player.prepare();
            player.start();
        } catch(Exception e){ failed(); }
    }
    private final Runnable tick=new Runnable(){
        @Override public void run(){
            long left=end-SystemClock.elapsedRealtime();
            if(left<=0){
                if(!nap){ stopSelf(); return; }
                ringing=true;
                clearPlayer();
                show(12,"小憩结束","请确认已醒来");
                getSystemService(Vibrator.class).vibrate(VibrationEffect.createWaveform(new long[]{0,350,300,400,1400,400},0));
                if(!vibrateOnly) play("nap-alert.wav",true);
                handler.postDelayed(Rest.this::stopSelf,20000);
                return;
            }
            if(player!=null && left<10000){
                float v=volume*left/10000f;
                player.setVolume(v,v);
            }
            handler.postDelayed(this,250);
        }
    };
    private void failed(){
        if(nap) { mute(); return; }
        data.edit().putString("playError","无法播放，请检查音量和其他录音任务").apply();
        stopSelf();
    }
    @Override public void onDestroy(){
        clearPlayer();
        if(ringing) getSystemService(Vibrator.class).cancel();
        if(focus!=null) audio.abandonAudioFocusRequest(focus);
        running=null;
        super.onDestroy();
    }
}
