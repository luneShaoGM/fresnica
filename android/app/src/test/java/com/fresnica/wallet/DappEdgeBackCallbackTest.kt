package com.fresnica.wallet

import org.junit.Assert.assertEquals
import org.junit.Test

class DappEdgeBackCallbackTest {
  @Test
  fun commitWithoutAnEdgeUsesBackAndDoesNotRequireAndroidXRedispatch() {
    val events = mutableListOf<String>()
    val callback = DappEdgeBackCallback({ false }, {}) { events.add(it) }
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

  @Test
  fun keyboardConsumesButtonAndBothEdgesBeforeHistory() {
    val events = mutableListOf<String>()
    var visible = true
    val callback = DappEdgeBackCallback({ visible }, {
      events.add("hide")
      visible = false
    }) { events.add(it) }
    callback.onBackInvoked()
    callback.onBackInvoked()
    for (right in listOf(false, true)) {
      visible = true
      callback.recordEdge(right)
      callback.onBackInvoked()
      callback.recordEdge(right)
      callback.onBackInvoked()
    }
    assertEquals(listOf("hide", "back", "hide", "back", "hide", "forward"), events)
  }

  @Test
  fun keyboardChangesDuringGestureNeverCauseTraversalAndCancellationResetsOwnership() {
    val events = mutableListOf<String>()
    var visible = true
    val callback = DappEdgeBackCallback({ visible }, { events.add("hide") }) { events.add(it) }
    callback.recordEdge(true)
    visible = false
    callback.onBackInvoked()
    assertEquals(emptyList<String>(), events)
    callback.recordEdge(false)
    visible = true
    callback.onBackInvoked()
    callback.recordEdge(true)
    callback.onBackCancelled()
    visible = false
    callback.onBackInvoked()
    assertEquals(listOf("hide", "back"), events)
  }
}
