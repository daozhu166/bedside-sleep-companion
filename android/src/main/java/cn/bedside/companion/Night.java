package cn.bedside.companion;

import android.app.*;
import android.content.*;
import android.media.*;
import android.os.*;
import java.io.*;
import java.util.concurrent.*;

public final class Night extends Companion {
    static volatile Night running;
    static volatile boolean recording;
    static volatile boolean dreaming;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean closed;
    private long start, base;
    private int[] plan;
    private int index, seconds, retries;
    private PendingIntent alarm;
    private AlarmManager manager;
    private boolean busy;
    private String key(){ return start+"."+index; }
    private long due(){ return base + plan[index]*60000L; }
    private void status(String text){
        data.edit().putString("status",text).apply();
        show(11,"夜间声音记录",text);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id) {
        String action=intent==null ? "stop" : intent.getAction();
        if ("stop".equals(action)) { finishNight("已手动结束"); return START_NOT_STICKY; }
        if ("tick".equals(action)) {
            if (running==this) check();
            else stopSelf();
            return START_NOT_STICKY;
        }
        if (running!=null) return START_NOT_STICKY;
        plan=intent.getIntArrayExtra("plan");
        seconds=intent.getIntExtra("seconds",20);
        start=System.currentTimeMillis();
        base=SystemClock.elapsedRealtime();
        manager=getSystemService(AlarmManager.class);
        alarm=PendingIntent.getService(this,11,new Intent(this,Night.class).setAction("tick"),PendingIntent.FLAG_IMMUTABLE);
        try { show(11,"夜间声音记录","正在准备"); }
        catch (RuntimeException e) { data.edit().putString("status","无法启动，请检查麦克风权限").apply(); stopSelf(); return START_NOT_STICKY; }
        running=this;
        SharedPreferences.Editor editor=data.edit().putLong("latest",start).putString("night."+start,intent.getStringExtra("source"))
            .putInt(start+".count",plan.length).putInt(start+".seconds",seconds);
        for(int i=0;i<plan.length;i++) editor.putLong(start+"."+i+".time",start+plan[i]*60000L);
        editor.apply();
        check();
        return START_NOT_STICKY;
    }
    private void schedule(long target) {
        status("等待 "+clock(System.currentTimeMillis()+target-SystemClock.elapsedRealtime())+" · 第 "+(index+1)+"/"+plan.length+" 段");
        manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,target,alarm);
        handler.postDelayed(timer,Math.max(0,target-SystemClock.elapsedRealtime()));
    }
    private final Runnable timer=this::check;
    private void check(){
        if(closed || busy) return;
        handler.removeCallbacks(timer);
        manager.cancel(alarm);
        if(index==plan.length){ finishNight("本次计划已结束"); return; }
        long now=SystemClock.elapsedRealtime();
        if(now<due()){ schedule(due()); return; }
        if(now>due()+15*60000L || (index+1<plan.length && now+seconds*1000L>=base+plan[index+1]*60000L)){
            next("错过时段 · 未采集"); return;
        }
        if(dreaming || Rest.running!=null || Home.listening){
            retry("其他声音任务占用"); return;
        }
        busy=true;
        recording=true;
        awake((seconds+60)*1000L);
        status("正在录音 · 第 "+(index+1)+" 段，共 "+seconds+" 秒");
        String current=key();
        File file=new File(getFilesDir(),current+".wav");
        worker.execute(()->{
            long actual=System.currentTimeMillis();
            try {
                short[] samples=capture();
                if(closed) return;
                Sound.save(file,samples);
                if(closed){ file.delete(); return; }
                data.edit().putLong(current+".actual",actual).apply();
            } catch(Exception e){
                handler.post(()->{ if(!closed) retry("麦克风不可用或录音中断"); });
                return;
            }
            handler.post(()->{ if(!closed) {recording=false; status("正在本机分析");} });
            String result;
            try { result=Sound.analyze(this,file); }
            catch(Exception | LinkageError e){result="分析失败 · 请复听或重新分析";}
            String text=result;
            handler.post(()->{ if(!closed) next(text); });
        });
    }
    private short[] capture() throws IOException {
        int min=AudioRecord.getMinBufferSize(Sound.RATE,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord mic=new AudioRecord(MediaRecorder.AudioSource.MIC,Sound.RATE,AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,Math.max(min,32768));
        try {
            short[] samples=new short[seconds*Sound.RATE];
            mic.startRecording();
            long deadline=SystemClock.elapsedRealtime()+seconds*1000L+6000;
            int read=0;
            while(read<samples.length) {
                if(closed || SystemClock.elapsedRealtime()>deadline) throw new IOException();
                int count=mic.read(samples,read,Math.min(1600,samples.length-read),AudioRecord.READ_NON_BLOCKING);
                if(count<0) throw new IOException();
                if(count==0) SystemClock.sleep(25);
                read+=count;
            }
            return samples;
        } finally { mic.release(); }
    }
    private void retry(String reason) {
        recording=false;
        busy=false;
        release();
        if(plan[index]!=0 && retries++<2) schedule(SystemClock.elapsedRealtime()+30000);
        else next(reason+" · 未录到");
    }
    private void next(String result) {
        data.edit().putString(key(),result).apply();
        recording=false;
        busy=false;
        release();
        retries=0;
        index++;
        check();
    }
    private void finishNight(String message) {
        if(running==this){
            closed=true;
            for(int i=index;i<plan.length;i++) data.edit().putString(start+"."+i,"已中止 · 未完成").apply();
            data.edit().putString("status",message).apply();
            if(alarm!=null) manager.cancel(alarm);
            running=null;
            recording=false;
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
    @Override public void onDestroy(){
        if(running==this) finishNight("服务中断 · 已保留完成的片段");
        worker.shutdownNow();
        super.onDestroy();
    }
}
