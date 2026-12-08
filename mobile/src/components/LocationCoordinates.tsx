import { StyleSheet, Text, View } from "react-native";
import { validCoordinates } from "@bulao/domain";

/** Display rounding never changes the coordinates used for storage or matching. */
export function LocationCoordinates({ latitude, longitude }: { latitude: number; longitude: number }) {
  if (!validCoordinates(latitude, longitude)) return null;
  return (
    <View style={styles.row} accessible accessibilityLabel={`Latitude ${latitude.toFixed(5)}, longitude ${longitude.toFixed(5)}`}>
      <Text style={styles.coordinate}>Lat <Text style={styles.value}>{latitude.toFixed(5)}°</Text></Text>
      <Text style={styles.coordinate}>Lng <Text style={styles.value}>{longitude.toFixed(5)}°</Text></Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2, paddingTop: 2 },
  coordinate: { fontSize: 11, lineHeight: 16, color: "#557565" },
  value: { color: "#176B58", fontWeight: "500", fontVariant: ["tabular-nums"] },
});
