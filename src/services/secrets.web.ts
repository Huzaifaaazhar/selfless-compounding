// Web preview only: keep the passphrase in memory for the session.
let value: string | null = null;

export async function getPassphrase(): Promise<string | null> {
  return value;
}

export async function setPassphrase(v: string | null): Promise<void> {
  value = v;
}
