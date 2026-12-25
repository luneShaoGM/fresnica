package com.fresnica.wallet

import org.junit.Assert.*
import org.junit.Test

class RecoveryGalleryPolicyTest {
  @Test fun onlyKnownLocalPickerProvider() {
    val local = listOf("picker", "0", "com.android.providers.media.photopicker", "media", "42")
    assertTrue(isLocalRecoveryPath(local))
    for ((index, bad) in listOf(0 to "picker_internal", 1 to "me", 2 to "cloud.provider", 3 to "album", 4 to "../42")) {
      assertFalse(isLocalRecoveryPath(local.toMutableList().apply { this[index] = bad }))
    }
    assertFalse(isLocalRecoveryPath(local + "extra"))
  }

  @Test fun oneShotBoundToKindAndTicket() {
    RecoveryQrHandoff.offer("ticket", "mnemonic") { "SYNTHETIC_NOT_A_PHRASE" }
    assertNull(RecoveryQrHandoff.take("other", "mnemonic"))
    assertNull(RecoveryQrHandoff.take("ticket", "secret"))
    assertEquals("SYNTHETIC_NOT_A_PHRASE", RecoveryQrHandoff.take("ticket", "mnemonic"))
    assertNull(RecoveryQrHandoff.take("ticket", "mnemonic"))
  }

  @Test fun retiredOrBackgroundOwnerCannotDeliver() {
    RecoveryQrHandoff.offer("cancel", "secret") { fail("retired read"); null }
    RecoveryQrHandoff.revoke("cancel")
    assertNull(RecoveryQrHandoff.take("cancel", "secret"))
    var active = true
    RecoveryQrHandoff.offer("background", "secret") { if (active) "SYNTHETIC" else null }
    active = false
    assertNull(RecoveryQrHandoff.take("background", "secret"))
  }
}
