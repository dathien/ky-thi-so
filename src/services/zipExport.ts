import JSZip from 'jszip';
import { saveAs } from 'file-saver';

export interface ZipFileItem {
  fileName: string;
  blob: Blob;
}

export async function downloadFilesAsZip(items: ZipFileItem[], zipName: string): Promise<void> {
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.fileName, item.blob);
  }
  const content = await zip.generateAsync({ type: 'blob' });
  saveAs(content, zipName.endsWith('.zip') ? zipName : `${zipName}.zip`);
}
