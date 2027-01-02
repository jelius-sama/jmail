/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import ExpoModulesCore
import Foundation
import UIKit
import UserNotifications

internal struct LocalNotificationPayloadRecord: Record {
    @Field var id: String = String()
    @Field var channelId: String = String()
    @Field var title: String = String()
    @Field var subtitle: Optional<String>
    @Field var body: String = String()
    @Field var messageId: String = String()
    @Field var subject: String = String()
    @Field var accountId: String = String()

    init() {}
}

internal struct ChannelOptionsPayloadRecord: Record {
    @Field var channelId: String = String()
    @Field var name: String = String()
    @Field var description: String = String()
    @Field var lightColorHex: Optional<String>

    init() {}
}

internal final class JmailNotificationCenterDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = JmailNotificationCenterDelegate()

    private let lock = NSLock()
    private var lastResponse: Optional<Dictionary<String, String>> = nil
    private var responseListener: Optional<((Dictionary<String, String>) -> Void)> = nil
    private weak var chainedDelegate: Optional<UNUserNotificationCenterDelegate> = nil

    private override init() {
        super.init()
    }

    func install() {
        let center = UNUserNotificationCenter.current()
        let previous = center.delegate
        if previous === self {
            return
        }
        center.delegate = self
        guard let previous, center.delegate === self else {
            return
        }
        chainedDelegate = previous
    }

    func setListener(_ listener: Optional<((Dictionary<String, String>) -> Void)>) {
        lock.lock()
        responseListener = listener
        lock.unlock()
    }

    func getLastResponse() -> Optional<Dictionary<String, String>> {
        lock.lock()
        defer { lock.unlock() }
        return lastResponse
    }

    func clearLastResponse() {
        lock.lock()
        lastResponse = nil
        lock.unlock()
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler:
            @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound, .badge])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let userInfo = response.notification.request.content.userInfo
        if case let messageId as String = userInfo["messageId"], !messageId.isEmpty {
            let subject =
                if case let value as String = userInfo["subject"] {
                    value
                } else {
                    String()
                }
            let payload: Dictionary<String, String> = [
                "messageId": messageId,
                "subject": subject,
            ]

            let listener: Optional<((Dictionary<String, String>) -> Void)>
            lock.lock()
            lastResponse = payload
            listener = responseListener
            lock.unlock()

            if let listener {
                listener(payload)
            }
        }

        typealias Receive = Optional<
            ((UNUserNotificationCenter, UNNotificationResponse, @escaping () -> Void) -> Void)
        >

        if let chainedDelegate {
            let didReceive: Receive = chainedDelegate.userNotificationCenter(
                _:didReceive:withCompletionHandler:
            )
            if let didReceive {
                didReceive(center, response, completionHandler)
            }
        }

        completionHandler()
    }
}

public class JmailNotificationsAppDelegateSubscriber: ExpoAppDelegateSubscriber {
    public func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: Optional<
            Dictionary<UIApplication.LaunchOptionsKey, Any>
        > = nil
    ) -> Bool {
        JmailNotificationCenterDelegate.shared.install()
        return true
    }
}

public final class JmailNotificationsModule: Module {
    public func definition() -> ModuleDefinition {
        Name("JmailNotifications")

        Events("onNotificationResponse")

        OnCreate {
            self.setupDelegate()
        }

        OnDestroy {
            JmailNotificationCenterDelegate.shared.setListener(nil)
        }

        Function("ensureChannel") { (_: ChannelOptionsPayloadRecord) -> Void in
            // Notification channels are Android-only.
        }

        AsyncFunction("getPermissionsAsync") { (promise: Promise) in
            self.handleGetPermissions(promise)
        }

        AsyncFunction("requestPermissionsAsync") { (promise: Promise) in
            self.handleRequestPermissions(promise)
        }

        AsyncFunction("showLocalNotificationAsync") {
            (payload: LocalNotificationPayloadRecord, promise: Promise) in
            self.handleShowLocalNotification(payload, promise: promise)
        }

        Function("getLastNotificationResponse") { () -> Optional<Dictionary<String, String>> in
            JmailNotificationCenterDelegate.shared.getLastResponse()
        }

        Function("clearLastNotificationResponse") { () -> Void in
            JmailNotificationCenterDelegate.shared.clearLastResponse()
        }

        Function("dismissNotifications") { (ids: Array<String>) -> Void in
            if !ids.isEmpty {
                UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ids)
            }
        }
    }

    private func setupDelegate() {
        JmailNotificationCenterDelegate.shared.install()
        JmailNotificationCenterDelegate.shared.setListener { [weak self = self] payload in
            let eventBody: Dictionary<String, Optional<Any>> = payload.mapValues { value in
                value as Optional<Any>
            }
            if let self {
                self.sendEvent("onNotificationResponse", eventBody)
            }
        }
    }

    private func handleGetPermissions(_ promise: Promise) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let granted =
                settings.authorizationStatus == .authorized
                || settings.authorizationStatus == .provisional
                || settings.authorizationStatus == .ephemeral
            let canAskAgain = settings.authorizationStatus == .notDetermined
            promise.resolve([
                "granted": granted,
                "canAskAgain": canAskAgain,
            ])
        }
    }

    private func handleRequestPermissions(_ promise: Promise) {
        UNUserNotificationCenter.current().requestAuthorization(
            options: [.alert, .sound, .badge]
        ) { granted, error in
            if let error {
                promise.reject("E_NOTIFICATIONS_PERMISSION", error.localizedDescription)
                return
            }
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                let isGranted =
                    granted || settings.authorizationStatus == .authorized
                    || settings.authorizationStatus == .provisional
                    || settings.authorizationStatus == .ephemeral
                let canAskAgain = settings.authorizationStatus == .notDetermined
                promise.resolve([
                    "granted": isGranted,
                    "canAskAgain": canAskAgain,
                ])
            }
        }
    }

    private func handleShowLocalNotification(
        _ payload: LocalNotificationPayloadRecord,
        promise: Promise
    ) {
        let content = UNMutableNotificationContent()
        content.title = payload.title
        if let subtitle = payload.subtitle, !subtitle.isEmpty {
            content.subtitle = subtitle
        }
        content.body = payload.body
        content.sound = .default
        content.userInfo = [
            "messageId": payload.messageId,
            "subject": payload.subject,
            "accountId": payload.accountId,
        ]

        let request = UNNotificationRequest(
            identifier: payload.id,
            content: content,
            trigger: nil
        )

        UNUserNotificationCenter.current().add(request) { error in
            if let error {
                promise.reject("E_NOTIFICATIONS_SHOW", error.localizedDescription)
                return
            }
            promise.resolve(nil)
        }
    }
}
