import UIKit
import UserNotifications
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
class AppDelegate: UIResponder, UIApplicationDelegate {}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private let reactNativeDelegate = ReactNativeDelegate()
  private lazy var reactNativeFactory = RCTReactNativeFactory(delegate: reactNativeDelegate)

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else { return }

    if let response = connectionOptions.notificationResponse {
      PushCenter.shared.open(response.notification.request.content.userInfo["planId"] as? String)
    }
    if let url = connectionOptions.urlContexts.first?.url, url.host == "plan" {
      PushCenter.shared.open(url.lastPathComponent)
    }
    window = UIWindow(windowScene: windowScene)
    reactNativeDelegate.dependencyProvider = RCTAppDependencyProvider()
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsLocation = "192.168.31.177:8081"
#endif

    // React Native 的 Linking.getInitialURL() 从启动参数读取冷启动链接。
    let launchOptions = connectionOptions.urlContexts.first.map {
      [UIApplication.LaunchOptionsKey.url: $0.url]
    }

    reactNativeFactory.startReactNative(
      withModuleName: "Fan",
      in: window,
      launchOptions: launchOptions
    )
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    PushCenter.shared.retryActivities()
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      if context.url.host == "plan" {
        PushCenter.shared.open(context.url.lastPathComponent)
        continue
      }
      _ = RCTLinkingManager.application(.shared, open: context.url, options: [:])
    }
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
