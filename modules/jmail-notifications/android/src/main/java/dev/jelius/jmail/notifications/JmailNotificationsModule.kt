/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

package dev.jelius.jmail.notifications

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.interfaces.permissions.PermissionsResponse
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

// FIXME: Use `private typealias Nullable<T> = T?` instead of `T?` throughout this
// file once the Kotlin 2.2.10 K2/FIR compiler bug is fixed. In parseColorOrDefault(),
// computing the common supertype of a smart-cast `Nullable<String>` and `String`
// crashes ConeTypeIntersector.intersectTypes() with
// `IllegalStateException: Expected some types`.
private const val EXTRA_MESSAGE_ID = "jmail_message_id"
private const val EXTRA_SUBJECT = "jmail_subject"
private const val EXTRA_ACCOUNT_ID = "jmail_account_id"
private const val DEFAULT_ACCENT_COLOR = "#cba6f7"
private val NOTIFICATION_PERMISSIONS: Array<String> =
    arrayOf(Manifest.permission.POST_NOTIFICATIONS)

class ChannelOptionsRecord : Record {
  @Field var channelId: String = String()

  @Field var name: String = String()

  @Field var description: String = String()

  @Field var lightColorHex: String? = null
}

class LocalNotificationRecord : Record {
  @Field var id: String = String()

  @Field var channelId: String = String()

  @Field var title: String = String()

  @Field var subtitle: String? = null

  @Field var body: String = String()

  @Field var messageId: String = String()

  @Field var subject: String = String()

  @Field var accountId: String = String()
}

class JmailNotificationsModule : Module() {
  private val context: Context
    get() {
      val reactContext = appContext.reactContext
      if (reactContext != null) {
        return reactContext
      }
      throw Exceptions.ReactContextLost()
    }

  @Volatile private var lastResponse: Map<String, String>? = null

  override fun definition() = ModuleDefinition {
    Name("JmailNotifications")

    Events("onNotificationResponse")

    OnCreate {
      val activity = appContext.currentActivity
      if (activity != null) {
        captureResponseFromIntent(activity.intent)
      }
    }

    OnActivityEntersForeground {
      if (lastResponse == null) {
        val activity = appContext.currentActivity
        if (activity != null) {
          captureResponseFromIntent(activity.intent)
        }
      }
    }

    OnNewIntent { intent ->
      val extracted = extractResponse(intent)
      if (extracted != null) {
        lastResponse = extracted
        sendEvent("onNotificationResponse", extracted)
      }
    }

    Function("ensureChannel") { options: ChannelOptionsRecord ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val service = context.getSystemService(Context.NOTIFICATION_SERVICE)
        val manager =
            if (service is NotificationManager) {
              service
            } else {
              return@Function
            }

        val channel =
            NotificationChannel(
                    options.channelId,
                    options.name,
                    NotificationManager.IMPORTANCE_HIGH,
                )
                .apply {
                  description = options.description
                  enableVibration(true)
                  vibrationPattern = longArrayOf(0, 200, 100, 200)
                  enableLights(true)
                  lightColor = parseColorOrDefault(options.lightColorHex)
                }
        manager.createNotificationChannel(channel)
      }
    }

    AsyncFunction("getPermissionsAsync") { promise: Promise ->
      if (needsRuntimePermission()) {
        resolveRuntimePermissions(promise)
      } else {
        resolveLegacyPermissions(promise)
      }
    }

    AsyncFunction("requestPermissionsAsync") { promise: Promise ->
      if (needsRuntimePermission()) {
        val permissionsManager = appContext.permissions
        if (permissionsManager == null) {
          promise.reject(
              "E_NO_PERMISSIONS",
              "Permissions module is unavailable.",
              null,
          )
          return@AsyncFunction
        }
        permissionsManager.askForPermissions(
            {
              resolveRuntimePermissions(promise)
            },
            *NOTIFICATION_PERMISSIONS,
        )
      } else {
        resolveLegacyPermissions(promise)
      }
    }

    AsyncFunction("showLocalNotificationAsync") { payload: LocalNotificationRecord ->
      showNotification(payload)
    }

    Function("getLastNotificationResponse") {
      if (lastResponse == null) {
        val activity = appContext.currentActivity
        if (activity != null) {
          captureResponseFromIntent(activity.intent)
        }
      }
      lastResponse
    }

    Function("clearLastNotificationResponse") {
      lastResponse = null
      val activity = appContext.currentActivity
      if (activity != null) {
        clearIntentExtras(activity.intent)
      }
    }

    Function("dismissNotifications") { ids: List<String> ->
      val managerCompat = NotificationManagerCompat.from(context)
      for (id in ids) {
        val notificationId = id.hashCode() and 0x7fffffff
        managerCompat.cancel(notificationId)
      }
    }
  }

  private fun needsRuntimePermission(): Boolean {
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        context.applicationContext.applicationInfo.targetSdkVersion >= Build.VERSION_CODES.TIRAMISU
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun resolveRuntimePermissions(promise: Promise) {
    val permissionsManager = appContext.permissions
    if (permissionsManager == null) {
      resolveLegacyPermissions(promise)
      return
    }
    permissionsManager.getPermissions(
        { permissionsMap: Map<String, PermissionsResponse> ->
          val managerCompat = NotificationManagerCompat.from(context)
          val areEnabled = managerCompat.areNotificationsEnabled()
          val areAllGranted = permissionsMap.all { (_, response) ->
            response.status == PermissionsStatus.GRANTED
          }
          val canAskAgain = permissionsMap.all { (_, response) -> response.canAskAgain }
          promise.resolve(
              mapOf(
                  "granted" to (areAllGranted && areEnabled),
                  "canAskAgain" to canAskAgain,
              ),
          )
        },
        *NOTIFICATION_PERMISSIONS,
    )
  }

  private fun resolveLegacyPermissions(promise: Promise) {
    val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
    promise.resolve(
        mapOf(
            "granted" to enabled,
            "canAskAgain" to enabled,
        ),
    )
  }

  @SuppressLint("MissingPermission")
  private fun showNotification(payload: LocalNotificationRecord) {
    val managerCompat = NotificationManagerCompat.from(context)
    if (!managerCompat.areNotificationsEnabled()) {
      return
    }

    val notificationId = payload.id.hashCode() and 0x7fffffff
    val baseIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val launchIntent =
        if (baseIntent != null) {
          baseIntent.apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_MESSAGE_ID, payload.messageId)
            putExtra(EXTRA_SUBJECT, payload.subject)
            putExtra(EXTRA_ACCOUNT_ID, payload.accountId)
          }
        } else {
          null
        }

    val contentIntent =
        if (launchIntent != null) {
          PendingIntent.getActivity(
              context,
              notificationId,
              launchIntent,
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
          )
        } else {
          null
        }

    val smallIcon = resolveSmallIconResId()
    val builder =
        NotificationCompat.Builder(context, payload.channelId)
            .setSmallIcon(smallIcon)
            .setColor(parseColorOrDefault(DEFAULT_ACCENT_COLOR))
            .setContentTitle(payload.title)
            .setContentText(payload.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(payload.body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_EMAIL)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)

    val subtitle = payload.subtitle
    if (subtitle != null && subtitle.isNotBlank()) {
      builder.setSubText(subtitle)
    }

    if (contentIntent != null) {
      builder.setContentIntent(contentIntent)
    }

    managerCompat.notify(notificationId, builder.build())
  }

  private fun resolveSmallIconResId(): Int {
    val customIcon =
        context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    if (customIcon != 0) {
      return customIcon
    }
    return context.applicationInfo.icon
  }

  // FIXME: Triggers Kotlin 2.2.10 K2/FIR ICE when `rawHex` uses `typealias Nullable<T> = T?`.
  private fun parseColorOrDefault(rawHex: String?): Int {
    val candidate =
        if (rawHex != null && rawHex.isNotBlank()) {
          rawHex
        } else {
          DEFAULT_ACCENT_COLOR
        }
    return try {
      Color.parseColor(candidate)
    } catch (_: IllegalArgumentException) {
      Color.parseColor(DEFAULT_ACCENT_COLOR)
    }
  }

  private fun extractResponse(intent: Intent?): Map<String, String>? {
    if (intent == null) {
      return null
    }
    val messageId = intent.getStringExtra(EXTRA_MESSAGE_ID)
    if (messageId == null || messageId.isEmpty()) {
      return null
    }
    val rawSubject = intent.getStringExtra(EXTRA_SUBJECT)
    val subject =
        if (rawSubject != null) {
          rawSubject
        } else {
          String()
        }
    return mapOf(
        "messageId" to messageId,
        "subject" to subject,
    )
  }

  private fun captureResponseFromIntent(intent: Intent?) {
    val extracted = extractResponse(intent)
    if (extracted != null) {
      lastResponse = extracted
    }
  }

  private fun clearIntentExtras(intent: Intent?) {
    if (intent == null) {
      return
    }
    intent.removeExtra(EXTRA_MESSAGE_ID)
    intent.removeExtra(EXTRA_SUBJECT)
    intent.removeExtra(EXTRA_ACCOUNT_ID)
  }
}
