import React from 'react';
import { View } from 'react-native';
import { AppInput, AppSelect } from '../../../shared/components';

export const issueTypeLabels: Record<string, string> = {
  DISEASE: 'Bệnh nấm',
  CONTAMINATION: 'Nhiễm tạp',
  QUALITY_FAILURE: 'Chất lượng',
  DAMAGE: 'Hư hại',
  OTHER: 'Khác',
};

interface Props {
  value: string;
  onChange: (value: string) => void;
  other: string;
  onChangeOther: (value: string) => void;
  disabled?: boolean;
}

export function IssueTypeSelect({ value, onChange, other, onChangeOther, disabled }: Props) {
  return (
    <View style={{ gap: 8 }}>
      <AppSelect label="Loại sự cố" options={issueTypeLabels} value={value}
        onChange={onChange} disabled={disabled} />
      {value === 'OTHER' && (
        <AppInput label="Tên loại sự cố khác" value={other} onChangeText={onChangeOther}
          maxLength={100} editable={!disabled} />
      )}
    </View>
  );
}
