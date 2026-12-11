package group.rebornwave.tvoverlay;

import android.content.Context;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.WindowManager;

import java.util.List;

/**
 * Plays a YouTube karaoke song over the box's own picture. The box's own karaoke program cannot play YouTube, so when the song on now in the app is a
 * YouTube one ("yt:<video id>") this app draws YouTube's embedded player full screen in a window of its own, on the TV screen (the same screen the gifts
 * use), and puts the window away when the song ends, fails or is skipped. The video is streamed by YouTube and never downloaded.
 */
final class YouTubeScreen {
    interface Listener {
        void onEnded(int songId);

        void onFailed(int songId);
    }

    // WindowManager.LayoutParams.TYPE_PRESENTATION: hidden from the public SDK, a fixed value Android has used since 4.2 (see OverlayWindows).
    private static final int TYPE_PRESENTATION = 2037;
    private static final int VOLUME_STEP = 10;
    private static final int FULL_VOLUME = 100;
    private static final long VOLUME_AFTER_MS = 4_000;

    private final Context context;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private WindowManager windows;
    private YouTubeView view;
    private int songId = 0;       // the app's song that is on the screen (0 = none)
    private boolean done = false; // that song ended or failed; the app's queue has been told
    private boolean skipped = false;
    private boolean userPaused = false;
    private boolean muted = false;
    private int volume = FULL_VOLUME;

    YouTubeScreen(Context context) {
        this.context = context.getApplicationContext();
    }

    /** True while this song is on the screen (playing, paused, or finished and waiting for the queue to move). */
    synchronized boolean has(int id) {
        return songId == id && id != 0;
    }

    synchronized boolean isDone(int id) {
        return has(id) && done;
    }

    synchronized boolean wasSkipped() {
        return skipped;
    }

    /** Puts the song on the TV. Call from any thread. */
    void start(final int id, final String videoId, final Listener listener) {
        synchronized (this) {
            songId = id;
            done = false;
            skipped = false;
            userPaused = false;
        }
        ui.post(new Runnable() {
            @Override public void run() { open(id, videoId, listener); }
        });
    }

    /** Takes the player off the screen (the song ended, was skipped, or nothing is on). */
    void stop() {
        synchronized (this) {
            if (songId == 0 && view == null) return;
            songId = 0;
            done = false;
        }
        ui.post(new Runnable() {
            @Override public void run() { close(); }
        });
    }

    void setPaused(final boolean paused) {
        ui.post(new Runnable() {
            @Override public void run() { if (view != null) view.setPaused(paused || userPaused); }
        });
    }

    /** The Play button of the app: pause / resume. */
    void togglePause() {
        synchronized (this) { userPaused = !userPaused; }
        setPaused(false);
    }

    void replay() {
        ui.post(new Runnable() {
            @Override public void run() { if (view != null) view.restart(); }
        });
    }

    void toggleMute() {
        synchronized (this) { muted = !muted; }
        applyVolume();
    }

    void louder(boolean up) {
        synchronized (this) { volume = Math.max(0, Math.min(FULL_VOLUME, volume + (up ? VOLUME_STEP : -VOLUME_STEP))); }
        applyVolume();
    }

    private void applyVolume() {
        ui.post(new Runnable() {
            @Override public void run() { if (view != null) view.setVolume(muted ? 0 : volume); }
        });
    }

    private void open(final int id, String videoId, final Listener listener) {
        close();
        Display display = screen();
        if (display == null) {
            finish(id, true, listener);
            return;
        }
        try {
            Context ofScreen = contextFor(display);
            view = new YouTubeView(ofScreen);
            windows = (WindowManager) ofScreen.getSystemService(Context.WINDOW_SERVICE);
            windows.addView(view, paramsFor(display));
        } catch (RuntimeException refused) {
            OverlayLog.add("youtube: the TV window was refused: " + refused.getClass().getSimpleName() + " " + refused.getMessage());
            close();
            finish(id, true, listener);
            return;
        }
        OverlayLog.add("youtube: playing " + videoId + " on screen " + display.getDisplayId());
        view.play(videoId, new YouTubeView.Listener() {
            @Override public void onEnded() { finish(id, false, listener); }

            @Override public void onFailed() {
                OverlayLog.add("youtube: this video could not be shown (not embeddable, or this box's web view is too old)");
                finish(id, true, listener);
            }
        });
        ui.postDelayed(new Runnable() {
            @Override public void run() { if (view != null) view.setVolume(muted ? 0 : volume); } // YouTube's player is not ready the moment the page loads
        }, VOLUME_AFTER_MS);
    }

    private void finish(int id, boolean failed, Listener listener) {
        synchronized (this) {
            if (songId != id) return; // the app moved on already
            done = true;
            skipped = failed;
        }
        if (failed) listener.onFailed(id);
        else listener.onEnded(id);
    }

    private void close() {
        if (view == null) return;
        YouTubeView old = view;
        view = null;
        old.stop();
        try {
            if (windows != null) windows.removeView(old);
        } catch (RuntimeException gone) { /* the screen went away with its window */ }
        windows = null;
    }

    /** The TV screen when there is one (the guests watch it), else the main screen. */
    private Display screen() {
        List<Display> wanted = Screens.wanted(context);
        for (Display display : wanted) if (display.getDisplayId() != Display.DEFAULT_DISPLAY) return display;
        return wanted.isEmpty() ? null : wanted.get(0);
    }

    private Context contextFor(Display display) {
        if (display.getDisplayId() == Display.DEFAULT_DISPLAY) return context;
        Context ofScreen = context.createDisplayContext(display);
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                return ofScreen.createWindowContext(TYPE_PRESENTATION, null);
            } catch (RuntimeException unsupported) {
                OverlayLog.add("youtube: no window context for screen " + display.getDisplayId() + ", using the plain one");
            }
        }
        return ofScreen;
    }

    private WindowManager.LayoutParams paramsFor(Display display) {
        int type = display.getDisplayId() == Display.DEFAULT_DISPLAY
                ? (Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE)
                : TYPE_PRESENTATION;
        int flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        return new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, type, flags, PixelFormat.OPAQUE);
    }
}
