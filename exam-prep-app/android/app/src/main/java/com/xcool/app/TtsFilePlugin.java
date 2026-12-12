package com.xcool.app;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Renders text to cached WAV files with the on-device speech engine
 * (synthesizeToFile). Used by the reader for gapless pre-rendered playback:
 * the engine renders ahead at several times real time while the previous
 * paragraph plays from disk, so playback never stalls waiting on synthesis.
 */
@CapacitorPlugin(name = "TtsFile")
public class TtsFilePlugin extends Plugin {

    private static final long MAX_CACHE_BYTES = 150L * 1024 * 1024;
    private static final long SYNTH_TIMEOUT_MS = 40000L;

    private TextToSpeech tts;
    private volatile boolean ready = false;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private static class Pending {
        PluginCall call;
        File tmp;
        File dest;
    }

    private final Map<String, Pending> pending = new HashMap<>();

    @Override
    public void load() {
        super.load();
        initTts();
    }

    private synchronized void initTts() {
        if (tts != null) return;
        tts = new TextToSpeech(getContext(), new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                ready = (status == TextToSpeech.SUCCESS);
                if (ready && tts != null) {
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {}

                        @Override
                        public void onDone(String utteranceId) {
                            Pending p;
                            synchronized (pending) { p = pending.remove(utteranceId); }
                            if (p == null) return;
                            boolean ok = p.tmp.exists() && p.tmp.length() > 0
                                    && p.tmp.renameTo(p.dest);
                            if (!ok) {
                                p.tmp.delete();
                                p.call.reject("synthesized file missing");
                                return;
                            }
                            JSObject ret = new JSObject();
                            ret.put("path", p.dest.getAbsolutePath());
                            ret.put("cached", false);
                            p.call.resolve(ret);
                            pruneCache();
                        }

                        @Override
                        public void onError(String utteranceId) {
                            fail(utteranceId, "synthesis error");
                        }

                        @Override
                        public void onError(String utteranceId, int errorCode) {
                            fail(utteranceId, "synthesis error " + errorCode);
                        }
                    });
                }
            }
        });
    }

    private void fail(String utteranceId, String message) {
        Pending p;
        synchronized (pending) { p = pending.remove(utteranceId); }
        if (p == null) return;
        new File(p.tmp.getPath()).delete();
        p.call.reject(message);
    }

    private File cacheDir() {
        File dir = new File(getContext().getCacheDir(), "tts");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private static String safeName(String name) {
        if (name == null || name.isEmpty()) return "tts";
        return name.replaceAll("[^A-Za-z0-9_-]", "_");
    }

    @PluginMethod
    public void exists(PluginCall call) {
        String name = safeName(call.getString("name", ""));
        File f = new File(cacheDir(), name + ".wav");
        boolean ok = f.exists() && f.length() > 0;
        JSObject ret = new JSObject();
        ret.put("exists", ok);
        ret.put("path", ok ? f.getAbsolutePath() : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void synthesize(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("text is empty");
            return;
        }
        String name = safeName(call.getString("name", "tts"));
        float rate = call.getDouble("rate", 1.0).floatValue();
        float pitch = call.getDouble("pitch", 1.0).floatValue();
        String voiceURI = call.getString("voice", "");

        File dest = new File(cacheDir(), name + ".wav");
        if (dest.exists() && dest.length() > 0) {
            JSObject ret = new JSObject();
            ret.put("path", dest.getAbsolutePath());
            ret.put("cached", true);
            call.resolve(ret);
            return;
        }

        initTts();
        if (tts == null || !ready) {
            call.reject("speech engine not ready");
            return;
        }

        // Pick the requested voice when this engine instance knows it.
        if (voiceURI != null && !voiceURI.isEmpty()) {
            try {
                for (Voice v : tts.getVoices()) {
                    if (voiceURI.equals(v.getName())) { tts.setVoice(v); break; }
                }
            } catch (Exception ignored) {}
        } else {
            try { tts.setLanguage(Locale.US); } catch (Exception ignored) {}
        }

        String utteranceId = "ttsfile-" + UUID.randomUUID().toString();
        File tmp = new File(cacheDir(), name + ".part.wav");
        tmp.delete();

        Bundle params = new Bundle();
        params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId);
        params.putFloat("rate", rate);
        params.putFloat("pitch", pitch);

        Pending p = new Pending();
        p.call = call;
        p.tmp = tmp;
        p.dest = dest;
        synchronized (pending) { pending.put(utteranceId, p); }

        int r = tts.synthesizeToFile(text.trim(), params, tmp, utteranceId);
        if (r != TextToSpeech.SUCCESS) {
            synchronized (pending) { pending.remove(utteranceId); }
            tmp.delete();
            call.reject("synthesize could not start");
            return;
        }

        // A wedged engine can leave synthesizeToFile pending forever. Clear
        // that request (and the engine queue) so reading never waits on it.
        final String id = utteranceId;
        handler.postDelayed(new Runnable() {
            public void run() {
                Pending pendingItem;
                synchronized (pending) { pendingItem = pending.remove(id); }
                if (pendingItem == null) return;
                new File(pendingItem.tmp.getPath()).delete();
                pendingItem.call.reject("synthesis timed out");
                if (tts != null) tts.stop();
            }
        }, SYNTH_TIMEOUT_MS);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        List<Pending> items = new ArrayList<>();
        synchronized (pending) {
            items.addAll(pending.values());
            pending.clear();
        }
        for (Pending p : items) {
            new File(p.tmp.getPath()).delete();
            p.call.reject("cancelled");
        }
        if (tts != null) {
            try { tts.stop(); } catch (Exception ignored) {}
        }
        call.resolve();
    }

    private void pruneCache() {
        try {
            File dir = cacheDir();
            File[] files = dir.listFiles();
            if (files == null) return;
            long total = 0;
            List<File> list = new ArrayList<>();
            for (File f : files) {
                if (f.getName().endsWith(".part.wav")) continue;
                total += f.length();
                list.add(f);
            }
            if (total <= MAX_CACHE_BYTES) return;
            Collections.sort(list, new Comparator<File>() {
                public int compare(File a, File b) {
                    return Long.compare(a.lastModified(), b.lastModified());
                }
            });
            for (File f : list) {
                if (total <= MAX_CACHE_BYTES) break;
                long len = f.length();
                if (f.delete()) total -= len;
            }
        } catch (Exception ignored) {}
    }

    @Override
    protected void handleOnDestroy() {
        try {
            if (tts != null) tts.shutdown();
        } catch (Exception ignored) {}
        tts = null;
        ready = false;
        super.handleOnDestroy();
    }
}
