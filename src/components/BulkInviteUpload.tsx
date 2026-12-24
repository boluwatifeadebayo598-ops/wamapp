import React, { useEffect, useState } from 'react';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from './Button';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import {
  BULK_HEADERS,
  BULK_MODE_VALUES,
  BULK_ROLE_VALUES,
  getBulkTemplateCsv,
  importBulkRows,
  pickBulkCsv,
  prepareBulkRows,
  type BulkImportResult,
  type BulkRow,
} from '../lib/bulkUpload';
import { hasLiveSession } from '../lib/session';
import { colors, font, layout, radius } from '../theme/tokens';

const COLUMNS = BULK_HEADERS.join(', ');

const INTRO =
  'Upload a spreadsheet (CSV) of people. Each person gets an invite and signs in with that email, then sets their own password.';

const FORMAT_HINT = 'Export Excel or Google Sheets as CSV (comma, semicolon or tab separated). PDF is not supported.';

const PREVIEW_MAX = 40;

type Props = {
  /** Where ScreenHeader back navigates */
  backHref: string;
};

export function BulkInviteUpload({ backHref }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<'template' | 'upload' | 'review' | 'done'>('template');
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [isLive, setIsLive] = useState(true);
  useEffect(() => {
    void hasLiveSession().then(setIsLive);
  }, []);

  const shareText = async (text: string, title: string) => {
    try {
      await Share.share({ message: text, title });
    } catch {
      Alert.alert(title, text, [{ text: 'OK' }]);
    }
  };

  /** The share sheet offers Copy / Save to Files / Mail / WhatsApp for the CSV text. */
  const shareTemplate = () => shareText(getBulkTemplateCsv(), 'Wamapp bulk invite sample.csv');

  const onPick = async () => {
    const picked = await pickBulkCsv();
    if (!picked) return;
    setChecking(true);
    try {
      const parsed = await prepareBulkRows(picked.text);
      if (parsed.length === 0) {
        Alert.alert('Empty CSV', `No data rows found. The first line must be the header: ${COLUMNS}`);
        return;
      }
      setRows(parsed);
      setFileName(picked.name);
      setStep('review');
    } finally {
      setChecking(false);
    }
  };

  const onImport = async () => {
    setImporting(true);
    try {
      const res = await importBulkRows(rows);
      setResult(res);
      setStep('done');
    } catch (e) {
      Alert.alert('Import stopped', e instanceof Error ? e.message : 'Something went wrong. Check Invites to see which were created.');
    } finally {
      setImporting(false);
    }
  };

  const validCount = rows.filter((r) => !r.error).length;
  const badRows = rows.filter((r) => r.error);

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Bulk invite" href={backHref} />
      <Text style={styles.h}>Bulk invite upload</Text>
      <Text style={styles.p}>{INTRO}</Text>
      <Text style={styles.hint}>{FORMAT_HINT}</Text>
      <View style={styles.steps}>
        {(['template', 'upload', 'review', 'done'] as const).map((s, i) => (
          <View key={s} style={[styles.step, step === s && styles.stepOn]}>
            <Text style={[styles.stepText, step === s && styles.stepTextOn]}>
              {i + 1}. {s === 'done' ? 'result' : s}
            </Text>
          </View>
        ))}
      </View>
      {step === 'template' ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>CSV columns (first line)</Text>
            <Text style={styles.mono}>{BULK_HEADERS.join(',')}</Text>
            <Text style={styles.cardBody}>
              {'\u2022'} name, email: required. One row per person; each email once.{'\n'}
              {'\u2022'} job_title: their day-to-day title (blank = the app role word).{'\n'}
              {'\u2022'} app_role: {BULK_ROLE_VALUES.join(' | ')} (blank = worker). What you may use depends on your own role.{'\n'}
              {'\u2022'} branch: exact branch name. Required when the company has 2+ branches; ignored for a single location.{'\n'}
              {'\u2022'} mode: {BULK_MODE_VALUES.join(' | ')} (blank = onsite).{'\n'}
              {'\u2022'} department, duties: optional (a HOD needs a department). New departments and job titles are created automatically.
            </Text>
          </View>
          <Button
            label="Download sample CSV / Copy template"
            variant="secondary"
            onPress={() => void shareTemplate()}
            style={{ marginBottom: 10 }}
          />
          <Text style={styles.small}>
            Opens the share sheet with 8 placeholder people (worker1@yourdomain.com ...). Choose Copy or Save to Files, replace the
            emails with real ones, then upload it.
          </Text>
          <Button label="Continue to upload" onPress={() => setStep('upload')} />
        </>
      ) : null}
      {step === 'upload' ? (
        <>
          <View style={styles.drop}>
            <Text style={styles.dropTitle}>Choose CSV</Text>
            <Text style={styles.dropBody}>
              Pick a .csv file from Files. Columns: {COLUMNS}
              {'\n'}
              {FORMAT_HINT}
            </Text>
          </View>
          <Button label="Pick CSV file" loading={checking} onPress={() => void onPick()} style={{ marginBottom: 10 }} />
          {!isLive ? (
            <Button
              label="Use sample rows (demo)"
              variant="secondary"
              onPress={() => {
                void prepareBulkRows(getBulkTemplateCsv()).then((p) => {
                  setRows(p);
                  setFileName('sample.csv');
                  setStep('review');
                });
              }}
              style={{ marginBottom: 10 }}
            />
          ) : null}
          <Button label="Back" variant="ghost" onPress={() => setStep('template')} />
        </>
      ) : null}
      {step === 'review' ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {validCount} of {rows.length} rows ready{fileName ? ` \u00b7 ${fileName}` : ''}
            </Text>
            {badRows.length > 0 ? (
              <Text style={[styles.cardBody, styles.err]}>
                {badRows.length} row(s) will be skipped - fix them in the file and upload again, or continue with the rest.
              </Text>
            ) : null}
          </View>
          <View style={styles.card}>
            {rows.slice(0, PREVIEW_MAX).map((r) => (
              <View key={r.line} style={styles.rowItem}>
                <Text style={[styles.rowTitle, r.error ? styles.err : null]} numberOfLines={1}>
                  {r.error ? '\u2715' : '\u2713'} Line {r.line} · {r.name || '(no name)'} · {r.email || '(no email)'}
                </Text>
                {r.error ? (
                  <Text style={[styles.rowSub, styles.err]}>{r.error}</Text>
                ) : (
                  <Text style={styles.rowSub} numberOfLines={2}>
                    {[r.jobTitleRaw || null, r.role, r.department || null, r.branch || null, r.mode].filter(Boolean).join(' \u00b7 ')}
                    {r.warnings.length ? `\n\u26a0 ${r.warnings.join('; ')}` : ''}
                  </Text>
                )}
              </View>
            ))}
            {rows.length > PREVIEW_MAX ? <Text style={styles.small}>... +{rows.length - PREVIEW_MAX} more rows (all are imported)</Text> : null}
          </View>
          <Button
            label={`Upload & invite ${validCount}`}
            loading={importing}
            disabled={validCount === 0}
            onPress={() => void onImport()}
            style={{ marginBottom: 10 }}
          />
          <Button label="Back" variant="ghost" onPress={() => setStep('upload')} />
        </>
      ) : null}
      {step === 'done' && result ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {result.ok} invite(s) created{result.failed > 0 ? ` \u00b7 ${result.failed} failed` : ''}
            </Text>
            {result.ok > 0 ? (
              <Text style={styles.cardBody}>
                Tell them to open Wamapp and log in with the invited email (they set their own password).
                {result.emailFailed > 0 ? ` ${result.emailFailed} email(s) could not be sent - they can still log in with their email.` : ''}
              </Text>
            ) : (
              <Text style={styles.cardBody}>No invites were created.</Text>
            )}
          </View>
          {result.errors.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>What needs attention</Text>
              {result.errors.map((e, i) => (
                <Text key={i} style={[styles.rowSub, styles.err, { marginTop: 8 }]}>
                  {e}
                </Text>
              ))}
            </View>
          ) : null}
          {result.failedCsv ? (
            <Button
              label="Share failed rows (CSV) to fix & retry"
              variant="secondary"
              onPress={() => void shareText(result.failedCsv ?? '', 'Failed bulk invite rows.csv')}
              style={{ marginBottom: 10 }}
            />
          ) : null}
          {result.failed > 0 ? (
            <Button
              label="Upload another file"
              variant="ghost"
              onPress={() => {
                setRows([]);
                setResult(null);
                setStep('upload');
              }}
              style={{ marginBottom: 10 }}
            />
          ) : null}
          <Button label="Done" onPress={() => router.back()} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 6,
    lineHeight: 19,
  },
  hint: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.teal,
    marginBottom: 14,
    lineHeight: 17,
  },
  steps: { flexDirection: 'row', gap: 6, marginBottom: 16, flexWrap: 'wrap' },
  step: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  stepOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  stepText: {
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.muted,
    textTransform: 'capitalize',
  },
  stepTextOn: { color: '#fff' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 14,
  },
  cardTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  mono: { fontFamily: font.medium, fontSize: 12, color: colors.ink, marginTop: 8, lineHeight: 18 },
  small: { fontFamily: font.regular, fontSize: 12, color: colors.muted, lineHeight: 17, marginBottom: layout.cardGap },
  err: { color: colors.danger },
  rowItem: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  rowSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
  cardBody: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 8,
    lineHeight: 20,
  },
  drop: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: 32,
    alignItems: 'center',
    marginBottom: 16,
    backgroundColor: colors.surface,
  },
  dropTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  dropBody: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
  },
});
