package cn.bedside.companion;

import android.content.Context;
import java.io.*;
import java.nio.*;
import org.tensorflow.lite.Interpreter;

final class Sound {
    static final int RATE = 16000;
    static final int FRAME = 15600;

    static void save(File file, short[] samples) throws IOException {
        int n = samples.length * 2;
        ByteBuffer b = ByteBuffer.allocate(44+n).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(0x46464952).putInt(n+36).putInt(0x45564157).putInt(0x20746d66);
        b.putInt(16).putShort((short)1).putShort((short)1).putInt(RATE).putInt(RATE*2);
        b.putShort((short)2).putShort((short)16).putInt(0x61746164).putInt(n);
        b.asShortBuffer().put(samples);
        File temp = new File(file.getPath()+".part");
        try (FileOutputStream out = new FileOutputStream(temp)) {
            out.write(b.array());
        }
        if (!temp.renameTo(file)) throw new IOException("音频保存失败");
    }

    static String analyze(Context context, File file) throws IOException {
        byte[] bytes = new byte[(int)file.length()];
        try (DataInputStream in = new DataInputStream(new FileInputStream(file))) {
            in.readFully(bytes);
        }
        if (bytes.length < 44 + 2 * FRAME) throw new IOException("录音过短");
        ShortBuffer pcm = ByteBuffer.wrap(bytes,44,bytes.length-44).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
        ByteBuffer model;
        try (InputStream in = context.getAssets().open("yamnet.tflite")) {
            model = ByteBuffer.allocateDirect(in.available()).order(ByteOrder.nativeOrder());
            byte[] buf = new byte[32768];
            int read;
            while ((read=in.read(buf))>0) model.put(buf,0,read);
            model.rewind();
        }
        Evidence evidence = new Evidence();
        try (Interpreter engine = new Interpreter(model)) {
            if (engine.getInputTensor(0).numElements()!=FRAME || engine.getOutputTensor(0).numElements()!=521)
                throw new IOException("模型不兼容");
            ByteBuffer input = ByteBuffer.allocateDirect(FRAME*4).order(ByteOrder.nativeOrder());
            ByteBuffer output = ByteBuffer.allocateDirect(521*4).order(ByteOrder.nativeOrder());
            float[] scores = new float[521];
            while (pcm.remaining()>=FRAME) {
                input.clear();
                output.clear();
                double energy=0;
                int clipped=0;
                for (int i=0;i<FRAME;i++) {
                    float value=pcm.get()/32768f;
                    energy+=value*value;
                    if (Math.abs(value)>.99) clipped++;
                    input.putFloat(value);
                }
                input.rewind();
                engine.run(input,output);
                output.rewind();
                output.asFloatBuffer().get(scores);
                evidence.add(scores,Math.sqrt(energy/FRAME),clipped);
            }
        }
        return evidence.summary();
    }
}
