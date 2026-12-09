package app.mimorii.signin

object SignInRedirects {
  private var listener: ((String) -> Unit)? = null

  fun listen(callback: (String) -> Unit) {
    listener = callback
  }

  fun deliver(url: String) {
    listener?.invoke(url)
  }
}
