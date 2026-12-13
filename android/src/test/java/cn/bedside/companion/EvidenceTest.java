package cn.bedside.companion;

import org.junit.Test;
import static org.junit.Assert.*;

public class EvidenceTest {
    @Test public void parseWindows(){
        assertArrayEquals(new int[]{1,3},Evidence.plan("1，3"));
        assertArrayEquals(new int[]{90,210,330},Evidence.plan("90, 210, 330"));
        for(String invalid:new String[]{"0","601","1,2","1,3,5,7,9,11","60,45","no"})
            assertThrows(IllegalArgumentException.class,()->Evidence.plan(invalid));
    }
    @Test public void quietIsNotAnAbsenceOfSnoring(){
        Evidence e=new Evidence();
        e.add(new float[521],0,0);
        assertTrue(e.summary().startsWith("声音过弱"));
    }
    @Test public void distinguishOverlapAndUncertainSound(){
        Evidence e=new Evidence();
        float[] scores=new float[521];
        scores[38]=.8f;
        e.add(scores,.02,0);
        assertTrue(e.summary().startsWith("孤立"));
        e.add(scores,.03,0);
        assertTrue(e.summary().startsWith("疑似鼾声"));
        scores[0]=.8f;
        for(int i=0;i<5;i++) e.add(scores,.1,0);
        assertTrue(e.summary().contains("干扰"));
    }
}
