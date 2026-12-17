package top.codesocean.loghome.android

import android.content.Intent
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import androidx.lifecycle.lifecycleScope
import com.google.android.material.snackbar.Snackbar
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import top.codesocean.loghome.android.assets.AssetRepository
import top.codesocean.loghome.android.databinding.ActivitySplashBinding
import top.codesocean.loghome.android.ui.SystemUiHelper

class SplashActivity : AppCompatActivity() {
    private lateinit var binding: ActivitySplashBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val initialBackgroundColor = SystemUiHelper.resolveInitialBackgroundColor(this)
        window.setBackgroundDrawable(ColorDrawable(initialBackgroundColor))
        binding = ActivitySplashBinding.inflate(layoutInflater)
        setContentView(binding.root)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            binding.root.updatePadding(top = bars.top, bottom = bars.bottom)
            insets
        }
        SystemUiHelper.applySystemBarStyle(window, binding.root, initialBackgroundColor)
        binding.splashArtwork.showForBackground(initialBackgroundColor, lifecycleScope)

        initializeApp()
    }

    private fun initializeApp() {
        lifecycleScope.launch {
            runCatching {
                if (WebViewActivity.isDevServerEnabled()) {
                    delay(3_000)
                    ""
                } else {
                    val assetDeferred = async { AssetRepository.prepareAssets(this@SplashActivity) }
                    delay(3_000)
                    assetDeferred.await()
                }
            }.onSuccess { localPath ->
                startActivity(
                    Intent(this@SplashActivity, WebViewActivity::class.java)
                        .putExtra(WebViewActivity.EXTRA_LOCAL_PATH, localPath),
                )
                @Suppress("DEPRECATION")
                overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
                finish()
            }.onFailure {
                Snackbar.make(binding.root, R.string.init_failed, Snackbar.LENGTH_INDEFINITE)
                    .setAction(R.string.retry) { initializeApp() }
                    .show()
            }
        }
    }
}
