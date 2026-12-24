import { useEffect, type PropsWithChildren } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '@/theme';
import { Icon, Type, type IconName } from './ui';

/**
 * A panel over the bottom of the screen. Put it last inside the screen. It is
 * not a Modal, because iOS can refuse to open the next screen while a Modal is
 * still closing.
 */
export function Sheet({ title, onClose, children }: PropsWithChildren<{ title: string; onClose: () => void }>) {
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  return (
    <View style={[StyleSheet.absoluteFill, styles.backdrop]} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
      <View style={[styles.sheet, { paddingBottom: bottom + 12 }]}>
        <Type as="title" style={styles.title}>
          {title}
        </Type>
        {children}
      </View>
    </View>
  );
}

export function SheetRow({
  icon,
  label,
  hint,
  danger = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <View style={[styles.icon, danger && { backgroundColor: color.danger }]}>
        <Icon name={icon} tint={danger ? '#FFFFFF' : color.sign} />
      </View>
      <View style={styles.flex}>
        <Type as="heading">{label}</Type>
        {hint && (
          <Type as="small" tint={color.muted}>
            {hint}
          </Type>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { justifyContent: 'flex-end', backgroundColor: 'rgba(21, 23, 28, 0.6)' },
  sheet: {
    padding: 20,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: color.floor,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  title: { marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 6 },
  icon: { width: 46, height: 46, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ink },
});
