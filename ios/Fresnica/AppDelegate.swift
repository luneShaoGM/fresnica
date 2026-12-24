import CoreImage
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
    PrivacyShield.captureBackgroundFrost()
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

// A decorative surface, not a blur or capture of the wallet underneath it.
private final class PrivacyFrostCover: UIView {
  override func draw(_ rect: CGRect) {
    guard let context = UIGraphicsGetCurrentContext() else { return }
    let dark = traitCollection.userInterfaceStyle == .dark
    let base = dark
      ? UIColor(white: 0.075, alpha: 1)
      : UIColor(red: 0.984, green: 0.988, blue: 0.984, alpha: 1)
    context.setFillColor(base.cgColor)
    context.fill(bounds)

    let upperGlow = dark
      ? UIColor(red: 0.21, green: 0.34, blue: 0.29, alpha: 0.55)
      : UIColor(red: 0.84, green: 0.92, blue: 0.88, alpha: 0.64)
    let lowerGlow = dark
      ? UIColor(white: 0.47, alpha: 0.23)
      : UIColor(red: 0.85, green: 0.88, blue: 0.86, alpha: 0.48)
    let width = bounds.width
    let height = bounds.height
    let radius = max(width, height)
    drawGlow(upperGlow, from: CGPoint(x: width * 0.55, y: height * 0.19), radius: radius * 0.53, in: context)
    drawGlow(lowerGlow, from: CGPoint(x: width * 0.16, y: height * 0.78), radius: radius * 0.40, in: context)
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if traitCollection.hasDifferentColorAppearance(comparedTo: previousTraitCollection) { setNeedsDisplay() }
  }

  private func drawGlow(_ color: UIColor, from center: CGPoint, radius: CGFloat, in context: CGContext) {
    guard radius > 0,
          let gradient = CGGradient(
            colorsSpace: CGColorSpaceCreateDeviceRGB(),
            colors: [color.cgColor, color.withAlphaComponent(0).cgColor] as CFArray,
            locations: [0, 1]
          ) else { return }
    context.drawRadialGradient(gradient, startCenter: center, startRadius: 0,
                               endCenter: center, endRadius: radius, options: [])
  }
}

// Native-only backing for the lock overlay. Render just the marked page, never
// its window, and finish the Gaussian pass before retaining anything.
private enum AppLockFrost {
  private static let context = CIContext(options: [.cacheIntermediates: false, .useSoftwareRenderer: true])
  private static let blurAmount: CGFloat = 15
  private static let allowed: Set<String> = [
    "fresnica-frost-home", "fresnica-frost-activity", "fresnica-frost-dapps",
    "fresnica-frost-settings-home", "fresnica-frost-general-settings",
    "fresnica-frost-language-settings", "fresnica-frost-theme-settings",
    "fresnica-frost-privacy-settings", "fresnica-frost-terms", "fresnica-frost-about",
  ]
  private static var source: String?
  private static var frame: (id: String, image: UIImage)?

  static func configure(_ id: String?) {
    source = id.flatMap { allowed.contains($0) ? $0 : nil }
    frame = nil
  }

  private static func findView(_ view: UIView, id: String) -> UIView? {
    guard !view.isHidden, view.alpha > 0, view.window != nil else { return nil }
    if view.accessibilityIdentifier == id { return view }
    for child in view.subviews.reversed() {
      if let found = findView(child, id: id) { return found }
    }
    return nil
  }

  static func capture(_ window: UIWindow?, expectedSource: String? = nil) {
    frame = nil
    guard let id = source, expectedSource == nil || id == expectedSource,
          let controller = window?.rootViewController, controller.presentedViewController == nil,
          let root = controller.viewIfLoaded, let view = findView(root, id: id) else { return }
    let bounds = view.bounds
    guard bounds.width > 0, bounds.height > 0,
          view.convert(bounds, to: root).intersects(root.bounds),
          !UIAccessibility.isReduceTransparencyEnabled else { return }
    let scale = min(0.5, 640 / max(bounds.width, bounds.height))
    let format = UIGraphicsImageRendererFormat()
    format.scale = scale
    let drawing = UIGraphicsImageRenderer(size: bounds.size, format: format).image { renderer in
      renderer.cgContext.translateBy(x: -bounds.minX, y: -bounds.minY)
      view.layer.render(in: renderer.cgContext)
    }
    guard let pixels = drawing.cgImage else { return }
    let input = CIImage(cgImage: pixels)
    let blurred = input.clampedToExtent().applyingGaussianBlur(sigma: blurAmount * scale)
    if let output = context.createCGImage(blurred, from: input.extent) {
      frame = (id, UIImage(cgImage: output))
    }
  }

  static func take(_ expected: String?) -> UIImage? {
    defer { configure(nil) }
    return frame?.id == expected && !UIAccessibility.isReduceTransparencyEnabled ? frame?.image : nil
  }
}

private final class LockBlurView: UIImageView {
  @objc var sourceId: String? {
    didSet { image = AppLockFrost.take(sourceId) }
  }
}

@objc(FresnicaLockBlurManager)
class FresnicaLockBlurManager: RCTViewManager {
  override func view() -> UIView! { LockBlurView() }
  override static func requiresMainQueueSetup() -> Bool { true }
}

@objc(PrivacyShield)
class PrivacyShield: RCTEventEmitter {
  private static let recoveryInterruptedEvent = "FresnicaRecoveryCaptureInterrupted"
  private static weak var eventEmitter: PrivacyShield?
  private static var recoveryOwners = Set<String>()
  private static var interruptedRecoveryOwners = Set<String>()
  private static var shield: UIWindow?
  private static var lifecycleCovered = true
  private static var captureProtected = true
  private static weak var contentWindow: UIWindow?
  private static var captureObserver: NSObjectProtocol?
  private static var generation = 0
  private static var backgroundCount = 0
  override static func requiresMainQueueSetup() -> Bool { true }
  @objc override var methodQueue: DispatchQueue { DispatchQueue.main }

  override func supportedEvents() -> [String] { [Self.recoveryInterruptedEvent] }
  override func startObserving() { Self.eventEmitter = self }
  override func stopObserving() {
    if Self.eventEmitter === self { Self.eventEmitter = nil }
  }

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
    interruptRecovery()
    refreshVisibility()
  }

  private static func interruptRecovery() {
    let current = recoveryOwners.subtracting(interruptedRecoveryOwners)
    interruptedRecoveryOwners.formUnion(current)
    for owner in current {
      eventEmitter?.sendEvent(withName: recoveryInterruptedEvent, body: ["owner": owner])
    }
  }

  private static func refreshVisibility() {
    let captured = captureActive
    if captured { interruptRecovery() }
    // After an interruption keep the cover up even if mirroring stops before
    // React has cleared the previously visible words, passphrase and QR.
    let covered = lifecycleCovered || !interruptedRecoveryOwners.isEmpty || (captureProtected && captured)
    if covered, shield == nil {
      let cover = UIWindow(frame: UIScreen.main.bounds)
      cover.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.alert.rawValue + 1)
      let controller = UIViewController()
      let surface = PrivacyFrostCover(frame: cover.bounds)
      surface.backgroundColor = .systemBackground // Opaque even before the first draw.
      surface.isOpaque = true
      surface.contentMode = .redraw
      surface.accessibilityViewIsModal = true
      controller.view = surface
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

  @objc func startRecoveryCaptureProtection(_ owner: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    guard UIApplication.shared.applicationState == .active,
          PrivacyShield.contentWindow != nil,
          PrivacyShield.eventEmitter != nil,
          !PrivacyShield.lifecycleCovered,
          !PrivacyShield.captureActive,
          PrivacyShield.recoveryOwners.insert(owner).inserted else {
      resolve(false)
      return
    }
    resolve(true)
  }

  @objc func isRecoveryCaptureProtected(_ owner: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    PrivacyShield.refreshVisibility()
    resolve(UIApplication.shared.applicationState == .active &&
            !PrivacyShield.lifecycleCovered &&
            !PrivacyShield.captureActive &&
            PrivacyShield.recoveryOwners.contains(owner) &&
            !PrivacyShield.interruptedRecoveryOwners.contains(owner))
  }

  @objc func stopRecoveryCaptureProtection(_ owner: String) {
    // Defer uncovering until the cleared/unmounted surface has been committed.
    DispatchQueue.main.async {
      PrivacyShield.recoveryOwners.remove(owner)
      PrivacyShield.interruptedRecoveryOwners.remove(owner)
      PrivacyShield.refreshVisibility()
    }
  }

  @objc func configureLockFrost(_ source: String?) {
    AppLockFrost.configure(source)
  }

  static func captureBackgroundFrost() {
    AppLockFrost.capture(captureActive ? nil : contentWindow)
  }

  @objc func prepareLockFrost(_ source: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    if UIApplication.shared.applicationState == .active {
      AppLockFrost.capture(PrivacyShield.captureActive ? nil : PrivacyShield.contentWindow, expectedSource: source)
    }
    resolve(nil)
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
