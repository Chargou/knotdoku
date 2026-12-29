package com.chargou.knotdoku

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import java.io.ByteArrayOutputStream
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private var webView: WebView? = null
  private var pendingSaveText: String? = null

  private val saveLauncher =
    registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
      val text = pendingSaveText
      pendingSaveText = null
      if (uri == null || text == null) {
        callJs("window.knotdokuNativeSaveResult?.(false)")
        return@registerForActivityResult
      }
      try {
        contentResolver.openOutputStream(uri)?.use { stream ->
          stream.write(text.toByteArray(Charsets.UTF_8))
        } ?: throw IllegalStateException("The selected file could not be opened.")
        callJs("window.knotdokuNativeSaveResult?.(true)")
      } catch (error: Exception) {
        callJs(
          "window.knotdokuNativeSaveError?.(${JSONObject.quote(error.message ?: "Could not save the file.")})"
        )
      }
    }

  private val openLauncher =
    registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
      if (uri == null) {
        return@registerForActivityResult
      }
      try {
        val name = displayName(uri)
        val bytes =
          contentResolver.openInputStream(uri)?.use { stream ->
            readLimitedBytes(stream, MAX_FILE_BYTES)
          } ?: throw IllegalStateException("The selected file could not be read.")
        val text = bytes.toString(Charsets.UTF_8)
        callJs(
          "window.knotdokuNativeOpenResult?.(${JSONObject.quote(text)}, ${JSONObject.quote(name)})"
        )
      } catch (error: Exception) {
        callJs(
          "window.knotdokuNativeOpenError?.(${JSONObject.quote(error.message ?: "Could not open the file.")})"
        )
      }
    }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    this.webView = webView
    webView.settings.allowFileAccess = false
    webView.settings.allowContentAccess = false
    webView.post { webView.addJavascriptInterface(Bridge(), "KnotdokuNative") }
  }

  private fun readLimitedBytes(stream: java.io.InputStream, maxBytes: Int): ByteArray {
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(8192)
    var total = 0
    while (true) {
      val read = stream.read(buffer)
      if (read == -1) {
        break
      }
      total += read
      if (total > maxBytes) {
        throw IllegalStateException("That file is too large to be a game.")
      }
      output.write(buffer, 0, read)
    }
    return output.toByteArray()
  }

  private fun isTrustedPage(): Boolean {
    val url = webView?.url ?: return false
    val parsed = Uri.parse(url)
    val host = parsed.host ?: return false
    return (parsed.scheme == "http" || parsed.scheme == "https") && host == "tauri.localhost"
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
    )
    super.onCreate(savedInstanceState)

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val view = webView
          if (view == null) {
            finish()
            return
          }
          view.evaluateJavascript("(window.knotdokuBackPressed?.() ?? false)") { handled ->
            if (handled != "true") {
              finish()
            }
          }
        }
      },
    )

    // Android WebView exposes the status-bar inset through env(safe-area-inset-top)
    // but not the navigation bar. Pad the content view so the whole UI stays
    // above the system bars (3-button and gesture navigation alike).
    val content = findViewById<ViewGroup>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars =
        insets.getInsets(
          WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        )
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      insets
    }
  }

  private fun callJs(script: String) {
    val view = webView ?: return
    view.post { view.evaluateJavascript(script, null) }
  }

  private fun displayName(uri: Uri): String {
    try {
      contentResolver
        .query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        ?.use { cursor ->
          if (cursor.moveToFirst()) {
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0) {
              cursor.getString(index)?.let { return it }
            }
          }
        }
    } catch (_: Exception) {
      // Fall back to a generic name.
    }
    return "level.kdoku"
  }

  inner class Bridge {
    @JavascriptInterface
    fun saveText(fileName: String, text: String) {
      runOnUiThread {
        if (!isTrustedPage()) return@runOnUiThread
        pendingSaveText = text
        try {
          saveLauncher.launch(fileName)
        } catch (error: Exception) {
          pendingSaveText = null
          callJs(
            "window.knotdokuNativeSaveError?.(${JSONObject.quote(error.message ?: "Could not open the save dialog.")})"
          )
        }
      }
    }

    @JavascriptInterface
    fun openText() {
      runOnUiThread {
        if (!isTrustedPage()) return@runOnUiThread
        try {
          openLauncher.launch(
            arrayOf("application/json", "text/plain", "application/octet-stream")
          )
        } catch (error: Exception) {
          callJs(
            "window.knotdokuNativeOpenError?.(${JSONObject.quote(error.message ?: "Could not open the file picker.")})"
          )
        }
      }
    }

    @JavascriptInterface
    fun shareText(subject: String, text: String) {
      runOnUiThread {
        if (!isTrustedPage()) return@runOnUiThread
        val send =
          Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, text)
          }
        startActivity(Intent.createChooser(send, subject))
      }
    }
  }

  private companion object {
    const val MAX_FILE_BYTES = 5_000_000
  }
}
