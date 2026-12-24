const fs = require("fs");
const path = require("path");
const {
  withAppBuildGradle,
  withMainApplication,
  withDangerousMod,
} = require("expo/config-plugins");

const PLAY_SERVICES_AUTH_DEP = 'implementation("com.google.android.gms:play-services-auth:21.3.0")';

const PHONE_NUMBER_HINT_MODULE_KT = `package \`in\`.bulao.app

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.gms.auth.api.identity.GetPhoneNumberHintIntentRequest
import com.google.android.gms.auth.api.identity.Identity

/**
 * Exposes Android's Google Play Services Phone Number Hint API.
 * Requires no phone/SMS permissions and supports dual-SIM pickers natively.
 * Only returns the user-selected phone number string (or null on cancel/unavailable).
 */
class PhoneNumberHintModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private var pendingPromise: Promise? = null

  private val activityEventListener: ActivityEventListener =
      object : BaseActivityEventListener() {
        override fun onActivityResult(
            activity: Activity,
            requestCode: Int,
            resultCode: Int,
            data: Intent?
        ) {
          if (requestCode != REQUEST_CODE_PHONE_HINT) return
          val promise = pendingPromise ?: return
          pendingPromise = null

          if (resultCode != Activity.RESULT_OK || data == null) {
            promise.resolve(null)
            return
          }

          try {
            val phoneNumber = Identity.getSignInClient(activity).getPhoneNumberFromIntent(data)
            promise.resolve(phoneNumber)
          } catch (_: Exception) {
            promise.resolve(null)
          }
        }
      }

  init {
    reactContext.addActivityEventListener(activityEventListener)
  }

  override fun getName(): String = "PhoneNumberHint"

  @ReactMethod
  fun requestPhoneNumber(promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null || activity.isFinishing || activity.isDestroyed) {
      promise.resolve(null)
      return
    }

    if (pendingPromise != null) {
      promise.resolve(null)
      return
    }

    pendingPromise = promise

    try {
      val request = GetPhoneNumberHintIntentRequest.builder().build()
      Identity.getSignInClient(activity)
          .getPhoneNumberHintIntent(request)
          .addOnSuccessListener { result ->
            try {
              @Suppress("DEPRECATION")
              activity.startIntentSenderForResult(
                  result.intentSender,
                  REQUEST_CODE_PHONE_HINT,
                  null,
                  0,
                  0,
                  0,
                  null
              )
            } catch (_: Exception) {
              resolveAndClear(null)
            }
          }
          .addOnFailureListener {
            resolveAndClear(null)
          }
    } catch (_: Exception) {
      resolveAndClear(null)
    }
  }

  private fun resolveAndClear(value: String?) {
    val promise = pendingPromise ?: return
    pendingPromise = null
    promise.resolve(value)
  }

  override fun invalidate() {
    reactContext.removeActivityEventListener(activityEventListener)
    resolveAndClear(null)
    super.invalidate()
  }

  companion object {
    private const val REQUEST_CODE_PHONE_HINT = 9182
  }
}
`;

const PHONE_NUMBER_HINT_PACKAGE_KT = `package \`in\`.bulao.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class PhoneNumberHintPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(PhoneNumberHintModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
`;

module.exports = function withPhoneNumberHint(config) {
  config = withAppBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes("play-services-auth")) {
      mod.modResults.contents = contents.replace(
        'implementation("com.facebook.react:react-android")',
        `implementation("com.facebook.react:react-android")\n    ${PLAY_SERVICES_AUTH_DEP}`
      );
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes("PhoneNumberHintPackage()")) {
      mod.modResults.contents = contents.replace(
        "PackageList(this).packages.apply {",
        "PackageList(this).packages.apply {\n              add(PhoneNumberHintPackage())"
      );
    }
    return mod;
  });

  config = withDangerousMod(config, [
    "android",
    async (mod) => {
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "java",
        "in",
        "bulao",
        "app"
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, "PhoneNumberHintModule.kt"),
        PHONE_NUMBER_HINT_MODULE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(targetDir, "PhoneNumberHintPackage.kt"),
        PHONE_NUMBER_HINT_PACKAGE_KT,
        "utf8"
      );
      return mod;
    },
  ]);

  return config;
};
