package com.oattrades.messages;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * Push path for alerts (Bammi, 2027-01-01).
 *
 * The server sends DATA-ONLY messages, so Android always calls this and never draws a notification of
 * its own. The alert is built by NotifyService.notifyMessage: same channel (messages_alerts_v4), same
 * plain look, same CALL NUMBER and Mark as read. The 10 second polling chain and the 15 minute backup
 * alarm are untouched and still deliver if push fails, so this is additive only.
 */
public class AlertMessagingService extends com.google.firebase.messaging.FirebaseMessagingService {

    @Override
    public void onNewToken(String token) {
        try {
            Context c = getApplicationContext();
            c.getSharedPreferences(NotifyService.PREFS, Context.MODE_PRIVATE).edit()
             .putString("push_token", token == null ? "" : token).apply();
            NotifyService.sendToken(c, token);
        } catch (Throwable ignored) {}
    }

    @Override
    public void onMessageReceived(com.google.firebase.messaging.RemoteMessage msg) {
        try {
            java.util.Map<String, String> d = msg.getData();
            if (d == null) return;
            long id = 0L;
            try { String raw = d.get("id"); if (raw != null) id = Long.parseLong(raw.trim()); } catch (Exception ignored) {}
            String sender = d.get("sender");
            if (sender == null || sender.trim().isEmpty()) sender = "Messages";
            String body = d.get("body");
            if (body == null || body.trim().isEmpty()) return;

            Context ctx = getApplicationContext();
            SharedPreferences sp = ctx.getSharedPreferences(NotifyService.PREFS, Context.MODE_PRIVATE);
            // Polling and push share one seen set, so the same alert can never show twice.
            if (id > 0 && NotifyService.alreadySeen(sp, id)) return;
            NotifyService.notifyMessage(ctx, sender, body, id > 0 ? id : System.currentTimeMillis());
            if (id > 0) NotifyService.rememberSeen(sp, id);
        } catch (Throwable ignored) {}
    }
}
