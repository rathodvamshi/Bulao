const { withAndroidStyles } = require("expo/config-plugins");

/**
 * Removes Android's default pale-yellow autofill highlight behind TextInputs
 * (e.g. phone number / OTP autofill) while keeping system autofill enabled.
 */
module.exports = function withTransparentAutofillHighlight(config) {
  return withAndroidStyles(config, (mod) => {
    const styles = mod.modResults?.resources?.style;
    if (!Array.isArray(styles)) return mod;

    const appTheme = styles.find((s) => s.$?.name === "AppTheme");
    if (!appTheme) return mod;

    appTheme.item = appTheme.item || [];
    const existing = appTheme.item.find(
      (i) => i.$?.name === "android:autofilledHighlight"
    );

    if (existing) {
      existing._ = "@android:color/transparent";
      existing.$["tools:targetApi"] = "26";
    } else {
      appTheme.item.push({
        $: {
          name: "android:autofilledHighlight",
          "tools:targetApi": "26",
        },
        _: "@android:color/transparent",
      });
    }

    return mod;
  });
};
