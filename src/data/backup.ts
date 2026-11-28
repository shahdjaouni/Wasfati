import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';
import type { Recipe } from '../types';
import { parseRecipesBackup, recipesBackup } from './backupFormat';

export { parseRecipesBackup, recipesBackup } from './backupFormat';

export async function shareRecipesBackup(recipes: readonly Recipe[]): Promise<void> {
  const json = recipesBackup(recipes);
  if (Platform.OS === 'web') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sufra-recipes.json';
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  const FileSystem = await import('expo-file-system/legacy');
  const uri = `${FileSystem.cacheDirectory ?? ''}sufra-recipes.json`;
  await FileSystem.writeAsStringAsync(uri, json);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'نسخة الوصفات' });
    return;
  }
  await Share.share({ message: json });
}

export async function pickRecipesBackup(): Promise<Recipe[] | null | 'cancel'> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain'], copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.[0]) return 'cancel';
  const asset = result.assets[0];
  const file = (asset as { file?: { text: () => Promise<string> } }).file;
  let text = '';
  if (file) text = await file.text();
  else {
    const FileSystem = await import('expo-file-system/legacy');
    text = await FileSystem.readAsStringAsync(asset.uri);
  }
  return parseRecipesBackup(text);
}
