package cl.cesfam.contigo

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity

/**
 * Contenedor móvil Android Studio (WebView) para la aplicación web responsiva CESFAM Contigo.
 * Por defecto apunta a http://10.0.2.2:5173 (alias del emulador Android hacia localhost:5173).
 * En dispositivo físico por USB o Wi-Fi, reemplaza WEB_APP_URL por la IP local de tu PC.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    val fallbackHtml = """
                        <html>
                        <body style="font-family:sans-serif;padding:24px;background:#f8fafc;color:#0f172a;">
                          <h2 style="color:#1e3a8a;">CESFAM Contigo — Error cargando aplicación</h2>
                          <p>Asegúrate de que la interfaz web esté empaquetada en los assets de Android y de que el servidor backend esté ejecutándose en tu PC (`npm run server`).</p>
                          <button onclick="window.location.reload()"
                            style="background:#1d4ed8;color:#fff;border:none;padding:12px 20px;border-radius:10px;font-weight:bold;">
                            Reintentar
                          </button>
                        </body>
                        </html>
                    """.trimIndent()
                    view?.loadDataWithBaseURL(null, fallbackHtml, "text/html", "UTF-8", null)
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        webView.loadUrl("file:///android_asset/index.html")
    }
}
