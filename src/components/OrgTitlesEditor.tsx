import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SelectCard } from './SelectCard';
import { Button } from './Button';
import { useOrgTerms, getOrgTypeText, getOrgOverrides } from '../lib/orgTermsStore';
import { saveOrgTerms } from '../lib/orgTermsSync';
import {
  DEFAULT_TERMS,
  MAX_TERM_LENGTH,
  ORG_TYPE_CHOICES,
  TERM_KEYS,
  TERM_LABELS,
  TERM_SUGGESTIONS,
  cleanTerm,
  kindOfOrgType,
  resolveTerms,
  type TermKey,
  type Terms,
} from '../lib/orgTerms';
import { translateText } from '../lib/termsTextCore';
import { colors, font, radius } from '../theme/tokens';

const ORDER: TermKey[] = ['ceo', 'national', 'hr', 'branch', 'state', 'regional', 'hod', 'worker', 'branchUnit', 'departmentUnit'];

/**
 * CEO: pick the organisation type (it sets the default titles) and change any title. Only the words change: permissions and
 * features (Check-in, Tickets, Standing ...) stay the same.
 */
export function OrgTitlesEditor({ onSaved }: { onSaved?: () => void }) {
  useOrgTerms(); // keep the "current" values fresh
  const initialType = useMemo(() => {
    const t = getOrgTypeText();
    return ORG_TYPE_CHOICES.some((c) => c.value === t) ? (t as string) : t ? 'Other' : 'Limited company (Ltd)';
  }, []);
  const [type, setType] = useState<string>(initialType);
  const [other, setOther] = useState<string>(() => (ORG_TYPE_CHOICES.some((c) => c.value === getOrgTypeText()) ? '' : getOrgTypeText() ?? ''));
  const typeText = type === 'Other' && other.trim() ? other.trim() : type;
  const kind = kindOfOrgType(typeText);
  const [edited, setEdited] = useState<Partial<Terms>>(() => ({ ...resolveTerms(getOrgTypeText(), getOrgOverrides()) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changeType = (value: string) => {
    if (value === type) return;
    setType(value);
    setEdited({ ...DEFAULT_TERMS[kindOfOrgType(value === 'Other' ? other : value)] });
    setError(null);
  };

  const terms = resolveTerms(typeText, Object.fromEntries(TERM_KEYS.map((k) => [k, cleanTerm(edited[k]) ?? ''])));
  const full: Terms = { ...DEFAULT_TERMS[kind], ...Object.fromEntries(TERM_KEYS.map((k) => [k, cleanTerm(edited[k]) ?? DEFAULT_TERMS[kind][k]])) } as Terms;
  const preview = translateText('Only HR/Admin and the CEO can approve a request from a Worker in this Department.', terms);

  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await saveOrgTerms(typeText, full);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not save. Try again.');
      return;
    }
    Alert.alert('Saved', 'Your titles are updated everywhere in the app.');
    onSaved?.();
  };

  return (
    <View style={{ gap: 16 }}>
      <Text style={styles.section}>Type of organisation</Text>
      <View style={{ gap: 8 }}>
        {ORG_TYPE_CHOICES.map((t) => (
          <SelectCard key={t.value} title={t.value} subtitle={t.hint} selected={type === t.value} onPress={() => changeType(t.value)} />
        ))}
      </View>
      {type === 'Other' ? (
        <TextInput value={other} onChangeText={setOther} placeholder="e.g. Cooperative" placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel="Organisation type" />
      ) : null}

      <Text style={styles.section}>Titles</Text>
      <Text style={styles.help}>Change any title to the one your organisation uses. People see these words instead of the defaults.</Text>
      {ORDER.map((k) => {
        const def = DEFAULT_TERMS[kind][k];
        const value = edited[k] ?? def;
        const ideas = (TERM_SUGGESTIONS[kind]?.[k] ?? []).filter((s) => s !== value);
        return (
          <View key={k} style={styles.field}>
            <Text style={styles.label}>{TERM_LABELS[k].label}</Text>
            <Text style={styles.hint}>{TERM_LABELS[k].hint}</Text>
            <TextInput
              value={value}
              onChangeText={(t) => setEdited((e) => ({ ...e, [k]: t }))}
              placeholder={def}
              placeholderTextColor={colors.muted}
              maxLength={MAX_TERM_LENGTH}
              style={styles.input}
              accessibilityLabel={TERM_LABELS[k].label}
              autoCapitalize="words"
            />
            {ideas.length ? (
              <View style={styles.chips}>
                {ideas.map((s) => (
                  <Pressable key={s} onPress={() => setEdited((e) => ({ ...e, [k]: s }))} style={styles.chip} accessibilityRole="button" accessibilityLabel={`Use ${s}`}>
                    <Text style={styles.chipText}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      <View style={styles.preview}>
        <Text style={styles.previewLabel}>How it will read</Text>
        <Text style={styles.previewText}>{preview}</Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label="Save titles" onPress={() => void save()} loading={busy} />
      <Pressable onPress={() => setEdited({ ...DEFAULT_TERMS[kind] })} style={styles.reset} accessibilityRole="button">
        <Text style={styles.resetText}>Reset to the defaults for {typeText || 'this type'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontFamily: font.bold, fontSize: 17, color: colors.ink, marginTop: 8 },
  help: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19, marginTop: -8 },
  field: { gap: 6 },
  label: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: -2 },
  input: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    height: 50,
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.soft, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontFamily: font.medium, fontSize: 13, color: colors.teal },
  preview: { backgroundColor: colors.soft, borderRadius: radius.lg, padding: 14, gap: 4 },
  previewLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  previewText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  error: { fontFamily: font.regular, fontSize: 13, color: colors.danger },
  reset: { alignItems: 'center', paddingVertical: 10 },
  resetText: { fontFamily: font.semibold, fontSize: 14, color: colors.muted },
});
