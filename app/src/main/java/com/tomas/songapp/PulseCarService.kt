package com.tomas.songapp

import android.os.Bundle
import android.support.v4.media.MediaBrowserCompat.MediaItem
import android.support.v4.media.MediaDescriptionCompat
import android.support.v4.media.session.MediaSessionCompat
import androidx.media.MediaBrowserServiceCompat
import java.io.File
import org.json.JSONArray

// Reuse the running player. Do not start a second audio session for the car.
class PulseCarService : MediaBrowserServiceCompat() {
    companion object { @Volatile var activeToken: MediaSessionCompat.Token? = null }
    override fun onGetRoot(clientPackageName: String, clientUid: Int, rootHints: Bundle?): BrowserRoot? {
        if (clientPackageName !in listOf("com.google.android.projection.gearhead", packageName)) return null
        if (packageManager.getPackagesForUid(clientUid)?.contains(clientPackageName) != true) return null
        val token = activeToken ?: return null
        if (sessionToken == null) setSessionToken(token)
        return BrowserRoot("pulse", null)
    }

    override fun onLoadChildren(parentId: String, result: Result<MutableList<MediaItem>>) {
        val items = mutableListOf<MediaItem>()
        if (parentId == "pulse") runCatching {
            val songs = JSONArray(File(filesDir, "data/songs.json").readText())
            for (i in 0 until songs.length()) {
                val song = songs.getJSONObject(i)
                if (song.isNull("audioFile") || song.optString("audioFile").isBlank()) continue
                val desc = MediaDescriptionCompat.Builder().setMediaId(song.getString("id"))
                    .setTitle(song.optString("title")).setSubtitle(song.optString("artist")).build()
                items.add(MediaItem(desc, MediaItem.FLAG_PLAYABLE))
                if (items.size == 100) break
            }
        }
        result.sendResult(items)
    }
}