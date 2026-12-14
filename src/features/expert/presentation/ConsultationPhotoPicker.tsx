import React, { useState } from 'react';
import { Image, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { AppButton, AppIconButton, AppText } from '../../../shared/components';
import { theme } from '../../../core/theme';
import { AppAlert } from '../../../shared/components/feedback/AppDialog';

export function ConsultationPhotoPicker({ photo, onChange, disabled = false, compact = false }: {
  photo: ImagePicker.ImagePickerAsset | null;
  onChange: (photo: ImagePicker.ImagePickerAsset | null) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [error, setError] = useState('');
  const showError = (message: string) => {
    if (compact) AppAlert.alert('Đính kèm ảnh', message);
    else setError(message);
  };
  const pick = async () => {
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled) {
        const selected = result.assets[0];
        if (selected.fileSize && selected.fileSize > 25 * 1024 * 1024) {
          showError('Vui lòng chọn ảnh nhỏ hơn 25 MB.');
          return;
        }
        onChange(selected);
      }
    } catch { showError('Không mở được thư viện ảnh. Vui lòng thử lại.'); }
  };
  if (compact) return <AppIconButton
    icon={<Ionicons name="image-outline" size={24} color={theme.colors.primary[700]} />}
    accessibilityLabel={photo ? 'Đổi ảnh đính kèm' : 'Đính kèm ảnh'}
    disabled={disabled} onPress={() => void pick()} />;
  return <View style={{ gap: 8 }}>
    {photo && <Image source={{ uri: photo.uri }} style={{ width: 160, height: 140, borderRadius: 12 }} accessibilityLabel="Ảnh đính kèm" />}
    <AppButton title={photo ? 'Đổi ảnh' : 'Đính kèm ảnh'} variant="outline" size="sm" disabled={disabled} onPress={() => void pick()} />
    {photo && <AppButton title="Bỏ ảnh" variant="ghost" size="sm" disabled={disabled} onPress={() => onChange(null)} />}
    {!!error && <AppText>{error}</AppText>}
  </View>;
}
