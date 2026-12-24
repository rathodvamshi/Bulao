import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

export function BusinessEmblem({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Defs>
        <LinearGradient id="bizBg" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#0D7A55" />
          <Stop offset="1" stopColor="#064E38" />
        </LinearGradient>
      </Defs>

      {/* Rounded emerald badge */}
      <Rect x="2" y="2" width="44" height="44" rx="14" fill="url(#bizBg)" />

      {/* Storefront awning roof */}
      <Path
        d="M12 18.5L14.5 13H33.5L36 18.5C36 20.43 34.43 22 32.5 22C31.1 22 29.9 21.18 29.35 20C28.8 21.18 27.6 22 26.2 22C24.8 22 23.6 21.18 23.05 20C22.5 21.18 21.3 22 19.9 22C18.5 22 17.3 21.18 16.75 20C16.2 21.18 15 22 13.6 22C12.71 22 12 20.43 12 18.5Z"
        fill="#C8E87A"
      />

      {/* Building body */}
      <Rect x="14" y="23" width="20" height="12" rx="2" fill="#FFFFFF" />

      {/* Doorway */}
      <Rect x="21" y="27" width="6" height="8" rx="1.2" fill="#075B43" />

      {/* Side windows */}
      <Rect x="16" y="26" width="3.2" height="3.5" rx="0.8" fill="#A7F3D0" />
      <Rect x="28.8" y="26" width="3.2" height="3.5" rx="0.8" fill="#A7F3D0" />
    </Svg>
  );
}
