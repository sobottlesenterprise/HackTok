import { PROGRAMS } from '@hacktok/shared';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/theme';

export function Field(props: {
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={form.field}>
      <Text style={form.label}>
        {props.label}
        {props.required && <Text style={{ color: colors.red }}> *</Text>}
      </Text>
      {props.children}
      {props.hint && <Text style={form.hint}>{props.hint}</Text>}
    </View>
  );
}

/** Tap a Hack Club program to pick it; tap again to clear. */
export function ProgramChips(props: {
  value: string | undefined;
  onChange: (slug: string | undefined) => void;
  disabled?: boolean;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={form.chips}
    >
      {PROGRAMS.map((p) => {
        const selected = props.value === p.slug;
        return (
          <Pressable
            key={p.slug}
            onPress={() => props.onChange(selected ? undefined : p.slug)}
            style={[form.chip, selected && { backgroundColor: p.color, borderColor: p.color }]}
            disabled={props.disabled}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={form.chipText}>{p.name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export const form = StyleSheet.create({
  field: { gap: 6 },
  label: { color: colors.text, fontWeight: '600', fontSize: 14 },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
  input: {
    color: colors.text,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  chips: { gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  error: { color: colors.red, textAlign: 'center' },
  button: {
    backgroundColor: colors.red,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
