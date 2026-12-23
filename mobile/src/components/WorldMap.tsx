import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { SHAPES } from '@/data/world';
import { project, type CountryVisited } from '@/lib/geo';
import { color } from '@/theme';

// The part of the drawing that has land on it.
const VIEW = { x: 0, y: 26, width: 1000, height: 446 };

/** The world with visited countries filled in and a dot on every visited city. */
export const WorldMap = memo(function WorldMap({ visited }: { visited: CountryVisited[] }) {
  const codes = new Set(visited.map((c) => c.code));
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`World map with ${visited.length} visited countries coloured in`}
      style={{ marginHorizontal: -16, aspectRatio: VIEW.width / VIEW.height }}>
      <Svg width="100%" height="100%" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}>
        {SHAPES.map(([code, path], i) => (
          <Path key={i} d={path} fill={codes.has(code) ? color.sign : '#474D5A'} stroke={color.ink} strokeWidth={1} />
        ))}
        {visited.flatMap((country) =>
          country.cities.map((city) => {
            if (city.lat === null || city.lng === null) return null;
            const { x, y } = project(city.lat, city.lng);
            return (
              <Circle key={`${country.code}${city.name}`} cx={x} cy={y} r={7} fill="#FFFFFF" stroke={color.ink} strokeWidth={3} />
            );
          }),
        )}
      </Svg>
    </View>
  );
});
