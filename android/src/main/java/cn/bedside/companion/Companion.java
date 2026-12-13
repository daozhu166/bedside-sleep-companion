package cn.bedside.companion;

import android.app.*;
import android.content.*;
import android.os.*;
import java.text.SimpleDateFormat;
import java.util.*;

abstract class Companion extends Service {
    final Handler handler = new Handler(Looper.getMainLooper());
    SharedPreferences data;
    private PowerManager.WakeLock lock;
    static String clock(long at) { return new SimpleDateFormat("HH:mm",Locale.CHINA).format(new Date(at)); }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onCreate(){
        super.onCreate();
        data=getSharedPreferences("bedside",MODE_PRIVATE);
        lock=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"Bedside:"+getClass().getSimpleName());
        lock.setReferenceCounted(false);
    }
    void awake(long millis) { lock.acquire(millis); }
    void release() { if(lock.isHeld()) lock.release(); }
    void show(int id,String title,String status) {
        NotificationManager manager=getSystemService(NotificationManager.class);
        String channel="bedside";
        manager.createNotificationChannel(new NotificationChannel(channel,"记录与休息",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Home.class),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop=PendingIntent.getService(this,id,new Intent(this,getClass()).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
        Notification note=new Notification.Builder(this,channel).setContentTitle(title).setContentText(status)
            .setSmallIcon(R.drawable.moon).setOnlyAlertOnce(true).setContentIntent(open).setOngoing(true)
            .addAction(new Notification.Action.Builder(null,"结束",stop).build()).build();
        startForeground(id,note);
    }
    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        release();
        super.onDestroy();
    }
}
