package top.codesocean.loghome.android.ui

import android.app.UiModeManager
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.view.View
import android.view.Window
import androidx.annotation.ColorInt
import androidx.core.graphics.ColorUtils
import androidx.core.view.WindowCompat
import top.codesocean.loghome.android.R

object SystemUiHelper {
    private const val THEME_PREFERENCES = "loghome_native_theme"
    private const val KEY_LAST_BACKGROUND_COLOR = "last_background_color"

    private fun themePreferences(context: Context) =
        context.getSharedPreferences(THEME_PREFERENCES, Context.MODE_PRIVATE)

    fun applySystemBarStyle(
        window: Window,
        rootView: View,
        @ColorInt backgroundColor: Int,
        forceDarkIcons: Boolean? = null,
    ) {
        val useDarkIcons = forceDarkIcons ?: shouldUseDarkIcons(backgroundColor)
        window.setBackgroundDrawable(ColorDrawable(backgroundColor))
        window.decorView.setBackgroundColor(backgroundColor)
        rootView.setBackgroundColor(backgroundColor)
        window.statusBarColor = backgroundColor
        window.navigationBarColor = backgroundColor

        val controller = WindowCompat.getInsetsController(window, rootView)
        controller.isAppearanceLightStatusBars = useDarkIcons
        controller.isAppearanceLightNavigationBars = useDarkIcons
    }

    fun shouldUseDarkIcons(@ColorInt backgroundColor: Int): Boolean {
        return ColorUtils.calculateLuminance(backgroundColor) > 0.5
    }

    @ColorInt
    fun resolveInitialBackgroundColor(context: Context): Int {
        return themePreferences(context).getInt(
            KEY_LAST_BACKGROUND_COLOR,
            context.getColor(R.color.splash_background),
        )
    }

    fun restorePlatformNightMode(context: Context) {
        if (themePreferences(context).contains(KEY_LAST_BACKGROUND_COLOR)) {
            applyPlatformNightMode(context, resolveInitialBackgroundColor(context))
        }
    }

    fun rememberBackgroundColor(context: Context, @ColorInt backgroundColor: Int) {
        val preferences = themePreferences(context)
        if (preferences.contains(KEY_LAST_BACKGROUND_COLOR) &&
            preferences.getInt(KEY_LAST_BACKGROUND_COLOR, Color.WHITE) == backgroundColor
        ) {
            return
        }
        preferences.edit().putInt(KEY_LAST_BACKGROUND_COLOR, backgroundColor).apply()
        applyPlatformNightMode(context, backgroundColor)
    }

    private fun applyPlatformNightMode(context: Context, @ColorInt backgroundColor: Int) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val mode = if (shouldUseDarkIcons(backgroundColor)) {
                UiModeManager.MODE_NIGHT_NO
            } else {
                UiModeManager.MODE_NIGHT_YES
            }
            context.getSystemService(UiModeManager::class.java)?.setApplicationNightMode(mode)
        }
    }

    @ColorInt
    fun parseColorOrFallback(input: String?, @ColorInt fallback: Int = Color.WHITE): Int {
        if (input.isNullOrBlank()) {
            return fallback
        }

        return runCatching {
            var value = input.trim()
            if (!value.startsWith("#")) {
                value = "#$value"
            }
            if (value.length == 4) {
                val rgb = value.substring(1)
                value = "#${rgb[0]}${rgb[0]}${rgb[1]}${rgb[1]}${rgb[2]}${rgb[2]}"
            }
            Color.parseColor(value)
        }.getOrDefault(fallback)
    }
}
