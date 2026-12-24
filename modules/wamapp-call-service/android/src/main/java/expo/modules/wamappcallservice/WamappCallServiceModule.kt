package expo.modules.wamappcallservice

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WamappCallServiceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WamappCallService")

    Function("start") { title: String, text: String ->
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, CallForegroundService::class.java)
        .putExtra(CallForegroundService.EXTRA_TITLE, title)
        .putExtra(CallForegroundService.EXTRA_TEXT, text)
      return@Function try {
        ContextCompat.startForegroundService(context, intent)
        true
      } catch (e: Exception) {
        false
      }
    }

    Function("stop") {
      val context = appContext.reactContext ?: return@Function false
      return@Function try {
        context.stopService(Intent(context, CallForegroundService::class.java))
        true
      } catch (e: Exception) {
        false
      }
    }
  }
}
