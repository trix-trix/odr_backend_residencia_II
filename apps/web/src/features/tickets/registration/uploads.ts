/** Where one attachment is on its way to storage. */
export type UploadStatus = 'pending' | 'uploading' | 'done' | 'error';

/**
 * One file the person chose, and how its upload went. A failed upload does not undo the
 * registration: the chamado already exists, and the file can be sent again.
 */
export interface UploadItem {
  file: File;
  status: UploadStatus;
  /** Why it failed, in Portuguese; null unless `status` is 'error'. */
  error: string | null;
}
