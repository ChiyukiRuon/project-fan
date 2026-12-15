package top.chiyukiruon.fan

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.UUID
import org.json.JSONObject

private const val ALERTS = "fan_alerts"
private const val ACTIVITIES = "fan_activities"

internal object FanNotifications {
  fun createChannels(context: Context) {
    if (Build.VERSION.SDK_INT >= 26) {
      context.getSystemService(NotificationManager::class.java)?.createNotificationChannels(listOf(
        NotificationChannel(ALERTS, "饭局邀请和提醒", NotificationManager.IMPORTANCE_HIGH),
        NotificationChannel(ACTIVITIES, "集合动态", NotificationManager.IMPORTANCE_DEFAULT)
      ))
    }
  }
}

class FanMessagingService : FirebaseMessagingService() {
  override fun onRegistered(installationId: String) {
    val prefs = pushPreferences()
    val changed = prefs.getString("fid", null) != installationId
    prefs.edit().putString("fid", installationId).apply()
    if (changed) FanPush.signal("fanPushChanged")
  }

  override fun onUnregistered(installationId: String) {
    val prefs = pushPreferences()
    if (prefs.getString("fid", null) == installationId) prefs.edit().remove("fid").apply()
  }

  @SuppressLint("MissingPermission")
  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    val plan = data["planId"] ?: return
    if (runCatching { UUID.fromString(plan).toString() }.getOrNull() != plan) return
    val manager = NotificationManagerCompat.from(this)
    if (data["event"] == "end") {
      val prefs = pushPreferences()
      val plans = prefs.getStringSet("plans", emptySet()).orEmpty()
      prefs.edit().putStringSet("plans", plans - plan).apply()
      manager.cancel(plan, 2)
      FanPush.signal("fanPushChanged")
      return
    }
    if (!manager.areNotificationsEnabled()) return
    val live = data["event"] == "update"
    if (live && plan !in pushPreferences().getStringSet("plans", emptySet()).orEmpty()) return
    val open = Intent(this, MainActivity::class.java).apply {
      action = Intent.ACTION_VIEW
      this.data = Uri.parse("top.chiyukiruon.fan://plan/$plan")
      putExtra("planId", plan)
      flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val tap = PendingIntent.getActivity(this, 0, open,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val builder = NotificationCompat.Builder(this, if (live) ACTIVITIES else ALERTS)
        .setSmallIcon(R.drawable.ic_fan_notification)
        .setContentIntent(tap).setAutoCancel(!live)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
    if (!live) {
      val notification = message.notification ?: return
      builder.setContentTitle(notification.title).setContentText(notification.body)
          .setPriority(NotificationCompat.PRIORITY_HIGH)
      manager.notify(data["id"] ?: plan, 1, builder.build())
      return
    }
    val state = runCatching { JSONObject(data["state"] ?: return) }.getOrNull() ?: return
    val now = System.currentTimeMillis()
    val meal = state.optLong("mealAt") * 1000
    if (meal <= now) {
      manager.cancel(plan, 2)
      return
    }
    val meeting = state.optLong("meetingAt") * 1000
    val target = if (meeting > now) meeting else meal
    val travel = state.optJSONArray("travelSeconds")
    val durations = (0 until (travel?.length() ?: 0)).map { (travel!!.optInt(it) + 59) / 60 }
    val summary = if (durations.isEmpty()) "点按查看饭局安排" else "预计行程 " + durations.joinToString("、") + " 分钟"
    builder.setContentTitle(if (meeting > now) "距离集合" else "距离用餐")
        .setContentText(summary).setWhen(target).setShowWhen(true)
        .setUsesChronometer(true).setChronometerCountDown(true)
        .setOnlyAlertOnce(true).setOngoing(true).setTimeoutAfter(meal - now)
    if (target - now <= 15 * 60 * 1000 && Build.VERSION.SDK_INT >= 36 &&
        getSystemService(NotificationManager::class.java)?.canPostPromotedNotifications() == true) {
      builder.setRequestPromotedOngoing(true)
    }
    manager.notify(plan, 2, builder.build())
  }
}
