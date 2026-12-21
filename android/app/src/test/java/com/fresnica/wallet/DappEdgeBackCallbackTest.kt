package com.fresnica.wallet

import org.junit.Assert.assertEquals
import org.junit.Test

class DappEdgeBackCallbackTest {
  @Test
  fun commitWithoutAnEdgeUsesBackAndDoesNotRequireAndroidXRedispatch() {
    val events = mutableListOf<String>()
    val callback = DappEdgeBackCallback { events.add(it) }
    callback.onBackInvoked()
    callback.recordEdge(true)
    callback.onBackCancelled()
    callback.onBackInvoked()
    callback.recordEdge(false) // Left edge: Back.
    callback.onBackInvoked()
    callback.recordEdge(true) // Right edge: Forward.
    callback.onBackInvoked()
    callback.onBackInvoked() // A later system Back must not reuse that edge.
    assertEquals(listOf("back", "back", "back", "forward", "back"), events)
  }
}
