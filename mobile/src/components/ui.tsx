import { MaterialDesignIcons, type MaterialDesignIconsIconName } from '@react-native-vector-icons/material-design-icons';
import { router } from 'expo-router';
import { useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, font } from '@/theme';
import { Avatar } from './Avatar';

export type IconName = MaterialDesignIconsIconName;

export function Icon({ name, size = 22, tint = color.ink }: { name: IconName; size?: number; tint?: string }) {
  return <MaterialDesignIcons name={name} size={size} color={tint} />;
}

const variants = StyleSheet.create({
  hero: { fontFamily: font.signBold, fontSize: 44, lineHeight: 54 },
  title: { fontFamily: font.signBold, fontSize: 28, lineHeight: 32 },
  heading: { fontFamily: font.sign, fontSize: 22, lineHeight: 26 },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 22 },
  strong: { fontFamily: font.bold, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: font.medium, fontSize: 14, lineHeight: 19 },
});

export function Type({
  as = 'body',
  tint = color.ink,
  style,
  ...props
}: TextProps & { as?: keyof typeof variants; tint?: string }) {
  const header = as === 'hero' || as === 'title' || as === 'heading';
  return <Text accessibilityRole={header ? 'header' : undefined} {...props} style={[variants[as], { color: tint }, style]} />;
}

const BUTTONS = {
  primary: { fill: color.ink, text: '#FFFFFF' },
  sign: { fill: color.sign, text: color.ink },
  plain: { fill: color.card, text: color.ink },
  danger: { fill: color.card, text: color.danger },
};

export function Button({
  label,
  onPress,
  icon,
  kind = 'primary',
  busy = false,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  kind?: keyof typeof BUTTONS;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { fill, text } = BUTTONS[kind];
  const outlined = kind === 'plain' || kind === 'danger';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill, opacity: pressed || busy ? 0.7 : 1 },
        outlined && styles.outlined,
        style,
      ]}>
      {busy ? <ActivityIndicator color={text} /> : icon && <Icon name={icon} size={20} tint={text} />}
      <Type as="strong" tint={text}>
        {label}
      </Type>
    </Pressable>
  );
}

export function IconButton({
  name,
  label,
  onPress,
  tint = color.ink,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  tint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.5 }]}>
      <Icon name={name} size={24} tint={tint} />
    </Pressable>
  );
}

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** The yellow sign across the top of every screen. */
export function SignHeader({ children, left, right }: PropsWithChildren<{ left?: ReactNode; right?: ReactNode }>) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.sign, { paddingTop: top + 6 }]}>
      <View style={styles.signBar}>
        {left ?? <View />}
        <View style={styles.row}>{right}</View>
      </View>
      {children}
    </View>
  );
}

export const BackButton = () => <IconButton name="arrow-left" label="Back" onPress={goBack} />;

/** A scrolling form under a sign with its title. */
export function FormScreen({ title, footer, children }: PropsWithChildren<{ title: string; footer?: ReactNode }>) {
  const { bottom } = useSafeAreaInsets();
  return (
    // iOS insets the scroll view itself, which also works inside sheets.
    // Android resizes the window for the keyboard.
    <KeyboardAvoidingView style={styles.screen}>
      <SignHeader left={<IconButton name="close" label="Close" onPress={goBack} />}>
        <Type as="title">{title}</Type>
      </SignHeader>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[styles.form, { paddingBottom: footer ? 24 : bottom + 32 }]}>
        {children}
      </ScrollView>
      {/* The main button stays in reach however long the form is. */}
      {footer && <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>{footer}</View>}
    </KeyboardAvoidingView>
  );
}

export function Labelled({ label, required = false, children }: PropsWithChildren<{ label: string; required?: boolean }>) {
  return (
    <View style={styles.labelled}>
      {label !== '' && <View style={styles.label}>
        <Type as={required ? 'strong' : 'small'} tint={required ? color.ink : color.muted}>
          {label}
        </Type>
        {required && (
          <View style={styles.required}>
            <Type as="small" style={styles.requiredText}>
              Required
            </Type>
          </View>
        )}
      </View>}
      {children}
    </View>
  );
}

export function Field({ label, required = false, style, ...props }: TextInputProps & { label: string; required?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <Labelled label={label} required={required}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#767D8B"
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[styles.input, required && styles.inputRequired, props.multiline && styles.multiline, focused && styles.inputFocused, style]}
      />
    </Labelled>
  );
}

export interface Option<T> {
  value: T;
  label: string;
  icon?: IconName;
  /** Shows their avatar in front. */
  person?: { name: string; avatar: string | null };
}

/** Pick exactly one of a few options. */
export function Choice<T extends string>({
  value,
  ...props
}: {
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  tint?: (value: T) => string;
}) {
  return <Options {...props} role="radio" isOn={(option) => option === value} />;
}

/** Pick any number of options. */
export function MultiChoice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Option<T>[];
  value: T[];
  onChange: (value: T[]) => void;
}) {
  return (
    <Options
      options={options}
      role="checkbox"
      isOn={(option) => value.includes(option)}
      onChange={(option) => onChange(value.includes(option) ? value.filter((v) => v !== option) : [...value, option])}
    />
  );
}

function Options<T extends string>({
  options,
  isOn,
  onChange,
  role,
  tint = () => color.ink,
}: {
  options: Option<T>[];
  isOn: (value: T) => boolean;
  onChange: (value: T) => void;
  role: 'radio' | 'checkbox';
  tint?: (value: T) => string;
}) {
  return (
    <View style={styles.choice} accessibilityRole={role === 'radio' ? 'radiogroup' : undefined}>
      {options.map((option) => {
        const on = isOn(option.value);
        return (
          <Pressable
            key={option.value}
            accessibilityRole={role}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => onChange(option.value)}
            style={[styles.option, on && { backgroundColor: tint(option.value), borderColor: tint(option.value) }]}>
            {option.person && <Avatar person={option.person} size={26} />}
            {option.icon && <Icon name={option.icon} size={18} tint={on ? '#FFFFFF' : color.ink} />}
            <Type as="small" tint={on ? '#FFFFFF' : color.ink}>
              {option.label}
            </Type>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ErrorNote({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="alert-circle-outline" size={20} tint={color.danger} />
      <Type as="small" tint={color.danger} style={styles.flex}>
        {message}
      </Type>
    </View>
  );
}

export function Empty({ icon, title, hint, children }: PropsWithChildren<{ icon: IconName; title: string; hint: string }>) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={30} tint={color.sign} />
      </View>
      <Type as="heading" style={styles.center}>
        {title}
      </Type>
      <Type tint={color.muted} style={styles.center}>
        {hint}
      </Type>
      {children}
    </View>
  );
}

/** A line that opens something else. */
export function LinkRow({
  icon,
  person,
  label,
  hint,
  onPress,
}: {
  icon?: IconName;
  person?: { name: string; avatar: string | null };
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}>
      {person && <Avatar person={person} size={38} />}
      {icon && <Icon name={icon} />}
      <View style={styles.flex}>
        <Type as="strong">{label}</Type>
        {hint && (
          <Type as="small" tint={color.muted}>
            {hint}
          </Type>
        )}
      </View>
      <Icon name="chevron-right" tint={color.muted} />
    </Pressable>
  );
}

/** A field that opens a picker instead of a keyboard. */
export function PickField({
  label,
  value,
  placeholder,
  icon,
  required = false,
  onPress,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  icon: IconName;
  required?: boolean;
  onPress: () => void;
}) {
  return (
    <Labelled label={label} required={required}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? 'not set'}`}
        onPress={onPress}
        style={[styles.input, required && styles.inputRequired, styles.pick]}>
        <Icon name={icon} size={20} tint={color.muted} />
        <Type as="strong" tint={value ? color.ink : color.muted} numberOfLines={1} style={styles.flex}>
          {value ?? placeholder}
        </Type>
      </Pressable>
    </Labelled>
  );
}

/** Switches between views of the same screen. */
export function Segments<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            aria-selected={on}
            onPress={() => onChange(option.value)}
            style={[styles.segment, on && styles.segmentOn]}>
            <Type as="strong" tint={on ? color.ink : color.muted}>
              {option.label}
            </Type>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Keeps the optional part of a form out of the way until it is wanted. */
export function More({ hint, open: startOpen = false, children }: PropsWithChildren<{ hint: string; open?: boolean }>) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="More details"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
        <View style={styles.flex}>
          <Type as="strong">More details</Type>
          <Type as="small" tint={color.muted}>
            {hint}
          </Type>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} tint={color.muted} />
      </Pressable>
      {open && children}
    </>
  );
}

/** The main thing to do on a screen, always within reach of the thumb. */
export function HotButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.hot, { bottom: bottom + 16 }, pressed && { opacity: 0.85 }]}>
      <Icon name="plus" size={26} />
      <Type as="strong">{label}</Type>
    </Pressable>
  );
}

/** Stands in for a screen's content while it loads or when it cannot. */
export function Pending({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return <ActivityIndicator style={styles.pending} color={color.ink} size="large" />;
  return (
    <Empty icon="cloud-off-outline" title="Could not load this" hint={error}>
      <Button label="Try again" kind="plain" onPress={onRetry} />
    </Empty>
  );
}

export const OfflineStrip = () => (
  <View style={styles.offline} accessibilityLiveRegion="polite">
    <Icon name="cloud-off-outline" size={18} tint="#FFFFFF" />
    <Type as="small" tint="#FFFFFF">
      Not connected. Showing your saved copy.
    </Type>
  </View>
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  screen: { flex: 1, backgroundColor: color.floor },
  button: {
    minHeight: 50,
    paddingHorizontal: 20,
    borderRadius: 6,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlined: { borderWidth: 1, borderColor: color.line },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sign: { backgroundColor: color.sign, paddingHorizontal: 20, paddingBottom: 16 },
  signBar: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -10, minHeight: 44 },
  form: { padding: 20, gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center' },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 10,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    borderTopWidth: 1,
    borderTopColor: color.line,
    backgroundColor: color.floor,
  },
  labelled: { gap: 6 },
  label: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  required: { paddingHorizontal: 6, borderRadius: 4, backgroundColor: color.sign },
  requiredText: { fontSize: 12 },
  inputRequired: { borderColor: '#767D8B' },
  segments: { flexDirection: 'row', padding: 4, borderRadius: 10, backgroundColor: '#D9DDE4' },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7 },
  segmentOn: { backgroundColor: color.card },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: color.line,
  },
  hot: {
    position: 'absolute',
    right: 16,
    minHeight: 56,
    paddingLeft: 16,
    paddingRight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 28,
    backgroundColor: color.sign,
    boxShadow: '0 4px 14px rgba(21, 23, 28, 0.35)',
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 6,
    backgroundColor: color.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: font.medium,
    fontSize: 17,
    color: color.ink,
  },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: color.card,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  inputFocused: { borderColor: color.ink },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    minHeight: 44,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.card,
  },
  error: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 6, backgroundColor: '#FBE9E7' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 24 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 6,
    marginBottom: 8,
    backgroundColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pending: { paddingVertical: 60 },
  offline: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    backgroundColor: color.inkSoft,
  },
});
