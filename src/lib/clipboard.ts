import { Share } from 'react-native';

/**
 * Copy text. Uses expo-clipboard when the installed app build has it; older builds (no native module yet) fall back to the
 * system share sheet, which also has "Copy". Returns true when the text went straight to the clipboard.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-clipboard') as { setStringAsync: (s: string) => Promise<boolean> };
    await mod.setStringAsync(text);
    return true;
  } catch {
    try {
      await Share.share({ message: text });
    } catch {
      /* cancelled */
    }
    return false;
  }
}
