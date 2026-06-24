import { StyleSheet, Text, View, ColorValue } from "react-native";
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';

export type EventTypeBadgeProps = {
  colors: readonly [ColorValue, ColorValue, ...ColorValue[]];
  emojis: string;
  label: string;
  borderColor?: string;
};

const EventTypeBadge: React.FC<EventTypeBadgeProps> = ({ colors, emojis, label, borderColor = 'pink' }) => {
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={[styles.container, { borderColor }]}
    >
      <View style={[styles.tagHole, { borderColor }]} />
      <Text style={styles.icon}>{emojis}</Text>
      <Text style={styles.label}>{label}</Text>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'column',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 20,
    marginTop: 6,
    borderWidth: 2,
    borderColor: 'pink',
    width: 100,
    height: 50,
  },
  tagHole: {
    position: 'absolute',
    top: 7,
    left: 7,
    width: 10,
    height: 10,
    borderRadius: 6,
    backgroundColor: 'rgba(20, 15, 30, 0.95)',
    borderWidth: 2,
    borderColor: 'pink',
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: 'white',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
    alignSelf: 'flex-start',
    fontFamily: 'Roboto',
    marginTop: 5
  },
  icon: {
    fontSize: 14,
    fontWeight: 'bold',
    color: 'white',
    textShadowColor:'rgb(140, 93, 23)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 1,
    alignSelf: 'flex-end',
    marginTop: 2,
  },
});

export default EventTypeBadge;