package expo.modules.bandbridge

import android.content.pm.PackageManager
import com.xiaomi.xms.wearable.Wearable
import com.xiaomi.xms.wearable.auth.Permission
import com.xiaomi.xms.wearable.service.OnServiceConnectionListener
import com.xiaomi.xms.wearable.tasks.Task
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BandBridgeModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  private var listening: String? = null
  private val connection = object : OnServiceConnectionListener {
    override fun onServiceConnected() = report(true)
    override fun onServiceDisconnected() {
      listening = null
      report(false)
    }
    private fun report(connected: Boolean) {
      sendEvent("onServiceConnection", mapOf("connected" to connected))
    }
  }

  private fun <T> Task<T>.reply(promise: Promise, convert: (T) -> Any?) {
    addOnSuccessListener { promise.resolve(convert(it)) }
    addOnFailureListener { promise.reject(it.javaClass.simpleName, it.message, it) }
  }

  override fun definition() = ModuleDefinition {
    Name("BandBridge")
    Events("onMessage", "onServiceConnection")
    OnStartObserving {
      Wearable.getServiceApi(context).registerServiceConnectionListener(connection)
    }
    OnStopObserving {
      Wearable.getServiceApi(context).unregisterServiceConnectionListener(connection)
    }
    OnDestroy {
      listening?.let { Wearable.getMessageApi(context).removeListener(it) }
      listening = null
    }
    Function("isAvailable") {
      listOf("com.xiaomi.wearable", "com.mi.health").any {
        try {
          context.packageManager.getPackageInfo(it, 0)
          true
        } catch (e: PackageManager.NameNotFoundException) { false }
      }
    }
    AsyncFunction("getNode") { p: Promise ->
      Wearable.getNodeApi(context).connectedNodes.reply(p) { nodes ->
        nodes.firstOrNull()?.let { mapOf("id" to it.id, "name" to it.name) }
      }
    }
    AsyncFunction("hasPermission") { id: String, p: Promise ->
      Wearable.getAuthApi(context).checkPermission(id, Permission.DEVICE_MANAGER).reply(p) { it }
    }
    AsyncFunction("requestPermission") { id: String, p: Promise ->
      Wearable.getAuthApi(context).requestPermission(id, Permission.DEVICE_MANAGER).reply(p) {
        it.contains(Permission.DEVICE_MANAGER)
      }
    }
    AsyncFunction("isAppInstalled") { id: String, p: Promise ->
      Wearable.getNodeApi(context).isWearAppInstalled(id).reply(p) { it }
    }
    AsyncFunction("launchApp") { id: String, uri: String, p: Promise ->
      Wearable.getNodeApi(context).launchWearApp(id, uri).reply(p) { null }
    }
    AsyncFunction("listen") { id: String, p: Promise ->
      if (listening == id) {
        p.resolve()
      } else {
        val api = Wearable.getMessageApi(context)
        listening?.let { api.removeListener(it) }
        api.addListener(id) { nodeId, bytes ->
          sendEvent("onMessage", mapOf("nodeId" to nodeId, "data" to bytes.toString(Charsets.UTF_8)))
        }.reply(p) { listening = id; null }
      }
    }
    AsyncFunction("send") { id: String, json: String, p: Promise ->
      Wearable.getMessageApi(context).sendMessage(id, json.toByteArray(Charsets.UTF_8)).reply(p) { null }
    }
  }
}
