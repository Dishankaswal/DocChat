// Clearly synthetic credential fixtures for tests. Values are generated
// locally from a label so no hardcoded password-like string is committed
// and secret scanners do not flag test data as a real credential.
export function syntheticPassword(label: string): string {
  return ['synthetic', 'test', label, 'fixture'].join('-');
}
