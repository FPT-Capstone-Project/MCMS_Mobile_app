import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { AppText } from '../../../../shared/components';

const green = '#287A3E';
const surfaces = {
  primary: { backgroundColor: green, color: '#FFFFFF' },
  secondary: { backgroundColor: '#E6F2E8', color: green },
  warning: { backgroundColor: '#FFF3E8', color: '#A65D17' },
  outlined: { backgroundColor: '#FFFFFF', color: green },
  text: { backgroundColor: 'transparent', color: green },
  disabled: { backgroundColor: '#E9ECEF', color: '#9CA3AF' },
};

export const cultivationActionStyles = StyleSheet.create({
  group: { gap: 12 },
  row: { flexDirection: 'row', gap: 8 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E3E7E5' },
  verticalDivider: { width: StyleSheet.hairlineWidth, height: 20, alignSelf: 'center', backgroundColor: '#E3E7E5' },
});

interface Props {
  title: string;
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  variant?: Exclude<keyof typeof surfaces, 'disabled'>;
  layout?: 'full' | 'paired' | 'tile';
  trailingIcon?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onPress: () => void;
}

export function CultivationAction({ title, icon, variant = 'primary', layout = 'full',
  trailingIcon = false, disabled = false, loading = false, onPress }: Props) {
  const inactive = disabled || loading;
  const { backgroundColor, color } = surfaces[inactive ? 'disabled' : variant];
  const symbol = icon && <MaterialCommunityIcons name={icon} size={20} color={color} />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }} disabled={inactive} onPress={onPress}
      style={({ pressed }) => [styles.button, layout !== 'full' && styles.paired,
        layout === 'tile' && styles.tile, variant === 'outlined' && styles.outline,
        { backgroundColor }, pressed && !inactive && styles.pressed]}>
      {loading ? <ActivityIndicator size="small" color={color} /> : <>
        {!trailingIcon && symbol}
        <AppText variant="bodySmall" weight="600" color={color} align="center" style={styles.label}>{title}</AppText>
        {trailingIcon && symbol}
      </>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, minWidth: 0, borderRadius: 12, flexDirection: 'row', gap: 8,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8 },
  paired: { flex: 1 },
  tile: { flexDirection: 'column', minHeight: 80 },
  outline: { borderWidth: 1, borderColor: '#E3E7E5' },
  label: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
  pressed: { opacity: 0.82 },
});
