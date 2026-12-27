package com.tomas.songapp

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class PulseWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val views = RemoteViews(context.packageName, R.layout.pulse_widget)
        listOf(R.id.previous to "prev", R.id.toggle to "toggle", R.id.next to "next").forEachIndexed { index, (id, command) ->
            val intent = Intent(context, PulseWidget::class.java).setAction(context.packageName + "." + command)
            views.setOnClickPendingIntent(id, PendingIntent.getBroadcast(context, index, intent,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        }
        manager.updateAppWidget(ids, views)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        val command = intent.action?.substringAfterLast('.') ?: return
        if (command !in setOf("prev","toggle","next")) return
        val listener = MusicForegroundService.onMediaAction
        if (listener != null) listener(command)
        else context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}