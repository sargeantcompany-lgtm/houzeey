import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, radius } from '@/lib/theme';

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel={label} {...props} />
    </View>
  );
}

type ButtonProps = { title: string; onPress: () => void; loading?: boolean; disabled?: boolean; variant?: 'primary' | 'outline' | 'danger' };

export function Button({ title, onPress, loading, disabled, variant = 'primary' }: ButtonProps) {
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      style={({ pressed }) => [styles.btn, styles[variant], (pressed || off) && { opacity: 0.7 }]}>
      {loading ? (
        <ActivityIndicator color={variant === 'outline' ? colors.brand : colors.white} />
      ) : (
        <Text style={[styles.btnText, variant === 'outline' && { color: colors.brand }]}>{title}</Text>
      )}
    </Pressable>
  );
}

// A row of tappable options (one can be chosen), used instead of drop-down menus.
export function Choice<T extends string>({ label, options, value, onChange }: {
  label: string; options: [T, string][]; value: T | ''; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.choices}>
        {options.map(([v, text]) => {
          const on = v === value;
          return (
            <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[styles.choice, on && styles.choiceOn]}>
              <Text style={[styles.choiceText, on && { color: colors.white }]}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// A tick box with a label.
export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="checkbox" accessibilityState={{ checked: value }} style={styles.check}>
      <View style={[styles.box, value && styles.boxOn]}>{value && <Text style={styles.tick}>✓</Text>}</View>
      <Text style={styles.checkText}>{label}</Text>
    </Pressable>
  );
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return <Text style={styles.error}>{children}</Text>;
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
  input: {
    borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, height: 48,
    fontSize: 16, color: colors.ink, backgroundColor: colors.bg,
  },
  btn: { height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primary: { backgroundColor: colors.brand },
  outline: { borderWidth: 1.5, borderColor: colors.brand, backgroundColor: colors.bg },
  danger: { backgroundColor: '#dc2626' },
  btnText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: colors.bg },
  choiceOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  choiceText: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  tick: { color: colors.white, fontWeight: '800', fontSize: 14 },
  checkText: { flex: 1, fontSize: 15, color: colors.ink },
  error: { color: '#dc2626', fontSize: 14, backgroundColor: '#fef2f2', borderRadius: radius.sm, padding: 10, overflow: 'hidden' },
});
