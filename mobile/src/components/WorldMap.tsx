import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, Path } from 'react-native-svg';
import { SHAPES } from '@/data/world';
import { project, type CountryVisited } from '@/lib/geo';
import { color } from '@/theme';
import { IconButton } from './ui';

// The part of the drawing that has land on it.
const FULL = { x: 0, y: 26, width: 1000, height: 446 };
const MAX_ZOOM = 12;

type Area = typeof FULL;

/** Zooms an area around a point given as a fraction of it, and keeps it on the map. */
function zoomed(area: Area, factor: number, fx = 0.5, fy = 0.5, dx = 0, dy = 0): Area {
  const width = Math.min(FULL.width, Math.max(FULL.width / MAX_ZOOM, area.width / factor));
  const height = (width * FULL.height) / FULL.width;
  const x = area.x + (area.width - width) * fx - dx * width;
  const y = area.y + (area.height - height) * fy - dy * height;
  return {
    width,
    height,
    x: Math.min(FULL.x + FULL.width - width, Math.max(FULL.x, x)),
    y: Math.min(FULL.y + FULL.height - height, Math.max(FULL.y, y)),
  };
}

/** Half the area, around the visited cities on the first step. */
function closer(area: Area, visited: CountryVisited[]): Area {
  const next = zoomed(area, 2);
  const cities = visited.flatMap((c) => c.cities).filter((c) => c.lat !== null && c.lng !== null);
  if (area !== FULL || cities.length === 0) return next;
  const points = cities.map((c) => project(c.lat!, c.lng!));
  const middle = (key: 'x' | 'y') => points.reduce((sum, p) => sum + p[key], 0) / points.length;
  return zoomed({ ...next, x: middle('x') - next.width / 2, y: middle('y') - next.height / 2 }, 1);
}

/** The world with visited countries filled in and a dot on every visited city. Pinch or use the buttons to zoom. */
export function WorldMap({ visited }: { visited: CountryVisited[] }) {
  const [area, setArea] = useState(FULL);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const zoom = FULL.width / area.width;

  // While fingers move, the finished drawing is stretched, which is fast. When
  // they lift, the area under them is drawn again and is sharp.
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const focal = useSharedValue({ x: 0, y: 0 });
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value + (focal.value.x - size.width / 2) * (1 - scale.value) },
      { translateY: y.value + (focal.value.y - size.height / 2) * (1 - scale.value) },
      { scale: scale.value },
    ],
  }));

  function finish(factor: number, fx: number, fy: number, dx: number, dy: number) {
    setArea((a) => zoomed(a, factor, fx, fy, dx, dy));
    scale.set(1);
    x.set(0);
    y.set(0);
  }

  const pinch = Gesture.Pinch()
    .onStart((e) => {
      focal.set({ x: e.focalX, y: e.focalY });
    })
    .onUpdate((e) => {
      scale.set(e.scale);
    })
    .onEnd((e) => {
      scheduleOnRN(finish, e.scale, focal.value.x / size.width, focal.value.y / size.height, 0, 0);
    });
  // One finger scrolls the page until the map is zoomed in.
  const pan = Gesture.Pan()
    .enabled(zoom > 1)
    .onUpdate((e) => {
      x.set(e.translationX);
      y.set(e.translationY);
    })
    .onEnd((e) => {
      scheduleOnRN(finish, 1, 0.5, 0.5, e.translationX / size.width, e.translationY / size.height);
    });

  return (
    <View style={styles.map}>
      <GestureDetector gesture={Gesture.Race(pinch, pan)}>
        <Animated.View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`World map with ${visited.length} visited countries coloured in`}
          onLayout={(e) => setSize(e.nativeEvent.layout)}
          style={[{ aspectRatio: FULL.width / FULL.height }, style]}>
          <Drawing visited={visited} area={area} />
        </Animated.View>
      </GestureDetector>
      <View style={styles.buttons}>
        <IconButton name="plus" label="Zoom in" tint="#FFFFFF" onPress={() => setArea((a) => closer(a, visited))} />
        {zoom > 1 && <IconButton name="minus" label="Zoom out" tint="#FFFFFF" onPress={() => setArea((a) => zoomed(a, 0.5))} />}
      </View>
    </View>
  );
}

const Drawing = memo(function Drawing({ visited, area }: { visited: CountryVisited[]; area: Area }) {
  const codes = new Set(visited.map((c) => c.code));
  // Lines and dots keep their size on screen.
  const unit = area.width / FULL.width;
  return (
    <Svg width="100%" height="100%" viewBox={`${area.x} ${area.y} ${area.width} ${area.height}`}>
      {SHAPES.map(([code, path], i) => (
        <Path key={i} d={path} fill={codes.has(code) ? color.sign : '#474D5A'} stroke={color.ink} strokeWidth={unit} />
      ))}
      {visited.flatMap((country) =>
        country.cities.map((city) => {
          if (city.lat === null || city.lng === null) return null;
          const { x, y } = project(city.lat, city.lng);
          return (
            <Circle
              key={`${country.code}${city.name}`}
              cx={x}
              cy={y}
              r={7 * unit}
              fill="#FFFFFF"
              stroke={color.ink}
              strokeWidth={3 * unit}
            />
          );
        }),
      )}
    </Svg>
  );
});

const styles = StyleSheet.create({
  map: { marginHorizontal: -16, overflow: 'hidden' },
  buttons: { position: 'absolute', right: 6, bottom: 0, borderRadius: 8, backgroundColor: 'rgba(42, 46, 55, 0.85)' },
});
