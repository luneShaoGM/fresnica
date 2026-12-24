package com.fresnica.wallet;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.graphics.Bitmap;
import android.widget.ImageView;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import com.facebook.react.bridge.BridgeReactContext;
import com.facebook.react.bridge.Promise;
import com.facebook.react.uimanager.DisplayMetricsHolder;
import com.facebook.react.uimanager.StateWrapper;
import com.facebook.react.uimanager.ThemedReactContext;
import com.facebook.react.views.modal.ReactModalHostView;
import java.lang.reflect.Proxy;

/** Actual window-flag/lifecycle mechanism, without opening wallet UI or credentials. */
public final class ScreenCaptureProtectionNativeTest extends Instrumentation {
  @Override public void onCreate(Bundle args) { super.onCreate(args); start(); }
  @Override public void onStart() {
    boolean success = false;
    String detail = "";
    Activity activity = null;
    ReactModalHostView[] modal = new ReactModalHostView[1];
    try {
      Intent intent = new Intent(getTargetContext(), SessionAuthenticationFixtureActivity.class);
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      activity = startActivitySync(intent);
      Activity host = activity;
      ScreenCaptureProtectionModule[] module = new ScreenCaptureProtectionModule[1];
      BridgeReactContext[] context = new BridgeReactContext[1];
      onUi(() -> {
        DisplayMetricsHolder.initDisplayMetricsIfNotInitialized(host);
        context[0] = new BridgeReactContext(getTargetContext());
        context[0].onHostResume(host);
        module[0] = new ScreenCaptureProtectionModule(context[0]);
      });
      Promise promise = (Promise) Proxy.newProxyInstance(Promise.class.getClassLoader(), new Class<?>[]{Promise.class}, (proxy, method, args) -> null);
      verifyRecentsCover(host);
      String frostResult = verifyFrost(host);
      onUi(() -> module[0].setProtected(true, promise));
      assertSecure(host, true, "explicit-protection");
      onUi(() -> module[0].setProtected(false, promise));
      assertSecure(host, false, "foreground-opt-in");
      verifyRecoveryCapture(host, module[0], promise);
      onUi(() -> {
        modal[0] = new ReactModalHostView(new ThemedReactContext(context[0], host, "capture-test", -1));
        // No JS surface is mounted; layout state is unrelated to the actual Dialog window under test.
        modal[0].setStateWrapper((StateWrapper) Proxy.newProxyInstance(StateWrapper.class.getClassLoader(), new Class<?>[]{StateWrapper.class}, (proxy, method, args) -> null));
        modal[0].setOnRequestCloseListener(dialog -> {});
        modal[0].showOrUpdate();
        check(modal[0].getDialog().isShowing(), "real-rn-modal-visible");
        check(modal[0].getDialog().getWindow() != host.getWindow(), "independent-dialog-window");
      });
      Window dialogWindow = modal[0].getDialog().getWindow();
      assertSecure(dialogWindow, true, "dialog-created-during-opt-out-protected");
      assertSecure(host, false, "dialog-does-not-change-main-opt-out");
      onUi(() -> module[0].onHostPause());
      onUi(() -> check(modal[0].getDialog().isShowing(), "dialog-remains-open-on-pause"));
      assertSecure(host, true, "background-reprotects");
      assertSecure(dialogWindow, true, "open-dialog-background-protected");
      onUi(() -> module[0].setProtected(false, promise));
      assertSecure(host, true, "background-disable-refused");
      assertSecure(dialogWindow, true, "dialog-background-disable-refused");
      onUi(() -> module[0].onHostResume());
      assertSecure(host, true, "resume-starts-protected");
      onUi(() -> module[0].setProtected(false, promise));
      assertSecure(host, false, "fresh-foreground-policy");
      assertSecure(dialogWindow, true, "dialog-resume-stays-protected");
      onUi(() -> { modal[0].onDropInstance(); modal[0].showOrUpdate(); });
      dialogWindow = modal[0].getDialog().getWindow();
      assertSecure(dialogWindow, true, "reopened-dialog-during-opt-out-protected");
      onUi(() -> module[0].setProtected(true, promise));
      assertSecure(dialogWindow, true, "explicit-protection-includes-dialog");
      onUi(() -> module[0].onHostDestroy());
      assertSecure(host, true, "destroy-reprotects");
      onUi(() -> module[0].onHostResume());
      onUi(() -> module[0].setProtected(false, promise));
      onUi(() -> {
        module[0].invalidate();
        modal[0].onDropInstance();
        modal[0].showOrUpdate();
        check((modal[0].getDialog().getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0, "dialog-created-before-invalidation-protect-task");
      });
      assertSecure(host, true, "bridge-invalidation-reprotects");
      assertSecure(dialogWindow, true, "open-dialog-invalidation-protected");
      assertSecure(modal[0].getDialog().getWindow(), true, "new-dialog-invalidation-protected");
      success = true;
      detail = "Activity, recovery leases and real RN Modal: foreground opt-out, protected recovery acknowledgement, overlapping owners, background refusal, resume, explicit protection and invalidation passed. Opaque Recents cover and focus restoration passed. " + frostResult;
    } catch (Throwable error) { detail = error.toString(); }
    finally {
      if (modal[0] != null) runOnMainSync(() -> modal[0].onDropInstance());
      Activity host = activity;
      if (host != null) runOnMainSync(host::finish);
      Bundle result = new Bundle(); result.putBoolean("success", success); result.putString("stream", "\nSCREEN_CAPTURE_NATIVE: " + detail + "\n");
      finish(success ? Activity.RESULT_OK : Activity.RESULT_CANCELED, result);
    }
  }
  private void verifyRecoveryCapture(Activity host, ScreenCaptureProtectionModule module, Promise ignore) throws InterruptedException {
    assertSecure(host, false, "ordinary-page-before-recovery");
    check(readAck(p -> module.startRecoveryCaptureProtection("recovery-one", p)), "first-recovery-owner-acknowledged");
    assertSecure(host, true, "recovery-flag-before-reveal");
    onUi(() -> module.setProtected(false, ignore));
    assertSecure(host, true, "global-opt-out-cannot-clear-recovery");
    check(readAck(p -> module.isRecoveryCaptureProtected("recovery-one", p)), "qr-check-requires-secure-window");
    check(readAck(p -> module.startRecoveryCaptureProtection("recovery-two", p)), "new-recovery-owner-acknowledged");
    onUi(() -> module.stopRecoveryCaptureProtection("recovery-one"));
    awaitReleased(module, "recovery-one");
    assertSecure(host, true, "old-release-does-not-clear-new-owner");
    onUi(() -> module.onHostPause());
    assertSecure(host, true, "capture-protected-while-backgrounded");
    check(!readAck(p -> module.isRecoveryCaptureProtected("recovery-two", p)), "background-invalidates-owner");
    check(!readAck(p -> module.startRecoveryCaptureProtection("background-owner", p)), "background-cannot-acquire");
    onUi(() -> {
      module.onHostResume();
      module.setProtected(false, ignore);
    });
    check(!readAck(p -> module.isRecoveryCaptureProtected("recovery-two", p)), "resume-does-not-reactivate-owner");
    onUi(() -> module.stopRecoveryCaptureProtection("recovery-two"));
    awaitReleased(module, "recovery-two");
    awaitSecure(host, false, "ordinary-page-after-recovery");
    check(readAck(p -> module.startRecoveryCaptureProtection("recovery-three", p)), "fresh-owner-after-resume");
    onUi(() -> {
      module.setProtected(true, ignore);
      module.stopRecoveryCaptureProtection("recovery-three");
    });
    awaitReleased(module, "recovery-three");
    assertSecure(host, true, "global-protection-remains-enabled");
    onUi(() -> module.setProtected(false, ignore));
  }

  private boolean readAck(java.util.function.Consumer<Promise> call) throws InterruptedException {
    java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
    java.util.concurrent.atomic.AtomicBoolean result = new java.util.concurrent.atomic.AtomicBoolean(false);
    Promise promise = (Promise) Proxy.newProxyInstance(Promise.class.getClassLoader(), new Class<?>[]{Promise.class}, (proxy, method, args) -> {
      if ("resolve".equals(method.getName())) {
        result.set(Boolean.TRUE.equals(args[0]));
        latch.countDown();
      }
      return null;
    });
    onUi(() -> call.accept(promise));
    check(latch.await(3, java.util.concurrent.TimeUnit.SECONDS), "native-recovery-ack-deadline");
    return result.get();
  }

  private void awaitReleased(ScreenCaptureProtectionModule module, String owner) throws InterruptedException {
    for (int i = 0; i < 30; i++) {
      if (!readAck(p -> module.isRecoveryCaptureProtected(owner, p))) return;
      Thread.sleep(20);
    }
    check(false, "recovery-lease-not-released");
  }

  private void awaitSecure(Activity activity, boolean expected, String message) throws InterruptedException {
    java.util.concurrent.atomic.AtomicBoolean secure = new java.util.concurrent.atomic.AtomicBoolean();
    for (int i = 0; i < 30; i++) {
      onUi(() -> secure.set((activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0));
      if (secure.get() == expected) return;
      Thread.sleep(20);
    }
    check(false, message);
  }

  private void verifyRecentsCover(Activity host) {
    RecentsPrivacyCover[] cover = new RecentsPrivacyCover[1];
    int neutral = RecentsPrivacyCover.Companion.backgroundColor(host.getResources().getConfiguration());
    onUi(() -> {
      View fixture = new View(host);
      fixture.setBackgroundColor(Color.MAGENTA);
      host.setContentView(fixture);
      cover[0] = new RecentsPrivacyCover(host.getWindow());
    });
    try {
      assertWindowColor(host.getWindow(), neutral, "cover-before-resume");
      assertBrandedCover(host.getWindow(), neutral);
      onUi(() -> {
        cover[0].onResume();
        cover[0].onTopResumedActivityChanged(true);
      });
      assertWindowColor(host.getWindow(), Color.MAGENTA, "foreground-page-visible");
      // Android Overview can transition the Activity out of top-resumed without pausing it.
      onUi(() -> cover[0].onTopResumedActivityChanged(false));
      assertWindowColor(host.getWindow(), neutral, "live-overview-without-host-pause");
      assertBrandedCover(host.getWindow(), neutral);
      onUi(() -> cover[0].onTopResumedActivityChanged(true));
      assertWindowColor(host.getWindow(), Color.MAGENTA, "return-without-host-resume");
      onUi(() -> {
        cover[0].onPause();
        cover[0].onTopResumedActivityChanged(false);
        cover[0].onTopResumedActivityChanged(true);
      });
      assertWindowColor(host.getWindow(), neutral, "top-change-does-not-reveal-paused-content");
      onUi(() -> cover[0].onResume());
      assertWindowColor(host.getWindow(), Color.MAGENTA, "reveal-when-resumed-and-focused");
    } finally {
      onUi(() -> cover[0].close());
    }
  }

  private void assertWindowColor(Window window, int expected, String message) {
    onUi(() -> {
      // Draw only the test fixture; no wallet pixels or screenshots are taken.
      View decor = window.getDecorView();
      Bitmap pixel = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
      try {
        Canvas canvas = new Canvas(pixel);
        canvas.translate(-decor.getWidth() / 4f, -decor.getHeight() / 4f);
        decor.draw(canvas);
        check(pixel.getPixel(0, 0) == expected, message);
      } finally {
        pixel.recycle();
      }
    });
  }

  private void assertBrandedCover(Window window, int background) {
    onUi(() -> {
      // Only draw the central half of our synthetic fixture, never real wallet
      // pixels. Check that branding exists and the fixture cannot show through.
      View decor = window.getDecorView();
      Bitmap bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
      try {
        Canvas canvas = new Canvas(bitmap);
        canvas.scale(192f / decor.getWidth(), 192f / decor.getHeight());
        canvas.translate(-decor.getWidth() / 4f, -decor.getHeight() / 4f);
        decor.draw(canvas);
        int branding = 0;
        for (int y = 0; y < bitmap.getHeight(); y++) {
          for (int x = 0; x < bitmap.getWidth(); x++) {
            int pixel = bitmap.getPixel(x, y);
            check(pixel != Color.MAGENTA && Color.alpha(pixel) == 255,
                "opaque-cover-no-fixture-pixels");
            if (pixel != background) branding++;
          }
        }
        check(branding > 0, "static-branding-present");
        check(bitmap.getPixel(0, 0) == background, "full-opaque-background");
      } finally {
        bitmap.recycle();
      }
    });
  }

  private String verifyFrost(Activity host) {
    final String source = "fresnica-frost-settings-home";
    // An ordinary settings-shaped page with no wallet, readable text or other data.
    onUi(() -> {
      View page = new View(host) {
        @Override protected void onDraw(Canvas canvas) {
          canvas.drawColor(Color.WHITE);
          Paint paint = new Paint();
          for (int row = 0; row < 6; row++) {
            float top = getHeight() * (0.10f + row * 0.105f);
            paint.setColor(0xff82958b);
            canvas.drawRoundRect(getWidth() * 0.08f, top, getWidth() * 0.24f,
                top + getHeight() * 0.055f, 12, 12, paint);
            paint.setColor(0xffadb9b3);
            canvas.drawRect(getWidth() * 0.29f, top + getHeight() * 0.016f,
                getWidth() * 0.63f, top + getHeight() * 0.039f, paint);
          }
        }
      };
      page.setTag(com.facebook.react.R.id.view_tag_native_id, source);
      host.setContentView(page, new ViewGroup.LayoutParams(-1, -1));
    });
    onUi(() -> {
      AppLockFrost frost = AppLockFrost.INSTANCE;
      View root = host.getWindow().getDecorView();
      frost.configure(source);
      frost.capture(root, source);
      ImageView layer = new ImageView(host);
      new LockBlurViewManager().show(layer, source);
      check(layer.getDrawable() instanceof android.graphics.drawable.BitmapDrawable, "native-blur-visible");
      Bitmap image = ((android.graphics.drawable.BitmapDrawable)layer.getDrawable()).getBitmap();
      check(image != null && Math.max(image.getWidth(), image.getHeight()) <= 640, "native-blur-bounded");
      int y = Math.round(image.getHeight() * 0.1275f);
      int center = Color.red(image.getPixel(Math.round(image.getWidth() * 0.16f), y));
      int edge = Color.red(image.getPixel(Math.round(image.getWidth() * 0.08f), y));
      int far = Color.red(image.getPixel(Math.round(image.getWidth() * 0.86f), y));
      check(center + 8 < edge && edge + 8 < far, "filtered-edge-and-visible-shape " + center + "/" + edge + "/" + far);
      check(frost.take(source) == null, "consumed-once");
      frost.configure(source);
      frost.capture(root, source);
      check(frost.take("fresnica-frost-home") == null && frost.take(source) == null, "mismatch-discards");
      frost.configure(source);
      frost.dialogOpened(host.getWindow());
      frost.capture(root, source);
      frost.dialogClosed(host.getWindow());
      check(frost.take(source) == null, "no-dialog");
      frost.configure("fresnica-frost-recovery");
      frost.capture(root, "fresnica-frost-recovery");
      check(frost.take("fresnica-frost-recovery") == null, "no-sensitive-route");
    });
    return "Native layer, blurred edges, single use, route mismatch and dialog exclusion passed.";
  }

  private void onUi(Runnable action) {
    java.util.concurrent.atomic.AtomicReference<Throwable> failure = new java.util.concurrent.atomic.AtomicReference<>();
    runOnMainSync(() -> { try { action.run(); } catch (Throwable error) { failure.set(error); } });
    waitForIdleSync();
    if (failure.get() != null) throw new AssertionError(failure.get());
  }
  private void assertSecure(Activity activity, boolean expected, String message) {
    assertSecure(activity.getWindow(), expected, message);
  }
  private void assertSecure(Window window, boolean expected, String message) {
    java.util.concurrent.atomic.AtomicBoolean actual = new java.util.concurrent.atomic.AtomicBoolean();
    onUi(() -> actual.set((window.getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0));
    check(actual.get() == expected, message);
  }
  private static void check(boolean ok, String message) { if (!ok) throw new AssertionError(message); }
}
