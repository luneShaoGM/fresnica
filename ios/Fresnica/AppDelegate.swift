import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?

  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    window = UIWindow(frame: UIScreen.main.bounds)

    factory.startReactNative(
      withModuleName: "Fresnica",
      in: window,
      launchOptions: launchOptions
    )

    if let window { PrivacyShield.observeCapture(in: window) }
    PrivacyShield.cover()
    return true
  }

  func applicationWillResignActive(_ application: UIApplication) {
    PrivacyShield.cover()
  }

  func applicationDidEnterBackground(_ application: UIApplication) {
    PrivacyShield.recordBackground()
  }

  // The registered web+stellar scheme must reach Linking's warm-url listener.
  func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
    return RCTLinkingManager.application(app, open: url, options: options)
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

@objc(PrivacyShield)
class PrivacyShield: NSObject {
  private static var shield: UIWindow?
  private static var lifecycleCovered = true
  private static var captureProtected = true
  private static weak var contentWindow: UIWindow?
  private static var captureObserver: NSObjectProtocol?
  private static var generation = 0
  private static var backgroundCount = 0
  @objc static func requiresMainQueueSetup() -> Bool { true }
  @objc var methodQueue: DispatchQueue { DispatchQueue.main }

  @MainActor static func observeCapture(in window: UIWindow) {
    contentWindow = window
    if let captureObserver { NotificationCenter.default.removeObserver(captureObserver) }
    // The current app uses a single application-delegate window. Keep the screen
    // signal for that lifecycle and older iOS versions without scene capture traits.
    captureObserver = NotificationCenter.default.addObserver(
      forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main
    ) { _ in refreshVisibility() }
    if #available(iOS 17.0, *) {
      window.registerForTraitChanges([UITraitSceneCaptureState.self]) { (_: UIWindow, _: UITraitCollection) in
        refreshVisibility()
      }
    }
    refreshVisibility()
  }

  private static var captureActive: Bool {
    if #available(iOS 17.0, *), let contentWindow, contentWindow.windowScene != nil {
      let state = contentWindow.traitCollection.sceneCaptureState
      if state != .unspecified { return state == .active }
    }
    return (contentWindow?.windowScene?.screen ?? UIScreen.main).isCaptured
  }

  static func cover() {
    generation += 1
    lifecycleCovered = true
    refreshVisibility()
  }

  private static func refreshVisibility() {
    let covered = lifecycleCovered || (captureProtected && captureActive)
    if covered, shield == nil {
      let cover = UIWindow(frame: UIScreen.main.bounds)
      cover.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.alert.rawValue + 1)
      let controller = UIViewController()
      controller.view.backgroundColor = UIColor.systemBackground
      controller.view.accessibilityViewIsModal = true
      cover.rootViewController = controller
      shield = cover
    }
    shield?.isHidden = !covered
  }

  @objc func setCaptureProtected(_ required: Bool, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    guard required || UIApplication.shared.applicationState == .active else {
      reject("privacy-not-active", "Application is not active", nil)
      return
    }
    PrivacyShield.captureProtected = required
    PrivacyShield.refreshVisibility()
    resolve(true)
  }

  static func recordBackground() { backgroundCount += 1 }

  @objc func readState(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    guard UIApplication.shared.applicationState == .active else {
      reject("privacy-not-active", "Application is not active", nil)
      return
    }
    resolve(["generation": PrivacyShield.generation, "backgroundCount": PrivacyShield.backgroundCount])
  }

  @objc func reveal(_ expectedGeneration: Double, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    guard UIApplication.shared.applicationState == .active,
          expectedGeneration == Double(PrivacyShield.generation) else {
      reject("privacy-not-active", "Application is not active", nil)
      return
    }
    PrivacyShield.lifecycleCovered = false
    PrivacyShield.refreshVisibility()
    resolve(nil)
  }
}
