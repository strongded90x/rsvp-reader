package expo.modules.bandbridge

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Public checkouts can build the phone reader without Xiaomi's proprietary SDK.
class BandBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BandBridge")
    Constant("isSupported") { false }
  }
}
