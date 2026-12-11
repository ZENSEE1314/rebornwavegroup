package group.rebornwave.tvoverlay;

import android.content.Context;

import java.util.List;

/**
 * Joins the app's song queue to the box's own player, from inside this app (so it can be seen working, unlike the old connector page): the song that is
 * on now in the app is ordered on the box (Add1 with its number) when the box is idle, the box finishing it moves the app's queue on, and a song the app
 * skipped is cut on the box. Staff and singer buttons of the app (pause, mute, volume, replay ...) are pressed on the box. One round every poll.
 */
final class BoxBridge {
    private static final long NOT_STARTED_MS = 90_000; // the box took the order but never showed the song (a cloud song is downloaded first): give up on it
    private static final long QUEUE_WAITING_MAX_MS = 30_000; // nobody is singing in the app, singers wait, and the box still holds a song the app did not order: it is cut after this long
    private static final long OTHER_SONG_MAX_MS = 10_000; // the box holds a song that is not ours while ours is on now: after this long it is cut, the box's play list often keeps a finished song
    private static final long AFTER_ORDER_WAIT_MS = 1_500;
    private static final String ORIGINAL = "original";
    private static final String YOUTUBE_PREFIX = "yt:";
    private static final int FIND_PAGES = 3;

    private final Context context;
    private final QueueClient client;
    private final SongFiles files;
    private final YouTubeScreen youtube; // the box's own program cannot play YouTube, so a YouTube song is played by this app over its picture
    private long busyWithOtherSince = 0; // since when the box has held a song that is not ours, while ours waits (0 = not waiting)
    private int orderedId = 0;       // the app's song that was ordered on the box and is not finished yet
    private long orderedAt = 0;
    private boolean seenBusy = false; // the box showed the ordered song as playing at least once
    private boolean boxVocalOriginal = false; // the box cannot tell us whether the singer's own voice is on: we remember what we last set
    private int voiceChosenAtBoxFor = 0;
    private volatile String problem = "";
    private volatile String lastEvent = "";
    private volatile String lastList = ""; // the titles the box's play list holds now
    private volatile int lastCount = -1; // songs the box's own play list held at the last look (-1 = not looked yet)

    BoxBridge(Context context, QueueClient client, SongFiles files) {
        this.context = context.getApplicationContext();
        this.client = client;
        this.files = files;
        this.youtube = new YouTubeScreen(context);
    }

    /** What is wrong, in words, for the red line ("" when all is well). */
    String problem() {
        return problem;
    }

    /** One line for the touch screen: what was last done and how many songs the box holds, so a photo of the screen says why nothing plays. */
    String screenLine() {
        String event = lastEvent.isEmpty() ? "" : lastEvent + " · ";
        return "v" + BuildConfig.VERSION_NAME + " Box: " + event + "playlist " + (lastCount < 0 ? "?" : String.valueOf(lastCount)) + (lastList.isEmpty() ? "" : " [" + lastList + "]");
    }

    /** The last thing done on the box, for the test button. */
    String lastEvent() {
        return lastEvent;
    }

    /** One round: look at the box and at the app's queue, and move whichever is behind. */
    void tick(QueueClient.Board board) throws Exception {
        String box = BoxServlets.find(context);
        if (box.isEmpty()) {
            problem = Words.t("Cannot find the box's own song system on this network. Is its program running?",
                    "在网络上找不到点歌机自带的点歌系统。它的程序在运行吗？",
                    "Sistem lagu bawaan mesin tidak ditemukan di jaringan. Apakah programnya berjalan?");
            return;
        }
        problem = "";
        int count = BoxServlets.playlistCount(box);
        lastCount = count;
        if (count == 0) BoxServlets.forgetPlaylistNames();
        lastList = count > 0 ? BoxServlets.playlistNames(box) : "";
        QueueClient.Song now = board.now;
        if (now == null || !isYoutube(now)) youtube.stop(); // no YouTube song on any more: the player leaves the TV

        if (now == null) {
            if (orderedId != 0) { // the app has no song on now any more (cancelled): stop what the box plays
                cutOnBox(box);
                return;
            }
            if (board.queue.isEmpty() || board.paused) {
                busyWithOtherSince = 0;
            } else if (count == 0) { // nobody is singing: the next singer starts
                busyWithOtherSince = 0;
                client.next(0, false);
            } else {
                waitForOtherSong(box, QUEUE_WAITING_MAX_MS, null); // singers wait but the box holds a song (a stuck cloud download): without this the queue never starts
            }
            return;
        }
        if (orderedId != 0 && orderedId != now.id) { // the app moved on (skipped): cut the old song on the box
            cutOnBox(box);
            return;
        }
        if (isYoutube(now)) {
            youtubeRound(box, now, count, board);
            return;
        }
        if (orderedId == 0) {
            if (shouldPutBack(now, board)) { // a song that must be downloaded waits its turn; one that can play starts first
                client.defer(now.id);
                busyWithOtherSince = 0;
                lastEvent = "put back (cloud song, not on this box): " + now.title;
                OverlayLog.add("box: " + lastEvent);
                return;
            }
            if (count > 0) {
                waitForOtherSong(box, OTHER_SONG_MAX_MS, now);
                return;
            }
            busyWithOtherSince = 0;
            order(box, now);
            return;
        }
        if (count > 0) {
            seenBusy = true;
            followVoice(box, now);
        } else if (seenBusy) {
            lastEvent = "finished: " + now.title;
            orderedId = 0;
            client.next(now.id, false); // the box finished it: the next singer
        } else if (System.currentTimeMillis() - orderedAt > NOT_STARTED_MS) {
            lastEvent = "never started: " + now.title;
            orderedId = 0;
            client.next(now.id, true);
        } else {
            String reason = CloudMarks.has(now.karaokeCode) ? "⬇ downloading on the box (cloud song, not downloaded yet) " : "waiting for the box to start ";
            lastEvent = reason + (System.currentTimeMillis() - orderedAt) / 1000 + " s: " + now.title;
        }
    }

    private static boolean isYoutube(QueueClient.Song song) {
        return song.karaokeCode.startsWith(YOUTUBE_PREFIX) && YouTubeView.isVideoId(song.karaokeCode.substring(YOUTUBE_PREFIX.length()));
    }

    /**
     * The song on now is a YouTube one: the box's own program has no such song, so it is not ordered there. When the box is idle this app plays the video
     * over the box's picture; when it ends (or cannot be shown) the app's queue is told, every round until the queue moves on.
     */
    private void youtubeRound(String box, QueueClient.Song now, int count, QueueClient.Board board) throws Exception {
        if (youtube.isDone(now.id)) {
            lastEvent = "YouTube " + (youtube.wasSkipped() ? "skipped" : "finished") + ": " + now.title;
            client.next(now.id, youtube.wasSkipped());
            return;
        }
        if (youtube.has(now.id)) {
            youtube.setPaused(board.paused);
            lastEvent = "YouTube playing: " + now.title;
            return;
        }
        if (count > 0) { // the box still plays a song of its own: wait for it, and cut it if it stays
            waitForOtherSong(box, OTHER_SONG_MAX_MS, null);
            return;
        }
        busyWithOtherSince = 0;
        lastEvent = "YouTube: " + now.title;
        OverlayLog.add("box: " + lastEvent + " (" + now.karaokeCode + ")");
        youtube.start(now.id, now.karaokeCode.substring(YOUTUBE_PREFIX.length()), new YouTubeScreen.Listener() {
            @Override public void onEnded(int songId) { OverlayLog.add("youtube: finished"); }

            @Override public void onFailed(int songId) { OverlayLog.add("youtube: skipped, it could not be played"); }
        });
    }

    /** The staff and singer buttons of the app, for a YouTube song: pause, mute, volume and replay act on the player; the rest go to the box as usual. */
    private boolean pressOnYoutube(String command) {
        if ("Play".equals(command)) youtube.togglePause();
        else if ("Reset".equals(command)) youtube.replay();
        else if ("Mute".equals(command)) youtube.toggleMute();
        else if ("Music_up".equals(command)) youtube.louder(true);
        else if ("Music_down".equals(command)) youtube.louder(false);
        else return false;
        return true;
    }

    /** The song on now has no video on this box while another waiting song has: the cloud song goes to the back of the queue. */
    private boolean shouldPutBack(QueueClient.Song now, QueueClient.Board board) {
        if (!files.videosKnown() || now.karaokeCode.isEmpty() || files.hasVideo(now.karaokeCode)) return false;
        for (QueueClient.Song waiting : board.queue) {
            if (!waiting.karaokeCode.isEmpty() && files.hasVideo(waiting.karaokeCode)) return true;
        }
        return false;
    }

    /**
     * The box's play list holds a song this app did not order (one ordered on the box itself, or one left stuck). Wait for it; if it is still there after
     * maxMs the app's song would never start, so it is taken over: with a song of ours on now, ours is ordered anyway and everything ahead of it is removed;
     * with none, the held song is cut.
     */
    private void waitForOtherSong(String box, long maxMs, QueueClient.Song ours) throws Exception {
        long nowMs = System.currentTimeMillis();
        if (busyWithOtherSince == 0) busyWithOtherSince = nowMs;
        long waited = nowMs - busyWithOtherSince;
        if (waited > maxMs) {
            busyWithOtherSince = 0;
            if (ours != null) takeOver(box, ours);
            else cutHeldSongs(box);
        } else {
            lastEvent = "box busy with another song, waiting " + waited / 1000 + " s";
        }
    }

    /**
     * Orders our song although the box still holds another one. Only then does the box tell its whole play list with each song's own number, so the songs
     * ahead of ours (added last, so it is the last of the list) can be removed by number; Skip alone leaves them in the box's list.
     */
    private void takeOver(String box, QueueClient.Song ours) throws Exception {
        order(box, ours);
        if (orderedId != ours.id) return; // the box does not have the song: order() already moved the queue on
        List<String[]> entries = BoxServlets.heldEntries();
        StringBuilder removed = new StringBuilder();
        for (int i = 0; i < entries.size() - 1; i++) {
            String[] held = entries.get(i);
            removed.append(' ').append(held[0]).append('/').append(held[1]).append(BoxServlets.command(box, "Del1", held[1]).isEmpty() ? "=no answer" : "=sent");
        }
        if (entries.isEmpty()) BoxServlets.command(box, "Skip"); // the list could not be read: cut what is playing, ours is next
        OverlayLog.add("box: took over for " + ours.title + ", removed ahead of it:" + (removed.length() > 0 ? removed : entries.isEmpty() ? " (list unreadable, pressed Skip)" : " nothing"));
        lastEvent = "took over the box for: " + ours.title;
    }

    /** No song of ours is on, but singers wait and the box holds a song: cut it (Skip) and remove what it still lists. */
    private void cutHeldSongs(String box) throws Exception {
        String skipAnswer = BoxServlets.command(box, "Skip");
        StringBuilder removed = new StringBuilder();
        for (String[] held : BoxServlets.heldEntries()) {
            removed.append(' ').append(held[0]).append('/').append(held[1]).append(BoxServlets.command(box, "Del1", held[1]).isEmpty() ? "=no answer" : "=sent");
        }
        OverlayLog.add("box: cut [" + lastList + "] Skip answered " + (skipAnswer.length() > 80 ? skipAnswer.substring(0, 80) : skipAnswer) + ", Del1" + (removed.length() == 0 ? " none (list not known)" : removed));
        BoxServlets.forgetPlaylistNames();
        lastEvent = "cut a song that held the box";
    }

    private void order(String box, QueueClient.Song now) throws Exception {
        String code = now.karaokeCode.isEmpty() ? findCodeOnBox(box, now) : now.karaokeCode;
        if (code.isEmpty()) { // the box does not have this song: it cannot be played there
            lastEvent = "not on the box: " + now.title;
            client.next(now.id, true);
            return;
        }
        boolean wantOriginal = ORIGINAL.equals(now.vocal);
        if (voiceChosenAtBoxFor != now.id && wantOriginal != boxVocalOriginal) {
            BoxServlets.command(box, "MuOr");
            boxVocalOriginal = wantOriginal;
        }
        String answer = BoxServlets.command(box, "Add1", code);
        OverlayLog.add("box: Add1 " + code + " answered: " + (answer.length() > 160 ? answer.substring(0, 160) : answer));
        orderedId = now.id;
        orderedAt = System.currentTimeMillis();
        seenBusy = false;
        // The box only tells its play list's titles right after the list changed, so read it now: the status line and the log then show what the box holds.
        Thread.sleep(AFTER_ORDER_WAIT_MS);
        lastList = BoxServlets.playlistNames(box);
        OverlayLog.add("box: play list after ordering " + code + ": " + lastList + " (" + BoxServlets.heldEntries().size() + " songs listed)");
        // A song with no video file on this box is a cloud song: the box has to download it first, which is why it can sit in its play list without playing.
        String where = files.hasVideo(code) ? "video IS on this box" : "NO video on this box (cloud song)";
        lastEvent = "ordered " + code + " [" + where + "]: " + now.title;
        OverlayLog.add("box: " + lastEvent);
    }

    /** A song that came with no box number (a library song): look for the same title on the box, first on the whole title, a few pages deep. */
    private String findCodeOnBox(String box, QueueClient.Song now) throws Exception {
        String wanted = squash(now.title);
        for (int page = 1; page <= FIND_PAGES; page++) {
            BoxServlets.Page found = BoxServlets.search(box, now.title, "", page, false);
            for (SongPick song : found.songs) if (squash(song.title).equals(wanted)) return song.code;
            if (found.isLast()) break;
        }
        return "";
    }

    private static String squash(String text) {
        return text.toLowerCase(java.util.Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }

    private void cutOnBox(String box) throws Exception {
        BoxServlets.command(box, "Skip");
        lastEvent = "skipped on the box";
        orderedId = 0;
    }

    /** The singer or staff switched the singer's voice in the app while the song plays: press the box's toggle once. */
    private void followVoice(String box, QueueClient.Song now) throws Exception {
        boolean wantOriginal = ORIGINAL.equals(now.vocal);
        if (voiceChosenAtBoxFor == now.id || wantOriginal == boxVocalOriginal) return;
        BoxServlets.command(box, "MuOr");
        boxVocalOriginal = wantOriginal;
    }

    /** The Analog button of the touch screen: the box's own voice toggle, remembered so the app's choice does not undo it for this song. */
    void toggleVoice(int nowId) throws Exception {
        String box = BoxServlets.find(context);
        if (box.isEmpty()) return;
        BoxServlets.command(box, "MuOr");
        boxVocalOriginal = !boxVocalOriginal;
        voiceChosenAtBoxFor = nowId;
    }

    /** What staff and singers pressed in the app since the last round ("Play", "Mute", "Music_up", "Reset", "Del1:12" ...): pressed on the box. */
    void pressButtons(List<String> commands, QueueClient.Board board) throws Exception {
        if (commands.isEmpty()) return;
        String box = BoxServlets.find(context);
        if (box.isEmpty()) return;
        for (String command : commands) {
            if (board.now != null && youtube.has(board.now.id) && pressOnYoutube(command)) continue;
            if ("Skip".equals(command)) {
                if (board.now != null) client.next(board.now.id, true); // the queue moves on; the next round cuts the song on the box
                else BoxServlets.command(box, "Skip");
            } else if ("MuOr".equals(command)) {
                if (board.now == null) BoxServlets.command(box, "MuOr"); // with a song on, the app's own voice setting follows it
            } else if (command.indexOf(':') > 0) {
                String[] parts = command.split(":", 2); // "Del1:12" = remove the box's song number 12
                BoxServlets.command(box, parts[0], parts[1]);
            } else {
                BoxServlets.command(box, command);
            }
        }
    }
}
