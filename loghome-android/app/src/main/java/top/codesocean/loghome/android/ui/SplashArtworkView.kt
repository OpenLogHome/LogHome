package top.codesocean.loghome.android.ui

import android.content.Context
import android.util.AttributeSet
import android.view.Gravity
import android.view.LayoutInflater
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.annotation.ColorInt
import androidx.core.view.isVisible
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import top.codesocean.loghome.android.databinding.SplashDarkBinding

class SplashArtworkView(context: Context, attrs: AttributeSet) : FrameLayout(context, attrs) {
    private val lightImage = ImageView(context).apply {
        adjustViewBounds = true
        scaleType = ImageView.ScaleType.FIT_CENTER
    }
    private var darkArtwork: SplashDarkBinding? = null
    private var showingDark: Boolean? = null
    private var loadJob: Job? = null

    init {
        addView(lightImage, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER))
    }

    fun showForBackground(@ColorInt backgroundColor: Int, scope: CoroutineScope) {
        val dark = !SystemUiHelper.shouldUseDarkIcons(backgroundColor)
        if (dark == showingDark) return
        showingDark = dark
        if (dark && darkArtwork == null) {
            darkArtwork = SplashDarkBinding.inflate(LayoutInflater.from(context), this, true)
        }
        lightImage.isVisible = !dark
        darkArtwork?.root?.isVisible = dark

        val image = if (dark) requireNotNull(darkArtwork).splashIllustration else lightImage
        loadJob?.cancel()
        if (image.drawable == null) {
            loadJob = scope.launch {
                SplashImageLoader.decode(context, dark)?.let(image::setImageBitmap)
            }
        }
    }
}
