package cn.bedside.companion;

import android.content.*;
import android.content.res.AssetFileDescriptor;
import android.media.*;
import android.os.*;

public final class Rest extends Companion {
    static Rest running;
    MediaPlayer player;
    AudioFocusRequest focus;
    AudioManager audio;
    boolean nap;
    long end;
    float volume;
    String title;

    @Override public int onStartCommand(Intent intent,int flags,int id) {
        if(intent==null || "stop".equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        if(running!=null) return START_NOT_STICKY;
        nap=intent.getBooleanExtra("nap",false);
        int minutes=intent.getIntExtra("minutes",10);
        title=intent.getStringExtra("title");
        end=SystemClock.elapsedRealtime()+minutes*60000L;
        volume=intent.getFloatExtra("volume",.3f);
        try {
            show(12,title,nap ? minutes+" 分钟后提醒" : "结束前逐渐淡出");
            if(Night.recording || Night.dreaming || Home.listening) throw new IllegalStateException();
            running=this;
            awake(minutes*60000L+30000);
            audio=getSystemService(AudioManager.class);
            focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setOnAudioFocusChangeListener(change->{ if(change<0) stopSelf(); }).build();
            if(audio.requestAudioFocus(focus)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED) throw new IllegalStateException();
            play(intent.getStringExtra("file"),false);
            handler.postDelayed(tick,500);
        } catch(Exception e) { failed(); }
        return START_NOT_STICKY;
    }
    private void play(String name,boolean alert) throws Exception {
        if(player!=null) player.release();
        player=new MediaPlayer();
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(alert?AudioAttributes.USAGE_ALARM:AudioAttributes.USAGE_MEDIA).build());
        try(AssetFileDescriptor fd=getAssets().openFd(name)){
            player.setDataSource(fd);
        }
        player.setOnErrorListener((p,a,b)->{ failed(); return true; });
        player.setLooping(!alert && (name.equals("soundscape.wav") || name.equals("sleep-music.wav")));
        player.setVolume(volume,volume);
        player.setOnCompletionListener(p->{
            if(alert || !nap) stopSelf();
            else try { play("soundscape.wav",false); } catch(Exception e){ failed(); }
        });
        player.prepare();
        player.start();
    }
    final Runnable tick=new Runnable(){
        @Override public void run(){
            long left=end-SystemClock.elapsedRealtime();
            if(left<=0){
                if(!nap){ stopSelf(); return; }
                show(12,"小憩结束","轻轻醒来，慢慢起身");
                getSystemService(Vibrator.class).vibrate(VibrationEffect.createWaveform(new long[]{0,350,300,400},-1));
                try { play("nap-alert.wav",true); } catch(Exception e){ failed(); }
                return;
            }
            if(left<10000){
                float v=volume*left/10000f;
                player.setVolume(v,v);
            }
            handler.postDelayed(this,500);
        }
    };
    void failed(){
        data.edit().putString("playError","无法播放，请检查音量和其他录音任务").apply();
        stopSelf();
    }
    @Override public void onDestroy(){
        if(player!=null) player.release();
        if(focus!=null) audio.abandonAudioFocusRequest(focus);
        running=null;
        super.onDestroy();
    }
}
