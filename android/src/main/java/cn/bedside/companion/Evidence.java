package cn.bedside.companion;

final class Evidence {
    int total, quiet, interference, snores, breaths, first = -1;
    void add(float[] scores,double rms,int clipped) {
        int index = total++;
        if (rms<0.00032) { quiet++; return; }
        if (clipped>156 || scores[0]>=.35f || scores[132]>=.35f) { interference++; return; }
        if (scores[38]>=.35f) {
            if (first<0) first=index;
            snores++;
        } else if (scores[36]>=.25f) breaths++;
    }
    String summary() {
        if (quiet+interference>=total*.6)
            return quiet>=interference ? "声音过弱 · 请检查麦克风位置或权限" : "语音、音乐或过载干扰 · 建议换个位置试录";
        if (snores>=2) return "疑似鼾声 · 约第 "+(1+(int)(first*.975))+" 秒起，命中 "+snores+" 个短窗";
        if (snores==1) return "孤立声响 · 约第 "+(1+(int)(first*.975))+" 秒，建议复听";
        if (breaths>=2) return "有呼吸样声音 · 命中 "+breaths+" 个短窗，未检出明显鼾声";
        return "未检出明确的呼吸或鼾声特征 · 可复听";
    }

    static int[] plan(String times) {
        String[] parts = times.trim().split("[，,、\\s]+");
        if (parts.length<1 || parts.length>5) throw new IllegalArgumentException();
        int[] result = new int[parts.length];
        int previous = -1;
        for(int i=0;i<parts.length;i++){
            int minutes=Integer.parseInt(parts[i]);
            if(minutes<1 || minutes>600 || minutes-previous<2) throw new IllegalArgumentException();
            result[i]=minutes;
            previous=minutes;
        }
        return result;
    }
}
