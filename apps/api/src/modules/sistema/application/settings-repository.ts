export interface SettingsRepository {
  getMinAppVersion(): Promise<string | null>;
}
