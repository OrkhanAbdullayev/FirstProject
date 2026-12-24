import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, containerBackground, cornerRadius, font, foregroundStyle, frame, lineLimit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { WidgetTrip } from '@/lib/widget';

const TripWidget = (props: WidgetTrip, environment: WidgetEnvironment) => {
  'widget';
  // Runs on its own in the widget, so everything it needs has to be in here.
  const ink = '#15171C';
  const small = environment.widgetFamily === 'systemSmall';
  const buttons = [
    { label: 'Transport', symbol: 'airplane', url: 'tripboard://add?kind=transport' },
    { label: 'Activity', symbol: 'mappin.and.ellipse', url: 'tripboard://add?kind=activity' },
    { label: 'Expense', symbol: 'creditcard.fill', url: 'tripboard://add?kind=expense' },
  ] as const;
  return (
    <VStack
      alignment="leading"
      spacing={2}
      modifiers={[containerBackground('#FFC91F', 'widget'), widgetURL(small ? 'tripboard://add' : 'tripboard://')]}>
      <Text modifiers={[font({ weight: 'bold', size: small ? 20 : 22 }), foregroundStyle(ink), lineLimit(2)]}>{props.name}</Text>
      <Text modifiers={[font({ weight: 'medium', size: 13 }), foregroundStyle(ink), lineLimit(1)]}>{props.dates}</Text>
      <Spacer />
      {small ? (
        <HStack
          spacing={6}
          modifiers={[frame({ maxWidth: 1000, minHeight: 40 }), background(ink), cornerRadius(10)]}>
          <Image systemName="plus" size={15} color="#FFC91F" />
          <Text modifiers={[font({ weight: 'bold', size: 15 }), foregroundStyle('#FFFFFF')]}>Add</Text>
        </HStack>
      ) : (
        <HStack spacing={8}>
          {buttons.map((button) => (
            <Link key={button.label} destination={button.url}>
              <VStack
                spacing={4}
                modifiers={[padding({ vertical: 8 }), frame({ maxWidth: 1000 }), background(ink), cornerRadius(10)]}>
                <Image systemName={button.symbol} size={17} color="#FFC91F" />
                <Text modifiers={[font({ weight: 'semibold', size: 12 }), foregroundStyle('#FFFFFF')]}>{button.label}</Text>
              </VStack>
            </Link>
          ))}
        </HStack>
      )}
    </VStack>
  );
};

export default createWidget('TripWidget', TripWidget, { name: 'Tripboard', dates: 'Open the app to see your trip' });
