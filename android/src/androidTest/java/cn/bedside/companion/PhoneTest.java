package cn.bedside.companion;

import android.test.InstrumentationTestCase;
import android.content.*;
import android.os.*;
import java.io.File;

public class PhoneTest extends InstrumentationTestCase {
    public void testModelAndPhone() throws Throwable {
        Context target=getInstrumentation().getTargetContext();
        String[] files=target.getAssets().list("nap");
        assertEquals(90,files.length);
        for(String name:files) try(android.content.res.AssetFileDescriptor fd=target.getAssets().openFd("nap/"+name)){
            assertTrue(name,fd.getLength()>10000);
        }
        File sample=new File(target.getCacheDir(),"silence.wav");
        Sound.save(sample,new short[32000]);
        assertTrue(Sound.analyze(target,sample).startsWith("声音过弱"));
        Home home=(Home)getInstrumentation().startActivitySync(new Intent(target,Home.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        for(int tab:new int[]{1,2,3,0}){
            runTestOnUiThread(()->{ home.tab=tab;home.draw(); });
            getInstrumentation().waitForIdleSync();
        }
        Intent test=new Intent(home,Night.class).putExtra("plan",new int[]{0}).putExtra("seconds",3).putExtra("source","试录");
        runTestOnUiThread(()->home.startForegroundService(test));
        SystemClock.sleep(1000);
        assertNotNull(Night.running);
        for(int i=0;i<45 && Night.running!=null;i++) SystemClock.sleep(1000);
        String key=home.data.getLong("latest",0)+".0";
        String result=home.data.getString(key,"");
        assertEquals(result,96044L,home.wav(key).length());
        assertFalse(result,result.isEmpty() || result.contains("失败"));
        assertNull(Night.running);
        runTestOnUiThread(()->{
            home.tab=2;
            home.draw();
            home.beginNap(true);
        });
        SystemClock.sleep(1300);
        assertNotNull(Rest.running);
        runTestOnUiThread(()->Rest.running.mute());
        SystemClock.sleep(10500);
        assertTrue(Rest.running.ringing);
        runTestOnUiThread(()->home.stopService(new Intent(home,Rest.class)));
        SystemClock.sleep(750);
        runTestOnUiThread(()->home.startNap(true,false));
        SystemClock.sleep(1200);
        assertTrue(Rest.running.sample && Rest.running.hasVoice());
        assertFalse(Rest.running.ringing);
        runTestOnUiThread(()->{
            Rest.running.mix(20,35);
            Rest.running.skipToWake();
        });
        SystemClock.sleep(7000);
        assertTrue(Rest.running.ringing);
        runTestOnUiThread(()->home.stopService(new Intent(home,Rest.class)));
        SystemClock.sleep(750);
        runTestOnUiThread(()->{
            home.tab=3;
            home.draw();
            home.note.setText("有一条通向月亮的小路");
            home.recordDream();
        });
        SystemClock.sleep(1800);
        runTestOnUiThread(()->{ home.stopDream();home.recordDream(); });
        SystemClock.sleep(1800);
        runTestOnUiThread(home::stopDream);
        assertEquals(2,target.getFilesDir().list((dir,name)->name.endsWith(".m4a")).length);
        assertEquals("有一条通向月亮的小路",home.data.getString("dream."+home.dream,""));
        String wrapped=DreamAPI.encrypt("unit","local-test-only");
        assertEquals("local-test-only",DreamAPI.decrypt("unit",wrapped));
        DreamAPI.setPassword(home.data,"trial","local-only-test-123");
        assertTrue(DreamAPI.verify(home.data,"local-only-test-123"));
        assertFalse(DreamAPI.verify(home.data,"different"));
        runTestOnUiThread(()->{
            assertTrue(home.studio.protectedMode());
            home.draw();
            home.tab=4;home.draw();
            home.studio.unlocked=true;
            home.draw();
            home.tab=3;
            home.data.edit().putString("tags."+home.dream,"山、海").putBoolean("lucid."+home.dream,true)
              .putString("story0."+home.dream,"一篇创作").apply();
            home.draw();
            assertTrue(home.studio.stats().contains("清醒梦 1"));
        });
        runTestOnUiThread(home::finish);
    }
}
