import ActivityKit
import React
import UIKit
import UserNotifications

private typealias Meal = Activity<MealAttributes>
private extension Data {
  var hex: String { map { String(format: "%02x", $0) }.joined() }
}

@objc(FanPush)
final class FanPush: RCTEventEmitter {
  override static func requiresMainQueueSetup() -> Bool { true }
  override func supportedEvents() -> [String]! { ["fanPushOpen", "fanPushChanged"] }

  override func startObserving() {
    Task { @MainActor in PushCenter.shared.events = self }
  }

  override func stopObserving() {
    Task { @MainActor in
      if PushCenter.shared.events === self { PushCenter.shared.events = nil }
    }
  }

  @objc func registration(_ request: Bool, api: String, resolve: @escaping RCTPromiseResolveBlock,
                          reject: @escaping RCTPromiseRejectBlock) {
    Task { @MainActor in
      await PushCenter.shared.register(request, api: api, resolve: resolve, reject: reject)
    }
  }

  @objc func takePlan(_ resolve: @escaping RCTPromiseResolveBlock, reject: RCTPromiseRejectBlock) {
    Task { @MainActor in
      resolve(PushCenter.shared.pendingPlan)
      PushCenter.shared.pendingPlan = nil
    }
  }

  @objc func stop(_ planId: String, resolve: @escaping RCTPromiseResolveBlock,
                  reject: RCTPromiseRejectBlock) {
    Task { @MainActor in
      if planId.isEmpty {
        PushCenter.shared.reset()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
      }
      for meal in Meal.activities where planId.isEmpty || meal.attributes.planId == planId {
        await meal.end(nil, dismissalPolicy: .immediate)
      }
      resolve(nil)
    }
  }
}

@MainActor
final class PushCenter {
  static let shared = PushCenter()
  weak var events: FanPush?
  var pendingPlan: String?
  private let defaults = UserDefaults.standard
  private var deviceToken: String?
  private var startToken: String?
  private var requests: [(RCTPromiseResolveBlock, RCTPromiseRejectBlock)] = []
  private var watching = Set<String>()

  func open(_ plan: String?) {
    guard let plan, UUID(uuidString: plan) != nil else { return }
    pendingPlan = plan
    events?.sendEvent(withName: "fanPushOpen", body: nil)
  }

  func reset() {
    defaults.removeObject(forKey: "push.api")
    deviceToken = nil
    UIApplication.shared.unregisterForRemoteNotifications()
    failed()
  }

  func register(_ request: Bool, api: String, resolve: @escaping RCTPromiseResolveBlock,
                reject: @escaping RCTPromiseRejectBlock) async {
    let center = UNUserNotificationCenter.current()
    if request {
      _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
    }
    let status = await center.notificationSettings().authorizationStatus
    guard status == .authorized || status == .provisional || status == .ephemeral else {
      reject("permission_denied", "请允许饭计划发送通知", nil)
      return
    }
    guard let url = URL(string: api), url.scheme == "https", url.host != nil else {
      reject("invalid_api", "推送需要 HTTPS 服务", nil)
      return
    }
    defaults.set(api, forKey: "push.api")
    requests.append((resolve, reject))
    if requests.count > 1 { return }
    UIApplication.shared.registerForRemoteNotifications()
    if let deviceToken { registered(deviceToken) }
    else {
      DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.failed() }
    }
  }

  // A locally signed Release build may still use the APNs development environment.
  private var provider: String {
    if let file = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
       let bytes = try? Data(contentsOf: file),
       let start = bytes.range(of: Data("<plist".utf8)),
       let end = bytes.range(of: Data("</plist>".utf8), in: start.lowerBound..<bytes.endIndex),
       let profile = try? PropertyListSerialization.propertyList(
         from: bytes[start.lowerBound..<end.upperBound], format: nil
       ) as? [String: Any],
       let entitlements = profile["Entitlements"] as? [String: Any],
       let environment = entitlements["aps-environment"] as? String {
      return environment == "development" ? "apns-sandbox" : "apns"
    }
    #if targetEnvironment(simulator) || DEBUG
    return "apns-sandbox"
    #else
    return "apns"
    #endif
  }

  func registered(_ value: String) {
    let changed = deviceToken != value
    deviceToken = value
    let installation = defaults.string(forKey: "push.installation") ?? UUID().uuidString
    defaults.set(installation, forKey: "push.installation")
    var data = ["installationId": installation, "provider": provider, "endpoint": value]
    if ActivityAuthorizationInfo().areActivitiesEnabled {
      data["startToken"] = startToken ?? Meal.pushToStartToken?.hex
    }
    if changed && requests.isEmpty { events?.sendEvent(withName: "fanPushChanged", body: nil) }
    for (resolve, _) in requests { resolve(data) }
    requests.removeAll()
  }

  func failed() {
    for (_, reject) in requests { reject("registration_failed", "未取得 APNs 推送令牌", nil) }
    requests.removeAll()
  }

  func observe() {
    for meal in Meal.activities { watch(meal) }
    Task {
      for await meal in Meal.activityUpdates { watch(meal) }
    }
    Task {
      for await token in Meal.pushToStartTokenUpdates {
        if startToken == token.hex { continue }
        startToken = token.hex
        events?.sendEvent(withName: "fanPushChanged", body: nil)
      }
    }
  }

  private func watch(_ meal: Meal) {
    guard watching.insert(meal.id).inserted else { return }
    let tokens = Task {
      var last: String?
      if let current = meal.pushToken, await upload(meal, token: current.hex) { last = current.hex }
      for await token in meal.pushTokenUpdates {
        if Task.isCancelled { return }
        if token.hex != last, await upload(meal, token: token.hex) { last = token.hex }
      }
    }
    Task {
      defer { tokens.cancel(); watching.remove(meal.id) }
      for await state in meal.activityStateUpdates {
        if state == .dismissed || state == .ended {
          _ = await upload(meal, token: nil)
          events?.sendEvent(withName: "fanPushChanged", body: nil)
          return
        }
      }
    }
  }

  // A remote start can wake the process before React or the unlocked session is available.
  private func upload(_ meal: Meal, token: String?) async -> Bool {
    let attributes = meal.attributes
    guard let base = defaults.string(forKey: "push.api"),
          UUID(uuidString: attributes.subscriptionId) != nil,
          let url = URL(string: base + "/v1/push/activities/" + attributes.subscriptionId + "/token")
    else { return false }
    var request = URLRequest(url: url, timeoutInterval: 8)
    request.httpMethod = "PUT"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("Bearer " + attributes.proof, forHTTPHeaderField: "Authorization")
    request.httpBody = try? JSONEncoder().encode(["token": token])
    for delay in [0, 1, 4] {
      if delay > 0 { try? await Task.sleep(for: .seconds(delay)) }
      guard !Task.isCancelled else { return false }
      if let (_, response) = try? await URLSession.shared.data(for: request),
         let http = response as? HTTPURLResponse {
        if http.statusCode == 204 { return true }
        if [401, 404, 409].contains(http.statusCode) {
          if token != nil { await meal.end(nil, dismissalPolicy: .immediate) }
          return false
        }
      }
    }
    return false
  }

  func retryActivities() {
    for meal in Meal.activities {
      if let token = meal.pushToken { Task { _ = await upload(meal, token: token.hex) } }
    }
  }
}

extension AppDelegate: UNUserNotificationCenterDelegate {
  func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    PushCenter.shared.observe()
    return true
  }

  func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
    PushCenter.shared.registered(token.hex)
  }

  func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
    PushCenter.shared.failed()
  }

  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                         withCompletionHandler completion: @escaping (UNNotificationPresentationOptions) -> Void) {
    completion([.banner, .list, .sound])
  }

  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                         withCompletionHandler completion: @escaping () -> Void) {
    let plan = response.notification.request.content.userInfo["planId"] as? String
    Task { @MainActor in
      PushCenter.shared.open(plan)
      completion()
    }
  }
}
