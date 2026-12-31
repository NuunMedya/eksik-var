import React from "react";
import { StyleSheet } from "react-native";
import MapView, { Marker } from "react-native-maps";

// Saha kartındaki statik harita küçük resmi (dokunma/kaydırma kapalı; Android'de liteMode).
export default function SahaHarita({ lat, lng, renk, gizli, onHazir }) {
  return (
    <MapView style={[StyleSheet.absoluteFill, gizli && { opacity: 0 }]} pointerEvents="none"
      liteMode scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false}
      onMapReady={onHazir}
      initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.006, longitudeDelta: 0.006 }}>
      <Marker coordinate={{ latitude: lat, longitude: lng }} pinColor={renk} />
    </MapView>
  );
}
export const HARITA_VAR = true;
