import { Alert } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Write CSV text to a temporary file and open the phone's share sheet (Save to Files, email, Excel, Sheets ...). */
export async function shareCsv(fileName: string, csv: string): Promise<boolean> {
  try {
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert('Export', 'Sharing is not available on this device.');
      return false;
    }
    const file = new File(Paths.cache, fileName);
    file.create({ overwrite: true });
    file.write(csv);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      UTI: 'public.comma-separated-values-text',
      dialogTitle: 'Export',
    });
    return true;
  } catch (e) {
    Alert.alert('Export failed', e instanceof Error && e.message ? e.message : 'Could not create the file. Please try again.');
    return false;
  }
}
