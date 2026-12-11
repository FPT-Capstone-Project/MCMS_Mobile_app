import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { theme } from '../../core/theme';
import type { AddressParts } from '../utils/address';
import { VIETNAM_ADMINISTRATIVE_UNITS } from '../data/vietnamAdministrativeUnits';
import { AppBottomSheet } from './layout/AppBottomSheet';
import { AppInput } from './primitives/AppInput';
import { AppText } from './primitives/AppText';

type LocationTab = 'province' | 'ward';

export interface VietnamAddressFieldsProps {
  value: AddressParts;
  onChange: (address: AddressParts) => void;
  disabled?: boolean;
  error?: string | null;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

export function VietnamAddressFields({
  value,
  onChange,
  disabled = false,
  error,
}: VietnamAddressFieldsProps) {
  const [pickerVisible, setPickerVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<LocationTab>('province');
  const [searchText, setSearchText] = useState('');
  const selectedProvince = VIETNAM_ADMINISTRATIVE_UNITS.find(
    (item) => item.province === value.province,
  );
  const options = useMemo(
    () => activeTab === 'province'
      ? VIETNAM_ADMINISTRATIVE_UNITS.map((item) => item.province)
      : selectedProvince?.wards ?? [],
    [activeTab, selectedProvince],
  );
  const filteredOptions = useMemo(() => {
    const query = normalizeSearch(searchText.trim());
    if (!query) return options;
    return options.filter((option) => normalizeSearch(option).includes(query));
  }, [options, searchText]);
  const selectedLocation = [value.province, value.ward].filter(Boolean).join(' · ');

  const openPicker = () => {
    setActiveTab('province');
    setSearchText('');
    setPickerVisible(true);
  };

  const selectOption = (option: string) => {
    Keyboard.dismiss();
    if (activeTab === 'province') {
      onChange({ ...value, province: option, ward: '' });
      setActiveTab('ward');
      setSearchText('');
      return;
    }

    onChange({ ...value, ward: option });
    setPickerVisible(false);
    setSearchText('');
  };

  return (
    <View style={styles.container}>
      <AppText variant="label" style={styles.label}>Tỉnh/Thành phố, Phường/Xã</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chọn tỉnh thành phố và phường xã"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={openPicker}
        style={[styles.locationField, disabled && styles.disabled]}
      >
        <AppText
          variant="bodySmall"
          color={selectedLocation ? theme.colors.text.primary : theme.colors.text.muted}
          style={styles.locationValue}
        >
          {selectedLocation || 'Chọn tỉnh/thành phố và phường/xã'}
        </AppText>
        <Ionicons name="chevron-down" size={18} color={theme.colors.text.muted} />
      </Pressable>
      {error ? (
        <AppText variant="caption" color={theme.colors.error.main} style={styles.error}>
          {error}
        </AppText>
      ) : null}
      <AppInput
        label="Địa chỉ cụ thể"
        placeholder="Số nhà, tên đường, thôn/ấp..."
        value={value.detailAddress}
        onChangeText={(detailAddress) => onChange({ ...value, detailAddress })}
        maxLength={500}
        multiline
        numberOfLines={3}
        editable={!disabled}
        inputStyle={styles.detailInput}
      />

      <AppBottomSheet
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        title="Chọn địa chỉ"
        style={styles.sheet}
        contentStyle={styles.sheetContent}
      >
        <View style={styles.tabs}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'province' }}
            onPress={() => {
              Keyboard.dismiss();
              setActiveTab('province');
              setSearchText('');
            }}
            style={[styles.tab, activeTab === 'province' && styles.activeTab]}
          >
            <AppText
              variant="bodySmall"
              weight={activeTab === 'province' ? 'bold' : 'normal'}
              color={activeTab === 'province' ? theme.colors.primary[700] : theme.colors.text.secondary}
            >
              Tỉnh/Thành phố
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'ward' }}
            onPress={() => {
              Keyboard.dismiss();
              setActiveTab('ward');
              setSearchText('');
            }}
            style={[styles.tab, activeTab === 'ward' && styles.activeTab]}
          >
            <AppText
              variant="bodySmall"
              weight={activeTab === 'ward' ? 'bold' : 'normal'}
              color={activeTab === 'ward' ? theme.colors.primary[700] : theme.colors.text.secondary}
            >
              Phường/Xã
            </AppText>
          </Pressable>
        </View>

        <AppInput
          placeholder={activeTab === 'province' ? 'Tìm tỉnh/thành phố' : 'Tìm phường/xã'}
          value={searchText}
          onChangeText={setSearchText}
          leftIcon={<Ionicons name="search" size={18} color={theme.colors.text.muted} />}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={80}
        />

        {activeTab === 'ward' && !selectedProvince ? (
          <AppText variant="bodySmall" color={theme.colors.text.secondary} style={styles.empty}>
            Vui lòng chọn tỉnh/thành phố trước.
          </AppText>
        ) : filteredOptions.length === 0 ? (
          <AppText variant="bodySmall" color={theme.colors.text.secondary} style={styles.empty}>
            Không tìm thấy địa chỉ phù hợp.
          </AppText>
        ) : (
          <FlatList
            data={filteredOptions}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            style={styles.optionList}
            contentContainerStyle={styles.options}
            renderItem={({ item }) => {
              const selected = activeTab === 'province'
                ? value.province === item
                : value.ward === item;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => selectOption(item)}
                  style={[styles.option, selected && styles.selectedOption]}
                >
                  <AppText variant="bodySmall" style={styles.optionText}>{item}</AppText>
                  {selected ? (
                    <Ionicons name="checkmark" size={18} color={theme.colors.primary[700]} />
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: theme.spacing.xs },
  label: { color: theme.colors.text.primary },
  locationField: {
    minHeight: theme.layout.heights.inputMd,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1.5,
    borderColor: theme.colors.border.default,
    borderRadius: theme.borderRadius.input,
    borderCurve: 'continuous',
    backgroundColor: theme.colors.background.paper,
    paddingHorizontal: theme.spacing.md,
  },
  locationValue: { flex: 1 },
  disabled: { opacity: 0.65 },
  error: { paddingHorizontal: theme.spacing.xxs },
  detailInput: { minHeight: 84, textAlignVertical: 'top', paddingTop: theme.spacing.sm },
  sheet: { height: '85%' },
  sheetContent: { flex: 1, minHeight: 0 },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border.light,
    marginBottom: theme.spacing.sm,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  activeTab: { borderBottomColor: theme.colors.primary[600] },
  empty: { paddingVertical: theme.spacing.lg, textAlign: 'center' },
  optionList: { flex: 1, minHeight: 0 },
  options: { paddingBottom: theme.spacing.md },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
  },
  selectedOption: { backgroundColor: theme.colors.primary[50] },
  optionText: { flex: 1 },
});
