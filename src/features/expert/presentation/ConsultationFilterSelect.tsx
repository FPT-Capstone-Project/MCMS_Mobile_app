import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { theme } from '../../../core/theme';
import { AppText } from '../../../shared/components';
import { issueStatusFilters, issueStatusLabel, type IssueStatusFilter } from './issue-status-filters';

export function ConsultationFilterSelect({
  value,
  onChange,
}: {
  value: IssueStatusFilter;
  onChange: (value: IssueStatusFilter) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const selectedLabel = issueStatusLabel(value);

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Lọc trạng thái: ${selectedLabel}`}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((current) => !current)}
        style={styles.trigger}
      >
        <View style={styles.label}>
          <AppText variant="caption" color={theme.colors.text.secondary}>Lọc theo trạng thái</AppText>
          <AppText variant="bodySmall" weight="bold">{selectedLabel}</AppText>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={theme.colors.text.secondary}
        />
      </Pressable>
      {expanded && (
        <View style={styles.options}>
          {issueStatusFilters.filter(([optionValue]) => optionValue !== 'OPEN').map(([optionValue, label]) => {
            const selected = value === optionValue;
            return (
              <Pressable
                key={optionValue}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  onChange(optionValue);
                  setExpanded(false);
                }}
                style={[styles.option, selected && styles.selectedOption]}
              >
                <AppText
                  variant="bodySmall"
                  weight={selected ? 'bold' : 'medium'}
                  style={styles.optionLabel}
                >
                  {label}
                </AppText>
                {selected && <Ionicons name="checkmark" size={20} color={theme.colors.primary[700]} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderColor: theme.colors.border.light,
    borderRadius: theme.borderRadius.md,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  trigger: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  label: {
    flex: 1,
  },
  options: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border.light,
  },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  selectedOption: {
    backgroundColor: theme.colors.primary[50],
  },
  optionLabel: {
    flex: 1,
  },
});
