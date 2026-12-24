export default {
  expo: {
    name: "Bulao",
    slug: "bulao",
    scheme: "bulao",
    version: "0.1.0",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    userInterfaceStyle: "light",
    splash: {
      backgroundColor: "#FAF8F2",
    },
    plugins: [
      "./plugins/withTransparentAutofillHighlight",
      "./plugins/withPhoneNumberHint",
      "./plugins/withSmsOtpAutoRead",
      "expo-router",
      "expo-secure-store",
      [
        "expo-location",
        {
          locationWhenInUsePermission: "Bulao uses your location to find nearby work and services.",
        },
      ],
      [
        "expo-font",
        {
          fonts: [
            "./assets/fonts/Inter-Regular.ttf",
            "./assets/fonts/Inter-SemiBold.ttf",
            "./assets/fonts/Inter-Bold.ttf",
          ],
        },
      ],
      [
        "expo-notifications",
        {
          defaultChannel: "updates",
          color: "#075B43",
        },
      ],
      [
        "expo-image-picker",
        {
          photosPermission: "Bulao needs access to your photos to upload profile and work images.",
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            useLegacyPackaging: process.env.EAS_BUILD_PROFILE !== "production",
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            extraProguardRules: "-keepattributes *Annotation*\n-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }\n-keep class com.reactnativecommunity.webview.** { *; }\n-keep class com.swmansion.rnscreens.** { *; }\n-keep class expo.modules.notifications.** { *; }\n-keep class expo.modules.securestore.** { *; }\n-keep class expo.modules.imagepicker.** { *; }\n-keep class expo.modules.location.** { *; }\n-keep class in.bulao.app.PhoneNumberHintModule { *; }\n-keep class in.bulao.app.SmsOtpRetrieverModule { *; }",
          },
        },
      ],
    ],
    android: {
      package: "in.bulao.app",
      versionCode: 1,
      softwareKeyboardLayoutMode: "resize",
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON || "./google-services.json",
      permissions: [
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
        "RECEIVE_BOOT_COMPLETED",
        "VIBRATE",
      ],
      adaptiveIcon: {
        foregroundImage: "./assets/images/adaptive-icon.png",
        backgroundColor: "#074433",
      },
    },
    ios: {
      bundleIdentifier: "in.bulao.app",
      supportsTablet: true,
    },
    web: {
      bundler: "metro",
      favicon: "./assets/images/favicon.png",
    },
    extra: {
      eas: {
        projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "a50c7b67-2355-4fc9-bc4b-0e4eb8b948ac",
      },
      apiUrl: process.env.EXPO_PUBLIC_API_BASE_URL || "https://bulao-api-staging.codecheck369.workers.dev/api/v1",
    },
  },
};
