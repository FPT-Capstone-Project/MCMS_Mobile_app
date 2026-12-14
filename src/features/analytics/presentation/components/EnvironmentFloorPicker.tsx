import React from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { theme } from '../../../../core/theme';
import { AppText } from '../../../../shared/components';
import type { FloorEnvironmentHistory } from '../../domain/entities/EnvironmentHistory';

interface Props {
  floors: FloorEnvironmentHistory[];
  getRoomName: (id: number) => string;
  selectedId: number;
  onSelect: (id: number) => void;
}

export function EnvironmentFloorPicker({ floors, getRoomName, selectedId, onSelect }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {floors.map(floor => {
        const selected = floor.floorId === selectedId;
        return (
          <Pressable key={floor.floorId} accessibilityRole="button" accessibilityState={{ selected }}
            onPress={() => onSelect(floor.floorId)} style={[styles.option, selected && styles.selected]}>
            <AppText variant="caption" weight="bold" color={selected ? '#FFFFFF' : theme.colors.text.primary}>
              {getRoomName(floor.roomId)} · Tầng {floor.floorNumber}
            </AppText>
            <AppText variant="caption" color={selected ? '#FFFFFF' : theme.colors.text.secondary}>
              {floor.masterId} · Node {floor.nodeId}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: theme.spacing.sm },
  option: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: theme.colors.border.light },
  selected: { backgroundColor: theme.colors.primary[600], borderColor: theme.colors.primary[600] },
});
