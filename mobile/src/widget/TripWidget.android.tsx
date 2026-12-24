import { Box, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';
import type { WidgetTrip } from '@/lib/widget';

const TripWidget = (props: WidgetTrip) => {
  'widget';
  // Runs on its own in the widget, so everything it needs has to be in here.
  const ink = '#15171C';
  const buttons = [
    { label: '+ Transport', url: 'tripboard://add?kind=transport' },
    { label: '+ Activity', url: 'tripboard://add?kind=activity' },
    { label: '+ Expense', url: 'tripboard://add?kind=expense' },
  ];
  return (
    <Column modifiers={[fillMaxSize(), background('#FFC91F'), cornerRadius(20), paddingAll(14), openURL('tripboard://')]}>
      <Text maxLines={1} color={ink} style={{ fontSize: 20, fontWeight: 'bold' }}>
        {props.name}
      </Text>
      <Text maxLines={1} color={ink} style={{ fontSize: 13 }}>
        {props.dates}
      </Text>
      <Spacer modifiers={[height(10)]} />
      <Row modifiers={[fillMaxWidth()]}>
        {buttons.map((button) => (
          <Box key={button.label} modifiers={[padding(0, 0, 6, 0)]}>
            <Box modifiers={[background(ink), cornerRadius(10), padding(10, 12, 10, 12), openURL(button.url)]}>
              <Text maxLines={1} color="#FFFFFF" style={{ fontSize: 13, fontWeight: 'bold' }}>
                {button.label}
              </Text>
            </Box>
          </Box>
        ))}
      </Row>
    </Column>
  );
};

export default createWidget('TripWidget', TripWidget, { name: 'Tripboard', dates: 'Open the app to see your trip' });
