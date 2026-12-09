package app.mimorii.signin

import android.app.Activity
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class AuthorizeArgs {
  lateinit var url: String
}

@InvokeArg
class ServerArgs {
  lateinit var server: String
}

@InvokeArg
class SaveTokenArgs {
  lateinit var server: String
  lateinit var token: String
}

@TauriPlugin
class NativeSignInPlugin(private val activity: Activity) : Plugin(activity) {
  private val store = RefreshTokenStore(activity)
  private var pending: Invoke? = null
  private var browserOpen = false

  init {
    SignInRedirects.listen { url ->
      pending?.resolve(JSObject().put("url", url))
      pending = null
      browserOpen = false
    }
  }

  override fun onPause() {
    super.onPause()
    if (pending != null) browserOpen = true
  }

  override fun onResume() {
    super.onResume()
    if (!browserOpen) return
    browserOpen = false
    pending?.reject("Sign-in was cancelled")
    pending = null
  }

  @Command
  fun authorize(invoke: Invoke) {
    val uri = Uri.parse(invoke.parseArgs(AuthorizeArgs::class.java).url)
    pending?.reject("Sign-in was restarted")
    pending = invoke
    CustomTabsIntent.Builder().build().launchUrl(activity, uri)
  }

  @Command
  fun save_refresh_token(invoke: Invoke) {
    val args = invoke.parseArgs(SaveTokenArgs::class.java)
    store.save(args.server, args.token)
    invoke.resolve()
  }

  @Command
  fun load_refresh_token(invoke: Invoke) {
    val args = invoke.parseArgs(ServerArgs::class.java)
    invoke.resolve(JSObject().put("token", store.load(args.server)))
  }

  @Command
  fun clear_refresh_token(invoke: Invoke) {
    store.clear(invoke.parseArgs(ServerArgs::class.java).server)
    invoke.resolve()
  }
}
