/** Native builds have no Arabic on-device model. ML Kit's recognizer does not read Arabic. */
export async function readOnDevice(_uri: string): Promise<string> {
  return '';
}
