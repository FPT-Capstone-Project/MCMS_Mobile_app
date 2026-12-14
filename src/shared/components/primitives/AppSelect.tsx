import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { theme } from '../../../core/theme';
import { AppText } from './AppText';

interface Props<K extends string> {
  label: string;
  options: Record<K, string>;
  value: K;
  onChange: (value: K) => void;
  disabled?: boolean;
}

export function AppSelect<K extends string>({ label, options, value, onChange, disabled = false }: Props<K>) {
  const [open, setOpen] = useState(false);
  const expanded = open && !disabled;
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View style={[styles.box, expanded && styles.open, disabled && styles.disabled]}>
        <Pressable accessibilityRole="combobox" accessibilityLabel={label}
          accessibilityValue={{ text: options[value] }} accessibilityState={{ expanded, disabled }}
          disabled={disabled} onPress={() => setOpen(!expanded)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <AppText style={styles.text} weight="medium">{options[value]}</AppText>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={theme.colors.text.secondary} />
        </Pressable>
        {expanded && <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.menu}>
          {(Object.keys(options) as K[]).map(key => (
            <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: value === key }}
              onPress={() => { setOpen(false); if (key !== value) onChange(key); }}
              style={({ pressed }) => [styles.row, styles.option, key === value && styles.selected, pressed && styles.pressed]}>
              <AppText style={styles.text} weight={key === value ? 'semibold' : 'normal'}
                color={key === value ? theme.colors.primary[700] : theme.colors.text.primary}>{options[key]}</AppText>
              {key === value && <Ionicons name="checkmark" size={19} color={theme.colors.primary[700]} />}
            </Pressable>
          ))}
        </View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  box: { borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border.dark,
    backgroundColor: theme.colors.background.paper, overflow: 'hidden' },
  open: { borderColor: theme.colors.primary[500] },
  disabled: { opacity: 0.55 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48,
    paddingHorizontal: 14, paddingVertical: 10 },
  text: { flex: 1 },
  menu: { padding: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border.default },
  option: { borderRadius: 8, paddingHorizontal: 10 },
  selected: { backgroundColor: theme.colors.primary[50] },
  pressed: { backgroundColor: theme.colors.background.subtle },
});
