const fs = require("fs");
const path = require("path");
const {
  withAppBuildGradle,
  withMainApplication,
  withDangerousMod,
} = require("expo/config-plugins");

const PLAY_SERVICES_AUTH_DEP = 'implementation("com.google.android.gms:play-services-auth:21.3.0")';

const SMS_OTP_MODULE_KT = `package \`in\`.bulao.app

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/**
 * Zero-permission Android OTP auto-detection module powered by Google Play Services:
 * 1) SMS User Consent API (works with ANY MSG91 template immediately via 1-tap sheet)
 * 2) SMS Retriever API (silent auto-read when SMS ends with the 11-char app hash)
 *
 * Uses RECEIVER_EXPORTED + SmsRetriever.SEND_PERMISSION on Android 13+/14+ as required.
 */
class SmsOtpRetrieverModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private var pendingPromise: Promise? = null
  private var activeMode: String? = null
  private var receiverRegistered = false

  private val smsBroadcastReceiver =
      object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
          if (intent?.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
          val extras = intent.extras ?: return
          @Suppress("DEPRECATION")
          val status = extras.get(SmsRetriever.EXTRA_STATUS) as? Status ?: return

          when (status.statusCode) {
            CommonStatusCodes.SUCCESS -> {
              if (activeMode == MODE_USER_CONSENT) {
                @Suppress("DEPRECATION")
                val consentIntent = extras.getParcelable<Intent>(SmsRetriever.EXTRA_CONSENT_INTENT)
                val activity = reactContext.currentActivity
                if (consentIntent != null && activity != null && !activity.isFinishing) {
                  try {
                    activity.startActivityForResult(consentIntent, REQUEST_CODE_SMS_CONSENT)
                    return
                  } catch (_: Exception) {
                    finishWith(null)
                    return
                  }
                }
                finishWith(null)
              } else {
                val message = extras.getString(SmsRetriever.EXTRA_SMS_MESSAGE)
                finishWith(message)
              }
            }
            CommonStatusCodes.TIMEOUT -> finishWith(null)
            else -> finishWith(null)
          }
        }
      }

  private val activityEventListener: ActivityEventListener =
      object : BaseActivityEventListener() {
        override fun onActivityResult(
            activity: Activity,
            requestCode: Int,
            resultCode: Int,
            data: Intent?
        ) {
          if (requestCode != REQUEST_CODE_SMS_CONSENT) return
          if (resultCode == Activity.RESULT_OK && data != null) {
            val message = data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE)
            finishWith(message)
          } else {
            finishWith(null)
          }
        }
      }

  init {
    reactContext.addActivityEventListener(activityEventListener)
  }

  override fun getName(): String = "SmsOtpRetriever"

  /** Starts Google's 1-tap SMS User Consent API (works with any MSG91 DLT template). */
  @ReactMethod
  fun startSmsUserConsent(promise: Promise) {
    startListening(MODE_USER_CONSENT, promise)
  }

  /** Starts silent SMS Retriever API (requires 11-char app signature hash in SMS body). */
  @ReactMethod
  fun startSmsRetriever(promise: Promise) {
    startListening(MODE_RETRIEVER, promise)
  }

  @ReactMethod
  fun stopListening() {
    unregisterReceiverSafe()
    pendingPromise = null
    activeMode = null
  }

  /** Returns the 11-character SHA-256 app hash for SMS Retriever templates (debug/release). */
  @ReactMethod
  fun getAppSignatureHash(promise: Promise) {
    try {
      val packageName = reactContext.packageName
      val pm = reactContext.packageManager
      val signatures =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
            info.signingInfo?.apkContentsSigners ?: emptyArray()
          } else {
            @Suppress("DEPRECATION")
            val info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
            @Suppress("DEPRECATION")
            info.signatures ?: emptyArray()
          }

      val signature = signatures.firstOrNull()?.toCharsString()
      if (signature == null) {
        promise.resolve(null)
        return
      }

      val appInfo = "$packageName $signature"
      val md = MessageDigest.getInstance("SHA-256")
      md.update(appInfo.toByteArray(StandardCharsets.UTF_8))
      val truncated = md.digest().copyOfRange(0, NUM_HASHED_BYTES)
      val base64Hash =
          Base64.encodeToString(truncated, Base64.NO_PADDING or Base64.NO_WRAP)
              .substring(0, NUM_BASE64_CHAR)
      promise.resolve(base64Hash)
    } catch (_: Exception) {
      promise.resolve(null)
    }
  }

  private fun startListening(mode: String, promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null || activity.isFinishing || activity.isDestroyed) {
      promise.resolve(null)
      return
    }

    // Cancel any previous listener cleanly before starting a new one
    finishWith(null)
    pendingPromise = promise
    activeMode = mode
    if (!registerReceiverSafe()) {
      finishWith(null)
      return
    }

    try {
      val client = SmsRetriever.getClient(activity)
      val task =
          if (mode == MODE_USER_CONSENT) client.startSmsUserConsent(null)
          else client.startSmsRetriever()

      task.addOnFailureListener { finishWith(null) }
    } catch (_: Exception) {
      finishWith(null)
    }
  }

  private fun registerReceiverSafe(): Boolean {
    if (receiverRegistered) return true
    try {
      val filter = IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        reactContext.registerReceiver(
            smsBroadcastReceiver,
            filter,
            SmsRetriever.SEND_PERMISSION,
            null,
            Context.RECEIVER_EXPORTED
        )
      } else {
        @Suppress("DEPRECATION")
        reactContext.registerReceiver(
            smsBroadcastReceiver, filter, SmsRetriever.SEND_PERMISSION, null
        )
      }
      receiverRegistered = true
      return true
    } catch (_: Exception) {
      receiverRegistered = false
      return false
    }
  }

  private fun unregisterReceiverSafe() {
    if (!receiverRegistered) return
    try {
      reactContext.unregisterReceiver(smsBroadcastReceiver)
    } catch (_: Exception) {
      // Already unregistered
    } finally {
      receiverRegistered = false
    }
  }

  private fun finishWith(message: String?) {
    unregisterReceiverSafe()
    val promise = pendingPromise ?: return
    pendingPromise = null
    activeMode = null
    promise.resolve(message)
  }

  override fun invalidate() {
    reactContext.removeActivityEventListener(activityEventListener)
    finishWith(null)
    super.invalidate()
  }

  companion object {
    private const val MODE_USER_CONSENT = "user_consent"
    private const val MODE_RETRIEVER = "retriever"
    private const val REQUEST_CODE_SMS_CONSENT = 9183
    private const val NUM_HASHED_BYTES = 9
    private const val NUM_BASE64_CHAR = 11
  }
}
`;

const SMS_OTP_PACKAGE_KT = `package \`in\`.bulao.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class SmsOtpRetrieverPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(SmsOtpRetrieverModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
`;

module.exports = function withSmsOtpAutoRead(config) {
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
    if (!contents.includes("SmsOtpRetrieverPackage()")) {
      mod.modResults.contents = contents.replace(
        "PackageList(this).packages.apply {",
        "PackageList(this).packages.apply {\n              add(SmsOtpRetrieverPackage())"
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
        path.join(targetDir, "SmsOtpRetrieverModule.kt"),
        SMS_OTP_MODULE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(targetDir, "SmsOtpRetrieverPackage.kt"),
        SMS_OTP_PACKAGE_KT,
        "utf8"
      );
      return mod;
    },
  ]);

  return config;
};
