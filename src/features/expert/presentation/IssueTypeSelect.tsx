import React, { useState } from 'react';
import { View } from 'react-native';
import { AppButton, AppInput, AppText } from '../../../shared/components';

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
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <AppText weight="semibold">Loại sự cố</AppText>
      <AppButton title={issueTypeLabels[value] + (expanded ? ' ▴' : ' ▾')} variant="outline"
        disabled={disabled} onPress={() => setExpanded(!expanded)} />
      {expanded && Object.entries(issueTypeLabels).map(([key, label]) => (
        <AppButton key={key} title={label} variant={key === value ? 'primary' : 'ghost'}
          disabled={disabled} onPress={() => { onChange(key); setExpanded(false); }} />
      ))}
      {value === 'OTHER' && (
        <AppInput label="Tên loại sự cố khác" value={other} onChangeText={onChangeOther}
          maxLength={100} editable={!disabled} />
      )}
    </View>
  );
}
